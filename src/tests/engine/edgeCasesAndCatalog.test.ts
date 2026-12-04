import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ALL_CARDS, PRESET_DECKS } from '../../data/cardRegistry';
import { chooseAiAction } from '../../engine/ai/tacticalAi';
import { createGame, dispatchAction } from '../../engine/gameEngine';
import { createSeededRng } from '../../engine/rng';
import {
  getOfficialCardFilename,
  OFFICIAL_CARD_IMAGE_IDS,
  OFFICIAL_ENERGY_IMAGE_IDS,
  OFFICIAL_ITEM_IMAGE_IDS,
  OFFICIAL_LOCATION_IMAGE_IDS,
} from '../../services/assetResolver';
import { validateDeck } from '../../services/deckValidator';
import { CAMPAIGN_PARTS } from '../../data/campaignData';
import { buildControlledBattleState, mustDispatch } from '../helpers/testFixtures';

describe('Asset Integrity, Additional Official Card Abilities & Multi-Match AI Stress Tests', () => {
  it('verifies all 113 official card assets, all 16 official Item PNG cards, and all 6 JoJo pattern files exist on disk', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(OFFICIAL_CARD_IMAGE_IDS.size).toBe(117);
    expect(OFFICIAL_ITEM_IMAGE_IDS.size).toBe(16);
    expect(OFFICIAL_ENERGY_IMAGE_IDS.size).toBe(8);
    expect(OFFICIAL_LOCATION_IMAGE_IDS.size).toBe(13);

    for (const imageId of OFFICIAL_CARD_IMAGE_IDS) {
      const filePath = path.join(
        projectRoot,
        'public',
        'assets',
        'cards',
        'official',
        getOfficialCardFilename(imageId),
      );
      expect(fs.existsSync(filePath), `Missing official card asset: ${filePath}`).toBe(true);
    }

    for (const imageId of OFFICIAL_ITEM_IMAGE_IDS) {
      const filePath = path.join(projectRoot, 'public', 'assets', 'cards', 'items', `${imageId}.png`);
      expect(fs.existsSync(filePath), `Missing item PNG: ${filePath}`).toBe(true);
    }

    for (const imageId of OFFICIAL_ENERGY_IMAGE_IDS) {
      const filePath = path.join(projectRoot, 'public', 'assets', 'cards', 'energies', `${imageId}.png`);
      expect(fs.existsSync(filePath), `Missing energy PNG: ${filePath}`).toBe(true);
    }

    for (let i = 1; i <= 6; i++) {
      const patPath = path.join(projectRoot, 'public', 'assets', 'patterns', `pattern${i}.png`);
      expect(fs.existsSync(patPath), `Missing pattern PNG: ${patPath}`).toBe(true);
    }

    // Ensure unique card IDs across the entire catalog
    const ids = new Set(ALL_CARDS.map((c) => c.id));
    expect(ids.size).toBe(ALL_CARDS.length);
  });

  it('resolves Kars Ultimate evolution (200 HP, Evolución Instantánea immunity, Hamon del Sol)', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-kars',
      p1ActiveItems: ['item-mascara-de-piedra', 'item-piedra-roja-de-aja'],
      p1ActiveEnergies: ['LIGHT', 'LIGHT', 'LIGHT'],
      p1Hand: ['evo-kars-ultimate'],
      p2ActiveId: 'char-dio',
      p2ActiveStandId: 'stand-hierophant-green',
      p2ActiveEnergies: ['COLORLESS'],
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, { type: 'EVOLVE_CARD', playerId: 'P1', handIndex: 0 });
    expect(state.players.P1.active!.currentHp).toBeGreaterThanOrEqual(200);

    // Hamon del Sol: 100 base + 10 from Piedra Roja de Aja (LIGHT bonus) = 110 dmg + Burn!
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-hamon-del-sol',
    });
    expect(state.players.P2.active!.currentHp).toBe(50); // 160 - 110
    expect(state.players.P2.active!.statuses.burn?.active).toBe(true);

    // P2 tries to Stun Kars Ultimate with Cuerpo Flexible -> blocked by Evolución Instantánea!
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P2' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P2',
      attackId: 'atk-cuerpo-flexible',
    });
    expect(state.players.P1.active!.statuses.stunned).toBe(false);
  });

  it('resolves Silver Chariot Réquiem Manipulación de Cuerpos copying enemy Stand or non-Stand attacks & 2-Psychic Intercambio de Almas', () => {
    // 1. Copies enemy Stand attack (Crazy Diamond Dorara)
    let state = buildControlledBattleState({
      p1ActiveId: 'char-jean-pierre-polnareff',
      p1ActiveStandId: 'stand-silver-chariot',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC'],
      p1Hand: ['evo-silver-chariot-requiem', 'item-flecha-requiem'],
      p2ActiveId: 'char-josuke-higashikata',
      p2ActiveStandId: 'stand-crazy-diamond',
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, { type: 'EVOLVE_CARD', playerId: 'P1', handIndex: 0 });
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-manipulacion-de-cuerpos',
    });

    expect(state.pendingPrompt?.kind).toBe('CHOOSE_ENEMY_STAND_ATTACK');
    // Copy Crazy Diamond's Dorara (80 damage) against Josuke (130 -> 50 HP)
    state = mustDispatch(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'CHOOSE_ENEMY_STAND_ATTACK', attackId: 'atk-dorara' },
    });
    expect(state.players.P2.active!.currentHp).toBe(50);

    // 2. Also copies attacks from a non-Stand character (Jonathan Joestar) & can use Intercambio de Almas for 2 PSYCHIC!
    let vsNonStand = buildControlledBattleState({
      p1ActiveId: 'char-jean-pierre-polnareff',
      p1ActiveStandId: 'stand-silver-chariot',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC'],
      p1Hand: ['evo-silver-chariot-requiem', 'item-flecha-requiem'],
      p2ActiveId: 'char-jonathan-joestar', // 130 HP, no Stand
      phase: 'PREPARATION',
    });
    vsNonStand = mustDispatch(vsNonStand, { type: 'EVOLVE_CARD', playerId: 'P1', handIndex: 0 });
    vsNonStand = mustDispatch(vsNonStand, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    vsNonStand = mustDispatch(vsNonStand, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-manipulacion-de-cuerpos',
    });
    expect(vsNonStand.pendingPrompt?.kind).toBe('CHOOSE_ENEMY_STAND_ATTACK');
    vsNonStand = mustDispatch(vsNonStand, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'CHOOSE_ENEMY_STAND_ATTACK', attackId: 'atk-sendo-hamon-overdrive' },
    });
    expect(vsNonStand.players.P2.active!.currentHp).toBe(60); // 130 - 70
  });

  it('resolves Jonathan Adiós Erina, Caesar Último Hamon, Joseph Nigerundayo, Santana Absorción & Prep draw abilities', () => {
    // 1. Joseph Nigerundayo swaps to bench WITHOUT ending P1's turn!
    let state = buildControlledBattleState({
      p1ActiveId: 'char-joseph-joestar',
      p1BenchIds: ['char-akira-otoishi'],
      p2ActiveId: 'char-dio-brando',
      phase: 'PREPARATION',
    });
    state = mustDispatch(state, {
      type: 'SWAP_ACTIVE_WITH_BENCH',
      playerId: 'P1',
      benchInstanceId: state.players.P1.bench[0]!.instanceId,
    });
    expect(state.activePlayerId).toBe('P1');
    expect(state.phase).toBe('PREPARATION');

    // 2. Akira Otoishi Solo de Guitarra draws 2 cards in preparation
    const beforeHand = state.players.P1.hand.length;
    state = mustDispatch(state, {
      type: 'USE_PREP_ABILITY',
      playerId: 'P1',
      sourceInstanceId: state.players.P1.active!.instanceId,
    });
    expect(state.players.P1.hand.length).toBe(beforeHand + 2);

    // 3. Jonathan returns to deck on KO, Caesar gives +40 next attack
    let koState = buildControlledBattleState({
      p1ActiveId: 'char-dio-brando',
      p1ActiveEnergies: ['ELECTRIC', 'ELECTRIC'],
      p2ActiveId: 'char-jonathan-joestar',
      p2BenchIds: ['char-caesar-zeppeli'],
      phase: 'COMBAT',
    });
    koState.players.P2.active!.currentHp = 50;
    koState = mustDispatch(koState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-space-ripper-stingy-eyes',
    });
    expect(koState.players.P2.deck).toContain('char-jonathan-joestar');
    expect(koState.players.P2.discard).not.toContain('char-jonathan-joestar');
    expect(koState.players.P2.active!.cardId).toBe('char-caesar-zeppeli');

    // 4. Santana Absorción de Cuerpo counters 10 and heals 10 when damaged
    const santanaState = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar', // 130 HP
      p1ActiveEnergies: ['COLORLESS'],
      p2ActiveId: 'char-santana', // 120 HP
      phase: 'COMBAT',
    });
    const afterHit = mustDispatch(santanaState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-zoom-punch', // 20 dmg
    });
    expect(afterHit.players.P2.active!.currentHp).toBe(110); // 120 - 20 + 10
    expect(afterHit.players.P1.active!.currentHp).toBe(120); // 130 - 10 counter
  });

  it('resolves Giorno Giovanna (130 HP, DG 6) I, Giorno Giovanna, Have a Dream healing a bench ally by 20 HP only the first time he is played', () => {
    // 1. Multi-bench case -> prompts to pick which bench ally to heal +20 HP
    let state = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1BenchIds: ['char-koichi-hirose', 'char-jean-pierre-polnareff'],
      p1Hand: ['char-giorno-giovanna'],
      p2ActiveId: 'char-dio-brando',
      phase: 'PREPARATION',
    });
    state.turnNumber = 4; // DG 6 unlocked on Turn 4+
    const koichi = state.players.P1.bench[0]!;
    const polnareff = state.players.P1.bench[1]!;
    koichi.currentHp = 60;
    koichi.statuses.burn = { active: true, damagePerTurn: 10 };
    polnareff.currentHp = 100;

    state = mustDispatch(state, { type: 'PLAY_TO_BENCH', playerId: 'P1', handIndex: 0 });
    expect(state.pendingPrompt?.kind).toBe('CHOOSE_ALLY_BENCH_HEAL');

    state = mustDispatch(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'CHOOSE_ALLY_BENCH_HEAL', benchInstanceId: koichi.instanceId },
    });
    const healedKoichi = state.players.P1.bench.find((b) => b.instanceId === koichi.instanceId)!;
    expect(healedKoichi.currentHp).toBe(80);
    expect(healedKoichi.statuses.burn).toBeNull();
    expect(state.players.P1.giornoDreamUsed).toBe(true);
    // Turn ended after playing to bench and resolving prompt
    expect(state.activePlayerId).toBe('P2');

    // 2. Single-bench case -> auto-heals the only other bench ally by +20 HP immediately
    let singleState = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1BenchIds: ['char-koichi-hirose'],
      p1Hand: ['char-giorno-giovanna'],
      p2ActiveId: 'char-dio-brando',
      phase: 'PREPARATION',
    });
    singleState.turnNumber = 4;
    singleState.players.P1.bench[0]!.currentHp = 50;
    singleState = mustDispatch(singleState, { type: 'PLAY_TO_BENCH', playerId: 'P1', handIndex: 0 });
    expect(singleState.pendingPrompt).toBeNull();
    expect(singleState.players.P1.bench[0]!.currentHp).toBe(70);
    expect(singleState.players.P1.giornoDreamUsed).toBe(true);
  });

  it('resolves Bruno Bucciarati (130 HP, DG 5) Detección de Mentiras drawing 1 card when opponent draws extra cards while Bruno is Active', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-akira-otoishi',
      p1Hand: ['item-suministros-speedwagon'],
      p2ActiveId: 'char-bruno-bucciarati',
      phase: 'PREPARATION',
    });

    const p2HandBefore = state.players.P2.hand.length;
    const p2DeckBefore = state.players.P2.deck.length;

    // 1. P1 plays Suministros Speedwagon (draws 2) -> P2 (Bruno Active) draws 1!
    state = mustDispatch(state, { type: 'PLAY_ITEM', playerId: 'P1', handIndex: 0 });
    expect(state.players.P2.hand.length).toBe(p2HandBefore + 1);
    expect(state.players.P2.deck.length).toBe(p2DeckBefore - 1);

    // 2. P1 uses Akira's Solo de Guitarra (draws 2) -> P2 (Bruno Active) draws 1 again!
    state = mustDispatch(state, {
      type: 'USE_PREP_ABILITY',
      playerId: 'P1',
      sourceInstanceId: state.players.P1.active!.instanceId,
    });
    expect(state.players.P2.hand.length).toBe(p2HandBefore + 2);

    // 3. When Bruno is on the bench instead of Active, he does NOT trigger on opponent extra draw
    let benchState = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1Hand: ['item-suministros-speedwagon'],
      p2ActiveId: 'char-dio-brando',
      p2BenchIds: ['char-bruno-bucciarati'],
      phase: 'PREPARATION',
    });
    const benchP2Hand = benchState.players.P2.hand.length;
    benchState = mustDispatch(benchState, { type: 'PLAY_ITEM', playerId: 'P1', handIndex: 0 });
    expect(benchState.players.P2.hand.length).toBe(benchP2Hand);
  });

  it('resolves Gold Experience (7-Page Muda + Live Giver), Gold Experience Requiem (Flecha Réquiem + Return to Zero), and Sticky Fingers (Zipper Man 3-heads bounce)', () => {
    // 1. Gold Experience: Live Giver heals bench ally +20 HP; 7-Page Muda hits for 70 only on majority heads
    let geState = buildControlledBattleState({
      p1ActiveId: 'char-giorno-giovanna',
      p1ActiveStandId: 'stand-gold-experience',
      p1BenchIds: ['char-bruno-bucciarati'],
      p1ActiveEnergies: ['NATURE', 'NATURE', 'WATER'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    geState.players.P1.bench[0]!.currentHp = 80;
    const afterLiveGiver = mustDispatch(geState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-live-giver',
    });
    expect(afterLiveGiver.players.P1.bench[0]!.currentHp).toBe(100);

    const allHeadsRng = {
      ...createSeededRng(1),
      flipCoin: () => 'HEADS' as const,
    };
    const allTailsRng = {
      ...createSeededRng(1),
      flipCoin: () => 'TAILS' as const,
    };
    const mudaHit = mustDispatch(
      geState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-7-page-muda' },
      allHeadsRng,
    );
    expect(mudaHit.players.P2.active!.currentHp).toBe(90); // 160 - 70
    const mudaMiss = mustDispatch(
      geState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-7-page-muda' },
      allTailsRng,
    );
    expect(mudaMiss.players.P2.active!.currentHp).toBe(160);

    // 2. Gold Experience Requiem evolution + Return to Zero (0 dmg utility reset) + Muda-Muda-Muda (60 dmg)
    let gerState = buildControlledBattleState({
      p1ActiveId: 'char-giorno-giovanna', // 130 HP, DG 6
      p1ActiveStandId: 'stand-gold-experience',
      p1ActiveEnergies: ['NATURE', 'COLORLESS', 'COLORLESS', 'COLORLESS', 'COLORLESS'],
      p1Hand: ['evo-gold-experience-requiem', 'item-flecha-requiem'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });
    gerState.players.P1.active!.currentHp = 40;
    gerState.players.P1.active!.statuses.burn = { active: true, damagePerTurn: 10 };
    gerState.players.P1.active!.statuses.bleedStacks = [{ turnsRemaining: 2, damagePerTurn: 10 }];
    gerState.players.P1.active!.attachedStand!.damageDebuff = 20;

    gerState = mustDispatch(gerState, { type: 'EVOLVE_CARD', playerId: 'P1', handIndex: 0 });
    gerState = mustDispatch(gerState, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    gerState = mustDispatch(gerState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-return-to-zero',
    });
    expect(gerState.players.P1.active!.currentHp).toBe(130);
    expect(gerState.players.P1.active!.statuses.burn).toBeNull();
    expect(gerState.players.P1.active!.statuses.bleedStacks).toHaveLength(0);
    expect(gerState.players.P1.active!.attachedStand!.damageDebuff).toBe(0);
    // Return to Zero is pure reset (0 damage)
    expect(gerState.players.P2.active!.currentHp).toBe(160);

    // Next P1 turn: Muda-Muda-Muda deals 60 damage cleanly (since debuff was cleared by Return to Zero!)
    gerState = mustDispatch(gerState, { type: 'END_TURN', playerId: 'P2' });
    gerState = mustDispatch(gerState, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    gerState = mustDispatch(gerState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-ger-muda-muda-muda',
    });
    expect(gerState.players.P2.active!.currentHp).toBe(100); // 160 - 60

    // 3. Sticky Fingers — Zipper Man with 3/3 heads bounces enemy user + Stand to hand and promotes bench
    let sfState = buildControlledBattleState({
      p1ActiveId: 'char-bruno-bucciarati',
      p1ActiveStandId: 'stand-sticky-fingers',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'PSYCHIC'],
      p2ActiveId: 'char-dio',
      p2ActiveStandId: 'stand-the-world',
      p2BenchIds: ['char-hol-horse'],
      phase: 'COMBAT',
    });
    sfState = mustDispatch(
      sfState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-zipper-man' },
      allHeadsRng,
    );
    expect(sfState.players.P2.hand).toContain('char-dio');
    expect(sfState.players.P2.hand).toContain('stand-the-world');
    expect(sfState.players.P2.active!.cardId).toBe('char-hol-horse');
  });

  it('resolves Mechero de Polpo drawing 1 extra card at end of turn only if the equipped character took no damage', () => {
    // 1. Equipped character takes NO damage -> draws 1 extra card at end of turn (+ opponent Bruno reacts!)
    let state = buildControlledBattleState({
      p1ActiveId: 'char-giorno-giovanna',
      p1Hand: ['item-mechero-de-polpo'],
      p2ActiveId: 'char-bruno-bucciarati',
      phase: 'PREPARATION',
    });
    const p1HandBefore = state.players.P1.hand.length;
    const p2HandBefore = state.players.P2.hand.length;

    state = mustDispatch(state, {
      type: 'PLAY_ITEM',
      playerId: 'P1',
      handIndex: 0,
      targetInstanceId: state.players.P1.active!.instanceId,
    });
    expect(state.players.P1.hand.length).toBe(p1HandBefore - 1);

    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P1' });
    // P1 drew 1 extra card from Mechero de Polpo at end of P1's turn
    expect(state.players.P1.hand.length).toBe(p1HandBefore);
    // P2 drew 1 from Bruno's Detección de Mentiras + 1 mandatory start-of-turn draw!
    expect(state.players.P2.hand.length).toBe(p2HandBefore + 2);

    // 2. If the equipped character DID take damage this turn -> Mechero de Polpo does NOT draw
    let damagedState = buildControlledBattleState({
      p1ActiveId: 'char-giorno-giovanna',
      p1ActiveItems: ['item-mechero-de-polpo'],
      p2ActiveId: 'char-dio-brando',
      phase: 'PREPARATION',
    });
    damagedState.players.P1.active!.tookDamageThisTurn = true;
    const p1HandDamaged = damagedState.players.P1.hand.length;
    damagedState = mustDispatch(damagedState, { type: 'END_TURN', playerId: 'P1' });
    expect(damagedState.players.P1.hand.length).toBe(p1HandDamaged);
  });

  it('resolves Ataúd de DIO stunning enemy active and locking their retreat to bench until end of their turn', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-dio-brando',
      p1Hand: ['item-ataud-de-dio'],
      p2ActiveId: 'char-jonathan-joestar',
      p2BenchIds: ['char-will-a-zeppeli'],
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, { type: 'PLAY_ITEM', playerId: 'P1', handIndex: 0 });
    expect(state.players.P2.active!.statuses.stunned).toBe(true);
    expect(state.players.P2.active!.retreatLockedUntilEndOfTurn).toBe(true);
    expect(state.players.P1.discard).toContain('item-ataud-de-dio');

    // End P1 turn -> now P2's turn: P2 cannot swap active to bench!
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P1' });
    expect(state.activePlayerId).toBe('P2');
    const blockedRetreat = dispatchAction(state, {
      type: 'SWAP_ACTIVE_WITH_BENCH',
      playerId: 'P2',
      benchInstanceId: state.players.P2.bench[0]!.instanceId,
    });
    expect(blockedRetreat.ok).toBe(false);
    expect(blockedRetreat.error).toContain('Ataúd de DIO');

    // After P2 ends their turn, both stun and retreat lock clear
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    expect(state.players.P2.active!.statuses.stunned).toBe(false);
    expect(state.players.P2.active!.retreatLockedUntilEndOfTurn).toBe(false);
  });

  it('resolves Guido Mista (Tetrafobia +10 permanent Stand dmg vs explicit 4) and Sex Pistols (Recarga Rápida 3x10 -> 6x10 next turn)', () => {
    // 1. Against Dio Brando (140 HP -> contains explicit "4"!), Mista's Sex Pistols gets permanent +10 dmg!
    let state = buildControlledBattleState({
      p1ActiveId: 'char-guido-mista',
      p1ActiveStandId: 'stand-sex-pistols',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p2ActiveId: 'char-dio-brando', // 140 HP (has "4"!)
      phase: 'COMBAT',
    });

    // Use Recarga Rápida on Turn 2 -> triggers Tetrafobia (+10 permanent) and arms 6x10 for next turn!
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-recarga-rapida',
    });
    expect(state.players.P1.active!.tetraphobiaTriggered).toBe(true);
    expect(state.players.P1.active!.attachedStand!.permanentDamageBonus).toBe(10);
    expect(state.players.P1.active!.attachedStand!.rapidReloadTurnsRemaining).toBe(1);

    // P2 ends turn -> P1's next turn: Control de las Balas deals 60 (Recarga Rápida) + 10 (Tetrafobia) = 70!
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-control-de-las-balas',
    });
    expect(state.players.P2.active!.currentHp).toBe(70); // 140 - 70
    expect(state.players.P1.active!.attachedStand!.rapidReloadTurnsRemaining).toBe(0);

    // 2. Against a rival with NO explicit "4" in any stat (e.g. DIO: 160 HP, DG 6, no attacks), Tetrafobia does NOT trigger
    let noFourState = buildControlledBattleState({
      p1ActiveId: 'char-guido-mista',
      p1ActiveStandId: 'stand-sex-pistols',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP, DG 6, 0 attacks -> no "4"!
      phase: 'COMBAT',
    });
    noFourState = mustDispatch(noFourState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-control-de-las-balas',
    });
    expect(noFourState.players.P1.active!.tetraphobiaTriggered).toBeFalsy();
    expect(noFourState.players.P2.active!.currentHp).toBe(130); // 160 - 30 (no +10 bonus)
  });

  it('resolves Erina Pendleton (Amor Flagrante +10 HP & +10 next attack to Jonathan on entry, and Tratamiento bench heal +10 HP)', () => {
    // 1. Erina on bench when Jonathan enters play -> Jonathan gets 140 HP and +10 on his next attack!
    let state = buildControlledBattleState({
      p1ActiveId: 'char-robert-e-o-speedwagon',
      p1BenchIds: ['char-erina-pendleton'],
      p1Hand: ['char-jonathan-joestar'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, { type: 'PLAY_TO_BENCH', playerId: 'P1', handIndex: 0 });
    const jonathan = state.players.P1.bench.find((b) => b.cardId === 'char-jonathan-joestar')!;
    expect(jonathan.currentHp).toBe(140); // 130 + 10
    expect(jonathan.erinaHpBonus).toBe(10);
    expect(jonathan.erinaNextAttackBonus).toBe(true);

    // Move Jonathan to active with 1 Colorless energy -> Zoom Punch deals 20 + 10 = 30 once!
    state.activePlayerId = 'P1';
    state.phase = 'COMBAT';
    state.players.P1.active = jonathan;
    jonathan.attachedEnergies = ['COLORLESS'];
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-zoom-punch',
    });
    expect(state.players.P2.active!.currentHp).toBe(130); // 160 - 30
    expect(state.players.P1.active!.erinaNextAttackBonus).toBe(false);

    // 2. Erina's Tratamiento heals a bench ally by +10 HP
    let healState = buildControlledBattleState({
      p1ActiveId: 'char-erina-pendleton',
      p1ActiveEnergies: ['COLORLESS'],
      p1BenchIds: ['char-jonathan-joestar'],
      p2ActiveId: 'char-dio-brando',
      phase: 'COMBAT',
    });
    healState.players.P1.bench[0]!.currentHp = 80;
    healState = mustDispatch(healState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-tratamiento',
    });
    expect(healState.players.P1.bench[0]!.currentHp).toBe(90);
  });

  it('resolves Tonpetty (Precognición peeking top 3 cards without mutating decks, and Mano a Mano Curtido 60 dmg + Zeppeli Hamon +20)', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1Hand: ['char-tonpetty'],
      p1Deck: ['item-pluck', 'energy-electric', 'char-erina-pendleton', 'energy-colorless'],
      p2ActiveId: 'char-dio', // 160 HP
      p2Deck: ['item-mascara-de-piedra', 'energy-water', 'char-dio-brando', 'energy-psychic'],
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, { type: 'PLAY_TO_BENCH', playerId: 'P1', handIndex: 0 });
    expect(state.pendingPrompt?.kind).toBe('PEEK_TOP_DECK');
    if (state.pendingPrompt?.kind === 'PEEK_TOP_DECK') {
      expect(state.pendingPrompt.ownTopCards).toEqual([
        'item-pluck',
        'energy-electric',
        'char-erina-pendleton',
      ]);
      expect(state.pendingPrompt.opponentTopCards).toEqual([
        'item-mascara-de-piedra',
        'energy-water',
        'char-dio-brando',
      ]);
    }

    state = mustDispatch(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'PEEK_TOP_DECK', target: 'OPPONENT' },
    });
    expect(state.pendingPrompt).toBeNull();
    // P1 deck untouched; P2 drew 1 card on start of P2's turn after P1's PLAY_TO_BENCH ended P1's turn
    expect(state.players.P1.deck).toEqual([
      'item-pluck',
      'energy-electric',
      'char-erina-pendleton',
      'energy-colorless',
    ]);

    // Tonpetty's Mano a Mano Curtido (60) + Will A. Zeppeli on bench (+20 Hamon) = 80 dmg!
    let atkState = buildControlledBattleState({
      p1ActiveId: 'char-tonpetty',
      p1BenchIds: ['char-will-a-zeppeli'],
      p1ActiveEnergies: ['ELECTRIC', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    atkState = mustDispatch(atkState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-mano-a-mano-curtido',
    });
    expect(atkState.players.P2.active!.currentHp).toBe(80); // 160 - 80
  });

  it('resolves Dire (Imagen Residual +10 next attack after moving to Active with >1 energy, and Thunder Cross Split Attack 60 + 20 on heads)', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-joseph-joestar', // Nigerundayo swaps to Dire without ending P1 turn!
      p1BenchIds: ['char-dire'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });
    state.players.P1.bench[0]!.attachedEnergies = ['ELECTRIC', 'ELECTRIC'];

    state = mustDispatch(state, {
      type: 'SWAP_ACTIVE_WITH_BENCH',
      playerId: 'P1',
      benchInstanceId: state.players.P1.bench[0]!.instanceId,
    });
    expect(state.players.P1.active!.cardId).toBe('char-dire');
    expect(state.players.P1.active!.direAfterimageBonus).toBe(true);

    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };
    state = mustDispatch(
      state,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-thunder-cross-split-attack' },
      headsRng,
    );
    // 60 base + 20 heads + 10 Imagen Residual = 90 dmg -> 160 - 90 = 70 HP!
    expect(state.players.P2.active!.currentHp).toBe(70);
    expect(state.players.P1.active!.direAfterimageBonus).toBe(false);
  });

  it('resolves Straizo (Estudioso del Hamon draws +1 extra card each turn when Straizo is on bench and Tonpetty or Dire is Active)', () => {
    // 1. P2 has Dire active + Straizo on bench -> when P1 ends turn, P2 draws 1 mandatory + 1 extra = 2 cards!
    let state = buildControlledBattleState({
      p1ActiveId: 'char-dio-brando',
      p2ActiveId: 'char-dire',
      p2BenchIds: ['char-straizo'],
      phase: 'PREPARATION',
    });
    const p2HandBefore = state.players.P2.hand.length;
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P1' });
    expect(state.players.P2.hand.length).toBe(p2HandBefore + 2);

    // 2. When P2 has Jonathan active instead of Tonpetty/Dire, Straizo does NOT grant the extra draw
    let noSynergyState = buildControlledBattleState({
      p1ActiveId: 'char-dio-brando',
      p2ActiveId: 'char-jonathan-joestar',
      p2BenchIds: ['char-straizo'],
      phase: 'PREPARATION',
    });
    const noSynHandBefore = noSynergyState.players.P2.hand.length;
    noSynergyState = mustDispatch(noSynergyState, { type: 'END_TURN', playerId: 'P1' });
    expect(noSynergyState.players.P2.hand.length).toBe(noSynHandBefore + 1);
  });

  it('completes AI vs AI matches across all 4 preset decks cleanly', () => {
    const pairs: [number, number][] = [
      [0, 1],
      [2, 3],
      [0, 3],
      [1, 2],
    ];

    for (const [d1, d2] of pairs) {
      const rng = createSeededRng(100 + d1 * 10 + d2);
      let state = createGame({
        p1Name: PRESET_DECKS[d1]!.name,
        p2Name: PRESET_DECKS[d2]!.name,
        p1Deck: PRESET_DECKS[d1]!.cardIds,
        p2Deck: PRESET_DECKS[d2]!.cardIds,
        p1IsAi: true,
        p2IsAi: true,
        rng,
      });

      let steps = 0;
      while (state.phase !== 'GAME_OVER' && steps < 600) {
        const actor = state.pendingPrompt
          ? state.pendingPrompt.playerId
          : state.phase === 'SETUP_MULLIGAN'
            ? !state.players.P1.mulliganConfirmed
              ? 'P1'
              : 'P2'
            : state.phase === 'SETUP_ACTIVE'
              ? !state.players.P1.setupActiveChosen
                ? 'P1'
                : 'P2'
              : state.activePlayerId;

        const action = chooseAiAction(state, actor);
        expect(action).not.toBeNull();
        const res = dispatchAction(state, action!, rng);
        expect(res.ok, res.error).toBe(true);
        state = res.state;
        steps++;
      }

      expect(state.phase).toBe('GAME_OVER');
    }
  });

  it('resolves Bruford (120 HP, Colorless): Lealtad de Caballero doubles (P)luck bonus (+20) and Danse Macab-Hair inflicts Bleed on TAILS', () => {
    const baseState = buildControlledBattleState({
      p1ActiveId: 'char-bruford',
      p1ActiveItems: ['item-pluck'],
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });

    // Luck (30) + (P)luck boosted by Lealtad de Caballero (+20 instead of +10) = 50 dmg -> 110 HP
    const afterLuck = mustDispatch(baseState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-luck',
    });
    expect(afterLuck.players.P2.active!.currentHp).toBe(110);

    // Danse Macab-Hair (60 + 20 = 80 dmg): TAILS inflicts Bleed!
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };
    const afterDanseTails = mustDispatch(
      baseState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-danse-macab-hair' },
      tailsRng,
    );
    expect(afterDanseTails.players.P2.active!.currentHp).toBe(80);
    expect(afterDanseTails.players.P2.active!.statuses.bleedStacks).toHaveLength(1);

    // HEADS deals 80 dmg without Bleed
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };
    const afterDanseHeads = mustDispatch(
      baseState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-danse-macab-hair' },
      headsRng,
    );
    expect(afterDanseHeads.players.P2.active!.currentHp).toBe(80);
    expect(afterDanseHeads.players.P2.active!.statuses.bleedStacks).toHaveLength(0);
  });

  it('resolves Tarkus (150 HP, Colorless): Fuerza Sobrehumana gains permanent +10 dmg on end-of-turn HEADS while Active', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-tarkus',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });

    // End P1 turn with HEADS -> Tarkus gains +10 permanent damage!
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };

    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P1' }, headsRng);
    expect(state.players.P1.active!.tarkusDamageBonus).toBe(10);

    // P2 ends turn -> back to P1 -> Hell Heaven Snake Kill deals 40 + 10 = 50 dmg (160 -> 110)
    // and at end of P1 turn with TAILS -> bonus stays 10!
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' }, tailsRng);
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' }, tailsRng);
    state = mustDispatch(
      state,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-hell-heaven-snake-kill' },
      tailsRng,
    );
    expect(state.players.P2.active!.currentHp).toBe(110);
    expect(state.players.P1.active!.tarkusDamageBonus).toBe(10);
  });

  it('resolves Muerte de Danny (+20 extra damage on next active Character or Stand attack, consumed once)', () => {
    // 1. Character attack (Jonathan Zoom Punch 20 + 20 = 40 dmg)
    let state = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1ActiveEnergies: ['COLORLESS'],
      p1Hand: ['item-muerte-de-danny'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, { type: 'PLAY_ITEM', playerId: 'P1', handIndex: 0 });
    expect(state.players.P1.pendingNextAttackBonus).toBe(20);
    expect(state.players.P1.discard).toContain('item-muerte-de-danny');

    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-zoom-punch',
    });
    expect(state.players.P2.active!.currentHp).toBe(120); // 160 - 40
    expect(state.players.P1.pendingNextAttackBonus).toBe(0);

    // Next attack has NO bonus (120 - 20 = 100)
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-zoom-punch',
    });
    expect(state.players.P2.active!.currentHp).toBe(100);

    // 2. Stand attack (Star Platinum Ora Ora 60 + 20 = 80)
    let standState = buildControlledBattleState({
      p1ActiveId: 'char-jotaro-kujo',
      p1ActiveStandId: 'stand-star-platinum',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'PSYCHIC'],
      p1Hand: ['item-muerte-de-danny'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });
    standState = mustDispatch(standState, { type: 'PLAY_ITEM', playerId: 'P1', handIndex: 0 });
    standState = mustDispatch(standState, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    standState = mustDispatch(standState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-ora-ora',
    });
    expect(standState.players.P2.active!.currentHp).toBe(80); // 160 - (60 + 20)
    expect(standState.players.P1.pendingNextAttackBonus).toBe(0);
  });

  it('resolves Wang Chan (90 HP): Lacayo de DIO (+20 HP to bench DIO on KO), Falsa Medicina (coin ±20 bench), and Garras Metálicas (20 dmg + Bleed on TAILS)', () => {
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };

    // 1. Falsa Medicina (0 energy): HEADS heals bench ally +20, TAILS damages bench ally -20
    let medState = buildControlledBattleState({
      p1ActiveId: 'char-wang-chan',
      p1BenchIds: ['char-bruford'],
      p2ActiveId: 'char-jonathan-joestar',
      phase: 'COMBAT',
    });
    medState.players.P1.bench[0]!.currentHp = 80; // 80/120

    const afterMedHeads = mustDispatch(
      medState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-falsa-medicina' },
      headsRng,
    );
    expect(afterMedHeads.players.P1.bench[0]!.currentHp).toBe(100);

    const afterMedTails = mustDispatch(
      medState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-falsa-medicina' },
      tailsRng,
    );
    expect(afterMedTails.players.P1.bench[0]!.currentHp).toBe(60);

    // 2. Garras Metálicas (1 METAL, 20 dmg): TAILS inflicts Bleed
    let clawState = buildControlledBattleState({
      p1ActiveId: 'char-wang-chan',
      p1ActiveEnergies: ['COLORLESS'],
      p1BenchIds: ['char-dio-brando'],
      p2ActiveId: 'char-jonathan-joestar', // 130 HP
      phase: 'COMBAT',
    });
    clawState = mustDispatch(
      clawState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-garras-metalicas' },
      tailsRng,
    );
    expect(clawState.players.P2.active!.currentHp).toBe(110); // 130 - 20
    expect(clawState.players.P2.active!.statuses.bleedStacks).toHaveLength(1);

    // 3. Lacayo de DIO: when Wang Chan is KO'd with Dio Brando on bench, Dio gains +20 HP (140 -> 160)
    let koState = buildControlledBattleState({
      p1ActiveId: 'char-dio-brando',
      p1ActiveEnergies: ['ELECTRIC', 'ELECTRIC'],
      p2ActiveId: 'char-wang-chan', // 90 HP
      p2BenchIds: ['char-dio-brando'], // 140 HP
      phase: 'COMBAT',
    });
    koState = mustDispatch(koState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-space-ripper-stingy-eyes', // guaranteed 90 dmg -> KOs Wang Chan!
    });
    // Dio Brando is auto-promoted from bench (only bench char) with +20 HP bonus!
    expect(koState.players.P2.active!.cardId).toBe('char-dio-brando');
    expect(koState.players.P2.active!.wangChanHpBonus).toBe(20);
    expect(koState.players.P2.active!.currentHp).toBe(160);
  });

  it('resolves ¡Estilo de combate de Ogre Street! (standalone search Conventional Fighter / fizzles if none; equipped +20 dmg to Conventional Fighter only)', () => {
    // 1. Standalone with a Conventional Fighter in deck -> searches and adds to hand
    let searchState = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1Hand: ['item-estilo-de-combate-ogre-street'],
      p1Deck: ['energy-electric', 'char-tarkus', 'char-will-a-zeppeli'],
      p2ActiveId: 'char-dio',
      phase: 'PREPARATION',
    });
    searchState = mustDispatch(searchState, { type: 'PLAY_ITEM', playerId: 'P1', handIndex: 0 });
    expect(searchState.pendingPrompt?.kind).toBe('SEARCH_DECK_CARDS');
    if (searchState.pendingPrompt?.kind === 'SEARCH_DECK_CARDS') {
      expect(searchState.pendingPrompt.filter).toBe('CONVENTIONAL_FIGHTER');
    }
    const tarkusIdx = searchState.players.P1.deck.indexOf('char-tarkus');
    searchState = mustDispatch(searchState, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'SEARCH_DECK_CARDS', deckIndices: [tarkusIdx] },
    });
    expect(searchState.players.P1.hand).toContain('char-tarkus');
    expect(searchState.players.P1.discard).toContain('item-estilo-de-combate-ogre-street');

    // 2. Standalone with NO Conventional Fighter in deck -> fizzles cleanly ("no hace nada")
    let emptySearchState = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1Hand: ['item-estilo-de-combate-ogre-street'],
      p1Deck: ['energy-electric', 'char-will-a-zeppeli'],
      p2ActiveId: 'char-dio',
      phase: 'PREPARATION',
    });
    emptySearchState = mustDispatch(emptySearchState, {
      type: 'PLAY_ITEM',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(emptySearchState.pendingPrompt).toBeNull();
    expect(emptySearchState.players.P1.discard).toContain('item-estilo-de-combate-ogre-street');

    // 3. Equipped onto a Conventional Fighter (Tarkus) -> +20 permanent damage (40 + 20 = 60 -> 160 - 60 = 100)
    let equipConvState = buildControlledBattleState({
      p1ActiveId: 'char-tarkus',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p1Hand: ['item-estilo-de-combate-ogre-street'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });
    equipConvState = mustDispatch(equipConvState, {
      type: 'PLAY_ITEM',
      playerId: 'P1',
      handIndex: 0,
      targetInstanceId: equipConvState.players.P1.active!.instanceId,
    });
    equipConvState = mustDispatch(equipConvState, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    equipConvState = mustDispatch(equipConvState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-hell-heaven-snake-kill',
    });
    expect(equipConvState.players.P2.active!.currentHp).toBe(100);

    // 4. Equipped onto a non-Conventional Fighter (Jonathan, HAMON_USER) -> +0 bonus (Zoom Punch = 20 -> 160 - 20 = 140)
    let equipNonConvState = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1ActiveEnergies: ['COLORLESS'],
      p1Hand: ['item-estilo-de-combate-ogre-street'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });
    equipNonConvState = mustDispatch(equipNonConvState, {
      type: 'PLAY_ITEM',
      playerId: 'P1',
      handIndex: 0,
      targetInstanceId: equipNonConvState.players.P1.active!.instanceId,
    });
    equipNonConvState = mustDispatch(equipNonConvState, {
      type: 'ENTER_COMBAT_PHASE',
      playerId: 'P1',
    });
    equipNonConvState = mustDispatch(equipNonConvState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-zoom-punch',
    });
    expect(equipNonConvState.players.P2.active!.currentHp).toBe(140);
  });

  it('resolves Straizo (Vampiro) (130 HP, HAMON_USER + VAMPIRE): Clackers synergy (+20) and Regeneración Vampírica (+10 HP at end of turn if undamaged)', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-straizo-vampiro',
      p1ActiveEnergies: ['COLORLESS', 'ELECTRIC', 'ELECTRIC', 'ELECTRIC'],
      p1ActiveItems: ['item-clackers'], // +20 to HAMON_USER!
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    state.players.P1.active!.currentHp = 100;

    // Satiporoja Beetle Cloth: 30 + 20 (Clackers Hamon bonus) = 50 -> 160 - 50 = 110
    // End of turn undamaged -> Vampire Regen +10 HP (100 -> 110)!
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-satiporoja-beetle-cloth',
    });
    expect(state.players.P2.active!.currentHp).toBe(110);
    expect(state.players.P1.active!.currentHp).toBe(110);

    // Next turn: Space Ripper Stingy Eyes: 80 + 20 (Clackers) = 100 -> 110 - 100 = 10 HP
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-straizo-space-ripper-stingy-eyes',
    });
    expect(state.players.P2.active!.currentHp).toBe(10);
  });

  it('resolves ¡Entrenamiento en la isla Air Supplena! (standalone search Hamon User / fizzles if none; equipped +10 dmg to Hamon User only)', () => {
    // 1. Standalone with a Hamon User in deck -> searches and adds to hand
    let searchState = buildControlledBattleState({
      p1ActiveId: 'char-joseph-joestar',
      p1Hand: ['item-entrenamiento-air-supplena'],
      p1Deck: ['energy-electric', 'char-caesar-zeppeli', 'char-tarkus'],
      p2ActiveId: 'char-dio',
      phase: 'PREPARATION',
    });
    searchState = mustDispatch(searchState, { type: 'PLAY_ITEM', playerId: 'P1', handIndex: 0 });
    expect(searchState.pendingPrompt?.kind).toBe('SEARCH_DECK_CARDS');
    if (searchState.pendingPrompt?.kind === 'SEARCH_DECK_CARDS') {
      expect(searchState.pendingPrompt.filter).toBe('HAMON_USER');
    }
    const caesarIdx = searchState.players.P1.deck.indexOf('char-caesar-zeppeli');
    searchState = mustDispatch(searchState, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'SEARCH_DECK_CARDS', deckIndices: [caesarIdx] },
    });
    expect(searchState.players.P1.hand).toContain('char-caesar-zeppeli');
    expect(searchState.players.P1.discard).toContain('item-entrenamiento-air-supplena');

    // 2. Standalone with NO Hamon User in deck -> fizzles cleanly ("no hace nada")
    let emptyState = buildControlledBattleState({
      p1ActiveId: 'char-tarkus',
      p1Hand: ['item-entrenamiento-air-supplena'],
      p1Deck: ['energy-colorless', 'char-bruford'],
      p2ActiveId: 'char-dio',
      phase: 'PREPARATION',
    });
    emptyState = mustDispatch(emptyState, { type: 'PLAY_ITEM', playerId: 'P1', handIndex: 0 });
    expect(emptyState.pendingPrompt).toBeNull();
    expect(emptyState.players.P1.discard).toContain('item-entrenamiento-air-supplena');

    // 3. Equipped onto a Hamon User (Jonathan) -> +10 permanent dmg (Zoom Punch 20 + 10 = 30 -> 160 - 30 = 130)
    let equipHamon = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1ActiveEnergies: ['COLORLESS'],
      p1Hand: ['item-entrenamiento-air-supplena'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });
    equipHamon = mustDispatch(equipHamon, {
      type: 'PLAY_ITEM',
      playerId: 'P1',
      handIndex: 0,
      targetInstanceId: equipHamon.players.P1.active!.instanceId,
    });
    equipHamon = mustDispatch(equipHamon, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    equipHamon = mustDispatch(equipHamon, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-zoom-punch',
    });
    expect(equipHamon.players.P2.active!.currentHp).toBe(130);

    // 4. Equipped onto a non-Hamon character (Tarkus) -> +0 bonus (40 -> 160 - 40 = 120)
    let equipNonHamon = buildControlledBattleState({
      p1ActiveId: 'char-tarkus',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p1Hand: ['item-entrenamiento-air-supplena'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });
    equipNonHamon = mustDispatch(equipNonHamon, {
      type: 'PLAY_ITEM',
      playerId: 'P1',
      handIndex: 0,
      targetInstanceId: equipNonHamon.players.P1.active!.instanceId,
    });
    equipNonHamon = mustDispatch(equipNonHamon, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    equipNonHamon = mustDispatch(equipNonHamon, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-hell-heaven-snake-kill',
    });
    expect(equipNonHamon.players.P2.active!.currentHp).toBe(120);
  });

  it('resolves Carterista de Nueva York (discards an enemy equipped item on active or bench and draws 1 card)', () => {
    // 1. Fails if opponent has no equipped items
    const noItemsState = buildControlledBattleState({
      p1ActiveId: 'char-joseph-joestar',
      p1Hand: ['item-carterista-de-nueva-york'],
      p2ActiveId: 'char-kars',
      phase: 'PREPARATION',
    });
    const blocked = dispatchAction(noItemsState, { type: 'PLAY_ITEM', playerId: 'P1', handIndex: 0 });
    expect(blocked.ok).toBe(false);

    // 2. Auto-discards single enemy equipped item & draws 1 card
    let singleState = buildControlledBattleState({
      p1ActiveId: 'char-joseph-joestar',
      p1Hand: ['item-carterista-de-nueva-york'],
      p1Deck: ['energy-electric', 'energy-colorless'],
      p2ActiveId: 'char-kars',
      p2ActiveItems: ['item-mascara-de-piedra'],
      phase: 'PREPARATION',
    });
    singleState = mustDispatch(singleState, { type: 'PLAY_ITEM', playerId: 'P1', handIndex: 0 });
    expect(singleState.pendingPrompt).toBeNull();
    expect(singleState.players.P2.active!.attachedItems).toHaveLength(0);
    expect(singleState.players.P2.discard).toContain('item-mascara-de-piedra');
    expect(singleState.players.P1.hand).toContain('energy-electric');
    expect(singleState.players.P1.discard).toContain('item-carterista-de-nueva-york');

    // 3. Opens CHOOSE_ENEMY_EQUIPPED_ITEM when opponent has 2+ equipped items across active/bench
    let multiState = buildControlledBattleState({
      p1ActiveId: 'char-joseph-joestar',
      p1Hand: ['item-carterista-de-nueva-york'],
      p1Deck: ['char-caesar-zeppeli', 'energy-electric'],
      p2ActiveId: 'char-kars',
      p2ActiveItems: ['item-mascara-de-piedra', 'item-piedra-roja-de-aja'],
      phase: 'PREPARATION',
    });
    multiState = mustDispatch(multiState, { type: 'PLAY_ITEM', playerId: 'P1', handIndex: 0 });
    expect(multiState.pendingPrompt?.kind).toBe('CHOOSE_ENEMY_EQUIPPED_ITEM');
    const ajaItem = multiState.players.P2.active!.attachedItems.find(
      (it) => it.cardId === 'item-piedra-roja-de-aja',
    )!;
    multiState = mustDispatch(multiState, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: {
        kind: 'CHOOSE_ENEMY_EQUIPPED_ITEM',
        characterInstanceId: multiState.players.P2.active!.instanceId,
        itemInstanceId: ajaItem.instanceId,
      },
    });
    expect(multiState.players.P2.active!.attachedItems).toHaveLength(1);
    expect(multiState.players.P2.active!.attachedItems[0]!.cardId).toBe('item-mascara-de-piedra');
    expect(multiState.players.P2.discard).toContain('item-piedra-roja-de-aja');
    expect(multiState.players.P1.hand).toContain('char-caesar-zeppeli');
  });

  it('resolves Donovan (100 HP, Conventional): Élite Alemana (-20 next attack dmg on Stroheim), Sigilo (HEADS dodge / TAILS self-stun), Whip Knife (60 dmg)', () => {
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };

    // 1. Élite Alemana: playing Donovan to bench with Stroheim active grants -20 next attack damage reduction (total -30 with Stroheim's -10!)
    let eliteState = buildControlledBattleState({
      p1ActiveId: 'char-rudol-von-stroheim', // 100 HP, -10 passive
      p1Hand: ['char-donovan'],
      p2ActiveId: 'char-dio-brando',
      p2ActiveEnergies: ['ELECTRIC', 'ELECTRIC'],
      phase: 'PREPARATION',
    });
    eliteState = mustDispatch(eliteState, { type: 'PLAY_TO_BENCH', playerId: 'P1', handIndex: 0 });
    expect(eliteState.players.P1.active!.nextAttackDamageReduction).toBe(20);
    // P1 turn ended on PLAY_TO_BENCH -> P2 attacks with Space Ripper Stingy Eyes (90 dmg -> -10 Stroheim -20 Élite = 60 dmg -> 100 - 60 = 40 HP!)
    eliteState = mustDispatch(eliteState, { type: 'ENTER_COMBAT_PHASE', playerId: 'P2' });
    eliteState = mustDispatch(eliteState, {
      type: 'USE_ATTACK',
      playerId: 'P2',
      attackId: 'atk-space-ripper-stingy-eyes',
    });
    expect(eliteState.players.P1.active!.currentHp).toBe(40);
    expect(eliteState.players.P1.active!.nextAttackDamageReduction).toBe(0);

    // 2. Sigilo (0 energy): HEADS sets dodgeNextAttack (blocks enemy attack), TAILS self-stuns
    let sigiloState = buildControlledBattleState({
      p1ActiveId: 'char-donovan',
      p2ActiveId: 'char-dio-brando',
      p2ActiveEnergies: ['ELECTRIC', 'ELECTRIC'],
      phase: 'COMBAT',
    });
    let afterHeads = mustDispatch(
      sigiloState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-sigilo' },
      headsRng,
    );
    expect(afterHeads.players.P1.active!.dodgeNextAttack).toBe(true);
    afterHeads = mustDispatch(afterHeads, { type: 'ENTER_COMBAT_PHASE', playerId: 'P2' });
    afterHeads = mustDispatch(afterHeads, {
      type: 'USE_ATTACK',
      playerId: 'P2',
      attackId: 'atk-space-ripper-stingy-eyes',
    });
    expect(afterHeads.players.P1.active!.currentHp).toBe(100); // Dodged!

    const afterTails = mustDispatch(
      sigiloState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-sigilo' },
      tailsRng,
    );
    expect(afterTails.players.P1.active!.statuses.stunned).toBe(true);
  });

  it('resolves Gray Fly (80 HP, DG 3, Asesinato en Masa +20 next attack after prior-turn KO) and Tower of Gray (DG 3, Tower Needle: HEADS instant KO / TAILS self-stun)', () => {
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };

    // 1. Gray Fly — Asesinato en Masa: KO an enemy on Turn N -> play Gray Fly on Turn N+1 -> gets +20 next attack bonus!
    let gfState = buildControlledBattleState({
      p1ActiveId: 'char-dio-brando',
      p1ActiveEnergies: ['ELECTRIC', 'ELECTRIC'],
      p1Hand: ['char-gray-fly', 'stand-hermit-purple'],
      p2ActiveId: 'char-wang-chan', // 90 HP -> 1-shot by Space Ripper Stingy Eyes (90 dmg)
      p2BenchIds: ['char-dio'], // 160 HP
      phase: 'COMBAT',
    });
    gfState = mustDispatch(gfState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-space-ripper-stingy-eyes',
    });
    if (gfState.pendingPrompt?.kind === 'CHOOSE_PRIZE_CARD') {
      gfState = mustDispatch(gfState, {
        type: 'RESPOND_PROMPT',
        playerId: 'P1',
        response: { kind: 'CHOOSE_PRIZE_CARD', prizeIndex: 0 },
      });
    }
    // P1 KO'd Wang Chan -> P1 turn ended -> koEnemyLastTurn is now true!
    expect(gfState.players.P1.koEnemyLastTurn).toBe(true);

    // P2 ends turn -> P1 plays Gray Fly to bench -> triggers Asesinato en Masa (+20 next attack!)
    gfState = mustDispatch(gfState, { type: 'END_TURN', playerId: 'P2' });
    gfState = mustDispatch(gfState, { type: 'PLAY_TO_BENCH', playerId: 'P1', handIndex: 0 });
    const grayFly = gfState.players.P1.bench.find((b) => b.cardId === 'char-gray-fly')!;
    expect(grayFly.grayFlyMassMurderBonus).toBe(true);

    // Equip Hermit Purple (40 dmg) on Gray Fly, move to Active -> deals 40 + 20 = 60 dmg (160 -> 100) and consumes bonus!
    gfState.activePlayerId = 'P1';
    gfState.phase = 'COMBAT';
    gfState.players.P1.active = grayFly;
    grayFly.attachedStand = {
      instanceId: 'st-hp-test',
      cardId: 'stand-hermit-purple',
      evolvedCardIds: [],
      permanentDamageBonus: 0,
      damageDebuff: 0,
    };
    grayFly.attachedEnergies = ['PSYCHIC', 'PSYCHIC'];
    gfState = mustDispatch(gfState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-hermit-purple',
    });
    // DIO had 180 HP (160 + 20 from Wang Chan's Lacayo de DIO!) -> 180 - (40 + 20) = 120 HP
    expect(gfState.players.P2.active!.currentHp).toBe(120);
    expect(gfState.players.P1.active!.grayFlyMassMurderBonus).toBe(false);

    // 2. Tower of Gray — Tower Needle (FIRE, WATER, NATURE, PSYCHIC, LIGHT): HEADS instant KO, TAILS self-stun
    const tgBase = buildControlledBattleState({
      p1ActiveId: 'char-gray-fly',
      p1ActiveStandId: 'stand-tower-of-gray',
      p1ActiveEnergies: ['FIRE', 'WATER', 'NATURE', 'PSYCHIC', 'LIGHT'],
      p2ActiveId: 'char-dio', // 160 HP
      p2BenchIds: ['char-hol-horse'],
      phase: 'COMBAT',
    });
    const afterNeedleHeads = mustDispatch(
      tgBase,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-tower-needle' },
      headsRng,
    );
    expect(afterNeedleHeads.players.P2.discard).toContain('char-dio');
    expect(afterNeedleHeads.players.P2.active!.cardId).toBe('char-hol-horse');

    const afterNeedleTails = mustDispatch(
      tgBase,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-tower-needle' },
      tailsRng,
    );
    expect(afterNeedleTails.players.P2.active!.cardId).toBe('char-dio');
    expect(afterNeedleTails.players.P1.active!.statuses.stunned).toBe(true);
  });

  it('resolves Devo el Maldito Masoquismo (+10 at <= 70 HP, +20 at <= 30 HP) and Ebony Devil (Botella Rota & Lanza)', () => {
    const headsRng = {
      nextFloat: () => 0.1,
      flipCoin: () => 'HEADS' as const,
      shuffle: <T,>(items: readonly T[]) => [...items],
    };
    const tailsRng = {
      nextFloat: () => 0.9,
      flipCoin: () => 'TAILS' as const,
      shuffle: <T,>(items: readonly T[]) => [...items],
    };

    const makeDevoState = (hp: number) => {
      const s = buildControlledBattleState({
        p1ActiveId: 'char-devo-el-maldito', // 110 HP, DG 4
        p1ActiveStandId: 'stand-ebony-devil', // DG 4, Botella Rota (20) & Lanza (60 + coin)
        p1ActiveEnergies: ['COLORLESS', 'COLORLESS', 'COLORLESS'],
        p2ActiveId: 'char-dio', // 160 HP
        phase: 'COMBAT',
      });
      s.players.P1.active!.currentHp = hp;
      return s;
    };

    // At 110 HP -> Botella Rota deals 20 (+0 bonus -> 140 HP)
    const atFull = mustDispatch(makeDevoState(110), {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-botella-rota',
    });
    expect(atFull.players.P2.active!.currentHp).toBe(140);

    // At 70 HP -> Botella Rota deals 20 + 10 = 30 (130 HP)
    const at70 = mustDispatch(makeDevoState(70), {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-botella-rota',
    });
    expect(at70.players.P2.active!.currentHp).toBe(130);

    // At 30 HP -> Lanza deals 60 + 20 = 80 (80 HP); HEADS stuns, TAILS bleeds
    const lanzaHeads = mustDispatch(
      makeDevoState(30),
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-lanza' },
      headsRng,
    );
    expect(lanzaHeads.players.P2.active!.currentHp).toBe(80);
    expect(lanzaHeads.players.P2.active!.statuses.stunned).toBe(true);

    const lanzaTails = mustDispatch(
      makeDevoState(30),
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-lanza' },
      tailsRng,
    );
    expect(lanzaTails.players.P2.active!.currentHp).toBe(80);
    expect(lanzaTails.players.P2.active!.statuses.bleedStacks).toHaveLength(1);
  });

  it('resolves Forever (Primate Avanzado), Strength (A la Deriva), "Capitán Tenille" (Apnea Inhumana) & Dark Blue Moon (Percebes)', () => {
    const headsRng = {
      nextFloat: () => 0.1,
      flipCoin: () => 'HEADS' as const,
      shuffle: <T,>(items: readonly T[]) => [...items],
    };

    // 1. "Capitán Tenille" moves from Bench -> Active (Turn 2), equips Strength, attacks with A la Deriva (20 dmg)
    //    and retreats back to Bench in <= 3 turns -> gains +10 permanent damage!
    //    Meanwhile Forever is swapped in from Bench for Tenille -> triggers Primate Avanzado (+30 permanent max & current HP: 100 -> 130)!
    let state = buildControlledBattleState({
      p1ActiveId: 'char-forever', // 100 HP, DG 3
      p1BenchIds: ['char-capitan-tenille'], // 110 HP, DG 3
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });
    state.turnNumber = 2;
    state.players.P1.bench[0]!.attachedStand = {
      instanceId: 'std-str-1',
      cardId: 'stand-strength',
      evolvedCardIds: [],
      permanentDamageBonus: 0,
      damageDebuff: 0,
    };
    state.players.P1.bench[0]!.attachedEnergies = ['WATER'];

    // Swap Tenille from Bench -> Active (ends P1 turn -> P2 ends -> P1 turn 4, elapsed = 2 turns <= 3)
    const tenilleId = state.players.P1.bench[0]!.instanceId;
    state = mustDispatch(state, {
      type: 'SWAP_ACTIVE_WITH_BENCH',
      playerId: 'P1',
      benchInstanceId: tenilleId,
    });
    expect(state.players.P1.active!.cardId).toBe('char-capitan-tenille');
    expect(state.players.P1.active!.tenilleEnteredActiveFromBenchTurn).toBe(2);

    // Advance P2's turn -> back to P1 Turn 4
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-a-la-deriva', // 20 dmg + retreats Tenille to bench, bringing Forever in!
    });

    // DIO took 20 dmg (160 -> 140), Forever is now Active with 130 HP (+30 permanent), Tenille is on Bench with +10 permanent dmg!
    expect(state.players.P2.active!.currentHp).toBe(140);
    expect(state.players.P1.active!.cardId).toBe('char-forever');
    expect(state.players.P1.active!.currentHp).toBe(130);
    expect(state.players.P1.active!.foreverHpBonus).toBe(30);
    const tenilleOnBench = state.players.P1.bench.find((b) => b.cardId === 'char-capitan-tenille')!;
    expect(tenilleOnBench.tenilleDamageBonus).toBe(10);

    // 2. Dark Blue Moon — Percebes (WATER, WATER, COLORLESS): 50 base + 2x20 on 2 HEADS + Stunned (+10 from Tenille's Apnea Inhumana = 100!)
    const dbmState = buildControlledBattleState({
      p1ActiveId: 'char-capitan-tenille',
      p1ActiveStandId: 'stand-dark-blue-moon',
      p1ActiveEnergies: ['WATER', 'WATER', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    dbmState.players.P1.active!.tenilleDamageBonus = 10;
    const afterPercebes = mustDispatch(
      dbmState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-percebes' },
      headsRng,
    );
    // 50 base + 40 (2 HEADS * 20) + 10 (Apnea Inhumana) = 100 dmg -> 160 - 100 = 60 HP + Stunned!
    expect(afterPercebes.players.P2.active!.currentHp).toBe(60);
    expect(afterPercebes.players.P2.active!.statuses.stunned).toBe(true);
  });

  it('resolves Rubber Soul (120 HP, DG 3): Narcisismo (+10 permanent HP per enemy bench character at the moment of playing)', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-hol-horse',
      p1Hand: ['char-rubber-soul'],
      p2ActiveId: 'char-jotaro-kujo',
      p2BenchIds: ['char-muhammad-avdol', 'char-iggy'], // 2 enemy bench characters -> +20 HP!
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, {
      type: 'PLAY_TO_BENCH',
      playerId: 'P1',
      handIndex: 0,
    });

    const rubberSoul = state.players.P1.bench.find((b) => b.cardId === 'char-rubber-soul')!;
    expect(rubberSoul).toBeDefined();
    expect(rubberSoul.rubberSoulHpBonus).toBe(20);
    expect(rubberSoul.currentHp).toBe(140); // 120 base + 20 (2 enemy bench chars)

    // Snapshot check: if enemy bench count changes later, Rubber Soul keeps its +20 bonus
    state.players.P2.bench = [];
    expect(rubberSoul.currentHp).toBe(140);
    expect(rubberSoul.rubberSoulHpBonus).toBe(20);
  });

  it('resolves Yellow Temperance (DG 3): Asimilación (+20 heal on KO), Defensa Física (caps next enemy attack to 10 dmg), and Réplica de Apariencia (swaps Active with hand character)', () => {
    // 1. Asimilación (2 Colorless, 30 dmg): KOs 30 HP enemy -> heals attacker +20 HP (80 -> 100)
    let asymState = buildControlledBattleState({
      p1ActiveId: 'char-rubber-soul',
      p1ActiveStandId: 'stand-yellow-temperance',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p2ActiveId: 'char-hol-horse',
      p2BenchIds: ['char-mariah'],
      phase: 'COMBAT',
    });
    asymState.players.P1.active!.currentHp = 80;
    asymState.players.P2.active!.currentHp = 30;

    asymState = mustDispatch(asymState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-asimilacion',
    });
    expect(asymState.players.P1.active!.currentHp).toBe(100); // healed +20 on KO!

    // 2. Defensa Física (2 Colorless + 1 Psychic): next enemy attack deals max 10 dmg (60 -> 10)
    let defState = buildControlledBattleState({
      p1ActiveId: 'char-rubber-soul', // 120 HP
      p1ActiveStandId: 'stand-yellow-temperance',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS', 'PSYCHIC'],
      p2ActiveId: 'char-jotaro-kujo',
      p2ActiveStandId: 'stand-star-platinum',
      p2ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'PSYCHIC'],
      phase: 'COMBAT',
    });
    defState = mustDispatch(defState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-defensa-fisica',
    });
    expect(defState.players.P1.active!.nextIncomingAttackDamageCap).toBe(10);

    // P2 attacks with Ora Ora (60 dmg) -> capped to 10 dmg (120 -> 110)!
    defState = mustDispatch(defState, { type: 'ENTER_COMBAT_PHASE', playerId: 'P2' });
    defState = mustDispatch(defState, {
      type: 'USE_ATTACK',
      playerId: 'P2',
      attackId: 'atk-ora-ora',
    });
    expect(defState.players.P1.active!.currentHp).toBe(110);
    expect(defState.players.P1.active!.nextIncomingAttackDamageCap).toBeNull();

    // 3. Réplica de Apariencia (2 Colorless + 2 Psychic): swaps Active with character from hand
    let swapState = buildControlledBattleState({
      p1ActiveId: 'char-hol-horse',
      p1ActiveStandId: 'stand-yellow-temperance',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS', 'PSYCHIC', 'PSYCHIC'],
      p1Hand: ['char-rubber-soul'],
      p2ActiveId: 'char-jotaro-kujo',
      p2BenchIds: ['char-iggy'], // 1 bench -> Rubber Soul triggers Narcisismo (+10 HP -> 130)!
      phase: 'COMBAT',
    });
    swapState = mustDispatch(swapState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-replica-de-apariencia',
    });
    expect(swapState.players.P1.active!.cardId).toBe('char-rubber-soul');
    expect(swapState.players.P1.active!.currentHp).toBe(130);
    expect(swapState.players.P1.hand).toContain('char-hol-horse');
    expect(swapState.players.P1.hand).toContain('stand-yellow-temperance');
  });

  it('resolves J. Geil (100 HP, DG 3): Crueldad Absoluta (+10 Stand attack dmg when enemy active has <= 50 HP, from Active or Bench)', () => {
    // 1. Enemy at 60 HP (> 50) -> Asimilación deals base 30 dmg (60 -> 30)
    let stateHigh = buildControlledBattleState({
      p1ActiveId: 'char-j-geil',
      p1ActiveStandId: 'stand-yellow-temperance',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p2ActiveId: 'char-dio',
      phase: 'COMBAT',
    });
    stateHigh.players.P2.active!.currentHp = 60;
    stateHigh = mustDispatch(stateHigh, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-asimilacion',
    });
    expect(stateHigh.players.P2.active!.currentHp).toBe(30); // 60 - 30 (no bonus)

    // 2. Enemy at 50 HP (<= 50) with J. Geil on Bench supporting Rubber Soul + Yellow Temperance -> 30 + 10 = 40 dmg (50 -> 10)
    let stateLow = buildControlledBattleState({
      p1ActiveId: 'char-rubber-soul',
      p1ActiveStandId: 'stand-yellow-temperance',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p1BenchIds: ['char-j-geil'],
      p2ActiveId: 'char-dio',
      phase: 'COMBAT',
    });
    stateLow.players.P2.active!.currentHp = 50;
    stateLow = mustDispatch(stateLow, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-asimilacion',
    });
    expect(stateLow.players.P2.active!.currentHp).toBe(10); // 50 - (30 + 10)
  });

  it('resolves Hanged Man (DG 3): Ataque Reflejo (+30 dmg if mirrored character on board) and Cuchillos de Muñeca (80 dmg + Bleed on HEADS)', () => {
    const headsRng = {
      nextFloat: () => 0.1,
      flipCoin: () => 'HEADS' as const,
      shuffle: <T,>(items: readonly T[]) => [...items],
    };

    // 1. Ataque Reflejo without mirrored character -> 30 dmg (160 -> 130)
    let noMirror = buildControlledBattleState({
      p1ActiveId: 'char-j-geil',
      p1ActiveStandId: 'stand-hanged-man',
      p1ActiveEnergies: ['LIGHT', 'LIGHT'],
      p1BenchIds: ['char-hol-horse'],
      p2ActiveId: 'char-dio', // 160 HP
      p2BenchIds: ['char-iggy'],
      phase: 'COMBAT',
    });
    noMirror = mustDispatch(noMirror, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-ataque-reflejo-manipulacion-luz',
    });
    expect(noMirror.players.P2.active!.currentHp).toBe(130);

    // 2. Ataque Reflejo WITH mirrored character (Hol Horse on P1 bench & P2 bench) -> 30 + 30 = 60 dmg (160 -> 100)
    let withMirror = buildControlledBattleState({
      p1ActiveId: 'char-j-geil',
      p1ActiveStandId: 'stand-hanged-man',
      p1ActiveEnergies: ['LIGHT', 'LIGHT'],
      p1BenchIds: ['char-hol-horse'],
      p2ActiveId: 'char-dio', // 160 HP
      p2BenchIds: ['char-hol-horse'],
      phase: 'COMBAT',
    });
    withMirror = mustDispatch(withMirror, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-ataque-reflejo-manipulacion-luz',
    });
    expect(withMirror.players.P2.active!.currentHp).toBe(100);

    // 3. Cuchillos de Muñeca (3 Colorless, 80 dmg + Bleed on HEADS) -> 160 - 80 = 80 HP + Bleed
    let knives = buildControlledBattleState({
      p1ActiveId: 'char-j-geil',
      p1ActiveStandId: 'stand-hanged-man',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    knives = mustDispatch(
      knives,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-cuchillos-de-muneca' },
      headsRng,
    );
    expect(knives.players.P2.active!.currentHp).toBe(80);
    expect(knives.players.P2.active!.statuses.bleedStacks).toHaveLength(1);
  });

  it('resolves Nena (100 HP, DG 3): Seducción (steals 1 energy of any type from enemy active, or steals 1 card from enemy deck if none)', () => {
    // 1. Enemy active has FIRE energy -> Nena steals it onto herself
    let energyStealState = buildControlledBattleState({
      p1ActiveId: 'char-hol-horse',
      p1Hand: ['char-nena'],
      p2ActiveId: 'char-dio',
      p2ActiveEnergies: ['FIRE'],
      phase: 'PREPARATION',
    });
    energyStealState = mustDispatch(energyStealState, {
      type: 'PLAY_TO_BENCH',
      playerId: 'P1',
      handIndex: 0,
    });
    const nena1 = energyStealState.players.P1.bench.find((b) => b.cardId === 'char-nena')!;
    expect(nena1.attachedEnergies).toEqual(['FIRE']);
    expect(energyStealState.players.P2.active!.attachedEnergies).toHaveLength(0);

    // 2. Enemy active has 0 energies -> Nena steals top card of enemy deck into P1's hand
    let deckStealState = buildControlledBattleState({
      p1ActiveId: 'char-hol-horse',
      p1Hand: ['char-nena'],
      p2ActiveId: 'char-dio',
      p2ActiveEnergies: [],
      p2Deck: ['item-comida-de-tonio', 'energy-psychic', 'energy-water'],
      phase: 'PREPARATION',
    });
    deckStealState = mustDispatch(deckStealState, {
      type: 'PLAY_TO_BENCH',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(deckStealState.players.P1.hand).toContain('item-comida-de-tonio');
    // P1 stole item-comida-de-tonio, then PLAY_TO_BENCH ended P1's turn so P2 drew energy-psychic -> energy-water remains!
    expect(deckStealState.players.P2.deck).toEqual(['energy-water']);
  });

  it('resolves Empress (DG 3): Parasitismo (PSYCHIC + NATURE, 40 dmg + heals active character for 10 HP)', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-nena', // 100 HP, DG 3
      p1ActiveStandId: 'stand-empress',
      p1ActiveEnergies: ['PSYCHIC', 'NATURE'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    // Damage Nena first so healing is observable (100 -> 70)
    state.players.P1.active!.currentHp = 70;

    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-parasitismo',
    });

    // Deals 40 damage to DIO (160 -> 120) and heals Nena by 10 HP (70 -> 80)
    expect(state.players.P2.active!.currentHp).toBe(120);
    expect(state.players.P1.active!.currentHp).toBe(80);
  });

  it('resolves Zeta Zeta (90 HP, DG 3): COBARDE discards Zeta Zeta from hand during PREPARATION and draws 2 extra cards without ending the turn', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-hol-horse',
      p1Hand: ['char-zeta-zeta'],
      p1Deck: ['energy-fire', 'stand-wheel-of-fortune', 'energy-colorless'],
      p2ActiveId: 'char-dio',
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, {
      type: 'USE_HAND_ABILITY',
      playerId: 'P1',
      handIndex: 0,
    });

    expect(state.activePlayerId).toBe('P1');
    expect(state.phase).toBe('PREPARATION');
    expect(state.players.P1.discard).toContain('char-zeta-zeta');
    expect(state.players.P1.hand).toEqual(['energy-fire', 'stand-wheel-of-fortune']);
    expect(state.players.P1.deck).toEqual(['energy-colorless']);
  });

  it('resolves Wheel Of Fortune (DG 3): Balas de Gasolina (COLORLESS + FIRE, 50 dmg + Burn on heads) and Comunicación por Radio (2 COLORLESS, draws 1 card)', () => {
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };

    // 1. Balas de Gasolina (HEADS -> 50 dmg + Burn!)
    let burnState = buildControlledBattleState({
      p1ActiveId: 'char-zeta-zeta',
      p1ActiveStandId: 'stand-wheel-of-fortune',
      p1ActiveEnergies: ['COLORLESS', 'FIRE'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    burnState = mustDispatch(
      burnState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-balas-de-gasolina' },
      headsRng,
    );
    expect(burnState.players.P2.active!.currentHp).toBe(110); // 160 - 50
    expect(burnState.players.P2.active!.statuses.burn?.active).toBe(true);

    // 2. Balas de Gasolina (TAILS -> 50 dmg, no Burn)
    let noBurnState = buildControlledBattleState({
      p1ActiveId: 'char-zeta-zeta',
      p1ActiveStandId: 'stand-wheel-of-fortune',
      p1ActiveEnergies: ['COLORLESS', 'FIRE'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    noBurnState = mustDispatch(
      noBurnState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-balas-de-gasolina' },
      tailsRng,
    );
    expect(noBurnState.players.P2.active!.currentHp).toBe(110);
    expect(noBurnState.players.P2.active!.statuses.burn).toBeNull();

    // 3. Comunicación por Radio (2 COLORLESS -> draws 1 card)
    let radioState = buildControlledBattleState({
      p1ActiveId: 'char-zeta-zeta',
      p1ActiveStandId: 'stand-wheel-of-fortune',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p1Hand: [],
      p1Deck: ['item-suministros-speedwagon', 'energy-fire'],
      p2ActiveId: 'char-dio',
      phase: 'COMBAT',
    });
    radioState = mustDispatch(radioState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-comunicacion-por-radio',
    });
    expect(radioState.players.P1.hand).toContain('item-suministros-speedwagon');
  });

  it('resolves Enyaba Geil (90 HP, DG 4): Lacaya de DIO grants +40 HP to bench DIO when Enyaba is KO’d', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-dio-brando',
      p1ActiveEnergies: ['ELECTRIC', 'ELECTRIC'],
      p2ActiveId: 'char-enyaba-geil', // 90 HP
      p2BenchIds: ['char-dio'], // 160 HP
      phase: 'COMBAT',
    });

    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-space-ripper-stingy-eyes', // guaranteed 90 dmg -> KOs Enyaba!
    });

    // DIO auto-promotes from bench with +40 HP bonus (160 -> 200 HP)!
    expect(state.players.P2.active!.cardId).toBe('char-dio');
    expect(state.players.P2.active!.currentHp).toBe(200);
    expect(state.players.P2.active!.wangChanHpBonus).toBe(40);
  });

  it('resolves Justice (DG 4): Cuchillos Ilusorios (40 dmg + Bleed on heads) and Control por Heridas (forces bleeding opponent to hit themselves with their own attack)', () => {
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };

    // 1. Cuchillos Ilusorios on HEADS -> 40 dmg + Bleed
    let state = buildControlledBattleState({
      p1ActiveId: 'char-enyaba-geil',
      p1ActiveStandId: 'stand-justice',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'COLORLESS'],
      p2ActiveId: 'char-jotaro-kujo', // 140 HP
      p2ActiveStandId: 'stand-star-platinum', // Ora Ora (60 dmg)
      phase: 'COMBAT',
    });

    state = mustDispatch(
      state,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-cuchillos-ilusorios' },
      headsRng,
    );
    expect(state.players.P2.active!.currentHp).toBe(100); // 140 - 40
    expect(state.players.P2.active!.statuses.bleedStacks).toHaveLength(1);

    // 2. Control por Heridas while opponent is bleeding -> prompts CHOOSE_ENEMY_STAND_ATTACK -> executes Ora Ora (60 dmg) against Jotaro!
    let controlState = buildControlledBattleState({
      p1ActiveId: 'char-enyaba-geil',
      p1ActiveStandId: 'stand-justice',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'COLORLESS'],
      p2ActiveId: 'char-jotaro-kujo', // 140 HP
      p2ActiveStandId: 'stand-star-platinum',
      phase: 'COMBAT',
    });
    controlState.players.P2.active!.statuses.bleedStacks.push({ turnsRemaining: 3, damagePerTurn: 10 });

    controlState = mustDispatch(controlState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-control-por-heridas',
    });
    expect(controlState.pendingPrompt?.kind).toBe('CHOOSE_ENEMY_STAND_ATTACK');

    controlState = mustDispatch(controlState, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'CHOOSE_ENEMY_STAND_ATTACK', attackId: 'atk-ora-ora' },
    });
    expect(controlState.players.P2.active!.currentHp).toBe(80); // 140 - 60

    // 3. Control por Heridas when opponent is NOT bleeding -> fizzles cleanly without prompt
    let noBleedState = buildControlledBattleState({
      p1ActiveId: 'char-enyaba-geil',
      p1ActiveStandId: 'stand-justice',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'COLORLESS'],
      p2ActiveId: 'char-jotaro-kujo', // 140 HP, no bleed
      p2ActiveStandId: 'stand-star-platinum',
      phase: 'COMBAT',
    });
    noBleedState = mustDispatch(noBleedState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-control-por-heridas',
    });
    expect(noBleedState.pendingPrompt).toBeNull();
    expect(noBleedState.players.P2.active!.currentHp).toBe(140);
  });

  it('resolves Steely Dan (110 HP, DG 3): Osadía draws 1 extra card per enemy bench character on entry', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-hol-horse',
      p1Hand: ['char-steely-dan'],
      p1Deck: ['energy-nature', 'stand-lovers', 'energy-psychic', 'energy-colorless'],
      p2ActiveId: 'char-jotaro-kujo',
      p2BenchIds: ['char-iggy', 'char-muhammad-avdol'], // 2 enemy bench characters -> draw 2!
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, {
      type: 'PLAY_TO_BENCH',
      playerId: 'P1',
      handIndex: 0,
    });

    expect(state.players.P1.hand).toEqual(['energy-nature', 'stand-lovers']);
    expect(state.players.P1.deck).toEqual(['energy-psychic', 'energy-colorless']);
  });

  it('resolves Lovers (DG 3): Clones de Deshecho Orgánico (1 NATURE, 30 dmg) and Sincronización del Dolor (reflects next incoming attack damage +10)', () => {
    // 1. Clones de Deshecho Orgánico (30 dmg)
    let atkState = buildControlledBattleState({
      p1ActiveId: 'char-steely-dan',
      p1ActiveStandId: 'stand-lovers',
      p1ActiveEnergies: ['NATURE'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    atkState = mustDispatch(atkState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-clones-de-deshecho-organico',
    });
    expect(atkState.players.P2.active!.currentHp).toBe(130); // 160 - 30

    // 2. Sincronización del Dolor -> opponent attacks for 50 -> Steely Dan takes 50 (110 -> 60) and reflects 60 (50 + 10) back!
    let reflectState = buildControlledBattleState({
      p1ActiveId: 'char-steely-dan', // 110 HP
      p1ActiveStandId: 'stand-lovers',
      p1ActiveEnergies: ['NATURE', 'PSYCHIC', 'COLORLESS'],
      p2ActiveId: 'char-dio-brando', // 140 HP
      p2ActiveEnergies: ['ELECTRIC', 'ELECTRIC'],
      phase: 'COMBAT',
    });
    reflectState = mustDispatch(reflectState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-sincronizacion-del-dolor',
    });
    expect(reflectState.players.P1.active!.reflectNextAttackBonus).toBe(10);

    // P2 attacks with Space Ripper Stingy Eyes (90 dmg) -> Steely Dan takes 90 (110 -> 20) and reflects 100 (90 + 10) to Dio Brando (140 -> 40)!
    reflectState = mustDispatch(reflectState, { type: 'ENTER_COMBAT_PHASE', playerId: 'P2' });
    reflectState = mustDispatch(reflectState, {
      type: 'USE_ATTACK',
      playerId: 'P2',
      attackId: 'atk-space-ripper-stingy-eyes',
    });
    expect(reflectState.players.P1.active!.currentHp).toBe(20);
    expect(reflectState.players.P1.active!.reflectNextAttackBonus).toBeNull();
    expect(reflectState.players.P2.active!.currentHp).toBe(40); // 140 - 100
  });

  it('resolves Arabia Fats (100 HP, DG 3, Escondite) and The Sun (DG 3, Calor Sofocante & Rayos de Energía Solar)', () => {
    // 1. Arabia Fats — Escondite: HEADS shuffles own deck; TAILS shuffles opponent deck
    const p1DeckOrder = ['energy-fire', 'energy-water', 'energy-psychic', 'energy-electric', 'energy-light'];
    const p2DeckOrder = ['item-comida-de-tonio', 'item-pluck', 'item-clackers', 'energy-nature', 'energy-colorless'];

    let shuffleCountP1 = 0;
    let shuffleCountP2 = 0;
    const headsShuffleRng = {
      ...createSeededRng(77),
      flipCoin: () => 'HEADS' as const,
      shuffle: <T,>(items: readonly T[]): T[] => {
        shuffleCountP1++;
        return [...items].reverse();
      },
    };
    let stateHeads = buildControlledBattleState({
      p1ActiveId: 'char-hol-horse',
      p1Hand: ['char-arabia-fats'],
      p1Deck: p1DeckOrder,
      p2ActiveId: 'char-dio',
      p2Deck: p2DeckOrder,
      phase: 'PREPARATION',
    });
    stateHeads = mustDispatch(
      stateHeads,
      { type: 'PLAY_TO_BENCH', playerId: 'P1', handIndex: 0 },
      headsShuffleRng,
    );
    expect(shuffleCountP1).toBe(1);
    expect(stateHeads.players.P1.deck).toEqual([...p1DeckOrder].reverse());

    const tailsShuffleRng = {
      ...createSeededRng(77),
      flipCoin: () => 'TAILS' as const,
      shuffle: <T,>(items: readonly T[]): T[] => {
        shuffleCountP2++;
        return [...items].reverse();
      },
    };
    let stateTails = buildControlledBattleState({
      p1ActiveId: 'char-hol-horse',
      p1Hand: ['char-arabia-fats'],
      p1Deck: p1DeckOrder,
      p2ActiveId: 'char-dio',
      p2Deck: p2DeckOrder,
      phase: 'PREPARATION',
    });
    stateTails = mustDispatch(
      stateTails,
      { type: 'PLAY_TO_BENCH', playerId: 'P1', handIndex: 0 },
      tailsShuffleRng,
    );
    expect(shuffleCountP2).toBe(1);
    // P2 deck was reversed, then P2 drew the new top card (energy-colorless) on turn start
    expect(stateTails.players.P2.hand).toContain('energy-colorless');

    // 2. The Sun — Calor Sofocante (2 Colorless, 30 dmg): HEADS discards 1 enemy WATER energy on field
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };
    let heatState = buildControlledBattleState({
      p1ActiveId: 'char-arabia-fats',
      p1ActiveStandId: 'stand-the-sun',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      p2ActiveEnergies: ['WATER', 'PSYCHIC'],
      phase: 'COMBAT',
    });
    heatState = mustDispatch(
      heatState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-calor-sofocante' },
      headsRng,
    );
    expect(heatState.players.P2.active!.currentHp).toBe(130); // 160 - 30
    expect(heatState.players.P2.active!.attachedEnergies).toEqual(['PSYCHIC']);
    expect(heatState.players.P2.discard).toContain('energy-water');

    // 3. The Sun — Rayos de Energía Solar (2 Fire, 60 dmg): TAILS inflicts BURN
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };
    let raysState = buildControlledBattleState({
      p1ActiveId: 'char-arabia-fats',
      p1ActiveStandId: 'stand-the-sun',
      p1ActiveEnergies: ['FIRE', 'FIRE'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    raysState = mustDispatch(
      raysState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-rayos-de-energia-solar' },
      tailsRng,
    );
    expect(raysState.players.P2.active!.currentHp).toBe(100); // 160 - 60
    expect(raysState.players.P2.active!.statuses.burn.active).toBe(true);
  });

  it('supports Location cards (max 1 copy, PLAY_LOCATION, affects both players) and Mansión De Los Joestar (+10 HP & +10 dmg to Joestars and their Stands, pre-active in Part 1 Mansion stages)', () => {
    // 1. Asset file exists on disk
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(
        path.join(projectRoot, 'public', 'assets', 'cards', 'locations', 'mansion-de-los-joestar.png'),
      ),
    ).toBe(true);

    // 2. Deck validation enforces max 1 copy per Location card
    const dupDeck = [
      'char-jonathan-joestar',
      'loc-mansion-de-los-joestar',
      'loc-mansion-de-los-joestar',
      ...Array.from({ length: 43 }, () => 'energy-electric'),
    ];
    const val = validateDeck(dupDeck);
    expect(val.errors.some((e) => e.code === 'COPY_LIMIT_EXCEEDED')).toBe(true);

    // 3. Playing Mansión De Los Joestar boosts BOTH P1 and P2 Joestars (+10 HP & +10 dmg) without boosting non-Joestars (DIO)
    let state = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar', // 130 HP Joestar
      p1Hand: ['loc-mansion-de-los-joestar', 'loc-ogre-street'],
      p1ActiveEnergies: ['COLORLESS'],
      p2ActiveId: 'char-dio-brando', // 140 HP non-Joestar
      p2BenchIds: ['char-joseph-joestar'], // 120 HP Joestar on opponent's bench!
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(state.phase).toBe('PREPARATION'); // Playing a Location does NOT end the turn
    expect(state.activeLocation?.cardId).toBe('loc-mansion-de-los-joestar');
    // Cannot play a second Location in the same turn!
    const secondLocRes = dispatchAction(state, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(secondLocRes.ok).toBe(false);
    expect(secondLocRes.error).toContain('Solo puedes jugar 1 carta de Lugar por turno');
    expect(state.players.P1.active!.currentHp).toBe(140); // 130 + 10
    expect(state.players.P2.active!.currentHp).toBe(140); // Dio Brando unchanged!
    expect(state.players.P2.bench[0]!.currentHp).toBe(130); // Opponent's Joseph Joestar ALSO gets +10 HP!

    // Attack with Jonathan's Zoom Punch (base 20 + 10 Mansion = 30 dmg -> Dio 140 -> 110)
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-zoom-punch',
    });
    expect(state.players.P2.active!.currentHp).toBe(110);

    // 4. Campaign Part 1 Mansion stages (p1-s1, p1-s2, p1-s4, p1-s5) start with Mansión De Los Joestar already active!
    const part1 = CAMPAIGN_PARTS.find((p) => p.part === 1)!;
    for (const sid of ['p1-s1', 'p1-s2', 'p1-s4', 'p1-s5']) {
      const stage = part1.stages.find((s) => s.id === sid)!;
      expect(stage.initialLocationId).toBe('loc-mansion-de-los-joestar');
    }
    const ogreStage = part1.stages.find((s) => s.id === 'p1-s3')!;
    expect(ogreStage.initialLocationId).toBe('loc-ogre-street');
  });

  it('supports Ogre Street Location (replaces active Location, pre-active in p1-s3, end-of-turn coin flip Bleed for both players)', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(
        path.join(projectRoot, 'public', 'assets', 'cards', 'locations', 'ogre-street.png'),
      ),
    ).toBe(true);

    let state = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1Hand: ['loc-ogre-street'],
      p2ActiveId: 'char-dio-brando',
      phase: 'PREPARATION',
    });
    state.activeLocation = {
      cardId: 'loc-mansion-de-los-joestar',
      playedBy: 'P2',
    };

    // Playing Ogre Street replaces Mansión de los Joestar (and discards it to P2's discard)
    state = mustDispatch(state, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(state.activeLocation?.cardId).toBe('loc-ogre-street');
    expect(state.players.P2.discard).toContain('loc-mansion-de-los-joestar');

    // End turn: P1 flips HEADS (gets BLEED), P2 flips TAILS (avoids BLEED)
    const flips: ('HEADS' | 'TAILS')[] = ['HEADS', 'TAILS'];
    const seqRng = { ...createSeededRng(1), flipCoin: () => flips.shift() ?? 'TAILS' };
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P1' }, seqRng);
    expect(state.players.P1.active!.statuses.bleedStacks.length).toBe(1);
    expect(state.players.P2.active!.statuses.bleedStacks.length).toBe(0);
  });

  it("supports Windknight's Lot Location (auto-equips (P)luck from both decks on entry, +10 extra damage with (P)luck, pre-active in p1-s8..p1-s13)", () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(
        path.join(projectRoot, 'public', 'assets', 'cards', 'locations', 'windknights-lot.png'),
      ),
    ).toBe(true);

    let state = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1Hand: ['loc-windknights-lot'],
      p1Deck: ['energy-electric', 'item-pluck', 'energy-colorless'],
      p1ActiveEnergies: ['COLORLESS'],
      p2ActiveId: 'char-dio-brando', // 140 HP
      p2Deck: ['item-pluck', 'energy-water'],
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });

    expect(state.activeLocation?.cardId).toBe('loc-windknights-lot');
    // Both players automatically found and equipped (P)luck from their decks!
    expect(state.players.P1.active!.attachedItems.some((it) => it.cardId === 'item-pluck')).toBe(
      true,
    );
    expect(state.players.P2.active!.attachedItems.some((it) => it.cardId === 'item-pluck')).toBe(
      true,
    );
    expect(state.players.P1.deck).not.toContain('item-pluck');
    expect(state.players.P2.deck).not.toContain('item-pluck');

    // Jonathan's Zoom Punch: base 20 + 10 (P)luck + 10 Windknight's Lot = 40 dmg -> Dio 140 -> 100
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-zoom-punch',
    });
    expect(state.players.P2.active!.currentHp).toBe(100);

    // Campaign Part 1 Windknight's Lot stages (p1-s8..p1-s12) start with loc-windknights-lot active, and p1-s13 starts with loc-castillo-de-dio!
    const part1 = CAMPAIGN_PARTS.find((p) => p.part === 1)!;
    for (const sid of ['p1-s8', 'p1-s9', 'p1-s10', 'p1-s11', 'p1-s12']) {
      const stage = part1.stages.find((s) => s.id === sid)!;
      expect(stage.initialLocationId).toBe('loc-windknights-lot');
    }
    expect(part1.stages.find((s) => s.id === 'p1-s13')!.initialLocationId).toBe(
      'loc-castillo-de-dio',
    );
  });

  it('supports Castillo de Dio Location (Vampire Regeneration activates at end of turn even after taking damage)', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(
        path.join(projectRoot, 'public', 'assets', 'cards', 'locations', 'castillo-de-dio.png'),
      ),
    ).toBe(true);

    let state = buildControlledBattleState({
      p1ActiveId: 'char-dio-brando', // 140 HP Vampire with VAMPIRE_REGEN
      p1Hand: ['loc-castillo-de-dio'],
      p2ActiveId: 'char-jonathan-joestar',
      phase: 'PREPARATION',
    });
    // Simulate Dio Brando already took damage this turn
    state.players.P1.active!.currentHp = 100;
    state.players.P1.active!.tookDamageThisTurn = true;

    state = mustDispatch(state, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(state.activeLocation?.cardId).toBe('loc-castillo-de-dio');

    // End P1's turn: Vampire Regeneration MUST still trigger (+10 HP -> 110) despite tookDamageThisTurn === true!
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P1' });
    expect(state.players.P1.active!.currentHp).toBe(110);
  });

  it('supports Transatlántico Rumbo a América Location (end-of-turn Burn coin flip for both players & pre-active in p1-s14/p1-s15)', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(
        path.join(
          projectRoot,
          'public',
          'assets',
          'cards',
          'locations',
          'transatlantico-rumbo-a-america.png',
        ),
      ),
    ).toBe(true);

    let state = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1Hand: ['loc-transatlantico-rumbo-a-america'],
      p2ActiveId: 'char-dio-brando',
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(state.activeLocation?.cardId).toBe('loc-transatlantico-rumbo-a-america');

    // End turn: P1 flips HEADS (gets BURN), P2 flips TAILS (avoids BURN)
    const flips: ('HEADS' | 'TAILS')[] = ['HEADS', 'TAILS'];
    const seqRng = { ...createSeededRng(1), flipCoin: () => flips.shift() ?? 'TAILS' };
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P1' }, seqRng);
    expect(state.players.P1.active!.statuses.burn?.active).toBe(true);
    expect(state.players.P2.active!.statuses.burn).toBeNull();

    // Campaign Part 1 ship stages (p1-s14, p1-s15) start with loc-transatlantico-rumbo-a-america active!
    const part1 = CAMPAIGN_PARTS.find((p) => p.part === 1)!;
    expect(part1.stages.find((s) => s.id === 'p1-s14')!.initialLocationId).toBe(
      'loc-transatlantico-rumbo-a-america',
    );
    expect(part1.stages.find((s) => s.id === 'p1-s15')!.initialLocationId).toBe(
      'loc-transatlantico-rumbo-a-america',
    );
  });

  it('supports Nueva York Location (all characters can retreat to bench without ending the turn)', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(path.join(projectRoot, 'public', 'assets', 'cards', 'locations', 'nueva-york.png')),
    ).toBe(true);

    let state = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1BenchIds: ['char-caesar-zeppeli'],
      p1Hand: ['loc-nueva-york'],
      p2ActiveId: 'char-straizo-vampiro',
      p2BenchIds: ['char-donovan'],
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(state.activeLocation?.cardId).toBe('loc-nueva-york');

    // P1 (Jonathan, who does NOT have Nigerundayo) swaps to bench WITHOUT ending the turn!
    state = mustDispatch(state, {
      type: 'SWAP_ACTIVE_WITH_BENCH',
      playerId: 'P1',
      benchInstanceId: state.players.P1.bench[0]!.instanceId,
    });
    expect(state.activePlayerId).toBe('P1');
    expect(state.phase).toBe('PREPARATION');
    expect(state.players.P1.active!.cardId).toBe('char-caesar-zeppeli');

    // End P1 turn -> P2 also benefits symmetrically from Nueva York!
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P1' });
    expect(state.activePlayerId).toBe('P2');
    state = mustDispatch(state, {
      type: 'SWAP_ACTIVE_WITH_BENCH',
      playerId: 'P2',
      benchInstanceId: state.players.P2.bench[0]!.instanceId,
    });
    expect(state.activePlayerId).toBe('P2');
    expect(state.phase).toBe('PREPARATION');
    expect(state.players.P2.active!.cardId).toBe('char-donovan');

    // Campaign Part 2 New York stages (p2-s1, p2-s2, p2-s3) start with loc-nueva-york active!
    const part2 = CAMPAIGN_PARTS.find((p) => p.part === 2)!;
    expect(part2.stages.find((s) => s.id === 'p2-s1')!.initialLocationId).toBe('loc-nueva-york');
    expect(part2.stages.find((s) => s.id === 'p2-s2')!.initialLocationId).toBe('loc-nueva-york');
    expect(part2.stages.find((s) => s.id === 'p2-s3')!.initialLocationId).toBe('loc-nueva-york');
  });

  it('supports México Location (disables Vampire Regeneration and grants +10 Electric/Hamon damage vs Vampires & Pillar Men)', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(path.join(projectRoot, 'public', 'assets', 'cards', 'locations', 'mexico.png')),
    ).toBe(true);

    // 1. Disables REGENERACIÓN VAMPÍRICA even when undamaged
    let regenState = buildControlledBattleState({
      p1ActiveId: 'char-dio-brando', // VAMPIRE with VAMPIRE_REGEN
      p1Hand: ['loc-mexico'],
      p2ActiveId: 'char-jonathan-joestar',
      phase: 'PREPARATION',
    });
    regenState.players.P1.active!.currentHp = 80;
    regenState.players.P1.active!.tookDamageThisTurn = false;
    regenState = mustDispatch(regenState, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(regenState.activeLocation?.cardId).toBe('loc-mexico');
    regenState = mustDispatch(regenState, { type: 'END_TURN', playerId: 'P1' });
    // Vampire Regen must NOT heal while México is active!
    expect(regenState.players.P1.active!.currentHp).toBe(80);

    // 2. Grants +10 damage to attacks using ELECTRIC (Hamon / Rayo) energy vs Pillar Men / Vampires
    let dmgState = buildControlledBattleState({
      p1ActiveId: 'char-jonathan-joestar',
      p1ActiveEnergies: ['ELECTRIC', 'ELECTRIC', 'ELECTRIC'],
      p2ActiveId: 'char-dio-brando', // VAMPIRE (120 HP, no dodge or on-hit heal)
      phase: 'COMBAT',
    });
    dmgState.activeLocation = { cardId: 'loc-mexico', playedBy: 'P1' };
    const hpBefore = dmgState.players.P2.active!.currentHp;
    // Jonathan's Sendō Hamon Overdrive costs 3x ELECTRIC and deals 70 base -> +10 from México = 80
    dmgState = mustDispatch(dmgState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-sendo-hamon-overdrive',
    });
    expect(dmgState.players.P2.active!.currentHp).toBe(hpBefore - 80);

    // 3. Campaign Part 2 Mexico stages (p2-s4, p2-s5) start with loc-mexico active!
    const part2 = CAMPAIGN_PARTS.find((p) => p.part === 2)!;
    expect(part2.stages.find((s) => s.id === 'p2-s4')!.initialLocationId).toBe('loc-mexico');
    expect(part2.stages.find((s) => s.id === 'p2-s5')!.initialLocationId).toBe('loc-mexico');
  });

  it('supports Roma Location (+10 HP and +10 attack damage to all Pillar Men)', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(path.join(projectRoot, 'public', 'assets', 'cards', 'locations', 'roma.png')),
    ).toBe(true);

    let state = buildControlledBattleState({
      p1ActiveId: 'char-esidisi', // PILLAR_MAN (140 HP)
      p1ActiveEnergies: ['COLORLESS'],
      p1Hand: ['loc-roma'],
      p2ActiveId: 'char-jonathan-joestar', // 130 HP (non-PILLAR_MAN)
      phase: 'PREPARATION',
    });

    const esidisiBaseHp = state.players.P1.active!.currentHp;
    const jonathanBaseHp = state.players.P2.active!.currentHp;

    state = mustDispatch(state, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(state.activeLocation?.cardId).toBe('loc-roma');
    // Esidisi gains +10 HP, Jonathan does not
    expect(state.players.P1.active!.currentHp).toBe(esidisiBaseHp + 10);
    expect(state.players.P2.active!.currentHp).toBe(jonathanBaseHp);

    // Enter combat and attack with Tentáculos de Carne (20 base + 10 Roma = 30)
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-tentaculos-de-carne',
    });
    expect(state.players.P2.active!.currentHp).toBe(jonathanBaseHp - 30);

    // Campaign Part 2 Rome stages (p2-s6, p2-s7, p2-s8) start with loc-roma active!
    const part2 = CAMPAIGN_PARTS.find((p) => p.part === 2)!;
    expect(part2.stages.find((s) => s.id === 'p2-s6')!.initialLocationId).toBe('loc-roma');
    expect(part2.stages.find((s) => s.id === 'p2-s7')!.initialLocationId).toBe('loc-roma');
    expect(part2.stages.find((s) => s.id === 'p2-s8')!.initialLocationId).toBe('loc-roma');
  });

  it('supports Venecia Location (cleanses Burn on enter, prevents Burn while active, +10 WATER attack damage)', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(path.join(projectRoot, 'public', 'assets', 'cards', 'locations', 'venecia.png')),
    ).toBe(true);

    // 1. Cleanses existing Burn on both sides upon entering
    let state = buildControlledBattleState({
      p1ActiveId: 'char-caesar-zeppeli',
      p1ActiveEnergies: ['WATER', 'WATER'],
      p1Hand: ['loc-venecia'],
      p2ActiveId: 'char-dio-brando',
      p2Hand: ['item-muerte-de-danny'], // item that inflicts BURN
      phase: 'PREPARATION',
    });
    state.players.P1.active!.statuses.burn = { active: true, damagePerTurn: 10 };
    state.players.P2.active!.statuses.burn = { active: true, damagePerTurn: 10 };

    state = mustDispatch(state, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(state.activeLocation?.cardId).toBe('loc-venecia');
    expect(state.players.P1.active!.statuses.burn).toBeNull();
    expect(state.players.P2.active!.statuses.burn).toBeNull();

    // 2. Grants +10 damage to attacks using WATER energy (Caesar Bubble Cutter 50 -> 60)
    const dioHpBefore = state.players.P2.active!.currentHp;
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-bubble-cutter',
    });
    expect(state.players.P2.active!.currentHp).toBe(dioHpBefore - 60);

    // 3. Prevents Burn while Venecia is active (P2 plays Muerte de Danny on P1 -> Burn blocked!)
    expect(state.activePlayerId).toBe('P2');
    const dannyIdx = state.players.P2.hand.indexOf('item-muerte-de-danny');
    state = mustDispatch(state, {
      type: 'PLAY_ITEM',
      playerId: 'P2',
      handIndex: dannyIdx,
    });
    expect(state.players.P1.active!.statuses.burn).toBeNull();

    // 4. Campaign Part 2 Venice palace stage (p2-s12) starts with loc-venecia active!
    const part2 = CAMPAIGN_PARTS.find((p) => p.part === 2)!;
    expect(part2.stages.find((s) => s.id === 'p2-s12')!.initialLocationId).toBe('loc-venecia');
  });

  it('supports Isla Air Supplena Location (end-of-turn draw 1 extra card if Active has >=3 energies)', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(
        path.join(projectRoot, 'public', 'assets', 'cards', 'locations', 'isla-air-supplena.png'),
      ),
    ).toBe(true);

    // 1. With only 2 energies attached -> does NOT draw at end of turn
    let state2 = buildControlledBattleState({
      p1ActiveId: 'char-joseph-joestar',
      p1ActiveEnergies: ['ELECTRIC', 'ELECTRIC'],
      p1Hand: ['loc-isla-air-supplena'],
      p2ActiveId: 'char-esidisi',
      phase: 'PREPARATION',
    });
    state2 = mustDispatch(state2, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(state2.activeLocation?.cardId).toBe('loc-isla-air-supplena');
    const handBefore2 = state2.players.P1.hand.length;
    state2 = mustDispatch(state2, { type: 'END_TURN', playerId: 'P1' });
    expect(state2.players.P1.hand.length).toBe(handBefore2);

    // 2. With 3 energies attached -> draws 1 extra card at end of turn!
    let state3 = buildControlledBattleState({
      p1ActiveId: 'char-joseph-joestar',
      p1ActiveEnergies: ['ELECTRIC', 'ELECTRIC', 'COLORLESS'],
      p1Hand: ['loc-isla-air-supplena'],
      p2ActiveId: 'char-esidisi',
      phase: 'PREPARATION',
    });
    state3 = mustDispatch(state3, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    const handBefore3 = state3.players.P1.hand.length;
    state3 = mustDispatch(state3, { type: 'END_TURN', playerId: 'P1' });
    expect(state3.players.P1.hand.length).toBe(handBefore3 + 1);

    // 3. Campaign Part 2 Air Supplena stages (p2-s9, p2-s10, p2-s11) start with loc-isla-air-supplena!
    const part2 = CAMPAIGN_PARTS.find((p) => p.part === 2)!;
    expect(part2.stages.find((s) => s.id === 'p2-s9')!.initialLocationId).toBe(
      'loc-isla-air-supplena',
    );
    expect(part2.stages.find((s) => s.id === 'p2-s10')!.initialLocationId).toBe(
      'loc-isla-air-supplena',
    );
    expect(part2.stages.find((s) => s.id === 'p2-s11')!.initialLocationId).toBe(
      'loc-isla-air-supplena',
    );
  });

  it('supports Hotel Gessler Location: when a character is KO-ed, owner can move 1 attached energy to a bench ally and Part 2 stages p2-s14/p2-s15 start with it', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(path.join(projectRoot, 'public', 'assets', 'cards', 'locations', 'hotel-gessler.png')),
    ).toBe(true);

    let state = buildControlledBattleState({
      p1ActiveId: 'char-dio',
      p1ActiveStandId: 'stand-the-world',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'PSYCHIC'],
      p2ActiveId: 'char-caesar-zeppeli',
      p2ActiveEnergies: ['WATER', 'LIGHT'],
      p2BenchIds: ['char-joseph-joestar'],
      phase: 'COMBAT',
    });
    state.activeLocation = { cardId: 'loc-hotel-gessler', playedBy: 'P2' };
    state.players.P1.isAi = true; // Auto-draw prize card so Hotel Gessler prompt surfaces immediately
    state.players.P2.active!.currentHp = 30;

    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-muda-muda',
    });

    expect(state.pendingPrompt?.kind).toBe('TRANSFER_KO_ENERGY_TO_BENCH');
    if (state.pendingPrompt?.kind === 'TRANSFER_KO_ENERGY_TO_BENCH') {
      expect(state.pendingPrompt.playerId).toBe('P2');
      expect(state.pendingPrompt.availableEnergies).toEqual(['WATER', 'LIGHT']);
      expect(state.pendingPrompt.eligibleTargetInstanceIds).toHaveLength(1);
      const josephId = state.pendingPrompt.eligibleTargetInstanceIds[0]!;
      // Transfer 'LIGHT' (index 1) to Joseph (who auto-promoted to Active!)
      state = mustDispatch(state, {
        type: 'RESPOND_PROMPT',
        playerId: 'P2',
        response: {
          kind: 'TRANSFER_KO_ENERGY_TO_BENCH',
          energyIndex: 1,
          targetInstanceId: josephId,
        },
      });
    }
    expect(state.pendingPrompt).toBeNull();
    expect(state.players.P2.active?.attachedEnergies).toContain('LIGHT');
    expect(state.players.P2.discard).toContain('energy-water');
    expect(state.players.P2.discard).not.toContain('energy-light');

    // Campaign Part 2 Hotel Gessler stages (p2-s14, p2-s15) start with loc-hotel-gessler
    const part2 = CAMPAIGN_PARTS.find((p) => p.part === 2)!;
    expect(part2.stages.find((s) => s.id === 'p2-s14')!.initialLocationId).toBe('loc-hotel-gessler');
    expect(part2.stages.find((s) => s.id === 'p2-s15')!.initialLocationId).toBe('loc-hotel-gessler');
  });

  it('supports Piedra del Tacón Esqueleto Location: allows both players to attach up to 2 basic energies per turn and Part 2 stages p2-s16/p2-s17 start with it', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(
        path.join(projectRoot, 'public', 'assets', 'cards', 'locations', 'piedra-del-tacon-esqueleto.png'),
      ),
    ).toBe(true);

    let state = buildControlledBattleState({
      p1ActiveId: 'char-joseph-joestar',
      p1Hand: ['loc-piedra-del-tacon-esqueleto', 'energy-light', 'energy-electric', 'energy-water'],
      p2ActiveId: 'char-wamuu',
      phase: 'PREPARATION',
    });

    // Play Piedra del Tacón Esqueleto
    state = mustDispatch(state, {
      type: 'PLAY_LOCATION',
      playerId: 'P1',
      handIndex: 0,
    });
    expect(state.activeLocation?.cardId).toBe('loc-piedra-del-tacon-esqueleto');

    const activeId = state.players.P1.active!.instanceId;
    // Attach 1st basic energy -> succeeds
    state = mustDispatch(state, {
      type: 'ATTACH_ENERGY',
      playerId: 'P1',
      handIndex: 0,
      targetInstanceId: activeId,
    });
    // Attach 2nd basic energy in the SAME turn -> succeeds!
    state = mustDispatch(state, {
      type: 'ATTACH_ENERGY',
      playerId: 'P1',
      handIndex: 0,
      targetInstanceId: activeId,
    });
    expect(state.players.P1.active!.attachedEnergies).toEqual(['LIGHT', 'ELECTRIC']);

    // 3rd basic energy in the same turn -> blocked!
    const thirdRes = dispatchAction(
      state,
      {
        type: 'ATTACH_ENERGY',
        playerId: 'P1',
        handIndex: 0,
        targetInstanceId: activeId,
      },
      createSeededRng(1),
    );
    expect(thirdRes.ok).toBe(false);

    // Campaign Part 2 Skeleton Heel Stone stages (p2-s16, p2-s17) start with it
    const part2 = CAMPAIGN_PARTS.find((p) => p.part === 2)!;
    expect(part2.stages.find((s) => s.id === 'p2-s16')!.initialLocationId).toBe(
      'loc-piedra-del-tacon-esqueleto',
    );
    expect(part2.stages.find((s) => s.id === 'p2-s17')!.initialLocationId).toBe(
      'loc-piedra-del-tacon-esqueleto',
    );
  });

  it('supports Mannish Boy (Geniecillo free bench swap after >=2 draws) and Death 13 (Guadaña + Control del Mundo de los Sueños)', () => {
    // 1. Official PNGs exist on disk
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(path.join(projectRoot, 'public', 'assets', 'cards', 'official', 'mannish-boy.png')),
    ).toBe(true);
    expect(
      fs.existsSync(path.join(projectRoot, 'public', 'assets', 'cards', 'official', 'death-13.png')),
    ).toBe(true);

    // 2. Mannish Boy on bench with <2 cards drawn this turn -> bench swap ends the turn normally
    let normalSwapState = buildControlledBattleState({
      p1ActiveId: 'char-jotaro-kujo',
      p1BenchIds: ['char-mannish-boy', 'char-noriaki-kakyoin'],
      p2ActiveId: 'char-dio',
      phase: 'PREPARATION',
    });
    normalSwapState.players.P1.cardsDrawnThisTurn = 1;
    normalSwapState = mustDispatch(normalSwapState, {
      type: 'SWAP_ACTIVE_WITH_BENCH',
      playerId: 'P1',
      benchInstanceId: normalSwapState.players.P1.bench[1]!.instanceId,
    });
    expect(normalSwapState.activePlayerId).toBe('P2');

    // 3. Mannish Boy on bench with >=2 cards drawn this turn -> Geniecillo swaps WITHOUT ending the turn!
    let freeSwapState = buildControlledBattleState({
      p1ActiveId: 'char-jotaro-kujo',
      p1BenchIds: ['char-mannish-boy', 'char-noriaki-kakyoin'],
      p2ActiveId: 'char-dio',
      phase: 'PREPARATION',
    });
    freeSwapState.players.P1.cardsDrawnThisTurn = 2;
    freeSwapState = mustDispatch(freeSwapState, {
      type: 'SWAP_ACTIVE_WITH_BENCH',
      playerId: 'P1',
      benchInstanceId: freeSwapState.players.P1.bench[0]!.instanceId, // swapping Mannish Boy himself!
    });
    expect(freeSwapState.activePlayerId).toBe('P1');
    expect(freeSwapState.phase).toBe('PREPARATION');
    expect(freeSwapState.players.P1.active!.cardId).toBe('char-mannish-boy');

    // 4. Death 13 — Guadaña deals 30 damage
    let scytheState = buildControlledBattleState({
      p1ActiveId: 'char-mannish-boy',
      p1ActiveStandId: 'stand-death-13',
      p1ActiveEnergies: ['PSYCHIC', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    scytheState = mustDispatch(scytheState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-guadana',
    });
    expect(scytheState.players.P2.active!.currentHp).toBe(130);

    // 5. Death 13 — Control del Mundo de los Sueños (Mundo de los Sueños NOT active): 70 dmg + searches Location from deck
    let dreamSearchState = buildControlledBattleState({
      p1ActiveId: 'char-mannish-boy',
      p1ActiveStandId: 'stand-death-13',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'COLORLESS', 'COLORLESS'],
      p1Deck: ['energy-psychic', 'loc-mansion-de-los-joestar', 'energy-colorless'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    dreamSearchState = mustDispatch(dreamSearchState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-control-del-mundo-de-los-suenos',
    });
    expect(dreamSearchState.players.P2.active!.currentHp).toBe(90); // 160 - 70
    expect(dreamSearchState.players.P1.hand).toContain('loc-mansion-de-los-joestar');
    expect(dreamSearchState.players.P1.deck).not.toContain('loc-mansion-de-los-joestar');

    // 6. Death 13 — Control del Mundo de los Sueños (Mundo de los Sueños IS active): 70 + 20 = 90 dmg, no search
    let dreamActiveState = buildControlledBattleState({
      p1ActiveId: 'char-mannish-boy',
      p1ActiveStandId: 'stand-death-13',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'COLORLESS', 'COLORLESS'],
      p1Deck: ['loc-mansion-de-los-joestar', 'energy-psychic'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    dreamActiveState.activeLocation = {
      cardId: 'loc-mundo-de-los-suenos',
      playedBy: 'P1',
    };
    dreamActiveState = mustDispatch(dreamActiveState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-control-del-mundo-de-los-suenos',
    });
    expect(dreamActiveState.players.P2.active!.currentHp).toBe(70); // 160 - 90
    expect(dreamActiveState.players.P1.hand).not.toContain('loc-mansion-de-los-joestar');
  });

  it('resolves Cameo (120 HP, DG 3): Buceo searches up to 3 Water energies from deck into hand on entry', () => {
    // 1. Deck has 4 Water energies + 1 Psychic -> extracts exactly 3 Water energies into hand
    let state = buildControlledBattleState({
      p1ActiveId: 'char-hol-horse',
      p1Hand: ['char-cameo'],
      p1Deck: ['energy-water', 'energy-psychic', 'energy-water', 'energy-water', 'energy-water'],
      p2ActiveId: 'char-dio',
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, {
      type: 'PLAY_TO_BENCH',
      playerId: 'P1',
      handIndex: 0,
    });

    expect(state.players.P1.hand.filter((id) => id === 'energy-water')).toHaveLength(3);
    expect(state.players.P1.deck.filter((id) => id === 'energy-water')).toHaveLength(1);
    expect(state.players.P1.deck).toContain('energy-psychic');

    // 2. Deck has only 1 Water energy -> extracts 1 cleanly
    let oneWaterState = buildControlledBattleState({
      p1ActiveId: 'char-hol-horse',
      p1Hand: ['char-cameo'],
      p1Deck: ['energy-psychic', 'energy-water', 'energy-fire'],
      p2ActiveId: 'char-dio',
      phase: 'PREPARATION',
    });

    oneWaterState = mustDispatch(oneWaterState, {
      type: 'PLAY_TO_BENCH',
      playerId: 'P1',
      handIndex: 0,
    });

    expect(oneWaterState.players.P1.hand).toEqual(['energy-water']);
    expect(oneWaterState.players.P1.deck).toHaveLength(2);
    expect(oneWaterState.players.P1.deck).not.toContain('energy-water');
  });

  it('resolves Judgement (DG 3): Falso Deseo (2 PSYCHIC, 50 dmg: HEADS opponent draws 1 + Bleed; TAILS opponent gets Bleed)', () => {
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };

    // 1. HEADS -> 50 dmg + opponent draws 1 card + Bleed (plus mandatory turn-start draw for P2)
    let headsState = buildControlledBattleState({
      p1ActiveId: 'char-cameo',
      p1ActiveStandId: 'stand-judgement',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC'],
      p2ActiveId: 'char-dio', // 160 HP
      p2Hand: [],
      p2Deck: ['energy-psychic', 'energy-water', 'energy-colorless'],
      phase: 'COMBAT',
    });
    headsState = mustDispatch(
      headsState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-falso-deseo' },
      headsRng,
    );
    expect(headsState.players.P2.active!.currentHp).toBe(110); // 160 - 50
    expect(headsState.players.P2.active!.statuses.bleedStacks).toHaveLength(1);
    // P2 drew 1 card from Falso Deseo + 1 mandatory draw at start of P2 turn = 2 cards!
    expect(headsState.players.P2.hand).toHaveLength(2);

    // 2. TAILS -> 50 dmg + Bleed, NO extra draw from Falso Deseo (only mandatory turn-start draw = 1 card)
    let tailsState = buildControlledBattleState({
      p1ActiveId: 'char-cameo',
      p1ActiveStandId: 'stand-judgement',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC'],
      p2ActiveId: 'char-dio', // 160 HP
      p2Hand: [],
      p2Deck: ['energy-psychic', 'energy-water', 'energy-colorless'],
      phase: 'COMBAT',
    });
    tailsState = mustDispatch(
      tailsState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-falso-deseo' },
      tailsRng,
    );
    expect(tailsState.players.P2.active!.currentHp).toBe(110);
    expect(tailsState.players.P2.active!.statuses.bleedStacks).toHaveLength(1);
    expect(tailsState.players.P2.hand).toHaveLength(1);
  });

  it('resolves Midler (90 HP, DG 3): Las Apariencias Engañan swaps active Midler with a same-DG (DG 3) Stand User from hand and ends the turn', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-midler',
      p1ActiveStandId: 'stand-judgement',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC'],
      p1Hand: ['char-jotaro-kujo', 'char-hol-horse', 'char-jonathan-joestar'], // Jotaro is DG 5 (invalid), Jonathan is not Stand User, Hol Horse is DG 3 Stand User (valid!)
      p2ActiveId: 'char-dio',
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, {
      type: 'USE_PREP_ABILITY',
      playerId: 'P1',
      sourceInstanceId: state.players.P1.active!.instanceId,
    });

    expect(state.pendingPrompt?.kind).toBe('CHOOSE_HAND_CHARACTER_SWAP');
    if (state.pendingPrompt?.kind === 'CHOOSE_HAND_CHARACTER_SWAP') {
      // Only index 1 (char-hol-horse, DG 3 STAND_USER) is eligible
      expect(state.pendingPrompt.eligibleHandIndices).toEqual([1]);
      expect(state.pendingPrompt.endTurnAfterSwap).toBe(true);
    }

    state = mustDispatch(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'CHOOSE_HAND_CHARACTER_SWAP', handIndex: 1 },
    });

    // Hol Horse is now active, Midler and her attached Stand returned to hand, and turn ended (now P2's turn)!
    expect(state.players.P1.active!.cardId).toBe('char-hol-horse');
    expect(state.players.P1.hand).toContain('char-midler');
    expect(state.players.P1.hand).toContain('stand-judgement');
    expect(state.activePlayerId).toBe('P2');
  });

  it('supports High Priestess Stand (DG 3, Garras Metálicas 30 + Bleed on heads, Arpón 70 + Stunned on tails)', () => {
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };

    // 1. Garras Metálicas: 2 Colorless -> 30 dmg + Bleed on heads
    let stateHeads = buildControlledBattleState({
      p1ActiveId: 'char-midler',
      p1ActiveStandId: 'stand-high-priestess',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      p2ActiveStandId: 'stand-the-world',
      phase: 'COMBAT',
    });
    stateHeads = mustDispatch(
      stateHeads,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-high-priestess-garras-metalicas' },
      headsRng,
    );
    expect(stateHeads.players.P2.active!.currentHp).toBe(130);
    expect(stateHeads.players.P2.active!.statuses.bleedStacks.length).toBeGreaterThanOrEqual(1);

    // 2. Arpón: 3 Colorless -> 70 dmg + Stunned on tails
    let stateTails = buildControlledBattleState({
      p1ActiveId: 'char-midler',
      p1ActiveStandId: 'stand-high-priestess',
      p1ActiveEnergies: ['COLORLESS', 'COLORLESS', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      p2ActiveStandId: 'stand-the-world',
      phase: 'COMBAT',
    });
    stateTails = mustDispatch(
      stateTails,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-arpon' },
      tailsRng,
    );
    expect(stateTails.players.P2.active!.currentHp).toBe(90);
    expect(stateTails.players.P2.active!.statuses.stunned).toBe(true);
  });

  it('supports Oingo (120 HP, DG 4): OINGO, BOINGO BROTHERS! grants +10 max HP to Oingo & bench Boingo and keeps 3 of top 5 deck cards', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-hol-horse',
      p1ActiveStandId: 'stand-emperor',
      p1Hand: ['char-oingo'],
      p1Deck: [
        'stand-the-world',
        'stand-high-priestess',
        'item-suministros-speedwagon',
        'energy-psychic',
        'energy-water',
        'energy-colorless',
      ],
      p2ActiveId: 'char-dio',
      p2ActiveStandId: 'stand-the-world',
      phase: 'PREPARATION',
      turnNumber: 2,
    });

    // Place a bench Boingo instance (ready for when char-boingo card is added too)
    state.players.P1.bench.push({
      instanceId: 'boingo-bench-test',
      cardId: 'char-boingo',
      currentHp: 80,
      attachedStand: null,
      attachedEnergies: [],
      attachedItems: [],
      evolvedCardIds: [],
      statuses: { stunned: false, preventConsecutiveStun: false, burned: false, bleedStacks: [] },
      tookDamageThisTurn: false,
      windSenseUsed: false,
      superiorIntellectUsed: false,
      dodgeNextAttack: false,
      hotBloodBonusReady: false,
      luckyShotUsed: false,
      hairRageTriggered: false,
      usedPrepAbilityThisTurn: false,
      usedOnceEnterPrepAbility: false,
    });

    // Play Oingo onto bench -> triggers OINGO, BOINGO BROTHERS!
    state = mustDispatch(state, { type: 'PLAY_TO_BENCH', playerId: 'P1', handIndex: 0 });
    const oingoInst = state.players.P1.bench.find((c) => c.cardId === 'char-oingo')!;
    const boingoInst = state.players.P1.bench.find((c) => c.cardId === 'char-boingo')!;
    expect(oingoInst.currentHp).toBe(130); // 120 + 10
    expect(oingoInst.oingoBoingoHpBonus).toBe(10);
    expect(boingoInst.currentHp).toBe(90); // 80 + 10
    expect(boingoInst.oingoBoingoHpBonus).toBe(10);

    expect(state.pendingPrompt?.kind).toBe('CHOOSE_TOP_DECK_KEEP');
    if (state.pendingPrompt?.kind === 'CHOOSE_TOP_DECK_KEEP') {
      expect(state.pendingPrompt.revealedCardIds).toHaveLength(5);
      expect(state.pendingPrompt.keepCount).toBe(3);
    }

    // Choose indices 0, 1, 2 to keep in hand; indices 3, 4 return randomly to deck (total deck = 1 + 2 = 3)
    state = mustDispatch(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'CHOOSE_TOP_DECK_KEEP', keepIndices: [0, 1, 2] },
    });

    expect(state.pendingPrompt).toBeNull();
    expect(state.players.P1.hand).toContain('stand-the-world');
    expect(state.players.P1.hand).toContain('stand-high-priestess');
    expect(state.players.P1.hand).toContain('item-suministros-speedwagon');
    expect(state.players.P1.deck).toHaveLength(3);
    expect(state.players.P1.deck).toContain('energy-psychic');
    expect(state.players.P1.deck).toContain('energy-water');
  });

  it('resolves Khnum (DG 4): Refiguración (+20 HP heal) and Impostor (30 dmg + HEADS swaps active with hand character, TAILS inflicts self Bleed)', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(path.join(projectRoot, 'public', 'assets', 'cards', 'official', 'khnum.png')),
    ).toBe(true);

    // 1. Refiguración heals active user for 20 HP
    let healState = buildControlledBattleState({
      p1ActiveId: 'char-oingo',
      p1ActiveStandId: 'stand-khnum',
      p1ActiveEnergies: ['PSYCHIC', 'NATURE'],
      p2ActiveId: 'char-dio',
      phase: 'COMBAT',
    });
    healState.players.P1.active!.currentHp = 50;
    healState = mustDispatch(healState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-refiguracion',
    });
    expect(healState.players.P1.active!.currentHp).toBe(70);

    // 2. Impostor on HEADS deals 30 dmg and swaps active with hand character
    let headsState = buildControlledBattleState({
      p1ActiveId: 'char-oingo',
      p1ActiveStandId: 'stand-khnum',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'NATURE', 'NATURE'],
      p1Hand: ['char-noriaki-kakyoin'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };
    headsState = mustDispatch(
      headsState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-impostor' },
      headsRng,
    );
    expect(headsState.players.P2.active!.currentHp).toBe(130);
    expect(headsState.players.P1.active!.cardId).toBe('char-noriaki-kakyoin');
    expect(headsState.players.P1.hand).toContain('char-oingo');

    // 3. Impostor on TAILS deals 30 dmg and applies BLEED to own active user
    let tailsState = buildControlledBattleState({
      p1ActiveId: 'char-oingo',
      p1ActiveStandId: 'stand-khnum',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'NATURE', 'NATURE'],
      p1Hand: ['char-noriaki-kakyoin'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };
    tailsState = mustDispatch(
      tailsState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-impostor' },
      tailsRng,
    );
    expect(tailsState.players.P2.active!.currentHp).toBe(130);
    expect(tailsState.players.P1.active!.cardId).toBe('char-oingo');
    expect(tailsState.players.P1.active!.statuses.bleedStacks.length).toBe(1);
  });

  it('resolves Boingo (80 HP, DG 4): OINGO, BOINGO BROTHERS! triggers symmetrically when Oingo is on bench', () => {
    const projectRoot = path.resolve(process.cwd());
    expect(
      fs.existsSync(path.join(projectRoot, 'public', 'assets', 'cards', 'official', 'boingo.png')),
    ).toBe(true);

    let state = buildControlledBattleState({
      p1ActiveId: 'char-jotaro-kujo',
      p1BenchIds: ['char-oingo'],
      p1Hand: ['char-boingo'],
      p1Deck: [
        'stand-khnum',
        'stand-the-world',
        'item-suministros-speedwagon',
        'energy-psychic',
        'energy-nature',
        'energy-water',
      ],
      p2ActiveId: 'char-dio',
      phase: 'PREPARATION',
    });

    state = mustDispatch(state, {
      type: 'PLAY_TO_BENCH',
      playerId: 'P1',
      handIndex: 0,
    });

    const oingoInst = state.players.P1.bench.find((c) => c.cardId === 'char-oingo')!;
    const boingoInst = state.players.P1.bench.find((c) => c.cardId === 'char-boingo')!;
    expect(oingoInst.currentHp).toBe(130); // 120 + 10
    expect(oingoInst.oingoBoingoHpBonus).toBe(10);
    expect(boingoInst.currentHp).toBe(90); // 80 + 10
    expect(boingoInst.oingoBoingoHpBonus).toBe(10);
    expect(state.pendingPrompt?.kind).toBe('CHOOSE_TOP_DECK_KEEP');
  });

  it('tracks inherent per-card foil ownership: P1 Yellow Temperance Holo shows foil to both players, P2 non-foil Yellow Temperance does not', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-rubber-soul',
      p1Hand: ['stand-yellow-temperance'],
      p2ActiveId: 'char-rubber-soul',
      p2Hand: ['stand-yellow-temperance'],
      phase: 'PREPARATION',
      turnNumber: 2,
    });
    // P1 owns & equipped Yellow Temperance as Holo; P2 does NOT
    state.players.P1.foilCardIds = ['stand-yellow-temperance'];
    state.players.P2.foilCardIds = [];

    // P1 equips their Yellow Temperance -> inherent isFoil === true (visible to both P1 & P2)
    state = mustDispatch(state, {
      type: 'EQUIP_STAND',
      playerId: 'P1',
      handIndex: 0,
      targetInstanceId: state.players.P1.active!.instanceId,
    });
    expect(state.players.P1.active!.attachedStand?.cardId).toBe('stand-yellow-temperance');
    expect(state.players.P1.active!.attachedStand?.isFoil).toBe(true);

    // End P1 turn -> P2's turn, P2 equips their non-foil Yellow Temperance -> inherent isFoil === false
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P1' });
    const p2HandIdx = state.players.P2.hand.indexOf('stand-yellow-temperance');
    expect(p2HandIdx).toBeGreaterThanOrEqual(0);
    state = mustDispatch(state, {
      type: 'EQUIP_STAND',
      playerId: 'P2',
      handIndex: p2HandIdx,
      targetInstanceId: state.players.P2.active!.instanceId,
    });
    expect(state.players.P2.active!.attachedStand?.cardId).toBe('stand-yellow-temperance');
    expect(state.players.P2.active!.attachedStand?.isFoil).toBe(false);
    // P1's Yellow Temperance remains foil
    expect(state.players.P1.active!.attachedStand?.isFoil).toBe(true);
  });

  it('supports Tohth Stand (DG 4, Lenguaje Universal 10x attached energies, Premonición scry top 2 pick 1)', () => {
    // 1. Lenguaje Universal: 1 Psychic + 2 Colorless attached (3 total energies) -> 30 dmg!
    let dmgState = buildControlledBattleState({
      p1ActiveId: 'char-boingo',
      p1ActiveStandId: 'stand-tohth',
      p1ActiveEnergies: ['PSYCHIC', 'COLORLESS', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      p2ActiveStandId: 'stand-the-world',
      phase: 'COMBAT',
    });
    dmgState = mustDispatch(dmgState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-lenguaje-universal',
    });
    expect(dmgState.players.P2.active!.currentHp).toBe(130); // 160 - 30

    // 2. Premonición: 3 Psychic -> look top 2 cards of deck, pick 1 to hand, return the other to deck
    let scryState = buildControlledBattleState({
      p1ActiveId: 'char-boingo',
      p1ActiveStandId: 'stand-tohth',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'PSYCHIC'],
      p1Deck: ['stand-the-world', 'energy-water', 'energy-colorless'],
      p2ActiveId: 'char-dio',
      p2ActiveStandId: 'stand-the-world',
      phase: 'COMBAT',
    });
    scryState = mustDispatch(scryState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-premonicion',
    });
    expect(scryState.pendingPrompt?.kind).toBe('SELECT_TOP_CARDS');
    if (scryState.pendingPrompt?.kind === 'SELECT_TOP_CARDS') {
      expect(scryState.pendingPrompt.cards).toEqual(['stand-the-world', 'energy-water']);
      expect(scryState.pendingPrompt.pickCount).toBe(1);
    }
    scryState = mustDispatch(scryState, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'SELECT_TOP_CARDS', pickedIndices: [0] },
    });
    expect(scryState.pendingPrompt).toBeNull();
    expect(scryState.players.P1.hand).toContain('stand-the-world');
    expect(scryState.players.P1.deck).toContain('energy-water');
    expect(scryState.players.P1.deck).toHaveLength(2);
  });

  it('supports Anubis Stand (DG 4: Control Mental +10 psychic, Intangibilidad Selectiva ignores all protection + Bleed, Adaptación scales +10/use)', () => {
    // 1. Intangibilidad Selectiva: ignores Wamuu Wind Sense + Yellow Temperance cap + Stroheim -10, deals full 50 dmg + Bleed!
    let pierceState = buildControlledBattleState({
      p1ActiveId: 'char-jean-pierre-polnareff',
      p1ActiveStandId: 'stand-anubis',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'COLORLESS'],
      p2ActiveId: 'char-wamuu', // 130 HP, has Wind Sense (first attack dodge)
      phase: 'COMBAT',
    });
    pierceState.players.P2.active!.nextIncomingAttackDamageCap = 10;
    pierceState.players.P2.active!.dodgeNextAttack = true;
    pierceState = mustDispatch(pierceState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-intangibilidad-selectiva',
    });
    expect(pierceState.players.P2.active!.currentHp).toBe(80); // 130 - 50 (ignored ALL protections!)
    expect(pierceState.players.P2.active!.statuses.bleedStacks.length).toBeGreaterThanOrEqual(1);

    // 2. Control Mental (+10 permanent to psychic attacks) + Adaptación (30 -> 40 -> 50, +10 from Control Mental = 40 then 50!)
    let scaleState = buildControlledBattleState({
      p1ActiveId: 'char-jean-pierre-polnareff',
      p1ActiveStandId: 'stand-anubis',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'PSYCHIC'],
      p2ActiveId: 'char-dio', // 160 HP
      p2ActiveStandId: 'stand-the-world',
      phase: 'COMBAT',
    });
    scaleState = mustDispatch(scaleState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-control-mental',
    });
    expect(scaleState.players.P1.permanentPsychicAttackBonus).toBe(10);

    // Return to P1 combat: 1st Adaptación = 30 base + 0 uses + 10 Control Mental = 40 dmg
    scaleState = mustDispatch(scaleState, { type: 'END_TURN', playerId: 'P2' });
    scaleState = mustDispatch(scaleState, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    scaleState = mustDispatch(scaleState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-adaptacion',
    });
    expect(scaleState.players.P2.active!.currentHp).toBe(120); // 160 - 40

    // Return to P1 combat: 2nd Adaptación = 30 base + 10 (1 prior use) + 10 Control Mental = 50 dmg
    scaleState = mustDispatch(scaleState, { type: 'END_TURN', playerId: 'P2' });
    scaleState = mustDispatch(scaleState, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    scaleState = mustDispatch(scaleState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-adaptacion',
    });
    expect(scaleState.players.P2.active!.currentHp).toBe(70); // 120 - 50
  });

  it('supports Chaka (120 HP, DG 4): Farmeo optionally draws 1 extra card once per turn during PREPARATION', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-chaka',
      p1ActiveStandId: 'stand-anubis',
      p1Hand: [],
      p1Deck: ['energy-psychic', 'stand-the-world', 'energy-colorless'],
      p2ActiveId: 'char-dio',
      p2ActiveStandId: 'stand-the-world',
      phase: 'PREPARATION',
      turnNumber: 2,
    });

    const chakaId = state.players.P1.active!.instanceId;
    state = mustDispatch(state, {
      type: 'USE_PREP_ABILITY',
      playerId: 'P1',
      sourceInstanceId: chakaId,
    });
    expect(state.players.P1.hand).toEqual(['energy-psychic']);
    expect(state.players.P1.active!.usedPrepAbilityThisTurn).toBe(true);

    // Cannot use Farmeo twice in the same turn
    const secondAttempt = dispatchAction(
      state,
      { type: 'USE_PREP_ABILITY', playerId: 'P1', sourceInstanceId: chakaId },
      createSeededRng(1),
    );
    expect(secondAttempt.ok).toBe(false);

    // Next turn, Farmeo resets and can be used again!
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P1' });
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    const handBeforeNext = state.players.P1.hand.length;
    state = mustDispatch(state, {
      type: 'USE_PREP_ABILITY',
      playerId: 'P1',
      sourceInstanceId: chakaId,
    });
    expect(state.players.P1.hand.length).toBe(handBeforeNext + 1);
  });

  it('supports Khan (130 HP, DG 4): Amabilidad heals Khan by 20 HP once per turn and makes opponent draw 1 extra card', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-khan',
      p1ActiveStandId: 'stand-anubis',
      p2ActiveId: 'char-dio',
      p2ActiveStandId: 'stand-the-world',
      p2Hand: [],
      p2Deck: ['energy-psychic', 'energy-water'],
      phase: 'PREPARATION',
      turnNumber: 2,
    });

    const khanId = state.players.P1.active!.instanceId;
    // Cannot use Amabilidad at full HP (130/130) without Burn
    const fullHpRes = dispatchAction(
      state,
      { type: 'USE_PREP_ABILITY', playerId: 'P1', sourceInstanceId: khanId },
      createSeededRng(1),
    );
    expect(fullHpRes.ok).toBe(false);

    // Damage Khan to 90 HP -> Amabilidad heals +20 (to 110 HP) and P2 draws 1 card!
    state.players.P1.active!.currentHp = 90;
    state = mustDispatch(state, {
      type: 'USE_PREP_ABILITY',
      playerId: 'P1',
      sourceInstanceId: khanId,
    });
    expect(state.players.P1.active!.currentHp).toBe(110);
    expect(state.players.P2.hand).toEqual(['energy-psychic']);
    expect(state.players.P2.deck).toEqual(['energy-water']);
    expect(state.players.P1.active!.usedPrepAbilityThisTurn).toBe(true);
  });

  it('supports Alessi (120 HP, DG 4): Bullying adds +10 Stand damage only when opponent active has lower max HP than Alessi', () => {
    // 1. Against Boingo (80 max HP < 120): Anubis Intangibilidad Selectiva (50 base) -> 60 dmg!
    let vsSmaller = buildControlledBattleState({
      p1ActiveId: 'char-alessi',
      p1ActiveStandId: 'stand-anubis',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'COLORLESS'],
      p2ActiveId: 'char-boingo', // 80 HP < 120
      phase: 'COMBAT',
    });
    vsSmaller = mustDispatch(vsSmaller, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-intangibilidad-selectiva',
    });
    expect(vsSmaller.players.P2.active!.currentHp).toBe(20); // 80 - 60

    // 2. Against DIO (160 max HP >= 120): Anubis Intangibilidad Selectiva (50 base) -> 50 dmg (no Bullying bonus)
    let vsBigger = buildControlledBattleState({
      p1ActiveId: 'char-alessi',
      p1ActiveStandId: 'stand-anubis',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP >= 120
      phase: 'COMBAT',
    });
    vsBigger = mustDispatch(vsBigger, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-intangibilidad-selectiva',
    });
    expect(vsBigger.players.P2.active!.currentHp).toBe(110); // 160 - 50
  });

  it('supports Sethan Stand (DG 4: Reflejo Sombrío 40 + Bleed on heads; Reducción de Edad 60 + -10 enemy max HP triggering Alessi Bullying)', () => {
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };

    // 1. Reflejo Sombrío: PSYCHIC + COLORLESS -> 40 dmg + Bleed on heads
    let bleedState = buildControlledBattleState({
      p1ActiveId: 'char-alessi', // 120 max HP
      p1ActiveStandId: 'stand-sethan',
      p1ActiveEnergies: ['PSYCHIC', 'COLORLESS'],
      p2ActiveId: 'char-oingo', // 120 max HP (equal -> no Bullying yet)
      phase: 'COMBAT',
    });
    bleedState = mustDispatch(
      bleedState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-reflejo-sombrio' },
      headsRng,
    );
    expect(bleedState.players.P2.active!.currentHp).toBe(80); // 120 - 40
    expect(bleedState.players.P2.active!.statuses.bleedStacks.length).toBeGreaterThanOrEqual(1);

    // 2. Reducción de Edad: PSYCHIC + NATURE + COLORLESS -> 60 dmg + reduces Oingo max HP from 120 to 110!
    // Then next turn Alessi's Bullying activates (110 < 120 -> +10 Stand dmg!)
    let ageState = buildControlledBattleState({
      p1ActiveId: 'char-alessi', // 120 max HP
      p1ActiveStandId: 'stand-sethan',
      p1ActiveEnergies: ['PSYCHIC', 'NATURE', 'COLORLESS'],
      p2ActiveId: 'char-oingo', // 120 max HP
      phase: 'COMBAT',
    });
    ageState = mustDispatch(ageState, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-reduccion-de-edad',
    });
    expect(ageState.players.P2.active!.currentHp).toBe(60); // 120 - 60
    expect(ageState.players.P2.active!.maxHpPenalty).toBe(10); // effective max HP is now 110 < 120!

    // Next P1 combat: Reflejo Sombrío (40 base) + Alessi Bullying (+10 because 110 < 120) = 50 dmg!
    ageState = mustDispatch(ageState, { type: 'END_TURN', playerId: 'P2' });
    ageState = mustDispatch(ageState, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    ageState = mustDispatch(
      ageState,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-reflejo-sombrio' },
      { ...createSeededRng(1), flipCoin: () => 'TAILS' as const },
    );
    expect(ageState.players.P2.active!.currentHp).toBe(10); // 60 - 50!
  });

  it("supports Daniel J. D'Arby (120 HP, DG 4): Ojo para el Juego allows flipping 1 coin result in any coin-flip attack", () => {
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };

    // P1 has Daniel J. D'Arby active with Sethan; Reflejo Sombrío rolls TAILS -> D'Arby flips index 0 to HEADS -> Bleed applied!
    let state = buildControlledBattleState({
      p1ActiveId: 'char-daniel-j-darby',
      p1ActiveStandId: 'stand-sethan',
      p1ActiveEnergies: ['PSYCHIC', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    state = mustDispatch(
      state,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-reflejo-sombrio' },
      tailsRng,
    );
    expect(state.pendingPrompt?.kind).toBe('CHOOSE_DARBY_COIN_FLIP');
    if (state.pendingPrompt?.kind === 'CHOOSE_DARBY_COIN_FLIP') {
      expect(state.pendingPrompt.playerId).toBe('P1');
      expect(state.pendingPrompt.coinResults).toEqual(['TAILS']);
    }

    // D'Arby flips coin #0 from TAILS to HEADS!
    state = mustDispatch(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'CHOOSE_DARBY_COIN_FLIP', flipIndex: 0 },
    });
    expect(state.pendingPrompt).toBeNull();
    expect(state.players.P2.active!.currentHp).toBe(120); // 160 - 40
    expect(state.players.P2.active!.statuses.bleedStacks.length).toBeGreaterThanOrEqual(1);
  });

  it('supports Osiris Stand (DG 4: Robo de Alma 30 dmg; Colección de Fichas de Poker heals 10 HP per prior Robo de Alma use)', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-daniel-j-darby', // 120 HP
      p1ActiveStandId: 'stand-osiris',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'NATURE', 'NATURE', 'NATURE'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });

    // Use Robo de Alma twice (30 dmg each -> DIO 160 -> 130 -> 100)
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-robo-de-alma',
    });
    expect(state.players.P2.active!.currentHp).toBe(130);
    expect(state.players.P1.attackUseCounts?.['atk-robo-de-alma']).toBe(1);

    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-robo-de-alma',
    });
    expect(state.players.P2.active!.currentHp).toBe(100);
    expect(state.players.P1.attackUseCounts?.['atk-robo-de-alma']).toBe(2);

    // Damage D'Arby to 70 HP, then use Colección de Fichas de Poker -> heals 2 * 10 = +20 HP (70 -> 90 HP)!
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    state.players.P1.active!.currentHp = 70;
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-coleccion-de-fichas-de-poker',
    });
    expect(state.players.P1.active!.currentHp).toBe(90); // 70 + 20!
  });

  it("supports Telence T. D'Arby (120 HP, DG 4): Ojo para los Videojuegos allows flipping 1 coin result in any coin-flip attack", () => {
    const tailsRng = { ...createSeededRng(1), flipCoin: () => 'TAILS' as const };

    let state = buildControlledBattleState({
      p1ActiveId: 'char-telence-t-darby',
      p1ActiveStandId: 'stand-sethan',
      p1ActiveEnergies: ['PSYCHIC', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    state = mustDispatch(
      state,
      { type: 'USE_ATTACK', playerId: 'P1', attackId: 'atk-reflejo-sombrio' },
      tailsRng,
    );
    expect(state.pendingPrompt?.kind).toBe('CHOOSE_DARBY_COIN_FLIP');
    if (state.pendingPrompt?.kind === 'CHOOSE_DARBY_COIN_FLIP') {
      expect(state.pendingPrompt.playerId).toBe('P1');
      expect(state.pendingPrompt.sourceLabel).toBe('Ojo para los Videojuegos');
      expect(state.pendingPrompt.ownerCharacterName).toBe("Telence T. D'Arby");
      expect(state.pendingPrompt.coinResults).toEqual(['TAILS']);
    }

    state = mustDispatch(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'P1',
      response: { kind: 'CHOOSE_DARBY_COIN_FLIP', flipIndex: 0 },
    });
    expect(state.pendingPrompt).toBeNull();
    expect(state.players.P2.active!.currentHp).toBe(120); // 160 - 40
    expect(state.players.P2.active!.statuses.bleedStacks.length).toBeGreaterThanOrEqual(1);
  });

  it('supports Atum Stand (DG 4: Robo de Alma 30 dmg; Lectura Binaria de Alma forces opponent to reveal 1 hand card per prior Robo de Alma use)', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-telence-t-darby',
      p1ActiveStandId: 'stand-atum',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'NATURE', 'NATURE'],
      p2ActiveId: 'char-dio', // 160 HP
      p2Hand: ['energy-psychic', 'stand-the-world', 'item-comida-de-tonio'],
      phase: 'COMBAT',
    });

    // Use Robo de Alma twice (30 dmg each -> DIO 160 -> 130 -> 100)
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-robo-de-alma',
    });
    expect(state.players.P2.active!.currentHp).toBe(130);

    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-robo-de-alma',
    });
    expect(state.players.P2.active!.currentHp).toBe(100);
    expect(state.players.P1.attackUseCounts?.['atk-robo-de-alma']).toBe(2);

    // Next turn, use Lectura Binaria de Alma -> P2 must choose 2 cards from hand to reveal!
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-lectura-binaria-de-alma',
    });
    expect(state.pendingPrompt?.kind).toBe('CHOOSE_HAND_CARDS_TO_REVEAL');
    if (state.pendingPrompt?.kind === 'CHOOSE_HAND_CARDS_TO_REVEAL') {
      expect(state.pendingPrompt.playerId).toBe('P2');
      expect(state.pendingPrompt.revealCount).toBe(2);
    }

    // P2 chooses indices 0 and 2 to reveal
    state = mustDispatch(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'P2',
      response: { kind: 'CHOOSE_HAND_CARDS_TO_REVEAL', handIndices: [0, 2] },
    });
    expect(state.pendingPrompt).toBeNull();
    expect(state.players.P2.revealedHandCardIds).toEqual([
      'energy-psychic',
      'item-comida-de-tonio',
    ]);
  });

  it('supports Kenny G (90 HP, DG 3): Orientación lets owner search and draw any 1 card from deck when KO-ed', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-dio',
      p1ActiveStandId: 'stand-the-world',
      p1ActiveEnergies: ['PSYCHIC', 'PSYCHIC', 'PSYCHIC'],
      p2ActiveId: 'char-kenny-g', // 90 HP
      p2BenchIds: ['char-vanilla-ice'], // Sole bench -> auto-promotes on KO
      p2Hand: [],
      p2Deck: ['energy-psychic', 'stand-cream', 'item-comida-de-tonio'],
      phase: 'COMBAT',
    });
    // Set P1 as AI so prize card auto-draws and P2's Orientación prompt surfaces immediately
    state.players.P1.isAi = true;
    // Lower Kenny G to 30 HP so Muda Muda (60 dmg) KOs him
    state.players.P2.active!.currentHp = 30;

    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-muda-muda',
    });

    expect(state.pendingPrompt?.kind).toBe('SEARCH_DECK_CARDS');
    if (state.pendingPrompt?.kind === 'SEARCH_DECK_CARDS') {
      expect(state.pendingPrompt.playerId).toBe('P2');
      expect(state.pendingPrompt.filter).toBe('ANY');
      expect(state.pendingPrompt.maxPickCount).toBe(1);
    }

    // P2 picks 'stand-cream' (index 1) from deck!
    state = mustDispatch(state, {
      type: 'RESPOND_PROMPT',
      playerId: 'P2',
      response: { kind: 'SEARCH_DECK_CARDS', deckIndices: [1] },
    });
    expect(state.pendingPrompt).toBeNull();
    expect(state.players.P2.hand).toContain('stand-cream');
  });

  it('supports Nukesaku (90 HP, VAMPIRE): Cara Femenina (10 dmg + 10 HP heal), Escopeta (50 dmg), and Regeneración Vampírica (+10 HP at end of turn if undamaged)', () => {
    let state = buildControlledBattleState({
      p1ActiveId: 'char-nukesaku', // 90 HP, VAMPIRE
      p1ActiveEnergies: ['NATURE', 'COLORLESS'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'COMBAT',
    });
    state.players.P1.active!.currentHp = 50;

    // 1. Cara Femenina: 10 dmg to DIO (160 -> 150) + heals Nukesaku 10 HP (50 -> 60) + end-of-turn VAMPIRE_REGEN (+10 -> 70)!
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-cara-femenina',
    });
    expect(state.players.P2.active!.currentHp).toBe(150);
    expect(state.players.P1.active!.currentHp).toBe(70); // 50 + 10 (Cara Femenina) + 10 (Regeneración Vampírica)

    // 2. Next turn: Escopeta (2 COLORLESS -> 50 dmg, DIO 150 -> 100) + VAMPIRE_REGEN (70 -> 80)
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-escopeta',
    });
    expect(state.players.P2.active!.currentHp).toBe(100);
    expect(state.players.P1.active!.currentHp).toBe(80);
  });

  it('supports Isla Volcán (Location, Part 2): +10 dmg on Fire-energy attacks, 20 Burn dmg at end of turn, and Part 2 volcano finale stage binding', () => {
    const headsRng = { ...createSeededRng(1), flipCoin: () => 'HEADS' as const };

    // 1. Play Isla Volcán; non-Fire attack (Tentáculos de Carne: 1 COLORLESS, 20 dmg) gets +0 bonus
    let state = buildControlledBattleState({
      p1ActiveId: 'char-esidisi',
      p1ActiveEnergies: ['FIRE', 'FIRE'],
      p1Hand: ['loc-isla-volcan'],
      p2ActiveId: 'char-dio', // 160 HP
      phase: 'PREPARATION',
    });
    state = mustDispatch(state, { type: 'PLAY_LOCATION', playerId: 'P1', handIndex: 0 });
    expect(state.activeLocation?.cardId).toBe('loc-isla-volcan');

    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(state, {
      type: 'USE_ATTACK',
      playerId: 'P1',
      attackId: 'atk-tentaculos-de-carne',
    });
    expect(state.players.P2.active!.currentHp).toBe(140); // 160 - 20 (no Fire bonus)

    // 2. Fire-energy attack (Erratic Blaze King: 2 FIRE, 70 dmg + HEADS Burn) deals 70 + 10 = 80 dmg -> 140 - 80 = 60 HP
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    state = mustDispatch(state, { type: 'ENTER_COMBAT_PHASE', playerId: 'P1' });
    state = mustDispatch(
      state,
      {
        type: 'USE_ATTACK',
        playerId: 'P1',
        attackId: 'atk-erratic-blaze-king',
      },
      headsRng,
    );
    expect(state.players.P2.active!.currentHp).toBe(60); // 140 - (70 + 10)
    expect(state.players.P2.active!.statuses.burn?.active).toBe(true);

    // 3. End of P2's turn: Burn deals 20 damage (instead of 10) -> 60 - 20 = 40 HP!
    state = mustDispatch(state, { type: 'END_TURN', playerId: 'P2' });
    expect(state.players.P2.active!.currentHp).toBe(40);

    // 4. Part 2 finale stage (p2-s20) starts with Isla Volcán active
    const part2 = CAMPAIGN_PARTS.find((p) => p.part === 2);
    const volcanoStage = part2?.stages.find((s) => s.id === 'p2-s20');
    expect(volcanoStage?.initialLocationId).toBe('loc-isla-volcan');
  });
});
