import { create } from 'zustand';
import type { BoardArenaPreference } from '../data/boardArenas';
import { getCampaignStageById } from '../data/campaignData';
import { getTutorialLessonById } from '../data/tutorialData';
import { PRESET_DECKS } from '../data/cardRegistry';
import { getBoosterPackById, type BoosterPackDef } from '../data/progressionData';
import {
  createRoguelikeGeneralPack,
  getRoguelikeAchievements,
  type RoguelikeDifficulty,
} from '../data/roguelikeData';
import type { AiDifficulty } from '../engine/ai/tacticalAi';
import { authService, type AuthUser } from '../services/authService';
import {
  computeDraftMetaReward,
  createDraftRun,
  resolveDraftBattleOutcome,
  type DraftRunState,
} from '../services/draftService';
import {
  computeWeeklyRankReward,
  getCompetitiveClaimKey,
  type CompetitiveMode,
} from '../services/competitiveService';
import {
  claimAllReadyMilestones,
  claimCampaignStageReward,
  claimMilestoneReward,
  claimTutorialLessonReward,
  craftRandomCard,
  createInitialProgression,
  normalizePlayerProgression,
  normalizeSavedDecks,
  openBoosterPack,
  type CampaignClearResult,
  type ClaimAllMilestonesResult,
  type ClaimMilestoneResult,
  type CraftOutcome,
  type CraftRecipeId,
  type OpenPackOutcome,
  type PlayerProgression,
} from '../services/progressionService';
import {
  computeRoguelikeMetaReward,
  createDailyRoguelikeRun,
  createRoguelikeRun,
  type RoguelikeRunState,
} from '../services/roguelikeService';
import {
  DEFAULT_SETTINGS,
  type PlaymatThemeId,
  type SavedDeck,
  type UserSettings,
} from '../services/storageService';

export type AppScreen =
  | 'HOME'
  | 'TUTORIAL'
  | 'CAMPAIGN'
  | 'ROGUELIKE'
  | 'DRAFT'
  | 'COMPETITIVE'
  | 'BATTLE_SETUP'
  | 'BATTLE'
  | 'COLLECTION'
  | 'DECK_BUILDER'
  | 'COMMUNITY_DECKS'
  | 'SHOP'
  | 'MILESTONES';

interface AppStoreState {
  screen: AppScreen;
  authUser: AuthUser | null;
  authReady: boolean;
  showAuthModal: boolean;
  settings: UserSettings;
  progression: PlayerProgression;
  customDecks: SavedDeck[];
  allDecks: SavedDeck[];
  inspectedCardId: string | null;
  /** Optional explicit foil state when inspecting a concrete card instance (e.g., on the battlefield) */
  inspectedCardFoil: boolean | null;
  preferredBattleMode: 'VS_AI' | 'HOTSEAT' | 'ONLINE';
  preselectedDeckId: string | null;
  selectedCampaignPart: 1 | 2 | 3 | 4 | 5;
  roguelikeRun: RoguelikeRunState | null;
  bestRoguelikeFloor: number;
  draftRun: DraftRunState | null;

  setScreen: (screen: AppScreen) => void;
  setSelectedCampaignPart: (part: 1 | 2 | 3 | 4 | 5) => void;
  setShowAuthModal: (open: boolean) => void;
  hydrateAuthSession: () => Promise<void>;
  loginAccount: (
    username: string,
    password: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  registerAccount: (
    username: string,
    password: string,
  ) => Promise<{ ok: true } | { ok: false; error: string }>;
  logoutAccount: () => Promise<void>;

  openBattleSetup: (mode: 'VS_AI' | 'HOTSEAT' | 'ONLINE', preselectedDeckId?: string) => void;
  openInspector: (cardId: string, foilOverride?: boolean | null) => void;
  closeInspector: () => void;

  setPlaymatTheme: (theme: PlaymatThemeId) => void;
  setHotseatPrivacyScreen: (enabled: boolean) => void;
  setAnimationSpeed: (speed: UserSettings['animationSpeed']) => void;
  setEnable3dVfx: (enabled: boolean) => void;
  setBoardArenaPreference: (pref: BoardArenaPreference) => void;
  setAiDifficulty: (difficulty: AiDifficulty) => void;
  setSelectedDeckId: (deckId: string) => void;
  setSelectedOpponentDeckId: (deckId: string) => void;
  setCustomImageOverride: (imageId: string, url: string) => void;
  clearCustomImageOverride: (imageId: string) => void;

  saveDeck: (deck: Omit<SavedDeck, 'updatedAt'>) => void;
  deleteDeck: (deckId: string) => void;

  buyAndOpenPack: (packId: string, count?: number) => OpenPackOutcome[] | null;
  craftCard: (
    recipeId: CraftRecipeId,
    customSelection?: Record<string, number>,
    targetCardId?: string,
  ) => CraftOutcome;
  awardBattleReward: (coins: number, won: boolean) => void;
  completeCampaignStage: (stageId: string) => CampaignClearResult | null;
  completeTutorialLesson: (lessonId: string) => CampaignClearResult | null;
  claimMilestone: (milestoneId: string) => ClaimMilestoneResult;
  claimAllMilestones: () => ClaimAllMilestonesResult;
  toggleEquipFoilCard: (cardId: string) => void;
  grantTestCoins: (amount: number) => void;
  resetProgression: () => void;

  startRoguelikeRun: (
    starterId: string,
    difficulty?: RoguelikeDifficulty,
    ascensionLevel?: number,
  ) => RoguelikeRunState;
  startDailyRoguelikeRun: () => RoguelikeRunState;
  setRoguelikeRun: (run: RoguelikeRunState | null) => void;
  claimRoguelikeEndReward: () => {
    coins: number;
    breakdown: string;
    pack: BoosterPackDef | null;
    packOutcomes: OpenPackOutcome[] | null;
  } | null;
  abandonRoguelikeRun: () => void;
  claimRoguelikeAchievement: (achievementId: string) => { ok: boolean; coinsAwarded: number };

  startDraftRun: () => DraftRunState;
  setDraftRun: (run: DraftRunState | null) => void;
  claimDraftEndReward: () => {
    coins: number;
    breakdown: string;
    isChampion: boolean;
    pack: BoosterPackDef | null;
    packOutcomes: OpenPackOutcome[] | null;
  } | null;
  abandonDraftRun: () => void;

  spendCoins: (amount: number) => boolean;
  refundCoins: (amount: number) => void;
  claimCompetitiveWeeklyReward: (
    weekKey: string,
    mode: CompetitiveMode,
    rank: number,
  ) => {
    coins: number;
    tierLabel: string;
    pack: BoosterPackDef | null;
    packOutcomes: OpenPackOutcome[] | null;
  } | null;
}

// Legacy localStorage cleanup so guest mode never persists data across window closes
if (typeof window !== 'undefined' && window.localStorage) {
  try {
    window.localStorage.removeItem('jojo_tcg_progression_v1');
    window.localStorage.removeItem('jojo_tcg_decks_v1');
    window.localStorage.removeItem('jojo_tcg_settings_v1');
  } catch {
    // Ignore
  }
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  screen: 'HOME',
  authUser: null,
  authReady: false,
  showAuthModal: false,
  settings: { ...DEFAULT_SETTINGS },
  progression: createInitialProgression(),
  customDecks: [],
  allDecks: [...PRESET_DECKS],
  inspectedCardId: null,
  inspectedCardFoil: null,
  preferredBattleMode: 'VS_AI',
  preselectedDeckId: null,
  selectedCampaignPart: 1,

  setScreen: (screen) => set({ screen }),
  setSelectedCampaignPart: (selectedCampaignPart) => set({ selectedCampaignPart }),
  setShowAuthModal: (showAuthModal) => set({ showAuthModal }),

  hydrateAuthSession: async () => {
    const me = await authService.fetchMe();
    if (me) {
      const normalizedProg = normalizePlayerProgression(me.progression);
      const normalizedDecks = normalizeSavedDecks(me.customDecks);
      set({
        authUser: me.user,
        authReady: true,
        progression: normalizedProg,
        customDecks: normalizedDecks,
        allDecks: [...PRESET_DECKS, ...normalizedDecks],
        settings: me.settings,
      });
      void authService.syncAccountData({
        progression: normalizedProg,
        customDecks: normalizedDecks,
        settings: me.settings,
      });
    } else {
      set({ authReady: true });
    }
  },

  loginAccount: async (username, password) => {
    const res = await authService.login(username, password);
    if (!res.ok) return res;
    const normalizedProg = normalizePlayerProgression(res.data.progression);
    const normalizedDecks = normalizeSavedDecks(res.data.customDecks);
    set({
      authUser: res.data.user,
      progression: normalizedProg,
      customDecks: normalizedDecks,
      allDecks: [...PRESET_DECKS, ...normalizedDecks],
      settings: res.data.settings,
      showAuthModal: false,
    });
    void authService.syncAccountData({
      progression: normalizedProg,
      customDecks: normalizedDecks,
      settings: res.data.settings,
    });
    return { ok: true };
  },

  registerAccount: async (username, password) => {
    const { progression, customDecks, settings } = get();
    const res = await authService.register(username, password, {
      progression: normalizePlayerProgression(progression),
      customDecks: normalizeSavedDecks(customDecks),
      settings,
    });
    if (!res.ok) return res;
    const normalizedProg = normalizePlayerProgression(res.data.progression);
    const normalizedDecks = normalizeSavedDecks(res.data.customDecks);
    set({
      authUser: res.data.user,
      progression: normalizedProg,
      customDecks: normalizedDecks,
      allDecks: [...PRESET_DECKS, ...normalizedDecks],
      settings: res.data.settings,
      showAuthModal: false,
    });
    return { ok: true };
  },

  logoutAccount: async () => {
    await authService.logout();
    set({
      authUser: null,
      settings: { ...DEFAULT_SETTINGS },
      progression: createInitialProgression(),
      customDecks: [],
      allDecks: [...PRESET_DECKS],
    });
  },

  openBattleSetup: (mode, preselectedDeckId) =>
    set((state) => {
      if (preselectedDeckId) {
        const nextSettings: UserSettings = {
          ...state.settings,
          selectedDeckId: preselectedDeckId,
        };
        if (state.authUser) void authService.syncAccountData({ settings: nextSettings });
        return {
          screen: 'BATTLE_SETUP',
          preferredBattleMode: mode,
          preselectedDeckId,
          settings: nextSettings,
        };
      }
      return {
        screen: 'BATTLE_SETUP',
        preferredBattleMode: mode,
        preselectedDeckId: null,
      };
    }),

  openInspector: (cardId, foilOverride = null) =>
    set({ inspectedCardId: cardId, inspectedCardFoil: foilOverride }),
  closeInspector: () => set({ inspectedCardId: null, inspectedCardFoil: null }),

  setPlaymatTheme: (playmatTheme) =>
    set((state) => {
      const next = { ...state.settings, playmatTheme };
      if (state.authUser) void authService.syncAccountData({ settings: next });
      return { settings: next };
    }),

  setHotseatPrivacyScreen: (hotseatPrivacyScreen) =>
    set((state) => {
      const next = { ...state.settings, hotseatPrivacyScreen };
      if (state.authUser) void authService.syncAccountData({ settings: next });
      return { settings: next };
    }),

  setAnimationSpeed: (animationSpeed) =>
    set((state) => {
      const next = { ...state.settings, animationSpeed };
      if (state.authUser) void authService.syncAccountData({ settings: next });
      return { settings: next };
    }),

  setEnable3dVfx: (enable3dVfx) =>
    set((state) => {
      const next = { ...state.settings, enable3dVfx };
      if (state.authUser) void authService.syncAccountData({ settings: next });
      return { settings: next };
    }),
  setBoardArenaPreference: (boardArenaPreference) =>
    set((state) => {
      const next = { ...state.settings, boardArenaPreference };
      if (state.authUser) void authService.syncAccountData({ settings: next });
      return { settings: next };
    }),

  setAiDifficulty: (aiDifficulty) =>
    set((state) => {
      const next = { ...state.settings, aiDifficulty };
      if (state.authUser) void authService.syncAccountData({ settings: next });
      return { settings: next };
    }),

  setSelectedDeckId: (selectedDeckId) =>
    set((state) => {
      const next: UserSettings = { ...state.settings, selectedDeckId };
      if (state.authUser) void authService.syncAccountData({ settings: next });
      return { settings: next, preselectedDeckId: null };
    }),

  setSelectedOpponentDeckId: (selectedOpponentDeckId) =>
    set((state) => {
      const next: UserSettings = { ...state.settings, selectedOpponentDeckId };
      if (state.authUser) void authService.syncAccountData({ settings: next });
      return { settings: next };
    }),

  setCustomImageOverride: (imageId, url) =>
    set((state) => {
      const next: UserSettings = {
        ...state.settings,
        customImageOverrides: {
          ...state.settings.customImageOverrides,
          [imageId]: url,
        },
      };
      if (state.authUser) void authService.syncAccountData({ settings: next });
      return { settings: next };
    }),

  clearCustomImageOverride: (imageId) =>
    set((state) => {
      const copy = { ...state.settings.customImageOverrides };
      delete copy[imageId];
      const next: UserSettings = { ...state.settings, customImageOverrides: copy };
      if (state.authUser) void authService.syncAccountData({ settings: next });
      return { settings: next };
    }),

  saveDeck: (deck) =>
    set((state) => {
      const saved: SavedDeck = {
        ...deck,
        isPreset: false,
        updatedAt: new Date().toISOString(),
      };
      const exists = state.customDecks.some((d) => d.id === saved.id);
      const nextDecks = exists
        ? state.customDecks.map((d) => (d.id === saved.id ? saved : d))
        : [...state.customDecks, saved];
      if (state.authUser) void authService.syncAccountData({ customDecks: nextDecks });
      return { customDecks: nextDecks, allDecks: [...PRESET_DECKS, ...nextDecks] };
    }),

  deleteDeck: (deckId) =>
    set((state) => {
      const nextDecks = state.customDecks.filter((d) => d.id !== deckId);
      const settingsChanged =
        state.settings.selectedDeckId === deckId ||
        state.settings.selectedOpponentDeckId === deckId;
      const nextSettings: UserSettings = settingsChanged
        ? {
            ...state.settings,
            selectedDeckId:
              state.settings.selectedDeckId === deckId ? undefined : state.settings.selectedDeckId,
            selectedOpponentDeckId:
              state.settings.selectedOpponentDeckId === deckId
                ? undefined
                : state.settings.selectedOpponentDeckId,
          }
        : state.settings;
      if (state.authUser) {
        void authService.syncAccountData({
          customDecks: nextDecks,
          ...(settingsChanged ? { settings: nextSettings } : {}),
        });
      }
      return {
        customDecks: nextDecks,
        allDecks: [...PRESET_DECKS, ...nextDecks],
        settings: nextSettings,
        preselectedDeckId: state.preselectedDeckId === deckId ? null : state.preselectedDeckId,
      };
    }),

  buyAndOpenPack: (packId, count = 1) => {
    const pack = getBoosterPackById(packId);
    if (!pack || count <= 0) return null;
    let current = get().progression;
    const totalCost = pack.price * count;
    if (current.coins < totalCost) return null;

    let guaranteeHoloFirstPack = false;
    if (typeof window !== 'undefined' && window.localStorage) {
      try {
        if (window.localStorage.getItem('jojo_tcg_next_pack_holo_promo_v1') !== 'used') {
          guaranteeHoloFirstPack = true;
          window.localStorage.setItem('jojo_tcg_next_pack_holo_promo_v1', 'used');
        }
      } catch {
        // Ignore storage errors
      }
    }

    const outcomes: OpenPackOutcome[] = [];
    for (let i = 0; i < count; i++) {
      const forceSlot =
        guaranteeHoloFirstPack && i === 0 ? Math.max(0, pack.cardsPerPack - 1) : undefined;
      const out = openBoosterPack(pack, current, undefined, false, forceSlot);
      outcomes.push(out);
      current = out.nextProgression;
    }
    if (get().authUser) void authService.syncAccountData({ progression: current });
    set({ progression: current });
    return outcomes;
  },

  craftCard: (recipeId, customSelection, targetCardId) => {
    const current = get().progression;
    const outcome = craftRandomCard(current, recipeId, customSelection, undefined, targetCardId);
    if (outcome.ok) {
      if (get().authUser) {
        void authService.syncAccountData({ progression: outcome.nextProgression });
      }
      set({ progression: outcome.nextProgression });
    }
    return outcome;
  },

  awardBattleReward: (coins, won) =>
    set((state) => {
      const next: PlayerProgression = {
        ...state.progression,
        coins: state.progression.coins + Math.max(0, coins),
        wins: state.progression.wins + (won ? 1 : 0),
        losses: state.progression.losses + (won ? 0 : 1),
      };
      if (state.authUser) void authService.syncAccountData({ progression: next });
      return { progression: next };
    }),

  completeCampaignStage: (stageId) => {
    const stage = getCampaignStageById(stageId);
    if (!stage) return null;
    const current = get().progression;
    const result = claimCampaignStageReward(stage, current);
    if (get().authUser) {
      void authService.syncAccountData({ progression: result.nextProgression });
    }
    set({ progression: result.nextProgression });
    return result;
  },

  completeTutorialLesson: (lessonId) => {
    const lesson = getTutorialLessonById(lessonId);
    if (!lesson) return null;
    const current = get().progression;
    const result = claimTutorialLessonReward(lesson, current);
    if (get().authUser) {
      void authService.syncAccountData({ progression: result.nextProgression });
    }
    set({ progression: result.nextProgression });
    return result;
  },

  claimMilestone: (milestoneId) => {
    const current = get().progression;
    const result = claimMilestoneReward(milestoneId, current);
    if (result.ok) {
      if (get().authUser) {
        void authService.syncAccountData({ progression: result.nextProgression });
      }
      set({ progression: result.nextProgression });
    }
    return result;
  },

  claimAllMilestones: () => {
    const current = get().progression;
    const result = claimAllReadyMilestones(current);
    if (result.claimedIds.length > 0) {
      if (get().authUser) {
        void authService.syncAccountData({ progression: result.nextProgression });
      }
      set({ progression: result.nextProgression });
    }
    return result;
  },

  toggleEquipFoilCard: (cardId) => {
    const prog = get().progression;
    if ((prog.foilCards?.[cardId] ?? 0) <= 0) return;
    const current = prog.equippedFoilCardIds ?? [];
    const nextEquipped = current.includes(cardId)
      ? current.filter((id) => id !== cardId)
      : [...current, cardId];
    const nextProg: PlayerProgression = {
      ...prog,
      equippedFoilCardIds: nextEquipped,
    };
    if (get().authUser) void authService.syncAccountData({ progression: nextProg });
    set({ progression: nextProg });
  },

  grantTestCoins: (amount) =>
    set((state) => {
      const next: PlayerProgression = {
        ...state.progression,
        coins: state.progression.coins + Math.max(0, amount),
      };
      if (state.authUser) void authService.syncAccountData({ progression: next });
      return { progression: next };
    }),

  resetProgression: () =>
    set((state) => {
      const fresh = createInitialProgression();
      const freshSettings: UserSettings = {
        ...DEFAULT_SETTINGS,
        customImageOverrides: {},
      };
      if (typeof window !== 'undefined' && window.localStorage) {
        try {
          window.localStorage.removeItem('jojo_tcg_roguelike_v1');
          window.localStorage.removeItem('jojo_tcg_roguelike_best_v1');
          window.localStorage.removeItem('jojo_tcg_draft_v1');
          window.localStorage.removeItem('jojo_tcg_progression_v1');
          window.localStorage.removeItem('jojo_tcg_decks_v1');
          window.localStorage.removeItem('jojo_tcg_settings_v1');
        } catch {
          // Ignore storage errors
        }
      }
      if (state.authUser) {
        void authService.syncAccountData({
          progression: fresh,
          customDecks: [],
          settings: freshSettings,
        });
      }
      return {
        progression: fresh,
        customDecks: [],
        allDecks: [...PRESET_DECKS],
        settings: freshSettings,
        roguelikeRun: null,
        bestRoguelikeFloor: 0,
        draftRun: null,
        preselectedDeckId: null,
        selectedCampaignPart: 1,
      };
    }),

  roguelikeRun: (() => {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
      const raw = window.localStorage.getItem('jojo_tcg_roguelike_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as RoguelikeRunState;
      // Ensure any legacy saved Boss node is centered in Lane 2 (lane = 1)
      if (parsed && Array.isArray(parsed.map)) {
        parsed.map = parsed.map.map((n) => (n.type === 'BOSS' ? { ...n, lane: 1 } : n));
      }
      return parsed;
    } catch {
      return null;
    }
  })(),

  bestRoguelikeFloor: (() => {
    if (typeof window === 'undefined' || !window.localStorage) return 0;
    try {
      return Number(window.localStorage.getItem('jojo_tcg_roguelike_best_v1') ?? '0') || 0;
    } catch {
      return 0;
    }
  })(),

  draftRun: (() => {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    try {
      const raw = window.localStorage.getItem('jojo_tcg_draft_v1');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as DraftRunState;
      if (parsed && parsed.status === 'IN_BATTLE') {
        const penalized = resolveDraftBattleOutcome(parsed, false);
        window.localStorage.setItem('jojo_tcg_draft_v1', JSON.stringify(penalized));
        return penalized;
      }
      return parsed;
    } catch {
      return null;
    }
  })(),

  startRoguelikeRun: (starterId, difficulty = 'NORMAL', ascensionLevel = 0) => {
    const effectiveAsc = difficulty === 'HARD' ? Math.max(0, Math.min(5, ascensionLevel)) : 0;
    const run = createRoguelikeRun(starterId, difficulty, undefined, effectiveAsc);
    try {
      window.localStorage?.setItem('jojo_tcg_roguelike_v1', JSON.stringify(run));
    } catch {
      // Ignore storage quota errors
    }
    set({ roguelikeRun: run });
    return run;
  },

  startDailyRoguelikeRun: () => {
    const run = createDailyRoguelikeRun();
    try {
      window.localStorage?.setItem('jojo_tcg_roguelike_v1', JSON.stringify(run));
    } catch {
      // Ignore storage quota errors
    }
    set({ roguelikeRun: run });
    return run;
  },

  setRoguelikeRun: (run) => {
    const prevBest = get().bestRoguelikeFloor;
    const nextBest = run ? Math.max(prevBest, run.currentFloor) : prevBest;
    try {
      if (run) {
        window.localStorage?.setItem('jojo_tcg_roguelike_v1', JSON.stringify(run));
      } else {
        window.localStorage?.removeItem('jojo_tcg_roguelike_v1');
      }
      if (nextBest > prevBest) {
        window.localStorage?.setItem('jojo_tcg_roguelike_best_v1', String(nextBest));
      }
    } catch {
      // Ignore storage errors
    }
    set({ roguelikeRun: run, bestRoguelikeFloor: nextBest });
  },

  claimRoguelikeEndReward: () => {
    const run = get().roguelikeRun;
    if (!run || run.metaCoinsClaimed !== null) return null;
    const reward = computeRoguelikeMetaReward(run);
    const updatedRun: RoguelikeRunState = {
      ...run,
      metaCoinsClaimed: reward.coins,
    };
    const prevProg = get().progression;
    const prevStarters = prevProg.completedRoguelikeStarters ?? [];
    const nextCompletedStarters =
      run.status === 'VICTORY' && !prevStarters.includes(run.starterId)
        ? [...prevStarters, run.starterId]
        : prevStarters;
    const nextMaxAscension =
      run.status === 'VICTORY'
        ? Math.max(prevProg.maxRoguelikeAscensionCleared ?? 0, run.ascensionLevel ?? 0)
        : (prevProg.maxRoguelikeAscensionCleared ?? 0);

    let nextProg: PlayerProgression = {
      ...prevProg,
      coins: prevProg.coins + reward.coins,
      wins: prevProg.wins + (run.status === 'VICTORY' ? 1 : 0),
      completedRoguelikeStarters: nextCompletedStarters,
      maxRoguelikeAscensionCleared: nextMaxAscension,
    };

    let pack: BoosterPackDef | null = null;
    let packOutcomes: OpenPackOutcome[] | null = null;
    if (reward.packCount > 0) {
      pack = createRoguelikeGeneralPack();
      packOutcomes = [];
      for (let i = 0; i < reward.packCount; i++) {
        const out = openBoosterPack(
          pack,
          nextProg,
          undefined,
          true,
          undefined,
          reward.bonusFoilRate,
        );
        packOutcomes.push(out);
        nextProg = out.nextProgression;
      }
    }

    if (get().authUser) void authService.syncAccountData({ progression: nextProg });
    try {
      window.localStorage?.setItem('jojo_tcg_roguelike_v1', JSON.stringify(updatedRun));
    } catch {
      // Ignore
    }
    set({ roguelikeRun: updatedRun, progression: nextProg });
    return { coins: reward.coins, breakdown: reward.breakdown, pack, packOutcomes };
  },

  abandonRoguelikeRun: () => {
    try {
      window.localStorage?.removeItem('jojo_tcg_roguelike_v1');
    } catch {
      // Ignore
    }
    set({ roguelikeRun: null });
  },

  claimRoguelikeAchievement: (achievementId) => {
    const def = getRoguelikeAchievements().find((a) => a.id === achievementId);
    if (!def) return { ok: false, coinsAwarded: 0 };
    const prog = get().progression;
    const claimed = prog.claimedRoguelikeAchievements ?? [];
    if (claimed.includes(achievementId)) return { ok: false, coinsAwarded: 0 };

    let unlocked = false;
    if (def.category === 'STARTER' && def.starterId) {
      unlocked = (prog.completedRoguelikeStarters ?? []).includes(def.starterId);
    } else if (def.category === 'ASCENSION' && def.minAscension !== undefined) {
      unlocked = (prog.maxRoguelikeAscensionCleared ?? 0) >= def.minAscension;
    } else if (def.category === 'DRAFT' && def.minDraftChampions !== undefined) {
      unlocked = (prog.draftChampionWins ?? 0) >= def.minDraftChampions;
    }
    if (!unlocked) return { ok: false, coinsAwarded: 0 };

    const nextProg: PlayerProgression = {
      ...prog,
      coins: prog.coins + def.rewardCoins,
      claimedRoguelikeAchievements: [...claimed, achievementId],
    };
    if (get().authUser) void authService.syncAccountData({ progression: nextProg });
    set({ progression: nextProg });
    return { ok: true, coinsAwarded: def.rewardCoins };
  },

  startDraftRun: () => {
    const run = createDraftRun();
    try {
      window.localStorage?.setItem('jojo_tcg_draft_v1', JSON.stringify(run));
    } catch {
      // Ignore
    }
    set({ draftRun: run });
    return run;
  },

  setDraftRun: (run) => {
    try {
      if (run) {
        window.localStorage?.setItem('jojo_tcg_draft_v1', JSON.stringify(run));
      } else {
        window.localStorage?.removeItem('jojo_tcg_draft_v1');
      }
    } catch {
      // Ignore
    }
    set({ draftRun: run });
  },

  claimDraftEndReward: () => {
    const run = get().draftRun;
    if (!run || run.metaCoinsClaimed !== null) return null;
    const reward = computeDraftMetaReward(run);
    const updatedRun: DraftRunState = {
      ...run,
      metaCoinsClaimed: reward.coins,
    };
    const prevProg = get().progression;
    let nextProg: PlayerProgression = {
      ...prevProg,
      coins: prevProg.coins + reward.coins,
      wins: prevProg.wins + (reward.isChampion ? 1 : 0),
      draftChampionWins: (prevProg.draftChampionWins ?? 0) + (reward.isChampion ? 1 : 0),
    };

    let pack: BoosterPackDef | null = null;
    let packOutcomes: OpenPackOutcome[] | null = null;
    if (reward.packCount > 0) {
      pack = createRoguelikeGeneralPack();
      packOutcomes = [];
      for (let i = 0; i < reward.packCount; i++) {
        const out = openBoosterPack(pack, nextProg, undefined, true);
        packOutcomes.push(out);
        nextProg = out.nextProgression;
      }
    }

    if (get().authUser) void authService.syncAccountData({ progression: nextProg });
    try {
      window.localStorage?.setItem('jojo_tcg_draft_v1', JSON.stringify(updatedRun));
    } catch {
      // Ignore
    }
    set({ draftRun: updatedRun, progression: nextProg });
    return {
      coins: reward.coins,
      breakdown: reward.breakdown,
      isChampion: reward.isChampion,
      pack,
      packOutcomes,
    };
  },

  abandonDraftRun: () => {
    try {
      window.localStorage?.removeItem('jojo_tcg_draft_v1');
    } catch {
      // Ignore
    }
    set({ draftRun: null });
  },

  spendCoins: (amount) => {
    const cost = Math.max(0, Math.floor(amount));
    const prev = get().progression;
    if (prev.coins < cost) return false;
    const nextProg: PlayerProgression = {
      ...prev,
      coins: prev.coins - cost,
    };
    if (get().authUser) void authService.syncAccountData({ progression: nextProg });
    set({ progression: nextProg });
    return true;
  },

  refundCoins: (amount) => {
    const refund = Math.max(0, Math.floor(amount));
    if (refund <= 0) return;
    const prev = get().progression;
    const nextProg: PlayerProgression = {
      ...prev,
      coins: prev.coins + refund,
    };
    if (get().authUser) void authService.syncAccountData({ progression: nextProg });
    set({ progression: nextProg });
  },

  claimCompetitiveWeeklyReward: (weekKey, mode, rank) => {
    const tier = computeWeeklyRankReward(rank);
    if (!tier) return null;
    const claimKey = getCompetitiveClaimKey(weekKey, mode);
    const prev = get().progression;
    const claimed = prev.claimedCompetitiveWeeks ?? [];
    if (claimed.includes(claimKey)) return null;

    let nextProg: PlayerProgression = {
      ...prev,
      coins: prev.coins + tier.coins,
      claimedCompetitiveWeeks: [...claimed, claimKey],
    };

    let pack: BoosterPackDef | null = null;
    let packOutcomes: OpenPackOutcome[] | null = null;
    if (tier.packCount > 0) {
      pack = createRoguelikeGeneralPack();
      packOutcomes = [];
      for (let i = 0; i < tier.packCount; i++) {
        const out = openBoosterPack(pack, nextProg, undefined, true);
        packOutcomes.push(out);
        nextProg = out.nextProgression;
      }
    }

    if (get().authUser) void authService.syncAccountData({ progression: nextProg });
    set({ progression: nextProg });
    return {
      coins: tier.coins,
      tierLabel: tier.label,
      pack,
      packOutcomes,
    };
  },
}));
