export type BoardArenaId =
  | 'joestar-mansion'
  | 'ogre-street'
  | 'windknights-lot'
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
    id: 'windknights-lot',
    name: "Windknight's Lot",
    subtitle: 'Aldea Medieval y Castillo de Dio · 1888',
    partLabel: 'Parte 1',
    accentHex: '#38bdf8',
    features:
      'Espada (P)luck flotando sobre el pedestal, torres góticas entre montañas, casas medievales, antorchas y niebla del valle.',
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
  if (pref !== 'auto') return pref;

  if (input.activeLocationCardId && LOCATION_TO_ARENA[input.activeLocationCardId]) {
    return LOCATION_TO_ARENA[input.activeLocationCardId]!;
  }

  return null;
}
