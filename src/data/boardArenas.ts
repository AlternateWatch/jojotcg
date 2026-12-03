export type BoardArenaId =
  | 'joestar-mansion'
  | 'ogre-street'
  | 'windknights-lot';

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
    id: 'windknights-lot',
    name: "Windknight's Lot",
    subtitle: 'Valle Alpino y Aldea Medieval · 1888',
    partLabel: 'Parte 1',
    accentHex: '#4ade80',
    features:
      'Praderas verdes soleadas, árboles mecidos por el viento, casas medievales, montañas, espada (P)luck y motas doradas de luz.',
  },
];

export const BOARD_ARENA_BY_ID: Record<BoardArenaId, BoardArenaDef> = Object.fromEntries(
  BOARD_ARENAS.map((a) => [a.id, a]),
) as Record<BoardArenaId, BoardArenaDef>;

const LOCATION_TO_ARENA: Record<string, BoardArenaId> = {
  'loc-mansion-de-los-joestar': 'joestar-mansion',
  'loc-ogre-street': 'ogre-street',
  'loc-windknights-lot': 'windknights-lot',
};

export interface ResolveBoardArenaInput {
  preference?: BoardArenaPreference;
  activeLocationCardId?: string | null;
}

/**
 * Resolves which 3D Three.js Arena Board should render behind the duel tabletop:
 * 1. If preference is 'off', returns null (classic 2D playmat).
 * 2. If preference is a specific BoardArenaId, forces that 3D arena.
 * 3. In 'auto' mode (default):
 *    - Base state is the classic 2D Playmat (returns null when no Location card is active).
 *    - Playing a Location card dynamically transforms the board into its 3D Three.js Arena!
 */
export function resolveBoardArenaId(input: ResolveBoardArenaInput): BoardArenaId | null {
  const pref = input.preference ?? 'auto';
  if (pref === 'off') return null;
  if (pref !== 'auto') return BOARD_ARENA_BY_ID[pref] ? pref : null;

  if (input.activeLocationCardId && LOCATION_TO_ARENA[input.activeLocationCardId]) {
    return LOCATION_TO_ARENA[input.activeLocationCardId]!;
  }

  return null;
}
