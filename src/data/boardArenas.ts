import type { CampaignStageDef } from './campaignData';

export type BoardArenaId =
  | 'joestar-mansion'
  | 'ogre-street'
  | 'colosseum-ruins'
  | 'cairo-desert'
  | 'dio-mansion'
  | 'morioh-town';

export type BoardArenaPreference = 'auto' | 'off' | BoardArenaId;

export interface BoardArenaDef {
  id: BoardArenaId;
  name: string;
  subtitle: string;
  partLabel: string;
  accentHex: string;
  /** Ambient feature summary shown in Settings / Board Selector */
  features: string;
}

export const BOARD_ARENAS: BoardArenaDef[] = [
  {
    id: 'joestar-mansion',
    name: 'Mansión de los Joestar',
    subtitle: 'Salón Victoriano en Llamas · 1888',
    partLabel: 'Parte 1',
    accentHex: '#ff6b2b',
    features: 'Chimeneas con fuego animado, brasas ascendentes, alfombra carmesí y columnas victorianas.',
  },
  {
    id: 'ogre-street',
    name: 'Ogre Street',
    subtitle: 'Callejón de Londres Nocturno · 1888',
    partLabel: 'Parte 1',
    accentHex: '#60a5fa',
    features: 'Farolas de gas parpadeantes, lluvia animada, adoquines húmedos y niebla londinense.',
  },
  {
    id: 'colosseum-ruins',
    name: 'Coliseo de Roma',
    subtitle: 'Ruinas de los Hombres del Pilar · 1938',
    partLabel: 'Parte 2',
    accentHex: '#00e599',
    features: 'Columnas romanas, braseros de bronce con llamas vivas y runas brillantes de la Piedra Roja.',
  },
  {
    id: 'cairo-desert',
    name: 'Desierto de El Cairo',
    subtitle: 'Templo y Dunas de Egipto · 1988',
    partLabel: 'Parte 3',
    accentHex: '#f2c12e',
    features: 'Obeliscos con jeroglíficos brillantes, antorchas animadas y tormenta de arena dorada.',
  },
  {
    id: 'dio-mansion',
    name: 'Mansión de DIO',
    subtitle: 'Salón de The World · Medianoche',
    partLabel: 'Parte 3',
    accentHex: '#a855f7',
    features: 'Ajedrezado de obsidiana y oro, engranajes temporales giratorios y candelabros con fuego violeta.',
  },
  {
    id: 'morioh-town',
    name: 'Morioh-cho',
    subtitle: 'Verano Bizarro · 1999',
    partLabel: 'Parte 4',
    accentHex: '#f472b6',
    features: 'Plaza dorada de Morioh, pilares estilizados, pétalos de cerezo flotantes y destellos dorados.',
  },
];

export const BOARD_ARENA_BY_ID: Record<BoardArenaId, BoardArenaDef> = Object.fromEntries(
  BOARD_ARENAS.map((a) => [a.id, a]),
) as Record<BoardArenaId, BoardArenaDef>;

const LOCATION_TO_ARENA: Record<string, BoardArenaId> = {
  'loc-mansion-de-los-joestar': 'joestar-mansion',
  'loc-ogre-street': 'ogre-street',
};

export interface ResolveBoardArenaInput {
  preference?: BoardArenaPreference;
  activeLocationCardId?: string | null;
  campaignStage?: CampaignStageDef | null;
  roguelikeAct?: number | null;
}

/**
 * Resolves which 3D Three.js Arena Board should render behind the duel tabletop:
 * 1. If preference is 'off', returns null (classic 2D playmat).
 * 2. If preference is a specific BoardArenaId, uses that override.
 * 3. In 'auto' mode:
 *    - Active Location card on the field takes top priority (live 3D transformation!).
 *    - Campaign stage location / part maps lore-accurately to its iconic arena.
 *    - Roguelike act maps to Part 1 / Part 3 / DIO's Mansion progression.
 *    - Free play / Online defaults to Mansión de los Joestar.
 */
export function resolveBoardArenaId(input: ResolveBoardArenaInput): BoardArenaId | null {
  const pref = input.preference ?? 'auto';
  if (pref === 'off') return null;
  if (pref !== 'auto') return pref;

  // 1. Active Location card overrides everything in real time
  if (input.activeLocationCardId && LOCATION_TO_ARENA[input.activeLocationCardId]) {
    return LOCATION_TO_ARENA[input.activeLocationCardId]!;
  }

  // 2. Campaign stage lore-accurate mapping
  const stage = input.campaignStage;
  if (stage) {
    const loc = `${stage.location} ${stage.title}`.toLowerCase();
    if (loc.includes('ogre street') || loc.includes('londres')) return 'ogre-street';
    if (loc.includes('mansión de dio') || loc.includes('puente de el cairo') || (stage.part === 3 && stage.stageNumber >= 25)) {
      return 'dio-mansion';
    }
    if (loc.includes('mansión') || loc.includes('joestar')) return 'joestar-mansion';
    if (stage.part === 1) return stage.stageNumber <= 6 ? 'joestar-mansion' : 'colosseum-ruins';
    if (stage.part === 2) return 'colosseum-ruins';
    if (stage.part === 3) return 'cairo-desert';
    if (stage.part === 4) return 'morioh-town';
  }

  // 3. Roguelike Act mapping
  if (typeof input.roguelikeAct === 'number') {
    if (input.roguelikeAct <= 1) return 'joestar-mansion';
    if (input.roguelikeAct === 2) return 'cairo-desert';
    return 'dio-mansion';
  }

  // 4. Default showcase arena
  return 'joestar-mansion';
}
