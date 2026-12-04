import type { AttackDef, EnergyType, StatusType } from '../../data/schemas/cardTypes';
import type { GameRulesConfig } from '../../data/rulesConfig';
import type { CombatEvent } from './events';

export type PlayerId = 'P1' | 'P2';

export type GamePhase =
  | 'SETUP_MULLIGAN'
  | 'SETUP_ACTIVE'
  | 'DRAW'
  | 'PREPARATION'
  | 'COMBAT'
  | 'END_TURN'
  | 'GAME_OVER';

export interface BleedStack {
  id: string;
  turnsRemaining: number;
  damagePerTurn: number;
}

export interface BurnState {
  active: boolean;
  damagePerTurn: number;
}

export interface AttachedItemInstance {
  instanceId: string;
  cardId: string;
  /** Inherent holographic state of this specific played card instance */
  isFoil?: boolean;
}

export interface StandInstance {
  instanceId: string;
  cardId: string;
  evolvedCardIds: string[];
  permanentDamageBonus: number;
  damageDebuff: number;
  /** Inherent holographic state of this specific played Stand (or its latest evolution) */
  isFoil?: boolean;
  /** Sex Pistols — Recarga Rápida: >0 upgrades next Control de las Balas to 6x10 (60) */
  rapidReloadTurnsRemaining?: number;
}

export interface CharacterInstance {
  instanceId: string;
  cardId: string;
  evolvedCardIds: string[];
  /** Inherent holographic state of this specific played Character (or its latest evolution) */
  isFoil?: boolean;
  /** May temporarily exceed effectiveMaxHp after Silver Chariot Requiem's Soul Swap */
  currentHp: number;
  maxHpPenalty: number;
  attachedStand: StandInstance | null;
  attachedItems: AttachedItemInstance[];
  attachedEnergies: EnergyType[];
  statuses: {
    stunned: boolean;
    /** True when Stunned was self-inflicted during the owner's own turn, so it persists into their next turn */
    stunAppliedOnOwnTurn?: boolean;
    /** Grants 1-turn immunity to Stun immediately after recovering from Stun (anti-stun-lock) */
    stunImmuneNextTurn: boolean;
    bleedStacks: BleedStack[];
    burn: BurnState | null;
  };
  tookDamageThisTurn: boolean;
  /** Wamuu: once per life (resets only if revived from discard, NOT on bench swap) */
  windSenseUsed: boolean;
  /** Kars: once per life/match, saves from ANY KO at 1 HP */
  superiorIntellectUsed: boolean;
  /** Cream: dodges the next incoming enemy attack */
  dodgeNextAttack: boolean;
  /** Esidisi: +20 damage on next attack after taking damage */
  hotBloodBonusReady: boolean;
  /** Hol Horse: +40 on very first Stand attack */
  luckyShotUsed: boolean;
  /** Josuke: triggered permanently once HP <= 60 */
  hairRageTriggered: boolean;
  /** Preparation signature ability usage tracking */
  usedPrepAbilityThisTurn: boolean;
  usedOnceEnterPrepAbility: boolean;
  /** Ataúd de DIO: disables retreating/swapping this character to the bench until end of its next turn */
  retreatLockedUntilEndOfTurn?: boolean;
  /** Guido Mista — Tetrafobia: true once +10 permanent Stand damage has been triggered */
  tetraphobiaTriggered?: boolean;
  /** Erina Pendleton — Amor Flagrante: +10 HP & +10 next attack granted to Jonathan on entry */
  erinaHpBonus?: number;
  erinaNextAttackBonus?: boolean;
  /** Dire — Imagen Residual: +10 next attack after moving to Active with >1 energy attached */
  direAfterimageBonus?: boolean;
  /** Tarkus — Fuerza Sobrehumana: permanent +10 damage stacks gained on end-of-turn HEADS while Active */
  tarkusDamageBonus?: number;
  /** Wang Chan — Lacayo de DIO: +20 max & current HP granted to bench DIO when Wang Chan is KO'd */
  wangChanHpBonus?: number;
  /** Donovan — Élite Alemana: reduces next incoming attack damage by 20 on Stroheim */
  nextAttackDamageReduction?: number;
  /** Gray Fly — Asesinato en Masa: +20 damage on next attack if owner KO'd an opponent last turn */
  grayFlyMassMurderBonus?: boolean;
  /** Forever — Primate Avanzado: permanent +30 max HP stacks gained when swapped from Bench into Active */
  foreverHpBonus?: number;
  /** "Capitán Tenille" — Apnea Inhumana: turn number when moved from Bench to Active, and accumulated +10 permanent damage stacks */
  tenilleEnteredActiveFromBenchTurn?: number | null;
  tenilleDamageBonus?: number;
  /** Rubber Soul — Narcisismo: permanent +10 HP per enemy bench character at the moment it enters play */
  rubberSoulHpBonus?: number;
  /** Yellow Temperance — Defensa Física: caps the next incoming enemy attack damage to this value */
  nextIncomingAttackDamageCap?: number | null;
  /** Lovers — Sincronización del Dolor: reflects next incoming enemy attack damage + bonusDamage */
  reflectNextAttackBonus?: number | null;
  /** Oingo — OINGO, BOINGO BROTHERS!: permanent +10 max HP granted to Oingo and Boingo on entry */
  oingoBoingoHpBonus?: number;
}

export interface PlayerState {
  id: PlayerId;
  name: string;
  isAi: boolean;
  deck: string[];
  hand: string[];
  discard: string[];
  /** Face-down Prize Cards (6 set aside at start; draw 1 per opponent KO, take all to win!) */
  prizeCards: string[];
  active: CharacterInstance | null;
  bench: CharacterInstance[];
  mulliganConfirmed: boolean;
  mulliganCount: number;
  setupActiveChosen: boolean;
  energyAttachedThisTurn: number;
  /** Temporary extra energy attachments granted by items this turn */
  bonusEnergyAttachmentsThisTurn: number;
  evolutionsPlayedThisTurn: number;
  itemsPlayedThisTurn: number;
  locationsPlayedThisTurn?: number;
  extraCombatActionsRemaining: number;
  usedOncePerTurnKeys: string[];
  /** Caesar Zeppeli's Last Hamon bonus waiting for next attack */
  pendingNextAttackBonus: number;
  /** Horus's Caída de las Temperaturas permanent water attack bonus */
  permanentWaterAttackBonus: number;
  /** Anubis's Control Mental permanent psychic attack bonus */
  permanentPsychicAttackBonus?: number;
  /** Tracks per-attack usage counts for scaling attacks like Anubis's Adaptación */
  attackUseCounts?: Record<string, number>;
  /** Rohan Kishibe reveals opponent hand */
  handRevealedToOpponent: boolean;
  /** Specific card IDs from this player's hand revealed to the opponent (e.g. Atum — Lectura Binaria de Alma) */
  revealedHandCardIds?: string[];
  /** Optional campaign featured card guaranteed in this player's starting hand (including after mulligan) */
  guaranteedOpeningCardId?: string;
  /** Giorno Giovanna: triggers "I, Giorno Giovanna, Have a Dream" only the first time Giorno is played */
  giornoDreamUsed?: boolean;
  /** Tracks whether this player KO'd an enemy character during their current / previous turn (Gray Fly) */
  koEnemyThisTurn?: boolean;
  koEnemyLastTurn?: boolean;
  /** Number of cards drawn during the current turn (Mannish Boy — Geniecillo) */
  cardsDrawnThisTurn?: number;
  /** Card IDs that THIS player has equipped as Holographic/Foil for this match */
  foilCardIds?: string[];
}

export type PromptContinuation =
  | 'NONE'
  | 'FINISH_COMBAT_ACTION'
  | 'FINISH_END_TURN';

export type PlayerPrompt =
  | {
      kind: 'YARE_YARE_DAZE_REACTION';
      playerId: PlayerId;
      targetInstanceId: string;
      status: StatusType;
      sourceLabel: string;
    }
  | {
      kind: 'PROMOTE_FROM_BENCH';
      playerId: PlayerId;
      reason: string;
    }
  | {
      kind: 'DISTRIBUTE_BENCH_DAMAGE';
      playerId: PlayerId;
      targetPlayerId: PlayerId;
      totalDamage: number;
      increment: number;
      attackName: string;
      /** Targetable instances: active + bench */
      eligibleInstanceIds: string[];
      attackElementEnergies: EnergyType[];
    }
  | {
      kind: 'SELECT_TOP_CARDS';
      playerId: PlayerId;
      cards: string[];
      pickCount: number;
      restTo: 'TOP' | 'BOTTOM';
      sourceLabel: string;
    }
  | {
      kind: 'REORDER_OPPONENT_TOP_DECK';
      playerId: PlayerId;
      targetPlayerId: PlayerId;
      cards: string[];
      sourceLabel: string;
    }
  | {
      kind: 'CHOOSE_ENEMY_BENCH_TARGET';
      playerId: PlayerId;
      targetPlayerId: PlayerId;
      effect: 'APPLY_BURN' | 'RETURN_TO_DECK';
      sourceLabel: string;
    }
  | {
      kind: 'CHOOSE_ENEMY_STAND_ATTACK';
      playerId: PlayerId;
      targetPlayerId: PlayerId;
      availableAttackIds: string[];
      sourceLabel: string;
    }
  | {
      kind: 'RECOVER_ITEM_FROM_DISCARD';
      playerId: PlayerId;
      destination: 'HAND' | 'DECK';
      eligibleCardIds: string[];
      sourceLabel: string;
    }
  | {
      kind: 'RETREAT_CHOOSE_NEW_ACTIVE';
      playerId: PlayerId;
      sourceLabel: string;
    }
  | {
      kind: 'SEARCH_DECK_CARDS';
      playerId: PlayerId;
      filter:
        | 'ENERGY'
        | 'STAND'
        | 'STAND_EVOLUTION'
        | 'CHARACTER_OR_STAND'
        | 'CONVENTIONAL_FIGHTER'
        | 'HAMON_USER'
        | 'ANY';
      maxPickCount: number;
      sourceLabel: string;
    }
  | {
      kind: 'RECOVER_ENERGY_FROM_DISCARD';
      playerId: PlayerId;
      eligibleCardIds: string[];
      sourceLabel: string;
    }
  | {
      kind: 'CHOOSE_ALLY_BENCH_HEAL';
      playerId: PlayerId;
      eligibleInstanceIds: string[];
      healAmount: number;
      /** When set (Wang Chan — Falsa Medicina), flips a coin: HEADS heals healAmount, TAILS deals coinFlipDamageAmount */
      coinFlipDamageAmount?: number;
      sourceLabel: string;
    }
  | {
      kind: 'PEEK_TOP_DECK';
      playerId: PlayerId;
      ownTopCards: string[];
      opponentTopCards: string[];
      sourceLabel: string;
    }
  | {
      kind: 'CHOOSE_PRIZE_CARD';
      playerId: PlayerId;
      reason: string;
    }
  | {
      kind: 'CHOOSE_STAND_FROM_DECK';
      playerId: PlayerId;
      targetInstanceId: string;
      eligibleStandCardIds: string[];
      sourceLabel: string;
    }
  | {
      kind: 'CHOOSE_ENEMY_EQUIPPED_ITEM';
      playerId: PlayerId;
      targetPlayerId: PlayerId;
      drawCount: number;
      sourceLabel: string;
    }
  | {
      kind: 'CHOOSE_HAND_CHARACTER_SWAP';
      playerId: PlayerId;
      eligibleHandIndices: number[];
      sourceLabel: string;
      endTurnAfterSwap?: boolean;
    }
  | {
      kind: 'CHOOSE_TOP_DECK_KEEP';
      playerId: PlayerId;
      revealedCardIds: string[];
      keepCount: number;
      sourceLabel: string;
    }
  | {
      kind: 'CHOOSE_DARBY_COIN_FLIP';
      playerId: PlayerId;
      attackerPlayerId: PlayerId;
      attackId: string;
      attackName: string;
      attackSource: 'CHARACTER' | 'STAND';
      coinResults: ('HEADS' | 'TAILS')[];
      copiedAttack?: { attack: AttackDef; source: 'CHARACTER' | 'STAND' };
      sourceLabel: string;
      ownerCharacterName?: string;
    }
  | {
      kind: 'CHOOSE_HAND_CARDS_TO_REVEAL';
      playerId: PlayerId;
      revealerPlayerId: PlayerId;
      revealCount: number;
      sourceLabel: string;
    }
  | {
      kind: 'TRANSFER_KO_ENERGY_TO_BENCH';
      playerId: PlayerId;
      koCharacterName: string;
      availableEnergies: EnergyType[];
      eligibleTargetInstanceIds: string[];
      sourceLabel: string;
    };

export interface ActiveLocationState {
  cardId: string;
  /** Player who played this Location, or 'CAMPAIGN' when pre-placed as a lore-accurate stage arena */
  playedBy: PlayerId | 'CAMPAIGN';
  /** Inherent holographic state of this specific played Location */
  isFoil?: boolean;
}

export interface GameState {
  rules: GameRulesConfig;
  phase: GamePhase;
  turnNumber: number;
  activePlayerId: PlayerId;
  firstPlayerId: PlayerId;
  winnerId: PlayerId | null;
  winReason: string | null;
  players: Record<PlayerId, PlayerState>;
  /** Shared active Location (Lugar) card sitting between both players; affects both sides */
  activeLocation: ActiveLocationState | null;
  pendingPrompt: PlayerPrompt | null;
  queuedPrompts: PlayerPrompt[];
  promptContinuation: PromptContinuation;
  nextEntitySeq: number;
  eventLog: CombatEvent[];
}
