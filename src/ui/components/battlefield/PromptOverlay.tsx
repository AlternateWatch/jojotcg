import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { ArrowDown, ArrowUp, Minus, Plus, Sparkles, Trophy } from 'lucide-react';
import { getCardById } from '../../../data/cardRegistry';
import { CARD_BACK_PATTERN_URL } from '../../../services/assetResolver';
import {
  computeEffectiveMaxHp,
  getAvailableAttacks,
  getEffectiveCharacterProfile,
} from '../../../engine/helpers/cardStats';
import { getStatusLabel } from '../../../engine/statuses/statusSystem';
import type { PromptResponsePayload } from '../../../engine/types/actions';
import type { GameState, PlayerPrompt } from '../../../engine/types/state';
import { CardView } from '../cards/CardView';
import { EnergyBadge } from '../cards/EnergyBadge';

interface PromptOverlayProps {
  state: GameState;
  prompt: PlayerPrompt;
  onRespond: (response: PromptResponsePayload) => void;
}

export function PromptOverlay({ state, prompt, onRespond }: PromptOverlayProps) {
  const player = state.players[prompt.playerId];
  const [allocation, setAllocation] = useState<Record<string, number>>({});
  const [pickedIndices, setPickedIndices] = useState<number[]>([]);
  const [reorderIndices, setReorderIndices] = useState<number[]>([]);
  const [peekTarget, setPeekTarget] = useState<'SELF' | 'OPPONENT' | null>(null);
  const [selectedPrizeIndex, setSelectedPrizeIndex] = useState<number | null>(null);
  const [selectedEnergyIndex, setSelectedEnergyIndex] = useState<number>(0);

  useEffect(() => {
    if (prompt.kind === 'DISTRIBUTE_BENCH_DAMAGE') {
      const init: Record<string, number> = {};
      for (const id of prompt.eligibleInstanceIds) init[id] = 0;
      setAllocation(init);
    } else if (
      prompt.kind === 'SELECT_TOP_CARDS' ||
      prompt.kind === 'SEARCH_DECK_CARDS' ||
      prompt.kind === 'CHOOSE_TOP_DECK_KEEP' ||
      prompt.kind === 'CHOOSE_HAND_CARDS_TO_REVEAL'
    ) {
      setPickedIndices([]);
    } else if (prompt.kind === 'REORDER_OPPONENT_TOP_DECK') {
      setReorderIndices(prompt.cards.map((_, i) => i));
    } else if (prompt.kind === 'PEEK_TOP_DECK') {
      setPeekTarget(null);
    } else if (prompt.kind === 'CHOOSE_PRIZE_CARD') {
      setSelectedPrizeIndex(null);
    } else if (prompt.kind === 'TRANSFER_KO_ENERGY_TO_BENCH') {
      setSelectedEnergyIndex(0);
    }
  }, [prompt]);

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.16 }}
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#060508]/85 p-4"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.92, y: 18 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.94, y: 10 }}
        transition={{ type: 'spring', stiffness: 420, damping: 28 }}
        className="jojo-panel max-h-[90vh] w-full max-w-3xl overflow-y-auto p-6"
      >
        <div className="mb-3 inline-block -skew-x-10 border-2 border-[#060508] bg-[#f2c12e] px-3 py-0.5 font-jojo-heading text-xs tracking-[0.18em] text-[#0b090e] uppercase shadow-[2px_2px_0_#060508]">
          <span className="inline-block skew-x-10">Decisión — {player.name}</span>
        </div>

        {/* 1. YARE YARE DAZE REACTION */}
        {prompt.kind === 'YARE_YARE_DAZE_REACTION' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-3xl text-[#f5efe0] uppercase">
              ¡YARE YARE DAZE!{' '}
              <span className="text-[#e6194b]">({prompt.sourceLabel})</span>
            </h3>
            <div className="jojo-panel-cream p-3 text-sm font-medium">
              Jotaro Kujo va a sufrir{' '}
              <strong className="uppercase">{getStatusLabel(prompt.status)}</strong>. Elige una
              carta de tu mano para descartarla y anular el efecto elemental, o rechaza.
            </div>
            <div className="flex flex-wrap justify-center gap-3 py-1">
              {player.hand.map((cardId, idx) => {
                const card = getCardById(cardId);
                if (!card) return null;
                return (
                  <CardView
                    key={`${cardId}-${idx}`}
                    card={card}
                    size="sm"
                    foil={Boolean(player.foilCardIds?.includes(card.id))}
                    highlighted
                    badgeText="DESCARTAR"
                    onClick={() =>
                      onRespond({
                        kind: 'YARE_YARE_DAZE_REACTION',
                        accept: true,
                        discardHandIndex: idx,
                      })
                    }
                  />
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => onRespond({ kind: 'YARE_YARE_DAZE_REACTION', accept: false })}
              className="jojo-btn-ink w-full py-2.5 font-jojo-heading text-sm tracking-widest uppercase"
            >
              No descartar (sufrir {getStatusLabel(prompt.status)})
            </button>
          </div>
        )}

        {/* 2. PROMOTE FROM BENCH / RETREAT */}
        {(prompt.kind === 'PROMOTE_FROM_BENCH' || prompt.kind === 'RETREAT_CHOOSE_NEW_ACTIVE') && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              Elige tu nuevo Personaje Activo
            </h3>
            <p className="text-sm text-zinc-300">
              {prompt.kind === 'PROMOTE_FROM_BENCH' ? prompt.reason : prompt.sourceLabel}
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              {player.bench.map((b) => {
                const prof = getEffectiveCharacterProfile(b);
                const card = getCardById(prof.currentCardId);
                if (!card) return null;
                return (
                  <div key={b.instanceId} className="flex flex-col items-center gap-1.5">
                    <CardView
                      card={card}
                      size="md"
                      foil={Boolean(player.foilCardIds?.includes(card.id))}
                      highlighted
                      badgeText={`${b.currentHp} HP`}
                      onClick={() =>
                        onRespond({ kind: prompt.kind, benchInstanceId: b.instanceId })
                      }
                    />
                    <span className="font-jojo-heading text-sm tracking-wider text-[#f2c12e]">
                      {prof.name}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. DISTRIBUTE BENCH DAMAGE */}
        {prompt.kind === 'DISTRIBUTE_BENCH_DAMAGE' && (() => {
          const targetPlayer = state.players[prompt.targetPlayerId];
          const targets = [
            ...(targetPlayer.active ? [{ inst: targetPlayer.active, label: 'ACTIVO' }] : []),
            ...targetPlayer.bench.map((b, i) => ({ inst: b, label: `BANCA ${i + 1}` })),
          ].filter((t) => prompt.eligibleInstanceIds.includes(t.inst.instanceId));

          const allocated = Object.values(allocation).reduce((s, n) => s + n, 0);
          const remaining = prompt.totalDamage - allocated;

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
                    Repartir Daño — {prompt.attackName}
                  </h3>
                  <p className="text-xs text-zinc-400">
                    Distribuye {prompt.totalDamage} puntos en bloques de {prompt.increment}.
                  </p>
                </div>
                <span
                  className={`border-2 border-[#060508] px-3 py-1 font-jojo-display text-base uppercase shadow-[3px_3px_0_#060508] ${
                    remaining === 0
                      ? 'bg-[#00b87c] text-[#0b090e]'
                      : 'bg-[#e6194b] text-white'
                  }`}
                >
                  Restante: {remaining}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {targets.map(({ inst, label }) => {
                  const prof = getEffectiveCharacterProfile(inst);
                  const val = allocation[inst.instanceId] ?? 0;
                  return (
                    <div
                      key={inst.instanceId}
                      className="flex items-center justify-between border-2 border-[#060508] bg-[#0e0b14] p-3 shadow-[3px_3px_0_#060508]"
                    >
                      <div>
                        <span className="font-jojo-heading text-[11px] tracking-widest text-[#f2c12e]">
                          {label}
                        </span>
                        <div className="font-bold text-[#f5efe0]">{prof.name}</div>
                        <div className="font-mono text-xs text-zinc-400">HP: {inst.currentHp}</div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          disabled={val < prompt.increment}
                          onClick={() =>
                            setAllocation((prev) => ({
                              ...prev,
                              [inst.instanceId]: Math.max(
                                0,
                                (prev[inst.instanceId] ?? 0) - prompt.increment,
                              ),
                            }))
                          }
                          className="jojo-btn-ink flex h-8 w-8 items-center justify-center disabled:opacity-30"
                        >
                          <Minus size={14} />
                        </button>
                        <span className="w-10 text-center font-jojo-display text-xl text-[#e6194b]">
                          {val}
                        </span>
                        <button
                          type="button"
                          disabled={remaining < prompt.increment}
                          onClick={() =>
                            setAllocation((prev) => ({
                              ...prev,
                              [inst.instanceId]: (prev[inst.instanceId] ?? 0) + prompt.increment,
                            }))
                          }
                          className="jojo-btn-primary flex h-8 w-8 items-center justify-center disabled:opacity-30"
                        >
                          <Plus size={14} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex gap-2.5">
                {targetPlayer.active && (
                  <button
                    type="button"
                    onClick={() => {
                      const allActive: Record<string, number> = {};
                      for (const id of prompt.eligibleInstanceIds) allActive[id] = 0;
                      allActive[targetPlayer.active!.instanceId] = prompt.totalDamage;
                      setAllocation(allActive);
                    }}
                    className="jojo-btn-ink px-4 py-2.5 font-jojo-heading text-xs tracking-wider uppercase"
                  >
                    Todo al Activo
                  </button>
                )}
                <button
                  type="button"
                  disabled={remaining !== 0}
                  onClick={() =>
                    onRespond({ kind: 'DISTRIBUTE_BENCH_DAMAGE', allocation })
                  }
                  className="jojo-btn-primary flex-1 py-2.5 font-jojo-heading text-base tracking-[0.12em] uppercase disabled:opacity-40"
                >
                  Confirmar Reparto
                </button>
              </div>
            </div>
          );
        })()}

        {/* 4. SELECT TOP CARDS */}
        {prompt.kind === 'SELECT_TOP_CARDS' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} — Elige {prompt.pickCount} carta(s)
            </h3>
            <p className="text-xs text-zinc-300">
              Seleccionadas: <strong>{pickedIndices.length}/{prompt.pickCount}</strong>. El resto irá
              a la parte {prompt.restTo === 'TOP' ? 'superior' : 'inferior'} del mazo.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {prompt.cards.map((cardId, idx) => {
                const card = getCardById(cardId);
                if (!card) return null;
                const isSelected = pickedIndices.includes(idx);
                return (
                  <CardView
                    key={`${cardId}-${idx}`}
                    card={card}
                    size="sm"
                    foil={Boolean(player.foilCardIds?.includes(card.id))}
                    selected={isSelected}
                    badgeText={isSelected ? 'ELEGIDA' : undefined}
                    onClick={() => {
                      setPickedIndices((prev) => {
                        if (prev.includes(idx)) return prev.filter((x) => x !== idx);
                        if (prev.length >= prompt.pickCount) return prev;
                        return [...prev, idx];
                      });
                    }}
                  />
                );
              })}
            </div>
            <button
              type="button"
              disabled={pickedIndices.length !== prompt.pickCount}
              onClick={() => onRespond({ kind: 'SELECT_TOP_CARDS', pickedIndices })}
              className="jojo-btn-primary w-full py-2.5 font-jojo-heading text-base tracking-widest uppercase disabled:opacity-40"
            >
              Confirmar Selección
            </button>
          </div>
        )}

        {/* 5. REORDER OPPONENT TOP DECK */}
        {prompt.kind === 'REORDER_OPPONENT_TOP_DECK' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} — Reordena el mazo rival
            </h3>
            <div className="space-y-2">
              {reorderIndices.map((origIdx, pos) => {
                const card = getCardById(prompt.cards[origIdx]!);
                return (
                  <div
                    key={`${origIdx}-${pos}`}
                    className="flex items-center justify-between border-2 border-[#060508] bg-[#0e0b14] px-4 py-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <span className="border border-[#060508] bg-[#f2c12e] px-2 py-0.5 font-mono text-xs font-bold text-[#0b090e]">
                        #{pos + 1}
                      </span>
                      <span className="font-bold text-[#f5efe0]">
                        {card?.name ?? prompt.cards[origIdx]}
                      </span>
                    </div>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={pos === 0}
                        onClick={() => {
                          setReorderIndices((prev) => {
                            const copy = [...prev];
                            const tmp = copy[pos - 1]!;
                            copy[pos - 1] = copy[pos]!;
                            copy[pos] = tmp;
                            return copy;
                          });
                        }}
                        className="jojo-btn-ink p-1.5 disabled:opacity-30"
                      >
                        <ArrowUp size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={pos === reorderIndices.length - 1}
                        onClick={() => {
                          setReorderIndices((prev) => {
                            const copy = [...prev];
                            const tmp = copy[pos + 1]!;
                            copy[pos + 1] = copy[pos]!;
                            copy[pos] = tmp;
                            return copy;
                          });
                        }}
                        className="jojo-btn-ink p-1.5 disabled:opacity-30"
                      >
                        <ArrowDown size={14} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() =>
                onRespond({ kind: 'REORDER_OPPONENT_TOP_DECK', orderedIndices: reorderIndices })
              }
              className="jojo-btn-primary w-full py-2.5 font-jojo-heading text-base tracking-widest uppercase"
            >
              Confirmar Orden
            </button>
          </div>
        )}

        {/* 6. CHOOSE ENEMY BENCH TARGET */}
        {prompt.kind === 'CHOOSE_ENEMY_BENCH_TARGET' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} — Objetivo en Banca Rival
            </h3>
            <p className="text-sm text-zinc-300">
              {prompt.effect === 'APPLY_BURN'
                ? 'Selecciona qué personaje de la banca rival pasará a estar Quemado.'
                : 'Selecciona qué personaje de la banca rival será devuelto a su mazo.'}
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              {state.players[prompt.targetPlayerId].bench.map((b) => {
                const prof = getEffectiveCharacterProfile(b);
                const card = getCardById(prof.currentCardId);
                if (!card) return null;
                return (
                  <CardView
                    key={b.instanceId}
                    card={card}
                    size="md"
                    foil={Boolean(state.players[prompt.targetPlayerId].foilCardIds?.includes(card.id))}
                    highlighted
                    badgeText={`${b.currentHp} HP`}
                    onClick={() =>
                      onRespond({ kind: 'CHOOSE_ENEMY_BENCH_TARGET', benchInstanceId: b.instanceId })
                    }
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* 7. CHOOSE ENEMY ATTACK (Manipulación de Cuerpos — Character or Stand attacks) */}
        {prompt.kind === 'CHOOSE_ENEMY_STAND_ATTACK' && (() => {
          const enemyActive = state.players[prompt.targetPlayerId].active;
          const attacks = enemyActive
            ? getAvailableAttacks(enemyActive)
                .map((a) => a.attack)
                .filter((a) => prompt.availableAttackIds.includes(a.id))
            : [];
          return (
            <div className="space-y-4">
              <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
                {prompt.sourceLabel} — Copiar Ataque Rival
              </h3>
              <div className="space-y-2">
                {attacks.map((atk) => (
                  <button
                    key={atk.id}
                    type="button"
                    onClick={() =>
                      onRespond({ kind: 'CHOOSE_ENEMY_STAND_ATTACK', attackId: atk.id })
                    }
                    className="jojo-btn-ink flex w-full items-center justify-between p-3.5 text-left"
                  >
                    <div>
                      <div className="font-jojo-heading text-lg tracking-wider text-white">
                        {atk.name}
                      </div>
                      {atk.effectText && (
                        <div className="mt-0.5 text-xs text-zinc-300">{atk.effectText}</div>
                      )}
                    </div>
                    <span className="border-2 border-[#060508] bg-[#e6194b] px-2.5 py-0.5 font-jojo-display text-sm text-white">
                      {atk.damageLabel ?? atk.baseDamage}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          );
        })()}

        {/* 8. RECOVER ITEM FROM DISCARD */}
        {prompt.kind === 'RECOVER_ITEM_FROM_DISCARD' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} — Recuperar Objeto
            </h3>
            <p className="text-xs text-zinc-300">
              Volverá a tu {prompt.destination === 'HAND' ? 'mano' : 'mazo'}.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {player.discard.map((cardId, idx) => {
                const card = getCardById(cardId);
                if (!card || card.type !== 'ITEM') return null;
                return (
                  <CardView
                    key={`${cardId}-${idx}`}
                    card={card}
                    size="sm"
                    foil={Boolean(player.foilCardIds?.includes(card.id))}
                    highlighted
                    onClick={() =>
                      onRespond({ kind: 'RECOVER_ITEM_FROM_DISCARD', discardIndex: idx })
                    }
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* 9. SEARCH DECK CARDS (¡Atracción entre usuarios de Stand! / Flecha de Stand / Flecha Réquiem) */}
        {prompt.kind === 'SEARCH_DECK_CARDS' && (() => {
          const eligible = player.deck
            .map((cardId, deckIdx) => ({ cardId, deckIdx, card: getCardById(cardId) }))
            .filter(
              (entry): entry is { cardId: string; deckIdx: number; card: NonNullable<typeof entry.card> } => {
                if (!entry.card) return false;
                if (prompt.filter === 'ANY') return true;
                if (prompt.filter === 'ENERGY') return entry.card.type === 'ENERGY';
                if (prompt.filter === 'STAND') return entry.card.type === 'STAND';
                if (prompt.filter === 'STAND_EVOLUTION') {
                  return entry.card.type === 'EVOLUTION' && entry.card.evolutionTarget === 'STAND';
                }
                if (prompt.filter === 'CONVENTIONAL_FIGHTER') {
                  return (
                    entry.card.type === 'CHARACTER' &&
                    entry.card.categories.includes('CONVENTIONAL_FIGHTER')
                  );
                }
                if (prompt.filter === 'HAMON_USER') {
                  return (
                    entry.card.type === 'CHARACTER' &&
                    entry.card.categories.includes('HAMON_USER')
                  );
                }
                return entry.card.type === 'CHARACTER' || entry.card.type === 'STAND';
              },
            )
            .sort((a, b) => {
              if (a.card.type !== b.card.type) {
                return a.card.type === 'STAND' ? -1 : 1;
              }
              return a.card.name.localeCompare(b.card.name);
            });

          const maxSelectable = Math.min(prompt.maxPickCount, eligible.length);

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
                    {prompt.sourceLabel} — Buscar en el Mazo
                  </h3>
                  <p className="text-xs text-zinc-300">
                    Elige hasta <strong>{maxSelectable}</strong>{' '}
                    {prompt.filter === 'ANY'
                      ? 'carta de tu mazo'
                      : prompt.filter === 'ENERGY'
                        ? 'carta(s) de Energía Básica'
                        : prompt.filter === 'STAND'
                          ? 'carta de Stand'
                          : prompt.filter === 'STAND_EVOLUTION'
                            ? 'carta de Evolución de Stand'
                            : prompt.filter === 'CONVENTIONAL_FIGHTER'
                              ? 'personaje Luchador Convencional'
                              : prompt.filter === 'HAMON_USER'
                                ? 'personaje Usuario de Hamon'
                                : 'carta de Stand o Personaje'}
                    . Tu mazo se barajará al terminar.
                  </p>
                </div>
                <span className="border-2 border-[#060508] bg-[#f2c12e] px-3 py-1 font-jojo-display text-sm text-[#0b090e] shadow-[3px_3px_0_#060508]">
                  {pickedIndices.length} / {maxSelectable}
                </span>
              </div>

              <div className="flex max-h-[52vh] flex-wrap justify-center gap-3 overflow-y-auto py-1">
                {eligible.map(({ card, deckIdx }) => {
                  const isSelected = pickedIndices.includes(deckIdx);
                  return (
                    <CardView
                      key={`${card.id}-${deckIdx}`}
                      card={card}
                      size="sm"
                      foil={Boolean(player.foilCardIds?.includes(card.id))}
                      selected={isSelected}
                      highlighted={!isSelected && pickedIndices.length < maxSelectable}
                      badgeText={isSelected ? 'ELEGIDA' : undefined}
                      onClick={() => {
                        setPickedIndices((prev) => {
                          if (prev.includes(deckIdx)) return prev.filter((x) => x !== deckIdx);
                          if (prev.length >= maxSelectable) return prev;
                          return [...prev, deckIdx];
                        });
                      }}
                    />
                  );
                })}
              </div>

              <button
                type="button"
                disabled={pickedIndices.length === 0 && maxSelectable > 0}
                onClick={() =>
                  onRespond({ kind: 'SEARCH_DECK_CARDS', deckIndices: pickedIndices })
                }
                className="jojo-btn-primary w-full py-2.5 font-jojo-heading text-base tracking-widest uppercase disabled:opacity-40"
              >
                Añadir a la Mano ({pickedIndices.length}/{maxSelectable}) y Barajar
              </button>
            </div>
          );
        })()}

        {/* 10. RECOVER ENERGY FROM DISCARD (Impulso Espiritual) */}
        {prompt.kind === 'RECOVER_ENERGY_FROM_DISCARD' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} — Recuperar Energía
            </h3>
            <p className="text-xs text-zinc-300">
              Elige 1 carta de Energía Básica de tu pila de descartes para devolverla a tu mano.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {player.discard.map((cardId, idx) => {
                const card = getCardById(cardId);
                if (!card || card.type !== 'ENERGY') return null;
                return (
                  <CardView
                    key={`${cardId}-${idx}`}
                    card={card}
                    size="sm"
                    foil={Boolean(player.foilCardIds?.includes(card.id))}
                    highlighted
                    badgeText="RECUPERAR"
                    onClick={() =>
                      onRespond({ kind: 'RECOVER_ENERGY_FROM_DISCARD', discardIndex: idx })
                    }
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* 11. CHOOSE ALLY HEAL (Giorno Giovanna / Gold Experience / Gold Experience Requiem) */}
        {prompt.kind === 'CHOOSE_ALLY_BENCH_HEAL' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} —{' '}
              {prompt.coinFlipDamageAmount ? 'Elegir Aliado en Banca' : 'Elegir Aliado para Curar'}
            </h3>
            <p className="text-xs text-zinc-300">
              {prompt.coinFlipDamageAmount ? (
                <>
                  Elige un aliado en banca y lanza una moneda:{' '}
                  <strong className="text-[#00e599]">Cara +{prompt.healAmount} HP</strong> /{' '}
                  <strong className="text-[#e6194b]">Cruz -{prompt.coinFlipDamageAmount} HP</strong>.
                </>
              ) : (
                <>
                  Elige un aliado para curarle{' '}
                  <strong className="text-[#00e599]">+{prompt.healAmount} HP</strong> (también
                  elimina Quemadura).
                </>
              )}
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              {[
                ...(player.active ? [{ ch: player.active, zoneLabel: 'Activo' }] : []),
                ...player.bench.map((ch) => ({ ch, zoneLabel: 'Banca' })),
              ]
                .filter(({ ch }) => prompt.eligibleInstanceIds.includes(ch.instanceId))
                .map(({ ch, zoneLabel }) => {
                  const prof = getEffectiveCharacterProfile(ch);
                  const card = getCardById(prof.currentCardId);
                  if (!card) return null;
                  const maxHp = computeEffectiveMaxHp(state, prompt.playerId, ch);
                  return (
                    <div key={ch.instanceId} className="flex flex-col items-center gap-1.5">
                      <CardView
                        card={card}
                        size="md"
                        foil={Boolean(player.foilCardIds?.includes(card.id))}
                        highlighted
                        badgeText={
                          prompt.coinFlipDamageAmount
                            ? `±${prompt.healAmount} HP`
                            : `+${prompt.healAmount} HP`
                        }
                        onClick={() =>
                          onRespond({
                            kind: 'CHOOSE_ALLY_BENCH_HEAL',
                            benchInstanceId: ch.instanceId,
                          })
                        }
                      />
                      <span className="font-jojo-heading text-sm tracking-wider text-[#f2c12e]">
                        {prof.name} ({zoneLabel})
                      </span>
                      <span className="font-mono text-xs text-zinc-400">
                        {ch.currentHp}/{maxHp} HP
                      </span>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {/* 12. PEEK TOP DECK (Tonpetty — Precognición) */}
        {prompt.kind === 'CHOOSE_HAND_CHARACTER_SWAP' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} — Cambiar Activo por Personaje de tu Mano
            </h3>
            <p className="text-xs text-zinc-300">
              Elige un personaje de tu mano para ocupar el Puesto Activo (tu activo actual volverá a
              tu mano).
            </p>
            <div className="flex flex-wrap justify-center gap-4">
              {prompt.eligibleHandIndices.map((hIdx) => {
                const cid = player.hand[hIdx];
                const card = cid ? getCardById(cid) : undefined;
                if (!card) return null;
                return (
                  <div key={`${hIdx}-${card.id}`} className="flex flex-col items-center gap-1.5">
                    <CardView
                      card={card}
                      size="md"
                      foil={Boolean(player.foilCardIds?.includes(card.id))}
                      highlighted
                      badgeText="A ACTIVO"
                      onClick={() =>
                        onRespond({
                          kind: 'CHOOSE_HAND_CHARACTER_SWAP',
                          handIndex: hIdx,
                        })
                      }
                    />
                    <span className="font-jojo-heading text-sm tracking-wider text-[#f2c12e]">
                      {card.name}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {prompt.kind === 'CHOOSE_TOP_DECK_KEEP' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} — Elige {prompt.keepCount} cartas
            </h3>
            <p className="text-xs text-zinc-300">
              Estas son las primeras {prompt.revealedCardIds.length} cartas de tu mazo. Selecciona{' '}
              <strong className="text-[#f2c12e]">{prompt.keepCount}</strong> para quedártelas en tu
              mano; las restantes volverán a posiciones aleatorias de tu mazo.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {prompt.revealedCardIds.map((cid, idx) => {
                const card = getCardById(cid);
                if (!card) return null;
                const isSelected = pickedIndices.includes(idx);
                return (
                  <div key={`${idx}-${cid}`} className="flex flex-col items-center gap-1.5">
                    <CardView
                      card={card}
                      size="md"
                      foil={Boolean(player.foilCardIds?.includes(card.id))}
                      highlighted={isSelected}
                      badgeText={isSelected ? 'ELEGIDA' : undefined}
                      onClick={() => {
                        setPickedIndices((prev) => {
                          if (prev.includes(idx)) return prev.filter((x) => x !== idx);
                          if (prev.length >= prompt.keepCount) return prev;
                          return [...prev, idx];
                        });
                      }}
                    />
                    <span className="font-jojo-heading text-xs tracking-wider text-zinc-200">
                      {card.name}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={pickedIndices.length !== prompt.keepCount}
                onClick={() =>
                  onRespond({
                    kind: 'CHOOSE_TOP_DECK_KEEP',
                    keepIndices: pickedIndices,
                  })
                }
                className="jojo-btn-primary -skew-x-10 px-6 py-2.5 font-jojo-heading text-sm tracking-widest uppercase disabled:opacity-40"
              >
                <span className="block skew-x-10">
                  Confirmar ({pickedIndices.length}/{prompt.keepCount})
                </span>
              </button>
            </div>
          </div>
        )}

        {prompt.kind === 'CHOOSE_DARBY_COIN_FLIP' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} — {prompt.ownerCharacterName ?? "Daniel J. D'Arby"}
            </h3>
            <p className="text-xs text-zinc-300">
              Lanzamiento de monedas para <strong className="text-[#f2c12e]">{prompt.attackName}</strong>.
              Pulsa una moneda para <strong className="text-[#00e599]">cambiar su resultado</strong> (Cara ⇄ Cruz) o mantén el resultado original.
            </p>
            <div className="flex flex-wrap justify-center gap-3 py-2">
              {prompt.coinResults.map((res, idx) => (
                <button
                  key={`darby-coin-${idx}`}
                  type="button"
                  onClick={() =>
                    onRespond({
                      kind: 'CHOOSE_DARBY_COIN_FLIP',
                      flipIndex: idx,
                    })
                  }
                  className={`flex h-20 w-20 flex-col items-center justify-center rounded-full border-4 border-[#060508] font-jojo-heading text-xs tracking-wider uppercase shadow-[4px_4px_0_#060508] transition hover:scale-105 ${
                    res === 'HEADS'
                      ? 'bg-[#f2c12e] text-[#0b090e] hover:bg-[#ffd659]'
                      : 'bg-[#2a1f3d] text-[#f5efe0] hover:bg-[#3c2d57]'
                  }`}
                >
                  <span className="font-mono text-[10px] opacity-75">#{idx + 1}</span>
                  <span className="text-sm font-black">{res === 'HEADS' ? 'CARA' : 'CRUZ'}</span>
                  <span className="text-[9px] font-bold opacity-80">
                    ⇄ {res === 'HEADS' ? 'CRUZ' : 'CARA'}
                  </span>
                </button>
              ))}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  onRespond({
                    kind: 'CHOOSE_DARBY_COIN_FLIP',
                    flipIndex: null,
                  })
                }
                className="jojo-btn-ink -skew-x-10 px-5 py-2 font-jojo-heading text-xs tracking-widest text-zinc-200 uppercase"
              >
                <span className="block skew-x-10">Mantener resultado</span>
              </button>
            </div>
          </div>
        )}

        {prompt.kind === 'CHOOSE_HAND_CARDS_TO_REVEAL' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} — Enseña {prompt.revealCount} carta(s)
            </h3>
            <p className="text-xs text-zinc-300">
              El rival ha usado <strong className="text-[#f2c12e]">{prompt.sourceLabel}</strong>.
              Elige <strong className="text-[#00e599]">{prompt.revealCount}</strong> carta(s) de tu
              mano para enseñárselas al rival.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {player.hand.map((cid, idx) => {
                const card = getCardById(cid);
                if (!card) return null;
                const isSelected = pickedIndices.includes(idx);
                return (
                  <div key={`reveal-${idx}-${cid}`} className="flex flex-col items-center gap-1.5">
                    <CardView
                      card={card}
                      size="md"
                      foil={Boolean(player.foilCardIds?.includes(card.id))}
                      highlighted={isSelected}
                      badgeText={isSelected ? 'ENSEÑAR' : undefined}
                      onClick={() => {
                        setPickedIndices((prev) => {
                          if (prev.includes(idx)) return prev.filter((x) => x !== idx);
                          if (prev.length >= prompt.revealCount) return prev;
                          return [...prev, idx];
                        });
                      }}
                    />
                    <span className="font-jojo-heading text-xs tracking-wider text-zinc-200">
                      {card.name}
                    </span>
                  </div>
                );
              })}
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                disabled={pickedIndices.length !== prompt.revealCount}
                onClick={() =>
                  onRespond({
                    kind: 'CHOOSE_HAND_CARDS_TO_REVEAL',
                    handIndices: pickedIndices,
                  })
                }
                className="jojo-btn-primary -skew-x-10 px-6 py-2.5 font-jojo-heading text-sm tracking-widest uppercase disabled:opacity-40"
              >
                <span className="block skew-x-10">
                  Enseñar ({pickedIndices.length}/{prompt.revealCount})
                </span>
              </button>
            </div>
          </div>
        )}

        {prompt.kind === 'TRANSFER_KO_ENERGY_TO_BENCH' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} — Legado de Energía
            </h3>
            <p className="text-xs text-zinc-300">
              <strong className="text-[#f2c12e]">{prompt.koCharacterName}</strong> fue derrotado.
              Elige 1 energía que tenía unida y pulsa el aliado al que deseas trasladarla (o
              omítelo).
            </p>
            <div className="space-y-2">
              <div className="font-jojo-heading text-[11px] tracking-widest text-zinc-400 uppercase">
                1. Selecciona la energía a trasladar
              </div>
              <div className="flex flex-wrap gap-2">
                {prompt.availableEnergies.map((energy, idx) => (
                  <button
                    key={`ko-en-${idx}-${energy}`}
                    type="button"
                    onClick={() => setSelectedEnergyIndex(idx)}
                    className={`rounded-full p-1 transition ${
                      selectedEnergyIndex === idx
                        ? 'ring-2 ring-[#f2c12e] bg-[#f2c12e]/20 scale-105'
                        : 'opacity-75 hover:opacity-100'
                    }`}
                  >
                    <EnergyBadge type={energy} size="md" showLabel />
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-2">
              <div className="font-jojo-heading text-[11px] tracking-widest text-zinc-400 uppercase">
                2. Elige el aliado destino
              </div>
              <div className="flex flex-wrap justify-center gap-3">
                {prompt.eligibleTargetInstanceIds.map((instId) => {
                  const ally =
                    player.active?.instanceId === instId
                      ? player.active
                      : player.bench.find((b) => b.instanceId === instId);
                  if (!ally) return null;
                  const profile = getEffectiveCharacterProfile(ally);
                  const card = getCardById(profile.currentCardId);
                  if (!card) return null;
                  return (
                    <div key={instId} className="flex flex-col items-center gap-1.5">
                      <CardView
                        card={card}
                        size="md"
                        foil={ally.isFoil ?? Boolean(player.foilCardIds?.includes(card.id))}
                        highlighted
                        badgeText="TRASLADAR"
                        onClick={() =>
                          onRespond({
                            kind: 'TRANSFER_KO_ENERGY_TO_BENCH',
                            energyIndex: selectedEnergyIndex,
                            targetInstanceId: instId,
                          })
                        }
                      />
                      <span className="font-jojo-heading text-xs tracking-wider text-zinc-200">
                        {profile.name}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() =>
                  onRespond({
                    kind: 'TRANSFER_KO_ENERGY_TO_BENCH',
                    energyIndex: null,
                  })
                }
                className="jojo-btn-ink -skew-x-10 px-5 py-2 font-jojo-heading text-xs tracking-widest text-zinc-200 uppercase"
              >
                <span className="block skew-x-10">No mover energía</span>
              </button>
            </div>
          </div>
        )}

        {prompt.kind === 'PEEK_TOP_DECK' && (
          <div className="space-y-4">
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              {prompt.sourceLabel} — Visión del Futuro
            </h3>
            {!peekTarget ? (
              <>
                <p className="text-xs text-zinc-300">
                  Elige qué mazo quieres observar: verás las próximas 3 cartas (en orden) sin
                  alterarlas.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <button
                    type="button"
                    disabled={prompt.ownTopCards.length === 0}
                    onClick={() => setPeekTarget('SELF')}
                    className="jojo-btn-primary py-3 font-jojo-heading text-sm tracking-widest uppercase disabled:opacity-40"
                  >
                    Ver mi mazo ({prompt.ownTopCards.length} cartas)
                  </button>
                  <button
                    type="button"
                    disabled={prompt.opponentTopCards.length === 0}
                    onClick={() => setPeekTarget('OPPONENT')}
                    className="jojo-btn-crimson py-3 font-jojo-heading text-sm tracking-widest uppercase disabled:opacity-40"
                  >
                    Ver mazo rival ({prompt.opponentTopCards.length} cartas)
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs text-zinc-300">
                  Próximas cartas del{' '}
                  <strong className="text-[#f2c12e]">
                    {peekTarget === 'SELF' ? 'tu mazo' : 'mazo rival'}
                  </strong>{' '}
                  (de izquierda a derecha, orden de robo):
                </p>
                <div className="flex flex-wrap justify-center gap-3 py-1">
                  {(peekTarget === 'SELF' ? prompt.ownTopCards : prompt.opponentTopCards).map(
                    (cardId, idx) => {
                      const card = getCardById(cardId);
                      if (!card) return null;
                      const peekOwner =
                        peekTarget === 'SELF'
                          ? player
                          : state.players[prompt.playerId === 'P1' ? 'P2' : 'P1'];
                      return (
                        <CardView
                          key={`${cardId}-${idx}`}
                          card={card}
                          size="sm"
                          foil={Boolean(peekOwner.foilCardIds?.includes(card.id))}
                          badgeText={`#${idx + 1}`}
                        />
                      );
                    },
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onRespond({ kind: 'PEEK_TOP_DECK', target: peekTarget })}
                  className="jojo-btn-primary w-full py-2.5 font-jojo-heading text-base tracking-widest uppercase"
                >
                  Continuar
                </button>
              </>
            )}
          </div>
        )}

        {/* 13. CHOOSE PRIZE CARD (3D Pack-style flip animation!) */}
        {prompt.kind === 'CHOOSE_PRIZE_CARD' && (() => {
          const totalSlots = Math.max(state.rules.prizeCardCount, player.prizeCards.length);
          const claimedSlots = Math.max(0, totalSlots - player.prizeCards.length);
          const revealedCardId =
            selectedPrizeIndex !== null ? player.prizeCards[selectedPrizeIndex] : undefined;
          const revealedCard = revealedCardId ? getCardById(revealedCardId) : undefined;
          const isWinningPrize = player.prizeCards.length === 1;

          return (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="flex items-center gap-2 font-jojo-display text-3xl text-[#f2c12e] uppercase">
                    <Trophy size={24} /> ¡Elige tu Carta de Premio!
                  </h3>
                  <p className="text-xs text-zinc-300">{prompt.reason}</p>
                </div>
                <span className="border-2 border-[#060508] bg-[#f2c12e] px-3 py-1 font-jojo-display text-sm text-[#0b090e] uppercase shadow-[3px_3px_0_#060508]">
                  Restantes: {player.prizeCards.length}/{totalSlots}
                </span>
              </div>

              <div className="grid grid-cols-2 justify-items-center gap-3 py-2 sm:grid-cols-3">
                {player.prizeCards.map((cardId, idx) => {
                  const card = getCardById(cardId);
                  const isFlipped = selectedPrizeIndex === idx;
                  const isDimmed = selectedPrizeIndex !== null && !isFlipped;

                  return (
                    <motion.div
                      key={`prize-slot-${idx}-${cardId}`}
                      initial={{ opacity: 0, y: 18, scale: 0.92 }}
                      animate={{
                        opacity: isDimmed ? 0.35 : 1,
                        y: 0,
                        scale: isDimmed ? 0.94 : 1,
                      }}
                      transition={{
                        delay: idx * 0.045,
                        type: 'spring',
                        stiffness: 340,
                        damping: 22,
                      }}
                      className="flex flex-col items-center gap-1.5"
                    >
                      <div className="jojo-3d-stage relative h-[207px] w-[148px]">
                        <AnimatePresence>
                          {isFlipped && (
                            <motion.div
                              key={`prize-ring-${idx}`}
                              aria-hidden="true"
                              initial={{ scale: 0.72, opacity: 0.95 }}
                              animate={{ scale: 1.55, opacity: 0 }}
                              exit={{ opacity: 0 }}
                              transition={{ duration: 0.65, ease: 'easeOut' }}
                              className="pointer-events-none absolute -inset-2 z-0 rounded-[12px] border-[4px] border-[#f2c12e]"
                            />
                          )}
                        </AnimatePresence>

                        <motion.div
                          animate={{
                            rotateY: isFlipped ? 180 : 0,
                            scale: isFlipped ? [1, 1.12, 1] : 1,
                            y: isFlipped ? [0, -14, 0] : 0,
                          }}
                          transition={{
                            rotateY: { type: 'spring', stiffness: 220, damping: 20 },
                            scale: { duration: 0.45, ease: 'easeOut' },
                            y: { duration: 0.4, ease: 'easeOut' },
                          }}
                          className="jojo-3d-card relative h-full w-full"
                        >
                          {/* FACE DOWN BACK (0 deg) */}
                          <motion.button
                            type="button"
                            disabled={selectedPrizeIndex !== null}
                            onClick={() => setSelectedPrizeIndex(idx)}
                            whileHover={
                              selectedPrizeIndex === null ? { y: -6, scale: 1.04 } : undefined
                            }
                            whileTap={selectedPrizeIndex === null ? { scale: 0.95 } : undefined}
                            className={`jojo-backface-hidden jojo-foil-shimmer absolute inset-0 flex flex-col items-center justify-center gap-2 overflow-hidden rounded-[8px] border-[3px] border-[#f2c12e] ${
                              selectedPrizeIndex === null
                                ? 'cursor-pointer'
                                : 'pointer-events-none'
                            }`}
                            style={{
                              backgroundImage: `url(${CARD_BACK_PATTERN_URL})`,
                              backgroundSize: '180px',
                              boxShadow: '0 0 18px rgba(242,193,46,0.45), 5px 5px 0 #060508',
                            }}
                          >
                            <div className="absolute inset-0 bg-[#0b090e]/55" />
                            <Trophy
                              size={24}
                              className="relative z-10 text-[#f2c12e] drop-shadow-[2px_2px_0_#060508]"
                            />
                            <span className="relative z-10 -skew-x-10 border-2 border-[#060508] bg-[#f2c12e] px-2.5 py-0.5 font-jojo-display text-xs tracking-widest text-[#0b090e] uppercase shadow-[3px_3px_0_#060508]">
                              <span className="inline-block skew-x-10">PREMIO #{idx + 1}</span>
                            </span>
                            <span className="relative z-10 font-mono text-[10px] font-bold tracking-widest text-[#f5efe0] uppercase opacity-90">
                              Clic para girar
                            </span>
                          </motion.button>

                          {/* REVEALED FRONT (180 deg) */}
                          <div
                            className="jojo-backface-hidden absolute inset-0"
                            style={{
                              transform: 'rotateY(180deg)',
                              filter: 'drop-shadow(0 0 14px rgba(242,193,46,0.75))',
                            }}
                          >
                            {card && (
                              <CardView
                                card={card}
                                size="md"
                                showInspectButton={false}
                                foil={Boolean(player.foilCardIds?.includes(card.id))}
                              />
                            )}
                          </div>
                        </motion.div>
                      </div>
                    </motion.div>
                  );
                })}

                {/* Already claimed prize slots */}
                {Array.from({ length: claimedSlots }).map((_, idx) => (
                  <div
                    key={`claimed-prize-${idx}`}
                    className="flex h-[207px] w-[148px] flex-col items-center justify-center gap-1.5 rounded-[8px] border-2 border-dashed border-[#f2c12e]/25 bg-[#0b090e]/45 text-center"
                  >
                    <Trophy size={18} className="text-[#f2c12e]/35" />
                    <span className="font-jojo-heading text-[11px] tracking-widest text-zinc-500 uppercase">
                      Reclamada
                    </span>
                  </div>
                ))}
              </div>

              {selectedPrizeIndex !== null && (
                <motion.div
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="space-y-2.5 pt-1"
                >
                  <div className="border-2 border-[#060508] bg-[#0e0b14] px-4 py-2.5 text-center">
                    <div className="font-mono text-[11px] font-bold tracking-widest text-[#00e599] uppercase">
                      {isWinningPrize
                        ? '¡ÚLTIMA CARTA DE PREMIO — VICTORIA!'
                        : '¡Carta de Premio revelada!'}
                    </div>
                    <div className="font-jojo-display text-2xl text-[#f2c12e] uppercase">
                      {revealedCard?.name ?? revealedCardId}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onRespond({ kind: 'CHOOSE_PRIZE_CARD', prizeIndex: selectedPrizeIndex })
                    }
                    className="jojo-btn-primary inline-flex w-full items-center justify-center gap-2 py-3 font-jojo-heading text-base tracking-widest uppercase"
                  >
                    <Sparkles size={16} />
                    {isWinningPrize ? '¡Reclamar Victoria!' : 'Añadir a mi Mano y Continuar'}
                  </button>
                </motion.div>
              )}
            </div>
          );
        })()}

        {/* 13. CHOOSE STAND FROM DECK (Llamada de Stand) */}
        {prompt.kind === 'CHOOSE_STAND_FROM_DECK' && (
          <div className="space-y-4 text-center">
            <div className="inline-block -skew-x-10 border-2 border-[#060508] bg-[#00b87c] px-3 py-0.5 font-jojo-heading text-xs tracking-[0.2em] text-[#0b090e] uppercase">
              <span className="inline-block skew-x-10">{prompt.sourceLabel}</span>
            </div>
            <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
              Elige el Stand a Invocar desde tu Mazo
            </h3>
            <p className="text-xs text-zinc-300">
              Se equipará directamente al Usuario seleccionado desde tu mazo.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              {prompt.eligibleStandCardIds.map((standId) => {
                const card = getCardById(standId);
                if (!card) return null;
                return (
                  <CardView
                    key={standId}
                    card={card}
                    size="sm"
                    foil={Boolean(player.foilCardIds?.includes(card.id))}
                    highlighted
                    badgeText="INVOCAR"
                    onClick={() =>
                      onRespond({ kind: 'CHOOSE_STAND_FROM_DECK', standCardId: standId })
                    }
                  />
                );
              })}
            </div>
          </div>
        )}

        {/* 14. CHOOSE ENEMY EQUIPPED ITEM (Carterista de Nueva York) */}
        {prompt.kind === 'CHOOSE_ENEMY_EQUIPPED_ITEM' && (() => {
          const targetPlayer = state.players[prompt.targetPlayerId];
          const entries = [
            ...(targetPlayer.active
              ? targetPlayer.active.attachedItems.map((it) => ({
                  ch: targetPlayer.active!,
                  zoneLabel: 'Activo',
                  it,
                }))
              : []),
            ...targetPlayer.bench.flatMap((ch) =>
              ch.attachedItems.map((it) => ({ ch, zoneLabel: 'Banca', it })),
            ),
          ];
          return (
            <div className="space-y-4 text-center">
              <div className="inline-block -skew-x-10 border-2 border-[#060508] bg-[#e6194b] px-3 py-0.5 font-jojo-heading text-xs tracking-[0.2em] text-white uppercase">
                <span className="inline-block skew-x-10">{prompt.sourceLabel}</span>
              </div>
              <h3 className="font-jojo-display text-2xl text-[#f5efe0] uppercase">
                Elige un Objeto Rival para Descartar
              </h3>
              <p className="text-xs text-zinc-300">
                Descarta el objeto seleccionado del campo rival y roba{' '}
                <strong className="text-[#f2c12e]">{prompt.drawCount} carta</strong>.
              </p>
              <div className="flex flex-wrap justify-center gap-4">
                {entries.map(({ ch, zoneLabel, it }) => {
                  const itemCard = getCardById(it.cardId);
                  if (!itemCard) return null;
                  const ownerName = getEffectiveCharacterProfile(ch).name;
                  return (
                    <div key={it.instanceId} className="flex flex-col items-center gap-1.5">
                      <CardView
                        card={itemCard}
                        size="md"
                        foil={Boolean(targetPlayer.foilCardIds?.includes(itemCard.id))}
                        highlighted
                        badgeText="DESCARTAR"
                        onClick={() =>
                          onRespond({
                            kind: 'CHOOSE_ENEMY_EQUIPPED_ITEM',
                            characterInstanceId: ch.instanceId,
                            itemInstanceId: it.instanceId,
                          })
                        }
                      />
                      <span className="font-jojo-heading text-xs tracking-wider text-[#f2c12e]">
                        En {ownerName} ({zoneLabel})
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })()}
      </motion.div>
    </motion.div>
  );
}
