export type BoardArenaId =
  | 'joestar-mansion'
  | 'ogre-street'
  | 'windknights-lot'
  | 'castillo-de-dio'
  | 'transatlantico-america'
  | 'nueva-york'
  | 'mexico-desert'
  | 'roma-colosseum'
  | 'venecia-canals'
  | 'air-supplena'
  | 'hotel-gessler'
  | 'skeleton-heel-stone'
  | 'isla-volcan';

export type BoardArenaPreference = 'auto' | 'off';

export interface BoardArenaDef {
  id: BoardArenaId;
  name: string;
  subtitle: string;
  partLabel: string;
  accentHex: string;
  /** True for bright sunlit/daytime 3D arenas where UI badges need a higher-contrast dark backing */
  isBright?: boolean;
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
    isBright: true,
    features:
      'Praderas verdes soleadas, árboles mecidos por el viento, casas medievales, montañas, espada (P)luck y motas doradas de luz.',
  },
  {
    id: 'castillo-de-dio',
    name: 'Castillo de Dio',
    subtitle: 'Fortaleza Gótica del Rey Vampiro · 1888',
    partLabel: 'Parte 1',
    accentHex: '#a855f7',
    features:
      'Torreones góticos bajo tormenta índigo, trono de Dio con Máscara de Piedra, braseros de fuego violeta y niebla vampírica.',
  },
  {
    id: 'transatlantico-america',
    name: 'Transatlántico Rumbo a América',
    subtitle: 'Cubierta en Llamas en el Atlántico · 1889',
    partLabel: 'Parte 1',
    accentHex: '#0ea5e9',
    features:
      'Océano Atlántico nocturno, cubierta de madera en llamas, chimenea de vapor, ruedas de paletas, Ataúd de DIO y brasas sobre el mar.',
  },
  {
    id: 'nueva-york',
    name: 'Nueva York',
    subtitle: 'Avenida de Manhattan al Atardecer · 1938',
    partLabel: 'Parte 2',
    accentHex: '#f59e0b',
    isBright: true,
    features:
      'Atardecer dorado sobre Manhattan, rascacielos Art Déco, taxis amarillos de 1938, río East, puente de Brooklyn y vapor de alcantarillas.',
  },
  {
    id: 'mexico-desert',
    name: 'México',
    subtitle: 'Desierto Abrasador y Ruinas · 1938',
    partLabel: 'Parte 2',
    accentHex: '#eab308',
    isBright: true,
    features:
      'Meseta desértica bajo sol abrasador, cactus órgano y saguaros, mesas de arenisca, pozo y ruinas aztecas, viento de arena y calima solar.',
  },
  {
    id: 'roma-colosseum',
    name: 'Roma',
    subtitle: 'Coliseo Romano y Fuente · 1938',
    partLabel: 'Parte 2',
    accentHex: '#f43f5e',
    isBright: true,
    features:
      'Arena del Coliseo Romano bajo sol mediterráneo, gradas de travertino con arcos, columnas clásicas, fuente de Roma, cipreses y estandartes imperiales.',
  },
  {
    id: 'venecia-canals',
    name: 'Venecia',
    subtitle: 'Gran Canal y Puente de Rialto · 1938',
    partLabel: 'Parte 2',
    accentHex: '#06b6d4',
    isBright: true,
    features:
      'Aguas turquesas del Gran Canal, puente de Rialto, palacios venecianos con contraventanas verdes, góndolas balanceándose y postes de amarre.',
  },
  {
    id: 'air-supplena',
    name: 'Isla Air Supplena',
    subtitle: 'Ciudadela del Hamon y Pilar Aceitado · 1938',
    partLabel: 'Parte 2',
    accentHex: '#facc15',
    isBright: true,
    features:
      'Patio de piedra sobre acantilados del Adriático, la Torre del Infierno (Pilar Aceitado), agujas góticas de la ciudadela y chispas doradas de Hamon.',
  },
  {
    id: 'hotel-gessler',
    name: 'Hotel Gessler',
    subtitle: 'Hotel Abandonado en los Alpes Suizos · 1938',
    partLabel: 'Parte 2',
    accentHex: '#38bdf8',
    isBright: true,
    features:
      'Patio y hall nevado del Hotel Gessler entre picos alpinos y pinos nevados, columnas derruidas, cruz de piedra, rayo de sol atravesando las ruinas, burbujas doradas de Hamon y ventisca de nieve.',
  },
  {
    id: 'skeleton-heel-stone',
    name: 'Piedra del Tacón Esqueleto',
    subtitle: 'Coliseo de Esqueletos · Duelo de Carros 1939',
    partLabel: 'Parte 2',
    accentHex: '#38bdf8',
    features:
      'Cráter circular de piedra antigua bajo luna alpina, pista de carros concéntrica, pilares megalíticos con antorchas de fuego vivo, foso central, estandartes de piedra y ráfagas de viento de Wamuu.',
  },
  {
    id: 'isla-volcan',
    name: 'Isla Volcán',
    subtitle: 'Cráter en Erupción · Isla de Vulcano 1939',
    partLabel: 'Parte 2',
    accentHex: '#ff4500',
    features:
      'Caldera basáltica rodeada de ríos de lava fundida GLSL, cono volcánico en erupción con llamas y columna de ceniza, mar Tirreno en los bordes, grietas incandescentes y lluvia de brasas.',
  },
];

export const BOARD_ARENA_BY_ID: Record<BoardArenaId, BoardArenaDef> = Object.fromEntries(
  BOARD_ARENAS.map((a) => [a.id, a]),
) as Record<BoardArenaId, BoardArenaDef>;

const LOCATION_TO_ARENA: Record<string, BoardArenaId> = {
  'loc-mansion-de-los-joestar': 'joestar-mansion',
  'loc-ogre-street': 'ogre-street',
  'loc-windknights-lot': 'windknights-lot',
  'loc-castillo-de-dio': 'castillo-de-dio',
  'loc-transatlantico-rumbo-a-america': 'transatlantico-america',
  'loc-nueva-york': 'nueva-york',
  'loc-mexico': 'mexico-desert',
  'loc-roma': 'roma-colosseum',
  'loc-venecia': 'venecia-canals',
  'loc-isla-air-supplena': 'air-supplena',
  'loc-hotel-gessler': 'hotel-gessler',
  'loc-piedra-del-tacon-esqueleto': 'skeleton-heel-stone',
  'loc-isla-volcan': 'isla-volcan',
};

export interface ResolveBoardArenaInput {
  preference?: BoardArenaPreference;
  activeLocationCardId?: string | null;
}

/**
 * Resolves which 3D Three.js Arena Board should render behind the duel tabletop:
 * 3D arenas are strictly bound to the active Location card on the board.
 * When no Location card is active (or preference is 'off'), returns null (classic 2D playmat).
 */
export function resolveBoardArenaId(input: ResolveBoardArenaInput): BoardArenaId | null {
  if (input.preference === 'off') return null;

  if (input.activeLocationCardId && LOCATION_TO_ARENA[input.activeLocationCardId]) {
    return LOCATION_TO_ARENA[input.activeLocationCardId]!;
  }

  return null;
}

export function isBrightLocationArena(activeLocationCardId?: string | null): boolean {
  if (!activeLocationCardId) return false;
  const arenaId = LOCATION_TO_ARENA[activeLocationCardId];
  return Boolean(arenaId && BOARD_ARENA_BY_ID[arenaId]?.isBright);
}
