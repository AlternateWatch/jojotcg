import { describe, expect, it } from 'vitest';
import {
  CAMPAIGN_FINAL_BOSS_ERROR_RATE,
  CAMPAIGN_FIRST_BOSS_ERROR_RATE,
  CAMPAIGN_PARTS,
  getCampaignBossErrorRate,
  getCampaignStageById,
  isCampaignStageUnlocked,
} from '../../data/campaignData';
import { ALL_CARDS, getCardById, PRESET_DECKS } from '../../data/cardRegistry';
import { normalizeProgression } from '../../services/authService';
import {
  ALL_MILESTONES,
  CARD_SET_MILESTONES,
  PACK_COMPLETION_MILESTONES,
} from '../../data/milestonesData';
import {
  BOOSTER_PACKS,
  CARD_RARITY_MAP,
  getCardRarity,
  getPacksContainingCard,
  INITIAL_TEST_COINS,
  STARTER_DECK,
} from '../../data/progressionData';
import { createSeededRng } from '../../engine/rng';
import { autoCompleteDeck } from '../../services/deckAutoComplete';
import { validateDeck } from '../../services/deckValidator';
import {
  buildAutoCraftSelection,
  claimAllReadyMilestones,
  claimCampaignStageReward,
  claimMilestoneReward,
  COLLECTIBLE_CARDS,
  computeBattleReward,
  computeEffectivePackRates,
  craftRandomCard,
  createInitialProgression,
  getClaimableMilestonesCount,
  getMilestoneProgress,
  getMissingCardsForDeck,
  getOwnedCount,
  getRarityInventoryStats,
  openBoosterPack,
} from '../../services/progressionService';

describe('Progression, Starter Deck & Booster Pack Shop', () => {
  it('assigns an explicit rarity and at least one booster pack to every collectible card', () => {
    for (const card of COLLECTIBLE_CARDS) {
      expect(CARD_RARITY_MAP[card.id], `Missing rarity for ${card.id}`).toBeDefined();
      const packs = getPacksContainingCard(card.id);
      expect(packs.length, `Card ${card.id} (${card.name}) is not obtainable in any pack`).toBeGreaterThan(0);
    }
    expect(COLLECTIBLE_CARDS.length + 8).toBe(ALL_CARDS.length);
  });

  it('every booster pack references valid cards and preserves exact 0.5% UR drop rate', () => {
    expect(BOOSTER_PACKS.filter((p) => p.series === 'PART')).toHaveLength(5);
    expect(BOOSTER_PACKS.filter((p) => p.series === 'CORRELATION')).toHaveLength(6);

    const itemsPack = BOOSTER_PACKS.find((p) => p.id === 'pack-corr-tactics')!;
    expect(itemsPack.poolCardIds.every((id) => getCardById(id)?.type === 'ITEM')).toBe(true);
    const locationsPack = BOOSTER_PACKS.find((p) => p.id === 'pack-corr-locations')!;
    expect(locationsPack.poolCardIds.every((id) => getCardById(id)?.type === 'LOCATION')).toBe(true);

    for (const pack of BOOSTER_PACKS) {
      expect(pack.price).toBeGreaterThan(0);
      expect(getCardById(pack.coverCardId), `Invalid coverCardId in ${pack.id}`).toBeDefined();
      for (const cid of pack.poolCardIds) {
        expect(getCardById(cid), `Invalid poolCardId ${cid} in ${pack.id}`).toBeDefined();
      }
      for (const cid of pack.chaseCardIds) {
        expect(pack.poolCardIds, `Chase card ${cid} missing from pool in ${pack.id}`).toContain(cid);
        expect(CARD_RARITY_MAP[cid]).toBe('BIZARRE_RARE');
      }

      const normalRates = computeEffectivePackRates(pack, false);
      const featuredRates = computeEffectivePackRates(pack, true);
      const sumNormal = Object.values(normalRates).reduce((a, b) => a + b, 0);
      const sumFeatured = Object.values(featuredRates).reduce((a, b) => a + b, 0);
      expect(sumNormal).toBeCloseTo(1, 6);
      expect(sumFeatured).toBeCloseTo(1, 6);

      if (pack.chaseCardIds.length > 0) {
        expect(normalRates.BIZARRE_RARE).toBeCloseTo(0.005, 6);
        expect(featuredRates.BIZARRE_RARE).toBeCloseTo(0.005, 6);
      }
    }
  });

  it('grants every new player the 46-card Starter Deck (legal, 0 warnings) + high test coins, while locking elite cards', () => {
    const val = validateDeck(STARTER_DECK.cardIds);
    expect(val.valid, val.errors.map((e) => e.message).join('; ')).toBe(true);
    expect(val.warnings, val.warnings.map((w) => w.message).join('; ')).toHaveLength(0);

    const prog = createInitialProgression();
    expect(prog.coins).toBe(INITIAL_TEST_COINS);
    expect(getMissingCardsForDeck(prog, STARTER_DECK.cardIds)).toHaveLength(0);
    // Promotional holographic Sticky Fingers is granted in inventory (unequipped by default)
    expect(prog.foilCards?.['stand-sticky-fingers']).toBeGreaterThanOrEqual(1);
    expect(prog.ownedCards['stand-sticky-fingers']).toBeGreaterThanOrEqual(1);
    expect(prog.equippedFoilCardIds).toEqual([]);

    // Auth hydration/login normalization must preserve pulled foilCards and equippedFoilCardIds
    const hydrated = normalizeProgression({
      ...prog,
      ownedCards: { ...prog.ownedCards, 'stand-the-world': 1 },
      foilCards: { 'stand-sticky-fingers': 1, 'stand-the-world': 1 },
      equippedFoilCardIds: ['stand-the-world'],
    });
    expect(hydrated.foilCards?.['stand-the-world']).toBe(1);
    expect(hydrated.equippedFoilCardIds).toEqual(['stand-the-world']);

    // Elite preset decks require unlocking cards from packs
    const stardust = PRESET_DECKS.find((d) => d.id === 'preset-stardust-crusaders')!;
    expect(getMissingCardsForDeck(prog, stardust.cardIds).length).toBeGreaterThan(0);
    expect(getOwnedCount(prog, 'char-dio')).toBe(0);
    expect(getOwnedCount(prog, 'energy-psychic')).toBe(Number.POSITIVE_INFINITY);
  });

  it('opens packs, unlocks cards, stores duplicate copies in collection without coin refunds, and matches ~0.5% UR rate', () => {
    const part3 = BOOSTER_PACKS.find((p) => p.id === 'pack-part-3')!;
    let prog = { ...createInitialProgression(), coins: 1_000 };
    const rng = createSeededRng(20261120);

    const firstOpen = openBoosterPack(part3, prog, rng);
    expect(firstOpen.pulls).toHaveLength(5);
    expect(firstOpen.nextProgression.packsOpened).toBe(1);
    expect(firstOpen.totalRefundCoins).toBe(0);
    expect(firstOpen.nextProgression.coins).toBe(prog.coins - part3.price);

    // Statistical check across 1,000 packs (5,000 cards): UR rate should be around 0.5% (10..50 hits)
    prog = { ...createInitialProgression(), coins: 10_000_000 };
    let urHits = 0;
    let totalCards = 0;
    let duplicatesStored = 0;
    for (let i = 0; i < 1000; i++) {
      const res = openBoosterPack(part3, prog, rng);
      expect(res.totalRefundCoins).toBe(0);
      prog = res.nextProgression;
      for (const pull of res.pulls) {
        totalCards++;
        if (pull.rarity === 'BIZARRE_RARE') urHits++;
        if (pull.isDuplicate) {
          duplicatesStored++;
          expect(pull.refundCoins).toBe(0);
          expect(pull.newOwnedCount).toBeGreaterThan(1);
        }
      }
    }
    const empiricalUrRate = urHits / totalCards;
    expect(empiricalUrRate).toBeGreaterThan(0.0015);
    expect(empiricalUrRate).toBeLessThan(0.012);
    expect(duplicatesStored).toBeGreaterThan(0);
  });

  it('crafts random cards using ONLY duplicate copies across all 3 recipes (5 Common -> 1 Rare, 10 Rare -> 1 Super Rare, 15 Super Rare -> 1 Bizarre Rare)', () => {
    const rng = createSeededRng(998877);
    let prog = createInitialProgression();

    // Base starter deck only has 4 duplicate common copies (4 items with 2 copies each), so crafting must fail until 5 duplicates exist!
    const failNotEnoughDups = craftRandomCard(prog, 'COMMON_TO_RARE', undefined, rng);
    expect(failNotEnoughDups.ok).toBe(false);

    // Attempting to sacrifice the only copy of a card is also rejected
    const failSingleCopy = craftRandomCard(
      prog,
      'COMMON_TO_RARE',
      {
        'char-jonathan-joestar': 1,
        'item-atraccion-usuarios-stand': 1,
        'char-will-a-zeppeli': 1,
        'item-comida-de-tonio': 1,
        'item-suministros-speedwagon': 1,
      },
      rng,
    );
    expect(failSingleCopy.ok).toBe(false);

    // 1. Add 1 extra duplicate Common so we have 5 duplicate Commons -> craft 1 Rare
    prog = {
      ...prog,
      ownedCards: {
        ...prog.ownedCards,
        'char-jonathan-joestar': 2,
      },
    };
    const commonBefore = getRarityInventoryStats(prog, 'COMMON').totalCopies;
    const rareBefore = getRarityInventoryStats(prog, 'RARE').totalCopies;
    expect(getRarityInventoryStats(prog, 'COMMON').surplusCopiesBeyondOne).toBe(5);

    const craft1 = craftRandomCard(prog, 'COMMON_TO_RARE', undefined, rng);
    expect(craft1.ok, craft1.error).toBe(true);
    expect(craft1.rewardRarity).toBe('RARE');
    expect(getCardRarity(craft1.rewardCardId!)).toBe('RARE');
    prog = craft1.nextProgression;
    expect(getRarityInventoryStats(prog, 'COMMON').totalCopies).toBe(commonBefore - 5);
    expect(getRarityInventoryStats(prog, 'RARE').totalCopies).toBe(rareBefore + 1);
    // Base copy of Jonathan is preserved!
    expect(prog.ownedCards['char-jonathan-joestar']).toBe(1);

    // 2. 10 duplicate Rares -> 1 Super Rare
    prog = {
      ...prog,
      ownedCards: {
        ...prog.ownedCards,
        'char-caesar-zeppeli': 7, // 6 duplicates
        'char-muhammad-avdol': 5, // 4 duplicates
      },
    };
    const rBefore = getRarityInventoryStats(prog, 'RARE').totalCopies;
    const srBefore = getRarityInventoryStats(prog, 'SUPER_RARE').totalCopies;
    const craft2 = craftRandomCard(prog, 'RARE_TO_SUPER_RARE', undefined, rng);
    expect(craft2.ok, craft2.error).toBe(true);
    expect(craft2.rewardRarity).toBe('SUPER_RARE');
    expect(getCardRarity(craft2.rewardCardId!)).toBe('SUPER_RARE');
    prog = craft2.nextProgression;
    expect(getRarityInventoryStats(prog, 'RARE').totalCopies).toBe(rBefore - 10);
    expect(getRarityInventoryStats(prog, 'SUPER_RARE').totalCopies).toBe(srBefore + 1);
    expect(prog.ownedCards['char-caesar-zeppeli']).toBeGreaterThanOrEqual(1);
    expect(prog.ownedCards['char-muhammad-avdol']).toBeGreaterThanOrEqual(1);

    // 3. 15 duplicate Super Rares -> 1 Bizarre Rare (UR)
    prog = {
      ...prog,
      ownedCards: {
        ...prog.ownedCards,
        'char-wamuu': 9, // 8 duplicates
        'char-esidisi': 9, // 8 duplicates
      },
    };
    const srBefore3 = getRarityInventoryStats(prog, 'SUPER_RARE').totalCopies;
    const urBefore3 = getRarityInventoryStats(prog, 'BIZARRE_RARE').totalCopies;
    const craft3 = craftRandomCard(prog, 'SUPER_RARE_TO_BIZARRE_RARE', undefined, rng);
    expect(craft3.ok, craft3.error).toBe(true);
    expect(craft3.rewardRarity).toBe('BIZARRE_RARE');
    expect(getCardRarity(craft3.rewardCardId!)).toBe('BIZARRE_RARE');
    prog = craft3.nextProgression;
    expect(getRarityInventoryStats(prog, 'SUPER_RARE').totalCopies).toBe(srBefore3 - 15);
    expect(getRarityInventoryStats(prog, 'BIZARRE_RARE').totalCopies).toBe(urBefore3 + 1);
    expect(prog.ownedCards['char-wamuu']).toBeGreaterThanOrEqual(1);
    expect(prog.ownedCards['char-esidisi']).toBeGreaterThanOrEqual(1);

    // 4. 5 duplicate Bizarre Rares (UR) -> 1 chosen Bizarre Rare (UR)
    const urCards = ALL_CARDS.filter(
      (c) => c.type !== 'ENERGY' && getCardRarity(c.id) === 'BIZARRE_RARE',
    );
    expect(urCards.length).toBeGreaterThanOrEqual(2);
    const sacrificeUr = urCards[0]!;
    const desiredUr = urCards.find((c) => c.id !== sacrificeUr.id && !(prog.ownedCards[c.id] > 0)) ?? urCards[1]!;

    prog = {
      ...prog,
      ownedCards: {
        ...prog.ownedCards,
        [sacrificeUr.id]: 6, // 5 duplicates + 1 base copy
        [desiredUr.id]: 0,
      },
    };
    delete prog.ownedCards[desiredUr.id];

    // Fails without choosing a target UR
    const failNoTarget = craftRandomCard(prog, 'BIZARRE_RARE_TO_CHOSEN_UR', undefined, rng);
    expect(failNoTarget.ok).toBe(false);

    // Fails if target card is not UR
    const failWrongTarget = craftRandomCard(
      prog,
      'BIZARRE_RARE_TO_CHOSEN_UR',
      undefined,
      rng,
      'char-jonathan-joestar',
    );
    expect(failWrongTarget.ok).toBe(false);

    // Succeeds when sacrificing 5 duplicate URs for a valid chosen UR
    const urBefore4 = getRarityInventoryStats(prog, 'BIZARRE_RARE').totalCopies;
    const craft4 = craftRandomCard(
      prog,
      'BIZARRE_RARE_TO_CHOSEN_UR',
      undefined,
      rng,
      desiredUr.id,
    );
    expect(craft4.ok, craft4.error).toBe(true);
    expect(craft4.rewardCardId).toBe(desiredUr.id);
    expect(craft4.rewardRarity).toBe('BIZARRE_RARE');
    expect(craft4.isNew).toBe(true);
    expect(craft4.newOwnedCount).toBe(1);
    prog = craft4.nextProgression;
    expect(getRarityInventoryStats(prog, 'BIZARRE_RARE').totalCopies).toBe(urBefore4 - 4);
    expect(prog.ownedCards[sacrificeUr.id]).toBe(1);
    expect(prog.ownedCards[desiredUr.id]).toBe(1);
  });

  it('computes battle rewards scaled by difficulty and outcome', () => {
    const easy = computeBattleReward('VS_AI', 'EASY', true);
    const normal = computeBattleReward('VS_AI', 'NORMAL', true);
    const hard = computeBattleReward('VS_AI', 'HARD', true);
    const loss = computeBattleReward('VS_AI', 'NORMAL', false);
    const onlineWin = computeBattleReward('ONLINE', 'NORMAL', true);
    const onlineLoss = computeBattleReward('ONLINE', 'NORMAL', false);

    expect(loss.coins).toBe(75);
    expect(onlineWin.coins).toBe(300);
    expect(onlineLoss.coins).toBe(150);
    expect(easy.coins).toBeGreaterThan(loss.coins);
    expect(normal.coins).toBeGreaterThan(easy.coins);
    expect(hard.coins).toBeGreaterThan(normal.coins);
  });

  it('autoCompleteDeck fills a partial deck (e.g. Okuyasu or empty) up to 46 legal owned cards with 0 missing cards', () => {
    const baseProg = createInitialProgression();
    const progWithOkuyasu = {
      ...baseProg,
      ownedCards: {
        ...baseProg.ownedCards,
        'char-okuyasu-nijimura': 1,
        'stand-the-hand': 1,
      },
    };

    const resOkuyasu = autoCompleteDeck(['char-okuyasu-nijimura'], progWithOkuyasu);
    expect(resOkuyasu.cardIds).toHaveLength(46);
    expect(resOkuyasu.cardIds).toContain('char-okuyasu-nijimura');
    expect(resOkuyasu.cardIds).toContain('stand-the-hand');
    expect(getMissingCardsForDeck(progWithOkuyasu, resOkuyasu.cardIds)).toHaveLength(0);
    const valOkuyasu = validateDeck(resOkuyasu.cardIds);
    expect(valOkuyasu.valid, valOkuyasu.errors.map((e) => e.message).join('; ')).toBe(true);
    expect(valOkuyasu.warnings, valOkuyasu.warnings.map((w) => w.message).join('; ')).toHaveLength(0);

    // Full-collection ratio check: Stand deck (7-9 Chars, 6-8 Stands+Evos, 9-12 Items, 18-22 Energies)
    const ratioFullOwned: Record<string, number> = {};
    for (const c of ALL_CARDS) {
      if (c.type === 'ENERGY') continue;
      ratioFullOwned[c.id] = c.type === 'ITEM' ? 3 : 1;
    }
    const ratioFullProg = { ...baseProg, ownedCards: ratioFullOwned };

    const countType = (ids: string[], type: string) =>
      ids.filter((id) => getCardById(id)?.type === type).length;

    const standDeckRes = autoCompleteDeck(['char-jotaro-kujo'], ratioFullProg);
    const standVal = validateDeck(standDeckRes.cardIds);
    expect(standVal.valid, standVal.errors.map((e) => e.message).join('; ')).toBe(true);
    expect(countType(standDeckRes.cardIds, 'CHARACTER')).toBeGreaterThanOrEqual(7);
    expect(countType(standDeckRes.cardIds, 'CHARACTER')).toBeLessThanOrEqual(9);
    expect(
      countType(standDeckRes.cardIds, 'STAND') + countType(standDeckRes.cardIds, 'EVOLUTION'),
    ).toBeGreaterThanOrEqual(6);
    expect(
      countType(standDeckRes.cardIds, 'STAND') + countType(standDeckRes.cardIds, 'EVOLUTION'),
    ).toBeLessThanOrEqual(8);
    expect(countType(standDeckRes.cardIds, 'ITEM')).toBeGreaterThanOrEqual(9);
    expect(countType(standDeckRes.cardIds, 'ITEM')).toBeLessThanOrEqual(12);
    expect(countType(standDeckRes.cardIds, 'ENERGY')).toBeGreaterThanOrEqual(18);
    expect(countType(standDeckRes.cardIds, 'ENERGY')).toBeLessThanOrEqual(22);

    // Full-collection ratio check: Non-Stand Hamon deck (9-11 Chars+Evos, 0 Stands, 13-16 Items, 19-22 Energies)
    const hamonDeckRes = autoCompleteDeck(['char-jonathan-joestar'], ratioFullProg);
    const hamonVal = validateDeck(hamonDeckRes.cardIds);
    expect(hamonVal.valid, hamonVal.errors.map((e) => e.message).join('; ')).toBe(true);
    expect(
      countType(hamonDeckRes.cardIds, 'CHARACTER') + countType(hamonDeckRes.cardIds, 'EVOLUTION'),
    ).toBeGreaterThanOrEqual(9);
    expect(
      countType(hamonDeckRes.cardIds, 'CHARACTER') + countType(hamonDeckRes.cardIds, 'EVOLUTION'),
    ).toBeLessThanOrEqual(11);
    expect(countType(hamonDeckRes.cardIds, 'STAND')).toBe(0);
    expect(countType(hamonDeckRes.cardIds, 'ITEM')).toBeGreaterThanOrEqual(13);
    expect(countType(hamonDeckRes.cardIds, 'ITEM')).toBeLessThanOrEqual(16);
    expect(countType(hamonDeckRes.cardIds, 'ENERGY')).toBeGreaterThanOrEqual(19);
    expect(countType(hamonDeckRes.cardIds, 'ENERGY')).toBeLessThanOrEqual(22);

    // Also works from a completely empty deck
    const resEmpty = autoCompleteDeck([], baseProg);
    expect(resEmpty.cardIds).toHaveLength(46);
    expect(getMissingCardsForDeck(baseProg, resEmpty.cardIds)).toHaveLength(0);
    expect(validateDeck(resEmpty.cardIds).valid).toBe(true);

    // Seeding Killer Queen builds a Stand-focused deck (NO Hamon flood, includes Kira + Stand Users + Fire/Stand Energies!)
    const fullOwned: Record<string, number> = {};
    for (const c of ALL_CARDS) {
      if (c.type !== 'ENERGY') fullOwned[c.id] = 3;
    }
    const richProg = { ...baseProg, ownedCards: fullOwned };
    const resKq = autoCompleteDeck(['stand-killer-queen'], richProg);
    expect(resKq.cardIds).toHaveLength(46);
    const valKq = validateDeck(resKq.cardIds);
    expect(valKq.valid, valKq.errors.map((e) => e.message).join('; ')).toBe(true);
    expect(resKq.cardIds).toContain('char-yoshikage-kira');
    const kqChars = resKq.cardIds
      .map(getCardById)
      .filter((c): c is NonNullable<typeof c> & { type: 'CHARACTER' } => c?.type === 'CHARACTER');
    expect(kqChars.every((ch) => ch.categories.includes('STAND_USER'))).toBe(true);
    expect(kqChars.some((ch) => ch.categories.includes('HAMON_USER'))).toBe(false);
    expect(resKq.cardIds).not.toContain('item-clackers');
    expect(resKq.cardIds).toContain('energy-fire');
    expect(resKq.cardIds.filter((id) => id === 'energy-stand').length).toBeLessThanOrEqual(4);
    const kqEnergyCount = resKq.cardIds.filter((id) => getCardById(id)?.type === 'ENERGY').length;
    expect(kqEnergyCount).toBeGreaterThanOrEqual(18);
    expect(kqEnergyCount).toBeLessThanOrEqual(22);
  });

  it('validates Part 1–4 Campaigns (multiples of 5 with bosses every 5; 15 in P1, 20 in P2, 30 in P3, 10 in P4; legal decks & strict one-time pickup)', () => {
    const expectedLengthByPart: Record<1 | 2 | 3 | 4, number> = {
      1: 15,
      2: 20,
      3: 30,
      4: 10,
    };
    for (const partNum of [1, 2, 3, 4] as const) {
      const partDef = CAMPAIGN_PARTS.find((p) => p.part === partNum)!;
      expect(partDef.available).toBe(true);
      const expectedLength = expectedLengthByPart[partNum];
      expect(partDef.stages.length % 5).toBe(0);
      expect(partDef.stages).toHaveLength(expectedLength);

      for (const stage of partDef.stages) {
        const val = validateDeck(stage.opponentDeckIds);
        expect(
          val.valid,
          `Stage ${stage.id} deck invalid: ${val.errors.map((e) => e.message).join(', ')}`,
        ).toBe(true);
        const storyVal = validateDeck(stage.storyDeckIds);
        expect(
          storyVal.valid,
          `Stage ${stage.id} story deck invalid: ${storyVal.errors.map((e) => e.message).join(', ')}`,
        ).toBe(true);
        for (const cid of [...stage.opponentDeckIds, ...stage.storyDeckIds]) {
          const c = getCardById(cid)!;
          expect(c).toBeDefined();
          if (c.type === 'CHARACTER' || c.type === 'STAND') expect(c.part).toBe(partNum);
        }
        // Featured card must exist inside opponent deck so guaranteed opening hand works
        expect(stage.opponentDeckIds).toContain(stage.featuredCardId);

        // Minibosses every 5 stages, final boss on the last stage with 2 packs
        const isEvery5 = stage.stageNumber % 5 === 0;
        const isFinal = stage.stageNumber === expectedLength;
        expect(stage.isBoss).toBe(isEvery5);
        if (isEvery5) {
          expect(stage.difficulty).toBe('HARD');
          expect(stage.rewardPackId).toBe(`pack-part-${partNum}`);
          expect(stage.rewardPackCount).toBe(isFinal ? 2 : 1);
        }
      }
    }

    const s1 = getCampaignStageById('p1-s1')!;
    const s2 = getCampaignStageById('p1-s2')!;
    const s5 = getCampaignStageById('p1-s5')!;
    const s15 = getCampaignStageById('p1-s15')!;
    const p2s20 = getCampaignStageById('p2-s20')!;
    const p3s30 = getCampaignStageById('p3-s30')!;
    const p4s10 = getCampaignStageById('p4-s10')!;

    // Sequential unlock
    let prog = createInitialProgression();
    expect(isCampaignStageUnlocked(s1, prog.completedCampaignStages)).toBe(true);
    expect(isCampaignStageUnlocked(s2, prog.completedCampaignStages)).toBe(false);

    // First clear of Stage 1 awards coins & unlocks Stage 2
    const r1 = claimCampaignStageReward(s1, prog, createSeededRng(101));
    expect(r1.firstClear).toBe(true);
    expect(r1.coinsAwarded).toBe(s1.rewardCoins);
    expect(r1.packOutcomes).toBeNull();
    prog = r1.nextProgression;
    expect(isCampaignStageUnlocked(s2, prog.completedCampaignStages)).toBe(true);

    // Second clear of Stage 1 is strictly one-time pickup (0 coins!)
    const r1Again = claimCampaignStageReward(s1, prog, createSeededRng(102));
    expect(r1Again.firstClear).toBe(false);
    expect(r1Again.coinsAwarded).toBe(0);
    expect(r1Again.packOutcomes).toBeNull();
    expect(r1Again.nextProgression.coins).toBe(prog.coins);

    // First clear of Stage 5 grants coins + 1 free Part 1 pack (does not deduct coins!)
    const coinsBefore5 = prog.coins;
    const r5 = claimCampaignStageReward(s5, prog, createSeededRng(105));
    expect(r5.firstClear).toBe(true);
    expect(r5.packOutcomes).toHaveLength(1);
    expect(r5.nextProgression.coins).toBe(coinsBefore5 + s5.rewardCoins);
    prog = r5.nextProgression;

    // First clear of Part 1 Final Stage (Stage 15) grants coins + 2 free Part 1 packs
    const coinsBefore15 = prog.coins;
    const r15 = claimCampaignStageReward(s15, prog, createSeededRng(115));
    expect(r15.firstClear).toBe(true);
    expect(r15.packOutcomes).toHaveLength(2);
    expect(r15.nextProgression.coins).toBe(coinsBefore15 + s15.rewardCoins);

    // Repeating Stage 15 yields NO extra packs or coins
    const r15Again = claimCampaignStageReward(s15, r15.nextProgression, createSeededRng(116));
    expect(r15Again.firstClear).toBe(false);
    expect(r15Again.coinsAwarded).toBe(0);
    expect(r15Again.packOutcomes).toBeNull();

    // Part 2 Stage 20 grants 2 Part 2 packs once
    const rP2S20 = claimCampaignStageReward(p2s20, r15Again.nextProgression, createSeededRng(220));
    expect(rP2S20.firstClear).toBe(true);
    expect(rP2S20.pack?.id).toBe('pack-part-2');
    expect(rP2S20.packOutcomes).toHaveLength(2);

    // Part 3 Stage 30 grants 2 Part 3 packs once
    const rP3S30 = claimCampaignStageReward(p3s30, rP2S20.nextProgression, createSeededRng(330));
    expect(rP3S30.firstClear).toBe(true);
    expect(rP3S30.pack?.id).toBe('pack-part-3');
    expect(rP3S30.packOutcomes).toHaveLength(2);

    // Part 4 Stage 10 grants 2 Part 4 packs once
    const rP4S10 = claimCampaignStageReward(p4s10, rP3S30.nextProgression, createSeededRng(410));
    expect(rP4S10.firstClear).toBe(true);
    expect(rP4S10.pack?.id).toBe('pack-part-4');
    expect(rP4S10.packOutcomes).toHaveLength(2);

    // Progressive campaign boss error rate scales from 42% (first boss) down to 18% (final boss)
    expect(getCampaignBossErrorRate(s1)).toBeUndefined();
    for (const part of CAMPAIGN_PARTS) {
      const bosses = part.stages.filter((st) => st.isBoss);
      expect(bosses.length).toBeGreaterThanOrEqual(2);
      const rates = bosses.map((b) => getCampaignBossErrorRate(b)!);
      expect(rates[0]).toBe(CAMPAIGN_FIRST_BOSS_ERROR_RATE);
      expect(rates[rates.length - 1]).toBe(CAMPAIGN_FINAL_BOSS_ERROR_RATE);
      for (let i = 1; i < rates.length; i++) {
        expect(rates[i]).toBeLessThan(rates[i - 1]!);
      }
    }
  });

  it('validates all milestones (pack completions + card sets) and grants strictly one-time extra coin rewards', () => {
    // 1. Every booster pack has a pack-completion milestone, and every requiredCardId is a valid collectible card
    expect(PACK_COMPLETION_MILESTONES).toHaveLength(BOOSTER_PACKS.length);
    expect(CARD_SET_MILESTONES.length).toBeGreaterThanOrEqual(10);

    const seenIds = new Set<string>();
    for (const m of ALL_MILESTONES) {
      expect(seenIds.has(m.id), `Duplicate milestone id ${m.id}`).toBe(false);
      seenIds.add(m.id);
      expect(m.rewardCoins).toBeGreaterThan(0);
      expect(m.requiredCardIds.length).toBeGreaterThan(0);
      for (const cid of m.requiredCardIds) {
        const card = getCardById(cid);
        expect(card, `Invalid card ${cid} in milestone ${m.id}`).toBeDefined();
        expect(card?.type).not.toBe('ENERGY');
      }
    }

    // 2. Starter progression has 0 claimable milestones initially
    let prog = createInitialProgression();
    expect(getClaimableMilestonesCount(prog)).toBe(0);

    const stardustMilestone = ALL_MILESTONES.find((m) => m.id === 'milestone-set-stardust-crusaders')!;
    const part1PackMilestone = ALL_MILESTONES.find((m) => m.id === 'milestone-pack-part-1')!;
    expect(stardustMilestone).toBeDefined();
    expect(part1PackMilestone).toBeDefined();

    // Cannot claim incomplete milestone
    const failIncomplete = claimMilestoneReward(stardustMilestone.id, prog);
    expect(failIncomplete.ok).toBe(false);
    expect(failIncomplete.coinsAwarded).toBe(0);

    // 3. Unlock all 6 Stardust Crusaders -> milestone becomes claimable!
    for (const cid of stardustMilestone.requiredCardIds) {
      prog = {
        ...prog,
        ownedCards: { ...prog.ownedCards, [cid]: Math.max(1, prog.ownedCards[cid] ?? 0) },
      };
    }
    const scStatus = getMilestoneProgress(prog, stardustMilestone);
    expect(scStatus.isCompleted).toBe(true);
    expect(scStatus.canClaim).toBe(true);
    expect(getClaimableMilestonesCount(prog)).toBe(1);

    // Claim Stardust Crusaders reward
    const coinsBefore = prog.coins;
    const claimRes = claimMilestoneReward(stardustMilestone.id, prog);
    expect(claimRes.ok).toBe(true);
    expect(claimRes.coinsAwarded).toBe(stardustMilestone.rewardCoins);
    expect(claimRes.nextProgression.coins).toBe(coinsBefore + stardustMilestone.rewardCoins);
    expect(claimRes.nextProgression.claimedMilestones).toContain(stardustMilestone.id);
    prog = claimRes.nextProgression;

    // Cannot claim the same milestone twice (one-time pickup)
    const doubleClaim = claimMilestoneReward(stardustMilestone.id, prog);
    expect(doubleClaim.ok).toBe(false);
    expect(doubleClaim.coinsAwarded).toBe(0);
    expect(doubleClaim.nextProgression.coins).toBe(prog.coins);

    // 4. Complete Part 1 pack (unlocks both Sangre Fantasma & Sobre Completo Parte 1!) -> claimAllReadyMilestones claims both!
    for (const cid of part1PackMilestone.requiredCardIds) {
      prog = {
        ...prog,
        ownedCards: { ...prog.ownedCards, [cid]: Math.max(1, prog.ownedCards[cid] ?? 0) },
      };
    }
    const readyCount = getClaimableMilestonesCount(prog);
    expect(readyCount).toBeGreaterThanOrEqual(2); // milestone-pack-part-1 + milestone-set-phantom-blood-heroes (+ locations if all Part 1)

    const coinsBeforeAll = prog.coins;
    const claimAllRes = claimAllReadyMilestones(prog);
    expect(claimAllRes.claimedIds).toHaveLength(readyCount);
    expect(claimAllRes.claimedIds).toContain('milestone-pack-part-1');
    expect(claimAllRes.claimedIds).toContain('milestone-set-phantom-blood-heroes');
    expect(claimAllRes.nextProgression.coins).toBe(coinsBeforeAll + claimAllRes.totalCoinsAwarded);
    expect(getClaimableMilestonesCount(claimAllRes.nextProgression)).toBe(0);
  });

  it('preserves roguelike, ascension, draft, and competitive fields across authService.normalizeProgression', () => {
    const raw = {
      ...createInitialProgression(),
      completedRoguelikeStarters: ['starter-joestar-hamon', 'starter-joestar-hamon'],
      maxRoguelikeAscensionCleared: 4,
      draftChampionWins: 2,
      claimedRoguelikeAchievements: ['ach-asc-1', 'ach-draft-1'],
      claimedCompetitiveWeeks: ['2026-W47:AI', '2026-W47:PVP'],
    };
    const normalized = normalizeProgression(raw);
    expect(normalized.completedRoguelikeStarters).toEqual(['starter-joestar-hamon']);
    expect(normalized.maxRoguelikeAscensionCleared).toBe(4);
    expect(normalized.draftChampionWins).toBe(2);
    expect(normalized.claimedRoguelikeAchievements).toEqual(['ach-asc-1', 'ach-draft-1']);
    expect(normalized.claimedCompetitiveWeeks).toEqual(['2026-W47:AI', '2026-W47:PVP']);
  });

  it('respects keepThreeItems in buildAutoCraftSelection (only takes Item duplicates beyond 3 copies)', () => {
    const prog = {
      ...createInitialProgression(),
      ownedCards: {
        'item-pluck': 5, // 2 surplus beyond 3, 4 surplus beyond 1
        'item-clackers': 3, // 0 surplus beyond 3, 2 surplus beyond 1
        'char-jonathan-joestar': 2, // 1 surplus beyond 1
      },
    };
    const keepThreeSel = buildAutoCraftSelection(prog, 'COMMON_TO_RARE', true);
    expect(keepThreeSel['item-pluck']).toBe(2);
    expect(keepThreeSel['item-clackers']).toBeUndefined();
    expect(keepThreeSel['char-jonathan-joestar']).toBe(1);

    const keepOneSel = buildAutoCraftSelection(prog, 'COMMON_TO_RARE', false);
    const totalKeepOne = Object.values(keepOneSel).reduce((s, n) => s + n, 0);
    expect(totalKeepOne).toBe(5);
  });

  it('resets ONLY Part 3 campaign stages once for pre-expansion saves so rewards can be re-claimed without losing Parts 1, 2, or 4', () => {
    // Legacy save (no part3CampaignResetV2 flag) with Parts 1, 2, 3, and 4 cleared
    const legacy = normalizeProgression({
      coins: 1200,
      completedCampaignStages: ['p1-s1', 'p1-s15', 'p2-s20', 'p3-s1', 'p3-s10', 'p4-s1'],
    });
    expect(legacy.part3CampaignResetV2).toBe(true);
    expect(legacy.completedCampaignStages).toEqual(['p1-s1', 'p1-s15', 'p2-s20', 'p4-s1']);
    expect(legacy.coins).toBe(1200);

    // Player can now re-claim Part 3 Stage 1 reward
    const p3s1 = getCampaignStageById('p3-s1')!;
    const reward = claimCampaignStageReward(p3s1, legacy, createSeededRng(301));
    expect(reward.firstClear).toBe(true);
    expect(reward.coinsAwarded).toBe(p3s1.rewardCoins);
    expect(reward.nextProgression.completedCampaignStages).toContain('p3-s1');

    // Subsequent loads with part3CampaignResetV2 === true keep the newly cleared Part 3 stage
    const reloaded = normalizeProgression(reward.nextProgression);
    expect(reloaded.completedCampaignStages).toContain('p3-s1');
    expect(reloaded.part3CampaignResetV2).toBe(true);
  });
});
