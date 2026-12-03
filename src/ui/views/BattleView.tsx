import { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { motion, AnimatePresence, useAnimationControls } from 'framer-motion';
import {
  AlertCircle,
  BookOpen,
  Copy,
  Eye,
  Flag,
  Gauge,
  Loader2,
  LogOut,
  MessageSquare,
  Palette,
  Pause,
  Play,
  ScrollText,
  Sparkles,
  Swords,
} from 'lucide-react';
import { getCampaignStageById } from '../../data/campaignData';
import { getCardById } from '../../data/cardRegistry';
import { getTutorialLessonById } from '../../data/tutorialData';
import { validateAction } from '../../engine/gameEngine';
import {
  getEffectiveCharacterProfile,
  getMaxEnergyAttachmentsThisTurn,
  getMaxPlayableCharacterDg,
} from '../../engine/helpers/cardStats';
import { getOpponentId } from '../../engine/helpers/stateHelpers';
import { computeTutorialStep } from '../../engine/tutorial/tutorialCoach';
import type { GamePhase } from '../../engine/types/state';
import { CARD_BACK_PATTERN_URL, PLAYMAT_THEMES } from '../../services/assetResolver';
import { onlineService } from '../../services/onlineService';
import { reportCompetitiveMatchResult } from '../../services/competitiveService';
import { resolveDraftBattleOutcome } from '../../services/draftService';
import { computeBattleReward } from '../../services/progressionService';
import {
  buildRoguelikeBattleModifiers,
  resolveRoguelikeBattleOutcome,
} from '../../services/roguelikeService';
import type { PlaymatThemeId, UserSettings } from '../../services/storageService';
import { useAppStore } from '../../store/useAppStore';
import {
  getControllingPlayerId,
  getNextActingPlayer,
  useBattleStore,
} from '../../store/useBattleStore';
import { BattleEffectsOverlay } from '../components/battlefield/BattleEffectsOverlay';
import { BattleModals } from '../components/battlefield/BattleModals';
import { BattleMusicController } from '../components/battlefield/BattleMusicController';
import { CharacterSlot } from '../components/battlefield/CharacterSlot';
import { CoinFlipOverlay } from '../components/battlefield/CoinFlipOverlay';
import { CombatLog } from '../components/battlefield/CombatLog';
import { CombatMovePlates } from '../components/battlefield/CombatMovePlates';
import { HandActionRibbon } from '../components/battlefield/HandActionRibbon';
import { LiveActionFeed } from '../components/battlefield/LiveActionFeed';
import { OnlineChatPanel } from '../components/battlefield/OnlineChatPanel';
import { PhysicalDeckPiles } from '../components/battlefield/PhysicalDeckPiles';
import { PileViewerModal } from '../components/battlefield/PileViewerModal';
import { PromptOverlay } from '../components/battlefield/PromptOverlay';
import { RoguelikeModifiersHud } from '../components/battlefield/RoguelikeModifiersHud';
import { TurnSplashOverlay } from '../components/battlefield/TurnSplashOverlay';
import { TutorialCoachBanner } from '../components/battlefield/TutorialCoachBanner';
import {
  BOARD_ARENA_BY_ID,
  BOARD_ARENAS,
  resolveBoardArenaId,
  type BoardArenaPreference,
} from '../../data/boardArenas';
import { CardView } from '../components/cards/CardView';
import { RulesModal } from '../components/common/RulesModal';
import { PackOpeningModal } from '../components/shop/PackOpeningModal';

const ThreeCombatCanvas = lazy(() =>
  import('../vfx/ThreeCombatCanvas').then((m) => ({ default: m.ThreeCombatCanvas })),
);
const ThreeBoardCanvas = lazy(() =>
  import('../vfx/ThreeBoardCanvas').then((m) => ({ default: m.ThreeBoardCanvas })),
);

const PHASE_STEPS: { phase: GamePhase; label: string }[] = [
  { phase: 'DRAW', label: 'ROBO' },
  { phase: 'PREPARATION', label: 'PREP' },
  { phase: 'COMBAT', label: 'COMBATE' },
  { phase: 'END_TURN', label: 'FIN' },
];

const AI_SPEED_MS: Record<UserSettings['animationSpeed'], number> = {
  slow: 1950,
  normal: 1300,
  fast: 680,
};

const SPEED_LABELS: Record<UserSettings['animationSpeed'], string> = {
  slow: 'Lento',
  normal: 'Normal',
  fast: 'Rápido',
};

const SPEED_ORDER: UserSettings['animationSpeed'][] = ['slow', 'normal', 'fast'];

export function BattleView() {
  const gameState = useBattleStore((s) => s.gameState);
  const mode = useBattleStore((s) => s.mode);
  const aiDifficulty = useBattleStore((s) => s.aiDifficulty);
  const dispatch = useBattleStore((s) => s.dispatch);
  const stepAiIfNeeded = useBattleStore((s) => s.stepAiIfNeeded);
  const coinShowcase = useBattleStore((s) => s.coinShowcase);
  const dismissCoinShowcase = useBattleStore((s) => s.dismissCoinShowcase);
  const impactBanner = useBattleStore((s) => s.impactBanner);
  const clearImpactBanner = useBattleStore((s) => s.clearImpactBanner);
  const vfxCue = useBattleStore((s) => s.vfxCue);
  const cardPopups = useBattleStore((s) => s.cardPopups);
  const clearCardPopups = useBattleStore((s) => s.clearCardPopups);
  const attackingPlayerId = useBattleStore((s) => s.attackingPlayerId);
  const clearAttackingPlayer = useBattleStore((s) => s.clearAttackingPlayer);
  const turnSplash = useBattleStore((s) => s.turnSplash);
  const clearTurnSplash = useBattleStore((s) => s.clearTurnSplash);
  const recentTicker = useBattleStore((s) => s.recentTicker);
  const aiPaused = useBattleStore((s) => s.aiPaused);
  const toggleAiPaused = useBattleStore((s) => s.toggleAiPaused);
  const extraAiDelayMs = useBattleStore((s) => s.extraAiDelayMs);
  const hotseatHandoffTo = useBattleStore((s) => s.hotseatHandoffTo);
  const confirmHotseatHandoff = useBattleStore((s) => s.confirmHotseatHandoff);
  const lastError = useBattleStore((s) => s.lastError);
  const clearError = useBattleStore((s) => s.clearError);
  const selectedHandIndex = useBattleStore((s) => s.selectedHandIndex);
  const setSelectedHandIndex = useBattleStore((s) => s.setSelectedHandIndex);
  const rematch = useBattleStore((s) => s.rematch);
  const resetBattle = useBattleStore((s) => s.resetBattle);
  const battleRewardClaimed = useBattleStore((s) => s.battleRewardClaimed);
  const lastBattleReward = useBattleStore((s) => s.lastBattleReward);
  const claimBattleReward = useBattleStore((s) => s.claimBattleReward);
  const activeCampaignStageId = useBattleStore((s) => s.activeCampaignStageId);
  const activeTutorialLessonId = useBattleStore((s) => s.activeTutorialLessonId);
  const activeRoguelikeNodeId = useBattleStore((s) => s.activeRoguelikeNodeId);
  const activeDraftMatchIndex = useBattleStore((s) => s.activeDraftMatchIndex);
  const activeCompetitiveMode = useBattleStore((s) => s.activeCompetitiveMode);
  const activeBattleTrackId = useBattleStore((s) => s.activeBattleTrackId);
  const campaignPackReward = useBattleStore((s) => s.campaignPackReward);
  const setCampaignPackReward = useBattleStore((s) => s.setCampaignPackReward);
  const onlineRoomCode = useBattleStore((s) => s.onlineRoomCode);
  const onlineRole = useBattleStore((s) => s.onlineRole);
  const onlineChatMessages = useBattleStore((s) => s.onlineChatMessages);
  const onlineSpectatorCount = useBattleStore((s) => s.onlineSpectatorCount);
  const setOnlineChatMessages = useBattleStore((s) => s.setOnlineChatMessages);
  const applyRemoteOnlineRoom = useBattleStore((s) => s.applyRemoteOnlineRoom);

  const authUser = useAppStore((s) => s.authUser);
  const settings = useAppStore((s) => s.settings);
  const awardBattleReward = useAppStore((s) => s.awardBattleReward);
  const completeCampaignStage = useAppStore((s) => s.completeCampaignStage);
  const completeTutorialLesson = useAppStore((s) => s.completeTutorialLesson);
  const roguelikeRun = useAppStore((s) => s.roguelikeRun);
  const setRoguelikeRun = useAppStore((s) => s.setRoguelikeRun);
  const draftRun = useAppStore((s) => s.draftRun);
  const setDraftRun = useAppStore((s) => s.setDraftRun);
  const setPlaymatTheme = useAppStore((s) => s.setPlaymatTheme);
  const setAnimationSpeed = useAppStore((s) => s.setAnimationSpeed);
  const setEnable3dVfx = useAppStore((s) => s.setEnable3dVfx);
  const setBoardArenaPreference = useAppStore((s) => s.setBoardArenaPreference);
  const setSelectedCampaignPart = useAppStore((s) => s.setSelectedCampaignPart);
  const setScreen = useAppStore((s) => s.setScreen);

  const [showLog, setShowLog] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const [lastSeenChatCount, setLastSeenChatCount] = useState(0);
  const [codeCopied, setCodeCopied] = useState(false);
  const [showRules, setShowRules] = useState(false);
  const [showCampaignPacks, setShowCampaignPacks] = useState(false);
  const [pileModal, setPileModal] = useState<{
    title: string;
    cardIds: string[];
    foilCardIds?: string[];
  } | null>(null);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [arenaTransitionBanner, setArenaTransitionBanner] = useState<{
    name: string;
    subtitle: string;
    accentHex: string;
    key: number;
  } | null>(null);
  const prevBoardArenaRef = useRef<string | null | undefined>(undefined);
  const tabletopControls = useAnimationControls();

  const isSpectator = mode === 'ONLINE' && onlineRole === 'SPECTATOR';
  const unreadChatCount = showChat
    ? 0
    : Math.max(0, onlineChatMessages.length - lastSeenChatCount);

  useEffect(() => {
    if (showChat) {
      setLastSeenChatCount(onlineChatMessages.length);
    }
  }, [showChat, onlineChatMessages.length]);

  const boardPref: BoardArenaPreference = settings.boardArenaPreference ?? 'auto';
  const activeBoardArenaId = resolveBoardArenaId({
    preference: boardPref,
    activeLocationCardId: gameState?.activeLocation?.cardId ?? null,
  });
  const activeBoardArena = activeBoardArenaId ? BOARD_ARENA_BY_ID[activeBoardArenaId] : null;

  useEffect(() => {
    if (!gameState) {
      prevBoardArenaRef.current = undefined;
      setArenaTransitionBanner(null);
      return;
    }
    if (prevBoardArenaRef.current === undefined) {
      prevBoardArenaRef.current = activeBoardArenaId;
      return;
    }
    if (prevBoardArenaRef.current !== activeBoardArenaId) {
      prevBoardArenaRef.current = activeBoardArenaId;
      if (activeBoardArenaId) {
        const def = BOARD_ARENA_BY_ID[activeBoardArenaId];
        setArenaTransitionBanner({
          name: def.name,
          subtitle: def.subtitle,
          accentHex: def.accentHex,
          key: Date.now(),
        });
        const timer = window.setTimeout(() => setArenaTransitionBanner(null), 1900);
        return () => window.clearTimeout(timer);
      }
      setArenaTransitionBanner(null);
    }
  }, [activeBoardArenaId, gameState]);

  const copyOnlineCode = () => {
    if (!onlineRoomCode || !navigator.clipboard?.writeText) return;
    void navigator.clipboard.writeText(onlineRoomCode);
    setCodeCopied(true);
    window.setTimeout(() => setCodeCopied(false), 1800);
  };

  // Tactile tabletop screen-shake on heavy impacts, KO, Time Stop & Evolution
  useEffect(() => {
    if (!impactBanner) return;
    if (
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }
    let amp = 0;
    if (impactBanner.kind === 'KO') amp = 11;
    else if (impactBanner.kind === 'TIME_STOP') amp = 9;
    else if (impactBanner.kind === 'EVOLUTION') amp = 7;
    else if (impactBanner.kind === 'DAMAGE') {
      const m = impactBanner.headline.match(/(\d+)/);
      const dmg = m ? Number.parseInt(m[1]!, 10) : 0;
      amp = dmg >= 70 ? 9 : dmg >= 40 ? 5 : 3;
    }
    if (amp <= 0) return;

    void tabletopControls.start({
      x: [0, -amp, amp, -amp * 0.65, amp * 0.45, -amp * 0.2, 0],
      y: [0, amp * 0.45, -amp * 0.4, amp * 0.25, 0],
      transition: { duration: 0.34, ease: 'easeOut' },
    });
  }, [impactBanner, tabletopControls]);

  // Readable, speed-configurable AI turn pacing (pauses during coin showcase or user pause)
  useEffect(() => {
    if (!gameState || mode !== 'VS_AI' || gameState.phase === 'GAME_OVER' || coinShowcase || aiPaused) {
      return;
    }
    const actor = getNextActingPlayer(gameState);
    if (!actor || !gameState.players[actor].isAi) return;

    const baseMs = AI_SPEED_MS[settings.animationSpeed] ?? 1300;
    const totalDelay = baseMs + extraAiDelayMs;

    const timer = window.setTimeout(() => {
      stepAiIfNeeded();
    }, totalDelay);

    return () => window.clearTimeout(timer);
  }, [gameState, mode, coinShowcase, aiPaused, settings.animationSpeed, extraAiDelayMs, stepAiIfNeeded]);

  // Award coins / campaign one-time pickup rewards exactly once when a battle finishes
  useEffect(() => {
    if (
      !gameState ||
      gameState.phase !== 'GAME_OVER' ||
      !gameState.winnerId ||
      battleRewardClaimed ||
      isSpectator
    ) {
      return;
    }
    const localPlayerId =
      mode === 'ONLINE' && (onlineRole === 'P1' || onlineRole === 'P2') ? onlineRole : 'P1';
    const didWin = gameState.winnerId === localPlayerId;

    if (activeRoguelikeNodeId && roguelikeRun) {
      const nextRun = resolveRoguelikeBattleOutcome(roguelikeRun, didWin);
      setRoguelikeRun(nextRun);
      if (didWin) {
        claimBattleReward({
          coins: nextRun.pendingReward?.goldAwarded ?? 0,
          label:
            nextRun.status === 'VICTORY'
              ? '¡EXPEDICIÓN ROGUELIKE COMPLETADA (PISO 30)!'
              : `Piso ${nextRun.currentFloor} superado · Elige 1 carta y recibe Oro de Expedición`,
        });
      } else {
        claimBattleReward({
          coins: 0,
          label: `Derrota en el Piso ${roguelikeRun.currentFloor} · Vuelve a la Expedición para cobrar tus Monedas`,
        });
      }
    } else if (activeCompetitiveMode) {
      const compName = authUser?.username ?? gameState.players[localPlayerId].name;
      const modeLabel = activeCompetitiveMode === 'PVP' ? '1v1 Online' : 'Contra la IA';
      claimBattleReward({
        coins: 0,
        label: didWin
          ? `¡Victoria Competitiva (${modeLabel})! Puntos sumados al ranking semanal`
          : `Derrota Competitiva (${modeLabel}) · Ranking semanal actualizado`,
      });
      void reportCompetitiveMatchResult({
        mode: activeCompetitiveMode,
        username: compName,
        won: didWin,
      });
    } else if (activeDraftMatchIndex !== null && draftRun) {
      const nextDraft = resolveDraftBattleOutcome(draftRun, didWin);
      setDraftRun(nextDraft);
      claimBattleReward({
        coins: 0,
        label:
          nextDraft.status === 'FINISHED'
            ? nextDraft.wins >= 5
              ? '¡CAMPEÓN DE ARENA DRAFT (5 VICTORIAS)! Vuelve para reclamar tus premios'
              : `Arena Draft finalizada (${nextDraft.wins}V - ${nextDraft.losses}D) · Vuelve para reclamar tus Monedas`
            : didWin
              ? `¡Victoria en Arena Draft! Marcador: ${nextDraft.wins}V - ${nextDraft.losses}D`
              : `Derrota en Arena Draft · Marcador: ${nextDraft.wins}V - ${nextDraft.losses}D`,
      });
    } else if (activeTutorialLessonId) {
      const lesson = getTutorialLessonById(activeTutorialLessonId);
      if (didWin && lesson) {
        const res = completeTutorialLesson(activeTutorialLessonId);
        if (res?.firstClear) {
          claimBattleReward({
            coins: res.coinsAwarded,
            label: `Tutorial Lección ${lesson.lessonNumber} completada${
              res.packOutcomes ? ` + ${res.packOutcomes.length} sobre(s)` : ''
            }`,
          });
          if (res.pack && res.packOutcomes) {
            setCampaignPackReward({ pack: res.pack, outcomes: res.packOutcomes });
          }
        } else {
          claimBattleReward({
            coins: 0,
            label: `Tutorial Lección ${lesson.lessonNumber} · Recompensa única ya recogida`,
          });
        }
      } else {
        claimBattleReward({
          coins: 15,
          label: 'Práctica de Tutorial · ¡Inténtalo de nuevo!',
        });
        awardBattleReward(15, false);
      }
    } else if (activeCampaignStageId) {
      const stage = getCampaignStageById(activeCampaignStageId);
      if (didWin && stage) {
        const res = completeCampaignStage(activeCampaignStageId);
        if (res?.firstClear) {
          claimBattleReward({
            coins: res.coinsAwarded,
            label: `Campaña Nivel ${stage.stageNumber} completado (1.ª vez)${
              res.packOutcomes ? ` + ${res.packOutcomes.length} sobre(s)` : ''
            }`,
          });
          if (res.pack && res.packOutcomes) {
            setCampaignPackReward({ pack: res.pack, outcomes: res.packOutcomes });
          }
        } else {
          claimBattleReward({
            coins: 0,
            label: `Nivel ${stage.stageNumber} completado · Recompensa única ya recogida`,
          });
        }
      } else {
        const lossReward = computeBattleReward('VS_AI', aiDifficulty, false);
        awardBattleReward(lossReward.coins, false);
        claimBattleReward(lossReward);
      }
    } else {
      const reward = computeBattleReward(mode, aiDifficulty, didWin);
      awardBattleReward(reward.coins, didWin);
      claimBattleReward(reward);
    }

    if (mode !== 'ONLINE') {
      void fetch('/api/matches/log', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mode: activeCampaignStageId ? `CAMPAIGN_${activeCampaignStageId}` : mode,
          p1Name: gameState.players.P1.name,
          p2Name: gameState.players.P2.name,
          winnerId: gameState.winnerId,
          winnerName: gameState.players[gameState.winnerId].name,
          winReason: gameState.winReason,
          turnNumber: gameState.turnNumber,
          p1DeckRemaining: gameState.players.P1.deck.length,
          p2DeckRemaining: gameState.players.P2.deck.length,
          p1HandCount: gameState.players.P1.hand.length,
          p2HandCount: gameState.players.P2.hand.length,
          eventLog: gameState.eventLog.slice(-40),
        }),
      }).catch(() => undefined);
    }
  }, [
    gameState,
    mode,
    onlineRole,
    aiDifficulty,
    activeCampaignStageId,
    activeTutorialLessonId,
    activeRoguelikeNodeId,
    activeDraftMatchIndex,
    activeCompetitiveMode,
    authUser,
    roguelikeRun,
    setRoguelikeRun,
    draftRun,
    setDraftRun,
    battleRewardClaimed,
    awardBattleReward,
    completeCampaignStage,
    completeTutorialLesson,
    claimBattleReward,
    setCampaignPackReward,
  ]);

  // Live polling synchronization for ONLINE 1v1 matches
  useEffect(() => {
    if (mode !== 'ONLINE' || !onlineRoomCode) return;
    let cancelled = false;
    const poll = async () => {
      const res = await onlineService.pollRoom(onlineRoomCode);
      if (!cancelled && res.ok) {
        applyRemoteOnlineRoom(res.room);
      }
    };
    const interval = window.setInterval(() => {
      void poll();
    }, 900);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [mode, onlineRoomCode, applyRemoteOnlineRoom]);

  // Auto-clear floating per-card damage/status popups after readable window
  useEffect(() => {
    if (cardPopups.length === 0) return;
    const timer = window.setTimeout(clearCardPopups, 2000);
    return () => window.clearTimeout(timer);
  }, [cardPopups, clearCardPopups]);

  // Reset attack lunge flag after lunge finishes
  useEffect(() => {
    if (!attackingPlayerId) return;
    const timer = window.setTimeout(clearAttackingPlayer, 500);
    return () => window.clearTimeout(timer);
  }, [attackingPlayerId, clearAttackingPlayer]);

  // Auto-dismiss error toasts
  useEffect(() => {
    if (!lastError) return;
    const t = window.setTimeout(() => clearError(), 4000);
    return () => window.clearTimeout(t);
  }, [lastError, clearError]);

  // Keyboard accessibility: Escape closes overlays & hand selection
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (coinShowcase) dismissCoinShowcase();
      else if (pileModal) setPileModal(null);
      else if (showThemePicker) setShowThemePicker(false);
      else if (selectedHandIndex !== null) setSelectedHandIndex(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [coinShowcase, dismissCoinShowcase, pileModal, showThemePicker, selectedHandIndex, setSelectedHandIndex]);

  if (!gameState) {
    if (isSpectator && onlineRoomCode) {
      return (
        <div className="relative flex min-h-screen flex-col items-center justify-center gap-5 bg-[#0b090e] p-6">
          <div className="jojo-panel max-w-lg space-y-4 p-7 text-center">
            <div className="inline-flex items-center gap-2 -skew-x-8 border-2 border-[#060508] bg-[#00b87c] px-3 py-1 font-jojo-heading text-xs tracking-widest text-[#0b090e] uppercase shadow-[2px_2px_0_#060508]">
              <span className="inline-flex skew-x-8 items-center gap-1.5">
                <Eye size={14} /> MODO ESPECTADOR · SALA {onlineRoomCode}
              </span>
            </div>
            <div className="flex items-center justify-center gap-2 text-[#f2c12e]">
              <Loader2 size={22} className="animate-spin" />
              <h2 className="font-jojo-display text-2xl uppercase">
                ESPERANDO INICIO DEL DUELO...
              </h2>
            </div>
            <p className="text-xs text-zinc-300">
              La sala existe y está esperando a que ambos jugadores entren e inicien el combate.
              La retransmisión comenzará automáticamente en cuanto empiece.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowChat((v) => !v)}
                className="jojo-btn-primary inline-flex items-center gap-1.5 px-4 py-2 font-jojo-heading text-xs tracking-widest uppercase"
              >
                <MessageSquare size={14} /> Chat ({onlineChatMessages.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  resetBattle();
                  setScreen('BATTLE_SETUP');
                }}
                className="jojo-btn-crimson inline-flex items-center gap-1.5 px-4 py-2 font-jojo-heading text-xs tracking-widest uppercase"
              >
                <LogOut size={14} /> Salir
              </button>
            </div>
          </div>

          <AnimatePresence>
            {showChat && (
              <motion.aside
                initial={{ x: 320, opacity: 0 }}
                animate={{ x: 0, opacity: 1 }}
                exit={{ x: 320, opacity: 0 }}
                transition={{ duration: 0.2 }}
                className="fixed top-4 right-4 bottom-4 z-40 w-[320px] max-w-[calc(100vw-2rem)]"
              >
                <OnlineChatPanel
                  roomCode={onlineRoomCode}
                  senderName={authUser?.username ?? 'Espectador'}
                  messages={onlineChatMessages}
                  spectatorCount={onlineSpectatorCount}
                  onMessagesUpdated={setOnlineChatMessages}
                  onClose={() => setShowChat(false)}
                />
              </motion.aside>
            )}
          </AnimatePresence>
        </div>
      );
    }

    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-[#0b090e] p-6">
        <p className="text-zinc-300">No hay ninguna partida en curso.</p>
        <button
          type="button"
          onClick={() => setScreen('BATTLE_SETUP')}
          className="jojo-btn-primary px-6 py-2.5 font-jojo-heading text-base uppercase"
        >
          Preparar Combate
        </button>
      </div>
    );
  }

  const theme = PLAYMAT_THEMES[settings.playmatTheme];
  const myId = getControllingPlayerId(gameState, mode, onlineRole);
  const enemyId = getOpponentId(myId);
  const myPlayer = gameState.players[myId];
  const enemyPlayer = gameState.players[enemyId];

  const isHumanTurn =
    !isSpectator &&
    !myPlayer.isAi &&
    gameState.phase !== 'GAME_OVER' &&
    !gameState.pendingPrompt &&
    (gameState.phase === 'SETUP_MULLIGAN' ||
      gameState.phase === 'SETUP_ACTIVE' ||
      gameState.activePlayerId === myId);

  const selectedCardId =
    selectedHandIndex !== null ? myPlayer.hand[selectedHandIndex] : undefined;
  const selectedCard = selectedCardId ? getCardById(selectedCardId) : undefined;

  const isTargetingStand =
    isHumanTurn && gameState.phase === 'PREPARATION' && selectedCard?.type === 'STAND';

  const maxEnergyThisTurn = getMaxEnergyAttachmentsThisTurn(gameState, myId);

  const isTargetingEnergy =
    isHumanTurn &&
    gameState.phase === 'PREPARATION' &&
    selectedCard?.type === 'ENERGY' &&
    myPlayer.energyAttachedThisTurn < maxEnergyThisTurn;

  const isTargetingItemAlly =
    isHumanTurn &&
    gameState.phase === 'PREPARATION' &&
    selectedCard?.type === 'ITEM' &&
    (selectedCard.itemKind === 'EQUIPPABLE' || selectedCard.targetScope === 'ANY_ALLY');

  const canTargetBoardCharacter = (instanceId: string): boolean => {
    if (selectedHandIndex === null) return false;
    if (isTargetingStand) {
      return validateAction(gameState, {
        type: 'EQUIP_STAND',
        playerId: myId,
        handIndex: selectedHandIndex,
        targetInstanceId: instanceId,
      }).ok;
    }
    if (isTargetingItemAlly) {
      return validateAction(gameState, {
        type: 'PLAY_ITEM',
        playerId: myId,
        handIndex: selectedHandIndex,
        targetInstanceId: instanceId,
      }).ok;
    }
    if (isTargetingEnergy) {
      return validateAction(gameState, {
        type: 'ATTACH_ENERGY',
        playerId: myId,
        handIndex: selectedHandIndex,
        targetInstanceId: instanceId,
      }).ok;
    }
    return false;
  };

  const targetHint = isTargetingStand
    ? 'EQUIPAR STAND'
    : isTargetingEnergy
      ? 'UNIR ENERGÍA'
      : isTargetingItemAlly
        ? selectedCard?.itemKind === 'EQUIPPABLE'
          ? 'EQUIPAR OBJETO'
          : 'USAR EN PERSONAJE'
        : undefined;

  const myActiveProfile = myPlayer.active ? getEffectiveCharacterProfile(myPlayer.active) : null;
  const isJosephFreeRetreat = myActiveProfile?.signatureAbility.id === 'NIGERUNDAYO';
  const isGeniecilloFreeSwap =
    myPlayer.bench.some(
      (b) => getEffectiveCharacterProfile(b).signatureAbility.id === 'GENIECILLO_MANNISH_BOY',
    ) && (myPlayer.cardsDrawnThisTurn ?? 0) >= 2;
  const isFreeBenchSwap = isJosephFreeRetreat || isGeniecilloFreeSwap;

  const enterCombatCheck = validateAction(gameState, {
    type: 'ENTER_COMBAT_PHASE',
    playerId: myId,
  });

  const activeTutorialLesson = activeTutorialLessonId
    ? getTutorialLessonById(activeTutorialLessonId)
    : undefined;
  const activeTutorialStep = activeTutorialLesson
    ? computeTutorialStep(activeTutorialLesson, gameState, myId)
    : null;

  const usablePrepAbilities =
    isHumanTurn && gameState.phase === 'PREPARATION'
      ? [...(myPlayer.active ? [myPlayer.active] : []), ...myPlayer.bench].filter(
          (ch) =>
            validateAction(gameState, {
              type: 'USE_PREP_ABILITY',
              playerId: myId,
              sourceInstanceId: ch.instanceId,
            }).ok,
        )
      : [];

  const summonableStandUsers =
    isHumanTurn && gameState.phase === 'PREPARATION'
      ? [...(myPlayer.active ? [myPlayer.active] : []), ...myPlayer.bench].filter(
          (ch) =>
            validateAction(gameState, {
              type: 'SUMMON_STAND_FROM_DECK',
              playerId: myId,
              targetInstanceId: ch.instanceId,
            }).ok,
        )
      : [];

  const handleDispatch = (action: Parameters<typeof dispatch>[0]) => {
    dispatch(action, settings.hotseatPrivacyScreen);
  };

  const handleTargetBoardCharacter = (targetInstanceId: string) => {
    if (selectedHandIndex === null) return;
    if (isTargetingStand) {
      handleDispatch({
        type: 'EQUIP_STAND',
        playerId: myId,
        handIndex: selectedHandIndex,
        targetInstanceId,
      });
    } else if (isTargetingEnergy) {
      handleDispatch({
        type: 'ATTACH_ENERGY',
        playerId: myId,
        handIndex: selectedHandIndex,
        targetInstanceId,
      });
    } else if (isTargetingItemAlly) {
      handleDispatch({
        type: 'PLAY_ITEM',
        playerId: myId,
        handIndex: selectedHandIndex,
        targetInstanceId,
      });
    }
  };

  const cycleSpeed = () => {
    const idx = SPEED_ORDER.indexOf(settings.animationSpeed);
    const next = SPEED_ORDER[(idx + 1) % SPEED_ORDER.length]!;
    setAnimationSpeed(next);
  };

  const popupsFor = (instanceId: string) =>
    cardPopups.filter((p) => p.targetInstanceId === instanceId);

  const handLen = myPlayer.hand.length;

  return (
    <div
      className="relative flex min-h-screen flex-col overflow-x-hidden bg-[#0b090e]"
      style={{
        backgroundImage: `url(${theme.patternUrl})`,
        backgroundSize: '340px',
      }}
    >
      {/* BASE 2D PLAYMAT OVERLAY (visible by default; smoothly covered when a 3D Location Arena activates) */}
      <div
        className="pointer-events-none fixed inset-0 transition-opacity duration-700"
        style={{
          background: theme.overlayGradient,
          opacity: activeBoardArenaId ? 0.12 : 1,
        }}
      />

      {/* THREE.JS 3D CUSTOM 75-DEG ARENA BOARD (dynamically animates in when a Location card is active) */}
      <AnimatePresence mode="wait">
        {activeBoardArenaId && (
          <motion.div
            key={activeBoardArenaId}
            initial={{ opacity: 0, scale: 1.05 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.98 }}
            transition={{ duration: 0.65, ease: 'easeOut' }}
            className="pointer-events-none fixed inset-0 z-0"
          >
            <Suspense fallback={null}>
              <ThreeBoardCanvas arenaId={activeBoardArenaId} />
            </Suspense>
            <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_center,transparent_45%,rgba(6,5,8,0.52)_100%)]" />
          </motion.div>
        )}
      </AnimatePresence>

      {/* DYNAMIC LOCATION TRANSFORMATION FLASH & BANNER */}
      <AnimatePresence>
        {arenaTransitionBanner && (
          <motion.div
            key={arenaTransitionBanner.key}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
            className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center"
          >
            <motion.div
              initial={{ opacity: 0.55, scale: 0.7 }}
              animate={{ opacity: 0, scale: 1.8 }}
              transition={{ duration: 0.75, ease: 'easeOut' }}
              className="absolute inset-0"
              style={{
                background: `radial-gradient(circle at center, ${arenaTransitionBanner.accentHex}66 0%, transparent 65%)`,
              }}
            />
            <motion.div
              initial={{ opacity: 0, y: 24, scale: 0.88 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -16, scale: 0.96 }}
              transition={{ type: 'spring', stiffness: 320, damping: 24 }}
              className="-skew-x-10 border-4 border-[#060508] bg-[#110d17]/95 px-7 py-3 text-center shadow-[8px_8px_0_#060508]"
              style={{ borderColor: arenaTransitionBanner.accentHex }}
            >
              <div className="skew-x-10">
                <div
                  className="font-jojo-heading text-[11px] tracking-[0.28em] uppercase"
                  style={{ color: arenaTransitionBanner.accentHex }}
                >
                  ¡ESCENARIO 3D ACTIVADO!
                </div>
                <div className="font-jojo-display text-2xl tracking-wider text-[#f5efe0] uppercase sm:text-3xl">
                  {arenaTransitionBanner.name}
                </div>
                <div className="text-[11px] font-medium text-zinc-300">
                  {arenaTransitionBanner.subtitle}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* THREE.JS 3D WEBGL COMBAT VFX STAGE */}
      <Suspense fallback={null}>
        <ThreeCombatCanvas cue={vfxCue} enabled={settings.enable3dVfx} />
      </Suspense>

      {/* COMPACT ARCADE TOP BAR */}
      <header className="relative z-30 flex flex-wrap items-center justify-between gap-2 border-b-2 border-[#060508] bg-[#110d17] px-3 py-1.5 shadow-[0_3px_0_#060508]">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              if (gameState.phase !== 'GAME_OVER' && !battleRewardClaimed && !isSpectator) {
                if (activeDraftMatchIndex !== null && draftRun && draftRun.status === 'IN_BATTLE') {
                  setDraftRun(resolveDraftBattleOutcome(draftRun, false));
                } else if (activeCompetitiveMode) {
                  const compName = authUser?.username ?? myPlayer.name;
                  void reportCompetitiveMatchResult({
                    mode: activeCompetitiveMode,
                    username: compName,
                    won: false,
                  });
                } else if (activeRoguelikeNodeId && roguelikeRun) {
                  setRoguelikeRun(resolveRoguelikeBattleOutcome(roguelikeRun, false));
                }
              }
              const returnTarget =
                activeDraftMatchIndex !== null
                  ? 'DRAFT'
                  : activeCompetitiveMode
                    ? 'COMPETITIVE'
                    : activeRoguelikeNodeId
                      ? 'ROGUELIKE'
                      : 'HOME';
              resetBattle();
              setScreen(returnTarget);
            }}
            className="jojo-btn-ink flex items-center gap-1 px-2.5 py-1 text-[11px] font-bold uppercase"
          >
            <LogOut size={13} /> Salir
          </button>

          <div className="flex items-center gap-2">
            <span className="-skew-x-10 border border-[#060508] bg-[#f2c12e] px-2 py-0.5 font-jojo-display text-xs text-[#0b090e]">
              <span className="inline-block skew-x-10">T{gameState.turnNumber}</span>
            </span>
            <span className="font-jojo-heading text-sm tracking-wider text-[#f5efe0] uppercase">
              {gameState.players[gameState.activePlayerId].name}
            </span>
            {mode === 'VS_AI' && (
              <span className="border border-[#060508] bg-[#1d1728] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#f2c12e] uppercase">
                IA {aiDifficulty === 'EASY' ? 'Fácil' : aiDifficulty === 'HARD' ? 'Difícil' : 'Normal'}
              </span>
            )}
            {mode === 'ONLINE' && onlineRoomCode && (
              <button
                type="button"
                onClick={copyOnlineCode}
                title="Copiar código de sala para invitar espectadores"
                className="inline-flex items-center gap-1 border border-[#060508] bg-[#00b87c] px-2 py-0.5 font-mono text-[10px] font-black text-[#0b090e] uppercase hover:bg-[#00e599]"
              >
                <Copy size={10} />
                {codeCopied ? '¡CÓDIGO COPIADO!' : `SALA ${onlineRoomCode}`}
              </button>
            )}
            {isSpectator && (
              <span className="inline-flex items-center gap-1 border border-[#060508] bg-[#f2c12e] px-2 py-0.5 font-mono text-[10px] font-black text-[#0b090e] uppercase">
                <Eye size={11} /> ESPECTADOR
              </span>
            )}
            {mode === 'ONLINE' && onlineSpectatorCount > 0 && (
              <span
                title={`${onlineSpectatorCount} espectador(es) viendo esta partida`}
                className="inline-flex items-center gap-1 border border-[#060508] bg-[#1d1728] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#00e599]"
              >
                <Eye size={11} /> {onlineSpectatorCount}
              </span>
            )}
            {mode === 'ONLINE' &&
              !isSpectator &&
              gameState.phase !== 'GAME_OVER' &&
              ((gameState.pendingPrompt && gameState.pendingPrompt.playerId !== myId) ||
                (!gameState.pendingPrompt &&
                  gameState.phase !== 'SETUP_MULLIGAN' &&
                  gameState.phase !== 'SETUP_ACTIVE' &&
                  gameState.activePlayerId !== myId)) && (
                <span className="border border-[#060508] bg-[#e6194b] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                  TURNO DEL RIVAL...
                </span>
              )}
            {mode === 'VS_AI' && gameState.players[gameState.activePlayerId].isAi && (
              <span className="border border-[#060508] bg-[#e6194b] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white uppercase">
                {aiPaused ? 'IA PAUSADA' : 'IA ACTUANDO...'}
              </span>
            )}
          </div>
        </div>

        {/* 4-Phase Stepper */}
        <div className="flex items-center gap-1" aria-label="Fases del turno">
          {PHASE_STEPS.map((step) => {
            const active = gameState.phase === step.phase;
            return (
              <span
                key={step.phase}
                className={`-skew-x-10 border px-2.5 py-0.5 font-jojo-heading text-xs tracking-widest uppercase ${
                  active
                    ? 'border-[#060508] bg-[#e6194b] text-white shadow-[2px_2px_0_#060508]'
                    : 'border-white/10 bg-[#1a1424] text-zinc-500'
                }`}
              >
                <span className="inline-block skew-x-10">{step.label}</span>
              </span>
            );
          })}
        </div>

        {/* Right Controls: Speed, Pause AI, 3D VFX, Rules, Playmat, Log */}
        <div className="relative flex flex-wrap items-center gap-1.5">
          {mode === 'VS_AI' && (
            <>
              <button
                type="button"
                onClick={cycleSpeed}
                title="Cambiar velocidad de la IA"
                className="jojo-btn-ink flex items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase"
              >
                <Gauge size={13} className="text-[#f2c12e]" />
                {SPEED_LABELS[settings.animationSpeed]}
              </button>
              <button
                type="button"
                onClick={toggleAiPaused}
                title={aiPaused ? 'Reanudar IA' : 'Pausar IA para leer el tablero'}
                className={`flex items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase ${
                  aiPaused ? 'jojo-btn-primary' : 'jojo-btn-ink'
                }`}
              >
                {aiPaused ? <Play size={12} /> : <Pause size={12} />}
                {aiPaused ? 'Seguir' : 'Pausa'}
              </button>
            </>
          )}

          <BattleMusicController trackId={activeBattleTrackId} />

          <button
            type="button"
            onClick={() => setEnable3dVfx(!settings.enable3dVfx)}
            title="Activar/desactivar efectos 3D Three.js"
            className={`flex items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase ${
              settings.enable3dVfx ? 'jojo-btn-ink text-[#00e599]' : 'jojo-btn-ink text-zinc-500'
            }`}
          >
            <Sparkles size={12} /> 3D {settings.enable3dVfx ? 'ON' : 'OFF'}
          </button>

          <button
            type="button"
            onClick={() => setShowRules(true)}
            className="jojo-btn-ink flex items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase"
          >
            <BookOpen size={13} /> Reglas
          </button>
          <button
            type="button"
            onClick={() => setShowThemePicker((v) => !v)}
            title="Elegir Tablero 3D (Three.js · 75°) o Tapete 2D"
            className={`flex items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase ${
              activeBoardArena ? 'jojo-btn-ink text-[#f2c12e]' : 'jojo-btn-ink'
            }`}
          >
            <Palette size={13} />
            <span className="hidden sm:inline">
              {activeBoardArena ? `3D: ${activeBoardArena.name}` : 'Tapete 2D'}
            </span>
          </button>
          {mode === 'ONLINE' && onlineRoomCode && (
            <button
              type="button"
              onClick={() => {
                setShowChat((v) => {
                  const next = !v;
                  if (next) setShowLog(false);
                  return next;
                });
              }}
              className={`relative flex items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase ${
                showChat ? 'jojo-btn-primary' : 'jojo-btn-ink'
              }`}
            >
              <MessageSquare size={13} /> Chat
              {unreadChatCount > 0 && (
                <span className="ml-0.5 border border-[#060508] bg-[#e6194b] px-1 font-mono text-[9px] font-black text-white">
                  {unreadChatCount}
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setShowLog((v) => {
                const next = !v;
                if (next) setShowChat(false);
                return next;
              });
            }}
            className={`flex items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase ${
              showLog ? 'jojo-btn-primary' : 'jojo-btn-ink'
            }`}
          >
            <ScrollText size={13} /> ({gameState.eventLog.length})
          </button>
          {gameState.phase !== 'GAME_OVER' && !isSpectator && (
            <button
              type="button"
              onClick={() => handleDispatch({ type: 'CONCEDE', playerId: myId })}
              className="jojo-btn-crimson flex items-center gap-1 px-2 py-1 text-[11px] font-bold uppercase"
            >
              <Flag size={12} />
            </button>
          )}

          <AnimatePresence>
            {showThemePicker && (
              <motion.div
                initial={{ opacity: 0, y: -8, scale: 0.95 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6, scale: 0.95 }}
                transition={{ duration: 0.14 }}
                className="jojo-panel absolute top-9 right-0 z-50 max-h-[75vh] w-68 space-y-1 overflow-y-auto p-2.5"
              >
                <div className="px-1.5 pt-0.5 pb-1 font-jojo-heading text-[10px] tracking-[0.2em] text-[#f2c12e] uppercase">
                  Tablero 3D (Three.js · 75°)
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setBoardArenaPreference('auto');
                    setShowThemePicker(false);
                  }}
                  className={`flex w-full items-center justify-between px-2 py-1.5 text-left text-xs ${
                    boardPref === 'auto'
                      ? 'bg-[#f2c12e] font-bold text-[#0b090e]'
                      : 'text-zinc-200 hover:bg-white/10'
                  }`}
                >
                  <span>Dinámico (2D base + Lugar 3D)</span>
                  <span className="text-[10px] opacity-75">AUTO</span>
                </button>
                {BOARD_ARENAS.map((arena) => (
                  <button
                    key={arena.id}
                    type="button"
                    onClick={() => {
                      setBoardArenaPreference(arena.id);
                      setShowThemePicker(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2 px-2 py-1.5 text-left text-xs ${
                      boardPref === arena.id
                        ? 'bg-[#f2c12e] font-bold text-[#0b090e]'
                        : 'text-zinc-200 hover:bg-white/10'
                    }`}
                  >
                    <span className="flex items-center gap-1.5">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 border border-[#060508]"
                        style={{ backgroundColor: arena.accentHex }}
                      />
                      <span>{arena.name}</span>
                    </span>
                    <span className="text-[10px] opacity-70">{arena.partLabel}</span>
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    setBoardArenaPreference('off');
                    setShowThemePicker(false);
                  }}
                  className={`flex w-full items-center justify-between px-2 py-1.5 text-left text-xs ${
                    boardPref === 'off'
                      ? 'bg-[#e6194b] font-bold text-white'
                      : 'text-zinc-400 hover:bg-white/10'
                  }`}
                >
                  <span>Desactivar 3D (Tapete 2D)</span>
                  <span className="text-[10px] opacity-75">2D</span>
                </button>

                <div className="my-1.5 border-t border-white/10" />
                <div className="px-1.5 pb-1 font-jojo-heading text-[10px] tracking-[0.2em] text-zinc-400 uppercase">
                  Tapete 2D Clásico
                </div>
                {(Object.keys(PLAYMAT_THEMES) as PlaymatThemeId[]).map((tid) => (
                  <button
                    key={tid}
                    type="button"
                    onClick={() => {
                      setPlaymatTheme(tid);
                      setBoardArenaPreference('off');
                      setShowThemePicker(false);
                    }}
                    className={`flex w-full items-center gap-2 px-2 py-1.5 text-left text-xs ${
                      boardPref === 'off' && settings.playmatTheme === tid
                        ? 'bg-[#f2c12e] font-bold text-[#0b090e]'
                        : 'text-zinc-200 hover:bg-white/10'
                    }`}
                  >
                    <span
                      className="h-4 w-5 border border-[#060508] bg-cover"
                      style={{ backgroundImage: `url(${PLAYMAT_THEMES[tid].patternUrl})` }}
                    />
                    <span className="truncate">{PLAYMAT_THEMES[tid].label}</span>
                  </button>
                ))}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </header>

      {/* INTERACTIVE TUTORIAL COACH BANNER */}
      {activeTutorialLessonId && (() => {
        const lesson = getTutorialLessonById(activeTutorialLessonId);
        return lesson ? (
          <TutorialCoachBanner lesson={lesson} gameState={gameState} myId={myId} />
        ) : null;
      })()}

      {/* Error Toast */}
      <AnimatePresence>
        {lastError && (
          <motion.div
            role="alert"
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className="fixed top-14 left-1/2 z-50 flex -translate-x-1/2 items-center gap-2 border-2 border-[#060508] bg-[#e6194b] px-4 py-2 text-xs font-bold text-white shadow-[4px_4px_0_#060508]"
          >
            <AlertCircle size={15} />
            <span>{lastError}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* DRAMATIC COMBAT IMPACT CUT-IN & TURN SPLASH */}
      <BattleEffectsOverlay banner={impactBanner} onClear={clearImpactBanner} />
      <TurnSplashOverlay
        splash={turnSplash}
        isMyTurn={turnSplash?.playerId === myId}
        onClear={clearTurnSplash}
      />

      {/* ALWAYS-VISIBLE LIVE ACTION NARRATOR STRIP */}
      <LiveActionFeed entries={recentTicker} />

      {/* ROGUELIKE SIDE MODIFIER TAGS (LEFT = ENEMY SCALING, RIGHT = PLAYER RELICS/BONUSES) */}
      {activeRoguelikeNodeId &&
        roguelikeRun &&
        (() => {
          const mods = buildRoguelikeBattleModifiers({
            run: roguelikeRun,
            nodeId: activeRoguelikeNodeId,
            enemyName: enemyPlayer.name,
            enemyDeckSize:
              enemyPlayer.deck.length +
              enemyPlayer.hand.length +
              enemyPlayer.prizeCards.length +
              enemyPlayer.discard.length +
              (enemyPlayer.active ? 1 : 0) +
              enemyPlayer.bench.length,
            aiDifficulty,
            rules: gameState.rules,
          });
          return (
            <RoguelikeModifiersHud
              playerModifiers={mods.playerModifiers}
              enemyModifiers={mods.enemyModifiers}
              relicIds={roguelikeRun.relicIds}
              playerName={myPlayer.name}
              enemyName={enemyPlayer.name}
            />
          );
        })()}

      {/* PHYSICAL DUEL TABLETOP */}
      <motion.div
        animate={tabletopControls}
        className="relative z-10 mx-auto flex w-full max-w-[1520px] flex-1 flex-col justify-between px-3 pt-2 pb-3"
      >
        <div
          className={`relative flex flex-1 flex-col justify-between gap-2 border-2 p-3 ${
            activeBoardArenaId
              ? 'border-[#f2c12e]/20 bg-[#0b090e]/18'
              : 'border-[#f2c12e]/25 bg-[#0b090e]/35'
          }`}
        >
          {/* ============ ENEMY SIDE ============ */}
          <div className="grid grid-cols-1 items-center gap-3 xl:grid-cols-[auto_1fr_auto]">
            <PhysicalDeckPiles
              deckCount={enemyPlayer.deck.length}
              prizeCount={enemyPlayer.prizeCards.length}
              discardIds={enemyPlayer.discard}
              foilCardIds={enemyPlayer.foilCardIds}
              label={enemyPlayer.name}
              onOpenDiscard={() =>
                setPileModal({
                  title: `Descartes — ${enemyPlayer.name}`,
                  cardIds: enemyPlayer.discard,
                  foilCardIds: enemyPlayer.foilCardIds,
                })
              }
            />

            <div className="flex flex-wrap items-start justify-center gap-6">
              {/* Enemy Bench */}
              <div className="flex flex-col items-center">
                <div className="mb-1.5 flex items-center gap-2">
                  <span className="font-jojo-heading text-[11px] tracking-[0.2em] text-zinc-400 uppercase">
                    Banca — {enemyPlayer.name} ({enemyPlayer.bench.length}/
                    {gameState.rules.maxBenchSize})
                  </span>
                  {enemyPlayer.handRevealedToOpponent ? (
                    <span className="inline-flex items-center gap-1 border border-[#060508] bg-[#00b87c] px-1.5 py-0.5 text-[9px] font-bold text-[#0b090e]">
                      <Eye size={10} /> MANO REVELADA
                    </span>
                  ) : (enemyPlayer.revealedHandCardIds?.length ?? 0) > 0 ? (
                    <span className="inline-flex items-center gap-1 border border-[#060508] bg-[#f2c12e] px-1.5 py-0.5 text-[9px] font-bold text-[#0b090e]">
                      <Eye size={10} /> {enemyPlayer.revealedHandCardIds!.length} REVELADA(S)
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap items-start justify-center gap-2.5">
                  {enemyPlayer.bench.map((b) => (
                    <CharacterSlot
                      key={b.instanceId}
                      state={gameState}
                      ownerId={enemyId}
                      character={b}
                      zone="BENCH"
                      popups={popupsFor(b.instanceId)}
                    />
                  ))}
                  {Array.from({
                    length: Math.max(0, gameState.rules.maxBenchSize - enemyPlayer.bench.length),
                  }).map((_, i) => (
                    <div
                      key={`eb-slot-${i}`}
                      className="flex h-[152px] w-[108px] items-center justify-center rounded-[7px] border border-dashed border-[#f2c12e]/20 bg-[#0b090e]/35 font-jojo-heading text-[11px] tracking-[0.2em] text-zinc-600 uppercase"
                    >
                      BANCA
                    </div>
                  ))}
                </div>
              </div>

              {/* Enemy Active */}
              <div className="flex flex-col items-center">
                <span className="mb-1.5 font-jojo-heading text-[11px] tracking-[0.2em] text-[#e6194b] uppercase">
                  Puesto Activo Rival
                </span>
                {enemyPlayer.active ? (
                  <CharacterSlot
                    state={gameState}
                    ownerId={enemyId}
                    character={enemyPlayer.active}
                    zone="ACTIVE"
                    popups={popupsFor(enemyPlayer.active.instanceId)}
                    isLunging={attackingPlayerId === enemyId}
                    lungeDirection="DOWN"
                  />
                ) : (
                  <div
                    data-vfx-owner={enemyId}
                    data-vfx-zone="ACTIVE"
                    className="flex h-[207px] w-[148px] items-center justify-center rounded-[7px] border-2 border-dashed border-[#e6194b]/35 bg-[#0b090e]/40 font-jojo-heading text-xs tracking-widest text-zinc-500 uppercase"
                  >
                    ACTIVO
                  </div>
                )}
              </div>
            </div>

            {/* Enemy Hand Preview (Full face-up hand for Spectators!) */}
            <div className="flex flex-col items-center gap-1">
              {isSpectator ? (
                <>
                  <span className="border border-[#060508] bg-[#e6194b] px-2 py-0.5 font-mono text-[10px] font-black text-white uppercase">
                    MANO DE {enemyPlayer.name} ({enemyPlayer.hand.length})
                  </span>
                  <div className="flex max-w-[360px] flex-wrap items-center justify-center gap-1 pt-1">
                    {enemyPlayer.hand.map((cid, i) => {
                      const c = getCardById(cid);
                      return c ? (
                        <motion.div
                          key={`spec-eh-${cid}-${i}`}
                          whileHover={{ scale: 1.35, y: 14, zIndex: 50 }}
                          className="relative"
                        >
                          <CardView
                            card={c}
                            size="xs"
                            foil={Boolean(enemyPlayer.foilCardIds?.includes(c.id))}
                          />
                        </motion.div>
                      ) : null;
                    })}
                  </div>
                </>
              ) : (
                <>
                  <div className="flex items-center justify-center">
                    {(() => {
                      const remainingRevealed = [...(enemyPlayer.revealedHandCardIds ?? [])];
                      return enemyPlayer.hand.slice(0, 6).map((cid, i) => {
                        let isCardRevealed = enemyPlayer.handRevealedToOpponent;
                        if (!isCardRevealed) {
                          const matchIdx = remainingRevealed.indexOf(cid);
                          if (matchIdx !== -1) {
                            remainingRevealed.splice(matchIdx, 1);
                            isCardRevealed = true;
                          }
                        }
                        if (isCardRevealed) {
                          const c = getCardById(cid);
                          return c ? (
                            <div key={`${cid}-${i}`} style={{ marginLeft: i === 0 ? 0 : -18 }}>
                              <CardView
                                card={c}
                                size="xs"
                                foil={Boolean(enemyPlayer.foilCardIds?.includes(c.id))}
                              />
                            </div>
                          ) : null;
                        }
                        return (
                          <div
                            key={`eb-${i}`}
                            style={{ marginLeft: i === 0 ? 0 : -16 }}
                            className="h-14 w-10 overflow-hidden rounded-[4px] border-2 border-[#060508] shadow-[2px_2px_0_#060508]"
                          >
                            <div
                              className="h-full w-full bg-cover bg-center"
                              style={{ backgroundImage: `url(${CARD_BACK_PATTERN_URL})` }}
                            />
                          </div>
                        );
                      });
                    })()}
                  </div>
                  <span className="font-mono text-[10px] font-bold text-zinc-400">
                    MANO RIVAL: {enemyPlayer.hand.length}
                  </span>
                </>
              )}
            </div>
          </div>

          {/* ============ CENTER CLASH DIVIDER, ACTIVE LOCATION & CONTROLS ============ */}
          <div className="relative my-1 flex flex-col gap-2">
            <div className="flex flex-wrap items-center justify-center gap-3">
              {/* SHARED ACTIVE LOCATION SLOT (Horizontal rotated 90°, text facing Active slot, between both players) */}
              {gameState.activeLocation &&
                (() => {
                  const locCard = getCardById(gameState.activeLocation.cardId);
                  if (!locCard) return null;
                  const locIsFoil =
                    gameState.activeLocation.isFoil ??
                    Boolean(
                      gameState.activeLocation.playedBy !== 'CAMPAIGN' &&
                        gameState.players[gameState.activeLocation.playedBy].foilCardIds?.includes(
                          locCard.id,
                        ),
                    );
                  return (
                    <button
                      type="button"
                      onClick={() => useAppStore.getState().openInspector(locCard.id, locIsFoil)}
                      title={`Lugar Activo: ${locCard.name} — ${locCard.description ?? ''}`}
                      className="group inline-flex w-fit items-center gap-2 border-2 border-[#2952d9] bg-[#0e1429]/95 px-2 py-1 text-left shadow-[3px_3px_0_#060508] transition hover:border-[#f2c12e]"
                    >
                      <div className="relative flex h-[74px] w-[104px] shrink-0 items-center justify-center overflow-visible">
                        <div className="-rotate-90 transition-transform duration-150 group-hover:scale-105">
                          <CardView
                            card={locCard}
                            size="xs"
                            showInspectButton={false}
                            foil={locIsFoil}
                          />
                        </div>
                      </div>
                      <div className="max-w-[165px] pr-0.5">
                        <div className="font-mono text-[9px] font-black tracking-[0.2em] text-sky-300 uppercase">
                          LUGAR ACTIVO
                        </div>
                        <div className="truncate font-jojo-heading text-xs tracking-wider text-[#f2c12e] uppercase">
                          {locCard.name}
                        </div>
                        <div className="text-[10px] leading-tight text-zinc-300">
                          Afecta a ambos jugadores
                        </div>
                      </div>
                    </button>
                  );
                })()}

              <div className="hidden h-[2px] flex-1 bg-gradient-to-r from-transparent via-[#f2c12e]/50 to-[#e6194b] sm:block" />
              <div className="flex flex-wrap items-center justify-center gap-2">
                {gameState.phase === 'PREPARATION' && (
                  <>
                    <div className="flex items-center gap-2 border-2 border-[#060508] bg-[#14101c] px-3 py-1 text-[11px] shadow-[3px_3px_0_#060508]">
                      <span className="text-zinc-400">
                        Energía:{' '}
                        <strong className="text-[#00e599]">
                          {myPlayer.energyAttachedThisTurn}/{maxEnergyThisTurn}
                        </strong>
                        {myPlayer.bonusEnergyAttachmentsThisTurn > 0 && (
                          <span className="ml-1 text-[10px] font-bold text-[#f2c12e]">
                            (+{myPlayer.bonusEnergyAttachmentsThisTurn})
                          </span>
                        )}
                      </span>
                      <span className="text-zinc-600">|</span>
                      <span className="text-zinc-400">
                        Obj:{' '}
                        <strong className="text-[#00e599]">
                          {myPlayer.itemsPlayedThisTurn}/{gameState.rules.maxItemsPerTurn ?? '∞'}
                        </strong>
                      </span>
                      <span className="text-zinc-600">|</span>
                      <span className="text-zinc-400">
                        Evo:{' '}
                        <strong className="text-[#f2c12e]">
                          {myPlayer.evolutionsPlayedThisTurn}/
                          {gameState.rules.maxEvolutionsPerTurn}
                        </strong>
                      </span>
                      <span className="text-zinc-600">|</span>
                      <span
                        title="Límite de DG en el Activo este turno (T1: DG 4 · T2: DG 5 · T3+: DG 6 · Usuarios de Stand permitidos en banca desde T1)"
                        className="text-zinc-400"
                      >
                        DG máx:{' '}
                        <strong className="text-[#e6194b]">
                          {getMaxPlayableCharacterDg(gameState.turnNumber)}
                        </strong>
                      </span>
                    </div>

                    {isHumanTurn && (
                      <>
                        {summonableStandUsers.map((ch) => {
                          const prof = getEffectiveCharacterProfile(ch);
                          return (
                            <button
                              key={`summon-${ch.instanceId}`}
                              type="button"
                              title="Llamada de Stand (finaliza el turno): invoca y equipa automáticamente un Stand compatible aleatorio desde tu mazo"
                              onClick={() =>
                                handleDispatch({
                                  type: 'SUMMON_STAND_FROM_DECK',
                                  playerId: myId,
                                  targetInstanceId: ch.instanceId,
                                })
                              }
                              className="border-2 border-[#060508] bg-[#00b87c] px-3 py-1.5 font-jojo-heading text-xs tracking-widest text-[#0b090e] uppercase shadow-[3px_3px_0_#060508] hover:bg-[#00e599]"
                            >
                              ⚡ Llamar Stand: {prof.name.split(' ')[0]} (Fin)
                            </button>
                          );
                        })}

                        {usablePrepAbilities.map((ch) => {
                          const prof = getEffectiveCharacterProfile(ch);
                          return (
                            <button
                              key={ch.instanceId}
                              type="button"
                              onClick={() =>
                                handleDispatch({
                                  type: 'USE_PREP_ABILITY',
                                  playerId: myId,
                                  sourceInstanceId: ch.instanceId,
                                })
                              }
                              className="jojo-btn-primary px-3 py-1.5 font-jojo-heading text-xs tracking-widest uppercase"
                            >
                              ★ {prof.signatureAbility.name}
                            </button>
                          );
                        })}

                        <button
                          type="button"
                          disabled={!enterCombatCheck.ok}
                          title={enterCombatCheck.reason}
                          onClick={() =>
                            handleDispatch({ type: 'ENTER_COMBAT_PHASE', playerId: myId })
                          }
                          className="jojo-btn-crimson inline-flex items-center gap-1.5 px-4 py-1.5 font-jojo-heading text-sm tracking-[0.14em] uppercase disabled:opacity-35"
                        >
                          <Swords size={15} /> Fase de Combate
                        </button>

                        <button
                          type="button"
                          onClick={() => handleDispatch({ type: 'END_TURN', playerId: myId })}
                          className="jojo-btn-ink px-3.5 py-1.5 font-jojo-heading text-xs tracking-widest uppercase"
                        >
                          Terminar Turno
                        </button>
                      </>
                    )}
                  </>
                )}

                {gameState.phase === 'COMBAT' && (
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="-skew-x-10 border-2 border-[#060508] bg-[#e6194b] px-3 py-1 font-jojo-display text-sm tracking-wider text-white uppercase shadow-[3px_3px_0_#060508]">
                      <span className="inline-block skew-x-10">
                        ¡FASE DE COMBATE!
                        {myPlayer.extraCombatActionsRemaining > 0
                          ? ` · ZA WARUDO (+${myPlayer.extraCombatActionsRemaining})`
                          : ''}
                      </span>
                    </span>
                    {isHumanTurn && (
                      <button
                        type="button"
                        onClick={() => handleDispatch({ type: 'END_TURN', playerId: myId })}
                        className="jojo-btn-ink px-3 py-1 font-jojo-heading text-xs tracking-widest uppercase"
                      >
                        Terminar Turno
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="h-[2px] flex-1 bg-gradient-to-l from-transparent via-[#f2c12e]/50 to-[#e6194b]" />
            </div>

            {isSpectator &&
              (gameState.phase === 'SETUP_MULLIGAN' ||
                gameState.phase === 'SETUP_ACTIVE' ||
                Boolean(gameState.pendingPrompt)) && (
                <div className="mx-auto inline-flex items-center gap-2 border-2 border-[#060508] bg-[#14101c] px-3 py-1 font-mono text-[11px] font-bold text-[#00e599] shadow-[3px_3px_0_#060508]">
                  <Eye size={13} />
                  {gameState.pendingPrompt
                    ? `${gameState.players[gameState.pendingPrompt.playerId].name} está resolviendo una decisión...`
                    : 'Los jugadores están preparando su mano y personaje activo inicial...'}
                </div>
              )}

            {gameState.phase === 'PREPARATION' &&
              isHumanTurn &&
              !enterCombatCheck.ok &&
              enterCombatCheck.reason && (
                <div className="mx-auto border border-[#f2c12e]/40 bg-[#14101c]/90 px-3 py-1 text-[11px] font-medium text-[#f2c12e]">
                  {enterCombatCheck.reason}
                </div>
              )}

            {gameState.phase === 'COMBAT' && isHumanTurn && (
              <CombatMovePlates
                gameState={gameState}
                playerId={myId}
                onDispatch={handleDispatch}
              />
            )}
          </div>

          {/* ============ PLAYER SIDE ============ */}
          <div className="grid grid-cols-1 items-center gap-3 xl:grid-cols-[auto_1fr_auto]">
            <div className="hidden xl:block xl:w-[66px]" />

            <div className="flex flex-wrap items-start justify-center gap-6">
              {/* Player Active */}
              <div className="flex flex-col items-center">
                <span className="mb-1.5 font-jojo-heading text-[11px] tracking-[0.2em] text-[#f2c12e] uppercase">
                  {isSpectator ? `Activo — ${myPlayer.name}` : 'Tu Puesto Activo'}
                </span>
                {myPlayer.active ? (
                  <CharacterSlot
                    state={gameState}
                    ownerId={myId}
                    character={myPlayer.active}
                    zone="ACTIVE"
                    isTargetable={canTargetBoardCharacter(myPlayer.active.instanceId)}
                    targetHint={targetHint}
                    popups={popupsFor(myPlayer.active.instanceId)}
                    isLunging={attackingPlayerId === myId}
                    lungeDirection="UP"
                    onClick={() => handleTargetBoardCharacter(myPlayer.active!.instanceId)}
                  />
                ) : (
                  <div
                    data-vfx-owner={myId}
                    data-vfx-zone="ACTIVE"
                    className="flex h-[207px] w-[148px] items-center justify-center rounded-[7px] border-2 border-dashed border-[#f2c12e]/35 bg-[#0b090e]/40 font-jojo-heading text-xs tracking-widest text-zinc-500 uppercase"
                  >
                    ACTIVO
                  </div>
                )}
              </div>

              {/* Player Bench */}
              <div className="flex flex-col items-center">
                <span className="mb-1.5 font-jojo-heading text-[11px] tracking-[0.2em] text-zinc-300 uppercase">
                  {isSpectator
                    ? `Banca — ${myPlayer.name} (${myPlayer.bench.length}/${gameState.rules.maxBenchSize})`
                    : `Tu Banca (${myPlayer.bench.length}/${gameState.rules.maxBenchSize})`}
                </span>
                <div className="flex flex-wrap items-start justify-center gap-2.5">
                  {myPlayer.bench.map((b) => {
                    const canSwap =
                      isHumanTurn &&
                      gameState.phase === 'PREPARATION' &&
                      validateAction(gameState, {
                        type: 'SWAP_ACTIVE_WITH_BENCH',
                        playerId: myId,
                        benchInstanceId: b.instanceId,
                      }).ok;
                    return (
                      <CharacterSlot
                        key={b.instanceId}
                        state={gameState}
                        ownerId={myId}
                        character={b}
                        zone="BENCH"
                        isTargetable={canTargetBoardCharacter(b.instanceId)}
                        targetHint={targetHint}
                        popups={popupsFor(b.instanceId)}
                        onClick={() => handleTargetBoardCharacter(b.instanceId)}
                        actionButton={
                          canSwap
                            ? {
                                label: isJosephFreeRetreat
                                  ? 'Nigerundayo!'
                                  : isGeniecilloFreeSwap
                                    ? 'Geniecillo!'
                                    : 'Cambiar (Fin)',
                                variant: isFreeBenchSwap ? 'gold' : 'warn',
                                onClick: () =>
                                  handleDispatch({
                                    type: 'SWAP_ACTIVE_WITH_BENCH',
                                    playerId: myId,
                                    benchInstanceId: b.instanceId,
                                  }),
                              }
                            : undefined
                        }
                      />
                    );
                  })}
                  {Array.from({
                    length: Math.max(0, gameState.rules.maxBenchSize - myPlayer.bench.length),
                  }).map((_, i) => (
                    <div
                      key={`mb-slot-${i}`}
                      className="flex h-[152px] w-[108px] items-center justify-center rounded-[7px] border border-dashed border-[#f2c12e]/25 bg-[#0b090e]/35 font-jojo-heading text-[11px] tracking-[0.2em] text-zinc-500 uppercase"
                    >
                      BANCA
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <PhysicalDeckPiles
              deckCount={myPlayer.deck.length}
              prizeCount={myPlayer.prizeCards.length}
              discardIds={myPlayer.discard}
              foilCardIds={myPlayer.foilCardIds}
              label={myPlayer.name}
              onOpenDiscard={() =>
                setPileModal({
                  title: `Descartes — ${myPlayer.name}`,
                  cardIds: myPlayer.discard,
                  foilCardIds: myPlayer.foilCardIds,
                })
              }
            />
          </div>
        </div>

        {/* ============ SELECTED CARD RIBBON + INTERACTIVE CARD FAN ============ */}
        <div className="relative mt-2 flex flex-col items-center">
          {isSpectator && (
            <span className="mb-1 border border-[#060508] bg-[#f2c12e] px-2.5 py-0.5 font-mono text-[10px] font-black text-[#0b090e] uppercase">
              MANO DE {myPlayer.name} ({myPlayer.hand.length})
            </span>
          )}
          <AnimatePresence>
            {isHumanTurn &&
              gameState.phase === 'PREPARATION' &&
              selectedHandIndex !== null &&
              selectedCard && (
                <motion.div
                  key={`ribbon-${selectedHandIndex}`}
                  initial={{ opacity: 0, y: 10, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.14 }}
                >
                  <HandActionRibbon
                    gameState={gameState}
                    playerId={myId}
                    handIndex={selectedHandIndex}
                    card={selectedCard}
                    onDispatch={handleDispatch}
                    onCancel={() => setSelectedHandIndex(null)}
                  />
                </motion.div>
              )}
          </AnimatePresence>

          <div
            aria-label="Cartas en mano"
            className="flex max-w-full items-end justify-center overflow-x-auto px-6 pt-6 pb-2"
          >
            {myPlayer.hand.map((cid, idx) => {
              const card = getCardById(cid);
              if (!card) return null;
              const isSelected = selectedHandIndex === idx;
              const mid = (handLen - 1) / 2;
              const offset = idx - mid;
              const angle = handLen > 1 ? Math.max(-12, Math.min(12, offset * 2.6)) : 0;
              const dropY = Math.abs(offset) * 3;
              const overlap = handLen > 7 ? -26 : handLen > 5 ? -16 : -6;

              return (
                <motion.div
                  key={`${cid}-${idx}`}
                  initial={false}
                  animate={{
                    rotate: isSelected ? 0 : angle,
                    y: isSelected ? -24 : dropY,
                    scale: isSelected ? 1.08 : 1,
                    zIndex: isSelected ? 40 : idx + 1,
                  }}
                  whileHover={{
                    y: -30,
                    rotate: 0,
                    scale: 1.2,
                    zIndex: 50,
                  }}
                  transition={{ type: 'spring', stiffness: 320, damping: 24 }}
                  style={{ marginLeft: idx === 0 ? 0 : overlap }}
                >
                  <CardView
                    card={card}
                    size="sm"
                    foil={Boolean(myPlayer.foilCardIds?.includes(card.id))}
                    selected={isSelected}
                    highlighted={
                      Boolean(
                        activeTutorialStep?.requiredCardType &&
                          card.type === activeTutorialStep.requiredCardType &&
                          isHumanTurn &&
                          gameState.phase === 'PREPARATION',
                      )
                    }
                    onClick={
                      isHumanTurn && gameState.phase === 'PREPARATION'
                        ? () => setSelectedHandIndex(isSelected ? null : idx)
                        : undefined
                    }
                  />
                </motion.div>
              );
            })}
          </div>
        </div>
      </motion.div>

      {/* SLIDE-OVER COMBAT LOG */}
      <AnimatePresence>
        {showLog && (
          <motion.aside
            initial={{ x: 320, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 320, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed top-12 right-3 bottom-3 z-30 w-[300px]"
          >
            <CombatLog events={gameState.eventLog} />
          </motion.aside>
        )}
      </AnimatePresence>

      {/* SLIDE-OVER ONLINE CHAT */}
      <AnimatePresence>
        {showChat && mode === 'ONLINE' && onlineRoomCode && (
          <motion.aside
            initial={{ x: 320, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: 320, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="fixed top-12 right-3 bottom-3 z-30 w-[320px] max-w-[calc(100vw-1.5rem)]"
          >
            <OnlineChatPanel
              roomCode={onlineRoomCode}
              senderName={
                isSpectator
                  ? authUser?.username ?? 'Espectador'
                  : myPlayer.name
              }
              messages={onlineChatMessages}
              spectatorCount={onlineSpectatorCount}
              onMessagesUpdated={setOnlineChatMessages}
              onClose={() => setShowChat(false)}
            />
          </motion.aside>
        )}
      </AnimatePresence>

      {/* SETUP, HOTSEAT & GAME OVER MODALS */}
      <BattleModals
        gameState={gameState}
        mode={mode}
        myId={myId}
        isSpectator={isSpectator}
        hotseatHandoffTo={hotseatHandoffTo}
        battleReward={lastBattleReward}
        isCampaign={Boolean(activeCampaignStageId)}
        isTutorial={Boolean(activeTutorialLessonId)}
        isRoguelike={Boolean(activeRoguelikeNodeId)}
        isDraft={activeDraftMatchIndex !== null}
        isCompetitive={Boolean(activeCompetitiveMode)}
        campaignPackReward={campaignPackReward}
        onOpenCampaignPacks={() => setShowCampaignPacks(true)}
        onReturnToRoguelike={() => {
          resetBattle();
          setScreen('ROGUELIKE');
        }}
        onReturnToDraft={() => {
          resetBattle();
          setScreen('DRAFT');
        }}
        onReturnToCompetitive={() => {
          resetBattle();
          setScreen('COMPETITIVE');
        }}
        onReturnToTutorial={() => {
          resetBattle();
          setScreen('TUTORIAL');
        }}
        onReturnToCampaign={() => {
          if (activeCampaignStageId) {
            const stage = getCampaignStageById(activeCampaignStageId);
            if (stage) setSelectedCampaignPart(stage.part);
          }
          resetBattle();
          setScreen('CAMPAIGN');
        }}
        onDispatch={handleDispatch}
        onConfirmHandoff={confirmHotseatHandoff}
        onRematch={() => rematch(settings.hotseatPrivacyScreen)}
        onOpenShop={() => {
          resetBattle();
          setScreen('SHOP');
        }}
        onExitToMenu={() => {
          resetBattle();
          setScreen('HOME');
        }}
      />

      {/* CAMPAIGN REWARD PACK OPENING MODAL */}
      <PackOpeningModal
        pack={showCampaignPacks && campaignPackReward ? campaignPackReward.pack : null}
        outcomes={showCampaignPacks && campaignPackReward ? campaignPackReward.outcomes : null}
        canBuyAnother={false}
        onBuyAnother={() => undefined}
        onClose={() => {
          setShowCampaignPacks(false);
          setCampaignPackReward(null);
        }}
      />

      {/* INTERACTIVE PENDING PROMPT */}
      <AnimatePresence>
        {!isSpectator &&
          gameState.pendingPrompt &&
          !gameState.players[gameState.pendingPrompt.playerId].isAi &&
          (mode !== 'ONLINE' || gameState.pendingPrompt.playerId === myId) &&
          !hotseatHandoffTo && (
            <PromptOverlay
              key={gameState.pendingPrompt.kind}
              state={gameState}
              prompt={gameState.pendingPrompt}
              onRespond={(response) =>
                handleDispatch({
                  type: 'RESPOND_PROMPT',
                  playerId: gameState.pendingPrompt!.playerId,
                  response,
                })
              }
            />
          )}
      </AnimatePresence>

      <CoinFlipOverlay showcase={coinShowcase} onClose={dismissCoinShowcase} />

      <AnimatePresence>
        {pileModal && (
          <PileViewerModal
            key={pileModal.title}
            title={pileModal.title}
            cardIds={pileModal.cardIds}
            foilCardIds={pileModal.foilCardIds}
            onClose={() => setPileModal(null)}
          />
        )}
      </AnimatePresence>

      <RulesModal open={showRules} onClose={() => setShowRules(false)} />
    </div>
  );
}
