# JoJo's Bizarre Adventure Custom TCG — Project Rules

## Repository & Deploy Workflow
- Active repository: `C:\Users\Basildo\Desktop\Proyectos\jojotcg` (`origin/main` = `https://github.com/AlternateWatch/jojotcg.git`).
- Always verify (`npm run typecheck`, `npm run test`, `npm run build`), commit, and push completed work to `origin/main`.
- After pushing, provide the server update command: `cd /var/www/jojotcg && git pull && npm run build` (add `&& pm2 restart jojo-tcg` only when `server.mjs` changes).

## Official Assets & Card Fidelity
- Never generate, download, or invent artwork for cards. User-provided card PNGs come from `C:\Users\Basildo\Downloads\CartasJoJo\` and are copied to `public/assets/cards/official/` (Characters/Stands/Evolutions), `public/assets/cards/items/` (Items), or `public/assets/cards/locations/` (Locations) and registered in `src/services/assetResolver.ts`.
- Menu music `.flac` files come from `C:\Users\Basildo\Downloads\`, copied to `public/assets/music/` and registered in `src/data/menuMusic.ts`.
- Never silently alter stats, energy costs, or printed effect texts on official cards; inspect the PNG before coding and ask if anything is ambiguous.

## New Card Integration Checklist (Mandatory)
Whenever adding a new official card (Character, Stand, Evolution, Item, or Location):
1. Copy its PNG to the matching folder, register it in `src/services/assetResolver.ts`, and update asset count assertions in `src/tests/engine/edgeCasesAndCatalog.test.ts`.
2. Add its data & engine/AI/UI mechanics faithfully (with unit tests).
3. Assign its rarity and add it to its Part & Correlation booster packs in `src/data/progressionData.ts` and relevant thematic sets in `src/data/milestonesData.ts`. Keep `pack-corr-tactics` strictly `ITEM`-only and `pack-corr-locations` strictly `LOCATION`-only.
4. **Campaign Integration**: Naturally integrate the new card into its Part's Campaign (`src/data/campaignData.ts`) — both in player story loaner decks and stage opponent decks/encounters. Prioritize strict chronological lore accuracy; each Part may have as many stages as needed to cover its canon faithfully, **always using a multiple of 5 (ending in 0 or 5)** so the 5-column serpentine route map and every-5-stages boss cadence stay aligned.
5. **AI Decks & Mode Sync (MANDATORY)**: Whenever new cards are added, keep **all AI decks across the entire app** up to date:
   - **Roguelike** (`src/services/roguelikeService.ts`): keep enemy pools dynamic across the full catalog (Characters, Stands, Evolutions, Items, Locations) and refresh Boss variants (Floors 10, 20, 30) so new cards appear regularly.
   - **Competitive VS AI & Draft Arena** (`src/services/aiDeckBuilder.ts`, `src/ui/views/CompetitiveView.tsx`, `src/services/draftService.ts`): always use `generateRandomLegalAiDeck()` so the AI plays a strictly valid 46-card random deck drawn from **ALL cards** in `ALL_CARDS`.
   - **Preset Decks / Quick Play VS AI** (`src/data/cardRegistry.ts` `PRESET_DECKS`): update or add thematic presets so new cards are showcased in VS AI presets too (with zero `validateDeck` warnings).
   - **Sacred Card & Energy Rule**: Never alter printed card stats/costs/effects, and ensure every AI/story deck includes **every elemental Energy color required** by the attacks of its characters/Stands/evolutions so the AI follows card costs faithfully.

## Confirmed Core Rules (`docs/REGLAMENTO_TECNICO.md`)
- **Deck Size & Prize Cards**: Strictly **46 cards** (`CHARACTER`/`STAND`/`EVOLUTION`: max 1 copy, `ITEM`: max 3 copies, `ENERGY`: unlimited). At game start, set aside **6 random face-down Prize Cards** while guaranteeing at least 1 Turn-1 playable starter (and any campaign featured card) stays in deck/hand. Eliminating an enemy character draws 1 Prize Card; taking all 6 wins immediately (alongside empty enemy field/bench or deck-out).
- **Setup & Mulligan**: Starting hand 5 cards; max bench 3 characters (never standalone Stands on bench). First player cannot attack on Turn 1. Progressive DG unlock: T1 max DG 3 (or `dg: null`), T2 DG 4, T3 DG 5, T4+ DG 6. On the 3rd mulligan, guarantee a valid Turn-1 starting hand.
- **Preparation Phase**: Equipping a compatible Stand onto Active or Bench is free (cannot replace an existing Stand unless revived from discard; Stray Cat is a Stand consumed from bench user when evolving *Killer Queen: Bites The Dust*). Basic Energy: 1/turn (unless boosted). Evolutions: 1/turn. Items: unlimited/turn, max **1 copy of each equippable item per character**; `ANY_ALLY` consumables target both Active and Bench in UI and AI. Manual bench actions end the turn immediately (except KO promotion, Part 2 Joseph's *Nigerundayo*, and *Cambio Táctico*).
- **Statuses**: Stunned allows retreating (unless locked by *Ataúd de DIO*) and grants 1-turn consecutive stun resistance after clearing (`preventConsecutiveStun`); Bleed stacks independently (3 turns × 10 dmg); Burn deals 10 fixed dmg and clears immediately on any heal, leaving Active, or promotion to Active.
- **Campaign & AI**: Stage 5 (1 pack) and Stage 10 (2 packs) are `HARD` bosses with strict one-time pickup rewards; mandatory themed Story Loaner Deck on 1st clear, Free Mode after clearing; AI featured card guaranteed in opening hand; `HARD` AI retains subtle human-like openings on non-lethal turns so fights reward skill rather than pure RNG.
- **Location (`Lugar`) Cards & 3D Arenas**: Max **1 copy** per Location in a deck and max **1 Location played per turn** (`locationsPlayedThisTurn`); playing one does not end the turn, sits horizontally between both players, affects both sides, and stays active until replaced or removed. Pre-place lore-accurate Locations (`initialLocationId`) in Campaign stages. Every 3D arena in `src/data/boardArenas.ts` + `src/ui/vfx/ThreeBoardCanvas.tsx` MUST be strictly bound 1:1 to a Location card (`LOCATION_TO_ARENA`) — never add unlinked 3D arenas or a manual 3D arena picker in `BattleView.tsx`. New 3D arenas must follow the fixed 75° framing, baked static shadow maps, ≤2 dynamic lights, and `onReady`-synced radial iris transition.
- **Sequential Coin Flips**: Queue multiple `COIN_FLIPPED` events from a single action sequentially via `coinShowcaseQueue` in `src/store/useBattleStore.ts` so no coin result is dropped.

## Persistence, Roguelike & Cosmetics Invariants
- **Dual Progression Normalizer (CRITICAL)**: Whenever adding any new persistent field to `PlayerProgression` (e.g., `foilCards`, `equippedFoilCardIds`, achievements, rankings), you MUST update **both** `normalizePlayerProgression()` in `src/services/progressionService.ts` **and** `normalizeProgression()` in `src/services/authService.ts`, plus add a regression test in `src/tests/services/progression.test.ts` verifying the field survives `authService.normalizeProgression` (otherwise `/api/auth/me` will strip the field on refresh and sync the wiped object back to MySQL).
- **Roguelike Constraints**: Every starter deck in `ROGUELIKE_STARTER_DECKS` must only include colored basic energies actually required by at least one attack in that deck. Campfire cloning is strictly restricted to `ITEM` and `ENERGY` cards (never `CHARACTER`, `STAND`, or `EVOLUTION`).
- **Holographic / Foil Cards**: Uniform drop rate is `0.1%` (`FOIL_DROP_RATE = 0.001`) across all rarities. Keep holo visuals off in general card grids unless explicitly equipped (`equippedFoilCardIds`); show the Inspector holo toggle/equip controls only for owned holographic cards. In battles (local, online, and spectator), foil state is strictly per-card/per-owner (`PlayerState.foilCardIds` + inherent instance `isFoil`) — never fall back to the local viewer's holos for opponent cards.
- **Custom Deck Cover**: Preserve optional `coverCardId` across `SavedDeck`, `normalizeSavedDecks`, `DeckBuilderView`, and `CommunityDecksView`.

## Verification
- After engine, deck, campaign, or UI changes, run `npm run typecheck`, `npm run test` (including `src/tests/engine/balanceSimulation.test.ts`), and `npm run build`.
