import type { CombatEvent } from './events';
import type { GameState, PlayerId } from './state';

export type PromptResponsePayload =
  | { kind: 'YARE_YARE_DAZE_REACTION'; accept: boolean; discardHandIndex?: number }
  | { kind: 'PROMOTE_FROM_BENCH'; benchInstanceId: string }
  | { kind: 'DISTRIBUTE_BENCH_DAMAGE'; allocation: Record<string, number> }
  | { kind: 'SELECT_TOP_CARDS'; pickedIndices: number[]; restOrderIndices?: number[] }
  | { kind: 'REORDER_OPPONENT_TOP_DECK'; orderedIndices: number[] }
  | { kind: 'CHOOSE_ENEMY_BENCH_TARGET'; benchInstanceId: string }
  | { kind: 'CHOOSE_ENEMY_STAND_ATTACK'; attackId: string }
  | { kind: 'RECOVER_ITEM_FROM_DISCARD'; discardIndex: number }
  | { kind: 'RETREAT_CHOOSE_NEW_ACTIVE'; benchInstanceId: string }
  | { kind: 'SEARCH_DECK_CARDS'; deckIndices: number[] }
  | { kind: 'RECOVER_ENERGY_FROM_DISCARD'; discardIndex: number }
  | { kind: 'CHOOSE_ALLY_BENCH_HEAL'; benchInstanceId: string }
  | { kind: 'PEEK_TOP_DECK'; target: 'SELF' | 'OPPONENT' }
  | { kind: 'CHOOSE_PRIZE_CARD'; prizeIndex: number }
  | { kind: 'CHOOSE_STAND_FROM_DECK'; standCardId: string }
  | { kind: 'CHOOSE_ENEMY_EQUIPPED_ITEM'; characterInstanceId: string; itemInstanceId: string }
  | { kind: 'CHOOSE_HAND_CHARACTER_SWAP'; handIndex: number }
  | { kind: 'CHOOSE_TOP_DECK_KEEP'; keepIndices: number[] }
  | { kind: 'CHOOSE_DARBY_COIN_FLIP'; flipIndex: number | null }
  | { kind: 'CHOOSE_HAND_CARDS_TO_REVEAL'; handIndices: number[] }
  | { kind: 'TRANSFER_KO_ENERGY_TO_BENCH'; energyIndex: number | null; targetInstanceId?: string };

export type GameAction =
  | { type: 'PERFORM_MULLIGAN'; playerId: PlayerId }
  | { type: 'CONFIRM_STARTING_HAND'; playerId: PlayerId }
  | {
      type: 'CHOOSE_STARTING_ACTIVE';
      playerId: PlayerId;
      handIndex: number;
      benchHandIndices?: number[];
    }
  | { type: 'EQUIP_STAND'; playerId: PlayerId; handIndex: number; targetInstanceId: string }
  | {
      type: 'SUMMON_STAND_FROM_DECK';
      playerId: PlayerId;
      targetInstanceId: string;
      standCardId?: string;
    }
  | { type: 'ATTACH_ENERGY'; playerId: PlayerId; handIndex: number; targetInstanceId: string }
  | { type: 'PLAY_ITEM'; playerId: PlayerId; handIndex: number; targetInstanceId?: string }
  | { type: 'PLAY_LOCATION'; playerId: PlayerId; handIndex: number }
  | { type: 'EVOLVE_CARD'; playerId: PlayerId; handIndex: number }
  | { type: 'USE_PREP_ABILITY'; playerId: PlayerId; sourceInstanceId: string }
  | { type: 'USE_HAND_ABILITY'; playerId: PlayerId; handIndex: number }
  | { type: 'PLAY_TO_BENCH'; playerId: PlayerId; handIndex: number }
  | { type: 'SWAP_ACTIVE_WITH_BENCH'; playerId: PlayerId; benchInstanceId: string }
  | { type: 'RETREAT_ACTIVE'; playerId: PlayerId; benchInstanceId: string }
  | { type: 'ENTER_COMBAT_PHASE'; playerId: PlayerId }
  | { type: 'USE_ATTACK'; playerId: PlayerId; attackId: string }
  | { type: 'END_TURN'; playerId: PlayerId }
  | { type: 'RESPOND_PROMPT'; playerId: PlayerId; response: PromptResponsePayload }
  | { type: 'CONCEDE'; playerId: PlayerId };

export interface ValidationResult {
  ok: boolean;
  reason?: string;
}

export interface ActionResult {
  ok: boolean;
  state: GameState;
  events: CombatEvent[];
  error?: string;
}
