import { ALL_CARDS, getCardById } from '../data/cardRegistry';
import type {
  CharacterCard,
  EnergyType,
  EvolutionCard,
  ItemCard,
  LocationCard,
  StandCard,
} from '../data/schemas/cardTypes';
import { createSeededRng } from '../engine/rng';
type Rng = ReturnType<typeof createSeededRng>;
import { validateDeck } from './deckValidator';

export interface GeneratedAiDeck {
  name: string;
  cardIds: string[];
  featuredCardId: string;
}

const ELEMENTAL_COLORS: Exclude<EnergyType, 'COLORLESS' | 'STAND'>[] = [
  'PSYCHIC',
  'ELECTRIC',
  'FIRE',
  'WATER',
  'LIGHT',
  'NATURE',
];

const ALL_COLOR_PAIRS: [
  Exclude<EnergyType, 'COLORLESS' | 'STAND'>,
  Exclude<EnergyType, 'COLORLESS' | 'STAND'>,
][] = [];
for (let i = 0; i < ELEMENTAL_COLORS.length; i++) {
  for (let j = i + 1; j < ELEMENTAL_COLORS.length; j++) {
    ALL_COLOR_PAIRS.push([ELEMENTAL_COLORS[i]!, ELEMENTAL_COLORS[j]!]);
  }
}

function getAllCharacters(): CharacterCard[] {
  return ALL_CARDS.filter((c): c is CharacterCard => c.type === 'CHARACTER');
}

function getAllStands(): StandCard[] {
  return ALL_CARDS.filter((c): c is StandCard => c.type === 'STAND');
}

function getAllEvolutions(): EvolutionCard[] {
  return ALL_CARDS.filter((c): c is EvolutionCard => c.type === 'EVOLUTION');
}

function getAllItems(): ItemCard[] {
  return ALL_CARDS.filter((c): c is ItemCard => c.type === 'ITEM');
}

function getAllLocations(): LocationCard[] {
  return ALL_CARDS.filter((c): c is LocationCard => c.type === 'LOCATION');
}

function pickOne<T>(list: readonly T[], rng: Rng): T {
  return list[Math.floor(rng.nextFloat() * list.length)]!;
}

/**
 * Generates a strictly legal, coherent 46-card AI deck randomly sampled across ALL cards
 * in the catalog (`ALL_CARDS`), including Characters, Stands, Evolutions, Items, Locations,
 * and every elemental Energy color required by the deck's attacks.
 */
export function generateRandomLegalAiDeck(seed?: number): GeneratedAiDeck {
  const baseSeed = seed ?? Math.floor(Math.random() * 2_000_000_000);

  for (let attempt = 0; attempt < 8; attempt++) {
    const rng = createSeededRng(baseSeed + attempt * 7919);
    const result = buildAttempt(rng);
    if (validateDeck(result.cardIds).valid) {
      return result;
    }
  }

  // Deterministic guaranteed fallback if all attempts somehow failed
  return buildAttempt(createSeededRng(1337));
}

function buildAttempt(rng: Rng): GeneratedAiDeck {
  const allChars = getAllCharacters();
  const allStands = getAllStands();
  const allEvos = getAllEvolutions();
  const allItems = getAllItems();
  const allLocations = getAllLocations();

  const [primaryCol, secondaryCol] = pickOne(ALL_COLOR_PAIRS, rng);
  const allowedCols = new Set<EnergyType>([primaryCol, secondaryCol, 'COLORLESS', 'STAND']);

  const fitsColors = (attacks: readonly { energyCost: EnergyType[] }[]): boolean =>
    attacks.every((atk) => atk.energyCost.every((e) => allowedCols.has(e)));

  const charTarget = 7 + Math.floor(rng.nextFloat() * 3); // 7..9 characters

  // Prefer characters whose own attacks fit the 2-color pair (Stand Users with 0 own attacks always fit!)
  const colorMatchedChars = allChars.filter((c) => fitsColors(c.attacks));
  const poolChars = colorMatchedChars.length >= charTarget ? colorMatchedChars : allChars;

  // Ensure at least 2 Turn-1 playable starters (self-sufficient OR DG<=3 Stand User)
  const turn1Eligible = poolChars.filter(
    (c) => c.attacks.length > 0 || (c.categories.includes('STAND_USER') && c.dg !== null && c.dg <= 3),
  );
  const pickedChars: CharacterCard[] = [];
  const pickedCharIds = new Set<string>();

  for (const starter of rng.shuffle(turn1Eligible).slice(0, 2)) {
    pickedChars.push(starter);
    pickedCharIds.add(starter.id);
  }

  for (const ch of rng.shuffle(poolChars)) {
    if (pickedChars.length >= charTarget) break;
    if (pickedCharIds.has(ch.id)) continue;
    pickedChars.push(ch);
    pickedCharIds.add(ch.id);
  }

  const deckIds: string[] = pickedChars.map((c) => c.id);
  const deckSet = new Set<string>(deckIds);

  // Pair compatible Stands for Stand Users in the deck
  const standUsers = pickedChars.filter((c) => c.categories.includes('STAND_USER') && c.dg !== null);
  const maxDg = standUsers.reduce((m, c) => Math.max(m, c.dg ?? 0), 0);
  const minUserDg = standUsers.reduce((m, c) => Math.min(m, c.dg ?? 99), 99);

  const pickedStands: StandCard[] = [];
  if (standUsers.length > 0 && maxDg >= 3) {
    const eligibleStands = allStands.filter((s) => s.requiredDg <= maxDg);
    const colorMatchedStands = eligibleStands.filter((s) => fitsColors(s.attacks));
    const standPool = colorMatchedStands.length >= Math.min(3, standUsers.length)
      ? colorMatchedStands
      : eligibleStands;
    const standTarget = Math.min(standUsers.length + 1, 6, standPool.length);

    // Guarantee at least 1 Stand compatible with the lowest-DG user (so T1 DG<=3 users can equip!)
    const lowDgStands = standPool.filter((s) => s.requiredDg <= minUserDg);
    if (lowDgStands.length > 0) {
      const firstStand = pickOne(lowDgStands, rng);
      pickedStands.push(firstStand);
      deckIds.push(firstStand.id);
      deckSet.add(firstStand.id);
    }

    for (const s of rng.shuffle(standPool)) {
      if (pickedStands.length >= standTarget) break;
      if (deckSet.has(s.id)) continue;
      pickedStands.push(s);
      deckIds.push(s.id);
      deckSet.add(s.id);
    }
  }

  // Optionally add 1 matching Evolution + its required catalysts (so Evolutions actually see play!)
  const matchingEvos = allEvos.filter((evo) => deckSet.has(evo.baseCardId));
  const itemCounts = new Map<string, number>();
  const addItemIfRoom = (itemId: string) => {
    const count = itemCounts.get(itemId) ?? 0;
    if (count >= 3 || deckIds.length >= 26) return;
    if (!getCardById(itemId)) return;
    deckIds.push(itemId);
    itemCounts.set(itemId, count + 1);
  };

  if (matchingEvos.length > 0 && rng.nextFloat() < 0.75) {
    const evo = pickOne(matchingEvos, rng);
    deckIds.push(evo.id);
    deckSet.add(evo.id);
    for (const req of evo.requirements) {
      if (req.kind === 'EQUIPPED_ITEM_TAG' || req.kind === 'CONSUME_HAND_ITEM_TAG') {
        const catalyst = allItems.find((it) => it.catalystTag === req.catalystTag);
        if (catalyst) addItemIfRoom(catalyst.id);
      } else if (req.kind === 'BENCH_STAND_PRESENT' && !deckSet.has(req.standId)) {
        if (getCardById(req.standId)) {
          deckIds.push(req.standId);
          deckSet.add(req.standId);
        }
      }
    }
  }

  // Optionally add 1 random Location card from the catalog
  if (allLocations.length > 0 && rng.nextFloat() < 0.55) {
    const loc = pickOne(allLocations, rng);
    deckIds.push(loc.id);
    deckSet.add(loc.id);
  }

  // Add 7..9 random tactical Items from the entire ITEM_CARDS pool (max 3 copies each)
  const itemTarget = 7 + Math.floor(rng.nextFloat() * 3);
  const shuffledItems = rng.shuffle(allItems);
  let addedItems = Array.from(itemCounts.values()).reduce((a, b) => a + b, 0);
  let guard = 0;
  while (addedItems < itemTarget && deckIds.length < 27 && guard < 40) {
    guard++;
    const item = shuffledItems[guard % shuffledItems.length] ?? pickOne(allItems, rng);
    const prev = itemCounts.get(item.id) ?? 0;
    if (prev >= 2) continue; // Keep variety high (max 2 copies in random decks)
    deckIds.push(item.id);
    itemCounts.set(item.id, prev + 1);
    addedItems++;
  }

  // Add 2..3 Stand Energies if the deck contains Stands
  if (pickedStands.length >= 2 && deckIds.length < 30) {
    const standEnergyCount = pickedStands.length >= 4 ? 3 : 2;
    for (let i = 0; i < standEnergyCount; i++) {
      deckIds.push('energy-stand');
    }
  }

  // Compute exact energy color weights across ALL Characters, Stands, and Evolutions in the deck
  // (never leaving any attack unpayable!)
  const colorWeights = new Map<string, number>();
  const colorMaxSingle = new Map<string, number>();
  for (const id of deckIds) {
    const card = getCardById(id);
    if (card && (card.type === 'CHARACTER' || card.type === 'STAND' || card.type === 'EVOLUTION')) {
      for (const atk of card.attacks) {
        const perAtk = new Map<string, number>();
        for (const e of atk.energyCost) {
          if (e === 'COLORLESS' || e === 'STAND') continue;
          const eid = `energy-${e.toLowerCase()}`;
          colorWeights.set(eid, (colorWeights.get(eid) ?? 0) + 1);
          perAtk.set(eid, (perAtk.get(eid) ?? 0) + 1);
        }
        for (const [eid, n] of perAtk.entries()) {
          colorMaxSingle.set(eid, Math.max(colorMaxSingle.get(eid) ?? 0, n));
        }
      }
    }
  }

  // Guarantee minimum copies for every required color first
  for (const [eid, maxNeeded] of colorMaxSingle.entries()) {
    const minCopies = Math.min(maxNeeded + 2, 46 - deckIds.length);
    for (let i = 0; i < minCopies && deckIds.length < 46; i++) {
      deckIds.push(eid);
    }
  }

  // Fill remaining slots up to 46 proportionally to required color weights
  const weightedColors = Array.from(colorWeights.entries()).sort((a, b) => b[1] - a[1]);
  const fillPalette =
    weightedColors.length > 0
      ? weightedColors.flatMap(([eid, w]) => Array.from({ length: Math.max(1, Math.min(w, 6)) }, () => eid))
      : [`energy-${primaryCol.toLowerCase()}`, `energy-${secondaryCol.toLowerCase()}`];

  let idx = 0;
  while (deckIds.length < 46) {
    deckIds.push(fillPalette[idx % fillPalette.length]!);
    idx++;
  }

  // Build an expressive dynamic deck name from the deck's headline cards
  const star1 = pickedStands[0]?.name ?? pickedChars[0]?.name ?? 'Bizarre';
  const star2 =
    pickedChars.find((c) => c.name !== star1)?.name ??
    pickedStands[1]?.name ??
    'All-Stars';
  const featuredCardId = pickedStands[0]?.id ?? pickedChars[0]?.id ?? deckIds[0]!;

  return {
    name: `${star1} & ${star2}`,
    cardIds: deckIds.slice(0, 46),
    featuredCardId,
  };
}
