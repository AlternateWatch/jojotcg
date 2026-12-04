import type { AiDifficulty } from '../engine/ai/tacticalAi';

export interface CampaignStageDef {
  id: string;
  part: 1 | 2 | 3 | 4 | 5;
  stageNumber: number;
  title: string;
  location: string;
  storyText: string;
  opponentName: string;
  featuredCardId: string;
  difficulty: AiDifficulty;
  isBoss: boolean;
  /** Optional explicit AI mistake probability (0..1); defaults to progressive 42%->18% across each Part's bosses */
  aiErrorRate?: number;
  opponentDeckIds: string[];
  /** Optional lore-accurate Location card already active on the field at the start of this stage */
  initialLocationId?: string;
  /** Optional explicit battle music track ID from BATTLE_PLAYLIST for this stage */
  battleTrackId?: string;
  /** Mandatory themed loaner deck for first clear (replay unlocks any player deck) */
  storyDeckName: string;
  storyDeckDescription: string;
  storyDeckIds: string[];
  /** One-time pickup rewards */
  rewardCoins: number;
  rewardPackId?: string;
  rewardPackCount?: number;
}

export interface CampaignPartDef {
  part: 1 | 2 | 3 | 4 | 5;
  name: string;
  subtitle: string;
  mapHeader: string;
  badge: string;
  accentHex: string;
  patternUrl: string;
  packId: string;
  available: boolean;
  stages: CampaignStageDef[];
}

function rep(id: string, count: number): string[] {
  return Array.from({ length: count }, () => id);
}

/**
 * Helper to build a strictly legal 46-card themed Campaign deck
 * (max 1 copy per character, max 3 copies per item, unlimited basic energies).
 */
function buildPart1Deck(
  characters: string[],
  items: string[],
  energies: [string, number][],
): string[] {
  const energyList = energies.flatMap(([id, n]) => rep(id, n));
  const combined = [...characters, ...items, ...energyList];
  if (combined.length < 46) {
    combined.push(...rep('energy-colorless', 46 - combined.length));
  }
  return combined.slice(0, 46);
}

// Progressive Part 1 Story Loaner Decks (used mandatorily until each stage is cleared once)
// Strictly chronological: allies and items only join once they appear in Phantom Blood!
const P1_STORY_MANSION_NAME = 'Mansión Joestar · 1880 (Campaña P1)';
const P1_STORY_MANSION_DESC =
  'Jonathan Joestar y Erina Pendleton en los primeros años de rivalidad contra Dio, antes de conocer a Speedwagon o el Hamon.';
const P1_STORY_MANSION_IDS = buildPart1Deck(
  ['char-jonathan-joestar', 'char-erina-pendleton'],
  [...rep('item-muerte-de-danny', 3), ...rep('item-suministros-speedwagon', 3)],
  [['energy-electric', 38]],
);

const P1_STORY_FIRE_NAME = 'Alianza de Calle Ogre (Campaña P1)';
const P1_STORY_FIRE_DESC =
  'Jonathan Joestar, Robert E.O. Speedwagon y Erina Pendleton frente a la transformación vampírica de Dio en la Mansión Joestar.';
const P1_STORY_FIRE_IDS = buildPart1Deck(
  ['char-jonathan-joestar', 'char-robert-e-o-speedwagon', 'char-erina-pendleton'],
  [
    ...rep('item-estilo-de-combate-ogre-street', 3),
    ...rep('item-muerte-de-danny', 3),
    ...rep('item-suministros-speedwagon', 3),
  ],
  [['energy-electric', 34]],
);

const P1_STORY_HAMON_NAME = 'Discípulo del Hamon (Campaña P1)';
const P1_STORY_HAMON_DESC =
  'Jonathan, Will A. Zeppeli, Speedwagon y Erina tras despertar la respiración del Hamon rumbo a Windknight’s Lot.';
const P1_STORY_HAMON_IDS = buildPart1Deck(
  [
    'char-jonathan-joestar',
    'char-will-a-zeppeli',
    'char-robert-e-o-speedwagon',
    'char-erina-pendleton',
  ],
  [
    ...rep('item-estilo-de-combate-ogre-street', 3),
    ...rep('item-muerte-de-danny', 3),
    ...rep('item-suministros-speedwagon', 3),
  ],
  [['energy-electric', 33]],
);

const P1_STORY_TARKUS_NAME = 'Espada (P)luck · Último Hamon de Zeppeli (Campaña P1)';
const P1_STORY_TARKUS_DESC =
  'Jonathan empuñando la espada (P)luck heredada de Bruford junto a Will A. Zeppeli y Speedwagon frente a Tarkus.';
const P1_STORY_TARKUS_IDS = buildPart1Deck(
  ['char-jonathan-joestar', 'char-will-a-zeppeli', 'char-robert-e-o-speedwagon'],
  [
    ...rep('item-pluck', 3),
    ...rep('item-suministros-speedwagon', 3),
    ...rep('item-muerte-de-danny', 2),
    ...rep('item-estilo-de-combate-ogre-street', 2),
  ],
  [
    ['energy-electric', 22],
    ['energy-colorless', 11],
  ],
);

const P1_STORY_CASTLE_NAME = 'Maestros del Tíbet · Asalto al Castillo (Campaña P1)';
const P1_STORY_CASTLE_DESC =
  'Tras el sacrificio de Zeppeli, Jonathan y Speedwagon asaltan el castillo de Dio junto a Tonpetty, Dire y Straizo.';
const P1_STORY_CASTLE_IDS = buildPart1Deck(
  [
    'char-jonathan-joestar',
    'char-tonpetty',
    'char-dire',
    'char-straizo',
    'char-robert-e-o-speedwagon',
  ],
  [
    ...rep('item-pluck', 3),
    ...rep('item-suministros-speedwagon', 3),
    ...rep('item-muerte-de-danny', 2),
    ...rep('item-estilo-de-combate-ogre-street', 2),
  ],
  [
    ['energy-electric', 23],
    ['energy-colorless', 8],
  ],
);

const P1_STORY_SHIP_NAME = 'Destino en Alta Mar · Legado del Hamon (Campaña P1)';
const P1_STORY_SHIP_DESC =
  'Jonathan y Erina a bordo del transatlántico de 1889, impulsados por el legado del Hamon de Zeppeli, los Maestros del Tíbet y Speedwagon con la espada (P)luck.';
const P1_STORY_SHIP_IDS = buildPart1Deck(
  [
    'char-jonathan-joestar',
    'char-will-a-zeppeli',
    'char-tonpetty',
    'char-dire',
    'char-straizo',
    'char-robert-e-o-speedwagon',
    'char-erina-pendleton',
  ],
  [
    ...rep('item-pluck', 3),
    ...rep('item-suministros-speedwagon', 3),
    ...rep('item-muerte-de-danny', 3),
    ...rep('item-mascara-de-piedra', 2),
  ],
  [['energy-electric', 28]],
);

const PART_1_STAGES: CampaignStageDef[] = [
  // ===================== ACTO I: MANSIÓN JOESTAR Y CALLE OGRE (1–5) =====================
  {
    id: 'p1-s1',
    part: 1,
    stageNumber: 1,
    title: 'El Invasor de la Mansión',
    location: 'Mansión Joestar · 1880',
    initialLocationId: 'loc-mansion-de-los-joestar',
    storyText:
      'Dio Brando llega a la finca de los Joestar decidido a arrebatarle todo a Jonathan. Supera tu primer enfrentamiento.',
    opponentName: 'Dio Brando (Juventud)',
    featuredCardId: 'char-dio-brando',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-dio-brando'],
      ['item-suministros-speedwagon'],
      [
        ['energy-water', 20],
        ['energy-electric', 8],
        ['energy-colorless', 16],
      ],
    ),
    storyDeckName: P1_STORY_MANSION_NAME,
    storyDeckDescription: P1_STORY_MANSION_DESC,
    storyDeckIds: P1_STORY_MANSION_IDS,
    rewardCoins: 110,
  },
  {
    id: 'p1-s2',
    part: 1,
    stageNumber: 2,
    title: 'La Tragedia de Danny',
    location: 'Jardines de la Mansión · 1880',
    initialLocationId: 'loc-mansion-de-los-joestar',
    storyText:
      'Tras el beso robado a Erina y el cruel destino de Danny, Jonathan descarga toda su furia contra Dio en la Mansión Joestar.',
    opponentName: 'Dio Brando · Crueldad',
    featuredCardId: 'item-muerte-de-danny',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-dio-brando'],
      [...rep('item-muerte-de-danny', 2), 'item-suministros-speedwagon'],
      [
        ['energy-water', 18],
        ['energy-electric', 10],
        ['energy-colorless', 14],
      ],
    ),
    storyDeckName: P1_STORY_MANSION_NAME,
    storyDeckDescription: P1_STORY_MANSION_DESC,
    storyDeckIds: P1_STORY_MANSION_IDS,
    rewardCoins: 120,
  },
  {
    id: 'p1-s3',
    part: 1,
    stageNumber: 3,
    title: 'Emboscada en Calle Ogre',
    location: 'Calle Ogre · Londres, 1888',
    initialLocationId: 'loc-ogre-street',
    storyText:
      'En busca del veneno que enferma a George Joestar, Jonathan se adentra en Calle Ogre y se gana el respeto eterno de Speedwagon.',
    opponentName: 'Robert E.O. Speedwagon',
    featuredCardId: 'char-robert-e-o-speedwagon',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-robert-e-o-speedwagon', 'char-wang-chan'],
      ['item-estilo-de-combate-ogre-street', 'item-suministros-speedwagon'],
      [['energy-colorless', 42]],
    ),
    storyDeckName: P1_STORY_MANSION_NAME,
    storyDeckDescription: P1_STORY_MANSION_DESC,
    storyDeckIds: P1_STORY_MANSION_IDS,
    rewardCoins: 130,
  },
  {
    id: 'p1-s4',
    part: 1,
    stageNumber: 4,
    title: 'El Veneno y la Máscara de Piedra',
    location: 'Salón de la Mansión · 1888',
    initialLocationId: 'loc-mansion-de-los-joestar',
    storyText:
      'Con Speedwagon y el boticario Wang Chan como testigos, Jonathan acorrala a Dio antes de que revele el poder de la Máscara de Piedra.',
    opponentName: 'Dio Brando & Wang Chan',
    featuredCardId: 'item-mascara-de-piedra',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-dio-brando', 'char-wang-chan'],
      [...rep('item-mascara-de-piedra', 2), 'item-suministros-speedwagon'],
      [
        ['energy-water', 18],
        ['energy-electric', 6],
        ['energy-colorless', 17],
      ],
    ),
    storyDeckName: P1_STORY_FIRE_NAME,
    storyDeckDescription: P1_STORY_FIRE_DESC,
    storyDeckIds: P1_STORY_FIRE_IDS,
    rewardCoins: 150,
  },
  {
    id: 'p1-s5',
    part: 1,
    stageNumber: 5,
    title: 'El Incendio de la Mansión Joestar',
    location: 'Mansión Joestar en Llamas · 1888',
    initialLocationId: 'loc-mansion-de-los-joestar',
    storyText:
      '¡MINIJEFE 1! "¡Rechazo mi humanidad, JoJo!" Dio se transforma en vampiro entre las llamas de la Mansión Joestar. ¡Sobrevive a su furia!',
    opponentName: 'Dio Brando · Vampiro',
    featuredCardId: 'char-dio-brando',
    difficulty: 'HARD',
    isBoss: true,
    opponentDeckIds: buildPart1Deck(
      ['char-dio-brando', 'char-wang-chan'],
      [
        ...rep('item-mascara-de-piedra', 2),
        ...rep('item-suministros-speedwagon', 2),
        'item-muerte-de-danny',
      ],
      [
        ['energy-electric', 9],
        ['energy-water', 16],
        ['energy-colorless', 14],
      ],
    ),
    storyDeckName: P1_STORY_FIRE_NAME,
    storyDeckDescription: P1_STORY_FIRE_DESC,
    storyDeckIds: P1_STORY_FIRE_IDS,
    rewardCoins: 240,
    rewardPackId: 'pack-part-1',
    rewardPackCount: 1,
  },

  // ===================== ACTO II: EL HAMON Y WINDKNIGHT'S LOT (6–10) =====================
  {
    id: 'p1-s6',
    part: 1,
    stageNumber: 6,
    title: 'La Respiración del Hamon',
    location: 'Ribera del Támesis · 1888',
    initialLocationId: 'loc-windknights-lot',
    storyText:
      'Tras recuperarse gracias a Erina, Jonathan conoce al barón Will A. Zeppeli, quien le despierta la energía solar del Hamon.',
    opponentName: 'Will A. Zeppeli',
    featuredCardId: 'char-will-a-zeppeli',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-will-a-zeppeli', 'char-robert-e-o-speedwagon'],
      [...rep('item-suministros-speedwagon', 2)],
      [
        ['energy-electric', 22],
        ['energy-colorless', 20],
      ],
    ),
    storyDeckName: P1_STORY_HAMON_NAME,
    storyDeckDescription: P1_STORY_HAMON_DESC,
    storyDeckIds: P1_STORY_HAMON_IDS,
    rewardCoins: 165,
  },
  {
    id: 'p1-s7',
    part: 1,
    stageNumber: 7,
    title: 'La Prueba de la Copa de Vino',
    location: 'Colinas hacia Windknight’s Lot',
    initialLocationId: 'loc-windknights-lot',
    storyText:
      'Sin derramar una sola gota de vino, Jonathan perfecciona el Sendō Hamon Overdrive bajo la exigente tutela de Zeppeli.',
    opponentName: 'Will A. Zeppeli · Maestro del Hamon',
    featuredCardId: 'char-will-a-zeppeli',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-will-a-zeppeli', 'char-jonathan-joestar'],
      [...rep('item-suministros-speedwagon', 2), ...rep('item-estilo-de-combate-ogre-street', 2)],
      [
        ['energy-electric', 24],
        ['energy-colorless', 16],
      ],
    ),
    storyDeckName: P1_STORY_HAMON_NAME,
    storyDeckDescription: P1_STORY_HAMON_DESC,
    storyDeckIds: P1_STORY_HAMON_IDS,
    rewardCoins: 180,
  },
  {
    id: 'p1-s8',
    part: 1,
    stageNumber: 8,
    title: 'Emboscada en el Túnel',
    location: 'Túnel de Windknight’s Lot',
    initialLocationId: 'loc-windknights-lot',
    storyText:
      'En la niebla del túnel hacia Windknight’s Lot, Wang Chan y los sirvientes de Dio tienden una emboscada mortal al grupo.',
    opponentName: 'Wang Chan · Sirviente de Dio',
    featuredCardId: 'char-wang-chan',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-wang-chan', 'char-dio-brando'],
      [
        ...rep('item-mascara-de-piedra', 2),
        ...rep('item-suministros-speedwagon', 3),
        ...rep('item-estilo-de-combate-ogre-street', 2),
      ],
      [
        ['energy-colorless', 14],
        ['energy-electric', 13],
        ['energy-water', 10],
      ],
    ),
    storyDeckName: P1_STORY_HAMON_NAME,
    storyDeckDescription: P1_STORY_HAMON_DESC,
    storyDeckIds: P1_STORY_HAMON_IDS,
    rewardCoins: 195,
  },
  {
    id: 'p1-s9',
    part: 1,
    stageNumber: 9,
    title: 'El Despertar de los Caballeros Oscuros',
    location: 'Ruinas de Windknight’s Lot',
    initialLocationId: 'loc-windknights-lot',
    storyText:
      'Dio congela el brazo de Zeppeli con su Vaporization Freezing Technique y resucita a los legendarios caballeros Bruford y Tarkus.',
    opponentName: 'Dio Brando & Caballeros Oscuros',
    featuredCardId: 'char-dio-brando',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-dio-brando', 'char-bruford', 'char-wang-chan'],
      [
        'item-mascara-de-piedra',
        'item-pluck',
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-colorless', 16],
        ['energy-electric', 8],
        ['energy-water', 15],
      ],
    ),
    storyDeckName: P1_STORY_HAMON_NAME,
    storyDeckDescription: P1_STORY_HAMON_DESC,
    storyDeckIds: P1_STORY_HAMON_IDS,
    rewardCoins: 210,
  },
  {
    id: 'p1-s10',
    part: 1,
    stageNumber: 10,
    title: 'Bruford y la Espada (P)luck',
    location: 'Cementerio de los Caballeros',
    initialLocationId: 'loc-windknights-lot',
    storyText:
      '¡MINIJEFE 2! Duelo honorable contra Bruford y su Danse Macab-Hair. Al ser derrotado, recupera su alma noble y entrega la espada (P)luck a Jonathan.',
    opponentName: 'Bruford · Caballero Oscuro',
    featuredCardId: 'char-bruford',
    difficulty: 'HARD',
    isBoss: true,
    opponentDeckIds: buildPart1Deck(
      ['char-bruford', 'char-tarkus', 'char-wang-chan'],
      [
        ...rep('item-pluck', 3),
        ...rep('item-estilo-de-combate-ogre-street', 2),
        ...rep('item-mascara-de-piedra', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [['energy-colorless', 34]],
    ),
    storyDeckName: P1_STORY_HAMON_NAME,
    storyDeckDescription: P1_STORY_HAMON_DESC,
    storyDeckIds: P1_STORY_HAMON_IDS,
    rewardCoins: 290,
    rewardPackId: 'pack-part-1',
    rewardPackCount: 1,
  },

  // ===================== ACTO III: TARKUS, EL CASTILLO DE DIO Y ALTA MAR (11–15) =====================
  {
    id: 'p1-s11',
    part: 1,
    stageNumber: 11,
    title: 'La Cadena Mortal de Tarkus',
    location: 'Cámara de las Cadenas · Windknight’s Lot',
    initialLocationId: 'loc-windknights-lot',
    storyText:
      'En la cámara de entrenamiento de los caballeros, Will A. Zeppeli sacrifica su vida y entrega su último Hamon a Jonathan para derribar al colosal Tarkus.',
    opponentName: 'Tarkus · Fuerza Sobrehumana',
    featuredCardId: 'char-tarkus',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-tarkus', 'char-wang-chan', 'char-bruford'],
      [
        ...rep('item-estilo-de-combate-ogre-street', 3),
        ...rep('item-mascara-de-piedra', 2),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [['energy-colorless', 35]],
    ),
    storyDeckName: P1_STORY_TARKUS_NAME,
    storyDeckDescription: P1_STORY_TARKUS_DESC,
    storyDeckIds: P1_STORY_TARKUS_IDS,
    rewardCoins: 230,
  },
  {
    id: 'p1-s12',
    part: 1,
    stageNumber: 12,
    title: 'La Llegada de los Maestros del Tíbet',
    location: 'Puertas de Windknight’s Lot',
    initialLocationId: 'loc-windknights-lot',
    storyText:
      'El maestro Tonpetty llega desde el Tíbet junto a Dire y Straizo. Dire pone a prueba a Jonathan con su Thunder Cross Split Attack antes de marchar al castillo.',
    opponentName: 'Tonpetty, Dire y Straizo',
    featuredCardId: 'char-dire',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-dire', 'char-tonpetty', 'char-straizo'],
      [
        ...rep('item-pluck', 2),
        ...rep('item-suministros-speedwagon', 3),
        ...rep('item-muerte-de-danny', 2),
      ],
      [
        ['energy-electric', 24],
        ['energy-colorless', 12],
      ],
    ),
    storyDeckName: P1_STORY_CASTLE_NAME,
    storyDeckDescription: P1_STORY_CASTLE_DESC,
    storyDeckIds: P1_STORY_CASTLE_IDS,
    rewardCoins: 250,
  },
  {
    id: 'p1-s13',
    part: 1,
    stageNumber: 13,
    title: 'Asalto al Castillo de Dio',
    location: 'Torre del Castillo de Windknight’s Lot',
    initialLocationId: 'loc-castillo-de-dio',
    storyText:
      'Tras el valiente sacrificio de Dire, Jonathan, Straizo y Tonpetty irrumpen en la torre del castillo y derrotan el cuerpo de Dio con el filo de (P)luck.',
    opponentName: 'Dio Brando · Rey de la Noche',
    featuredCardId: 'char-dio-brando',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-dio-brando', 'char-wang-chan', 'char-tarkus'],
      [
        ...rep('item-mascara-de-piedra', 3),
        ...rep('item-muerte-de-danny', 2),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [
        ['energy-electric', 15],
        ['energy-water', 11],
        ['energy-colorless', 9],
      ],
    ),
    storyDeckName: P1_STORY_CASTLE_NAME,
    storyDeckDescription: P1_STORY_CASTLE_DESC,
    storyDeckIds: P1_STORY_CASTLE_IDS,
    rewardCoins: 270,
  },
  {
    id: 'p1-s14',
    part: 1,
    stageNumber: 14,
    title: 'El Ataúd en la Bodega',
    location: 'Transatlántico rumbo a América · 1889',
    initialLocationId: 'loc-transatlantico-rumbo-a-america',
    storyText:
      'Durante la luna de miel de Jonathan y Erina, Wang Chan se infiltra en el barco portando la cabeza de Dio y el siniestro Ataúd de DIO.',
    opponentName: 'Wang Chan · Último Lacayo',
    featuredCardId: 'item-ataud-de-dio',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-wang-chan', 'char-dio-brando', 'char-bruford'],
      [
        ...rep('item-ataud-de-dio', 3),
        ...rep('item-mascara-de-piedra', 3),
        ...rep('item-estilo-de-combate-ogre-street', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-electric', 13],
        ['energy-water', 10],
        ['energy-colorless', 10],
      ],
    ),
    storyDeckName: P1_STORY_SHIP_NAME,
    storyDeckDescription: P1_STORY_SHIP_DESC,
    storyDeckIds: P1_STORY_SHIP_IDS,
    rewardCoins: 300,
  },
  {
    id: 'p1-s15',
    part: 1,
    stageNumber: 15,
    title: 'Destino en Alta Mar: Phantom Blood',
    location: 'Cubierta del Transatlántico · 1889',
    initialLocationId: 'loc-transatlantico-rumbo-a-america',
    storyText:
      '¡JEFE FINAL DE LA PARTE 1! Entre las llamas del barco que se hunde en el Atlántico, Jonathan enfrenta a Lord Dio Brando por última vez. ¡Derrótalo para llevarte 2 Sobres de Parte 1!',
    opponentName: 'Lord Dio Brando (Jefe Final)',
    featuredCardId: 'char-dio-brando',
    difficulty: 'HARD',
    isBoss: true,
    opponentDeckIds: buildPart1Deck(
      ['char-dio-brando', 'char-wang-chan', 'char-bruford', 'char-tarkus'],
      [
        ...rep('item-mascara-de-piedra', 2),
        ...rep('item-pluck', 2),
        ...rep('item-suministros-speedwagon', 2),
        ...rep('item-ataud-de-dio', 2),
        'item-muerte-de-danny',
      ],
      [
        ['energy-electric', 12],
        ['energy-water', 11],
        ['energy-colorless', 10],
      ],
    ),
    storyDeckName: P1_STORY_SHIP_NAME,
    storyDeckDescription: P1_STORY_SHIP_DESC,
    storyDeckIds: P1_STORY_SHIP_IDS,
    rewardCoins: 500,
    rewardPackId: 'pack-part-1',
    rewardPackCount: 2,
  },
];

// ===================== PART 2: BATTLE TENDENCY STORY DECKS & STAGES =====================
// Strictly chronological: allies join & depart according to the canon of Battle Tendency!
const P2_STORY_NY_MEXICO_NAME = 'Trucos de Joseph · NY y México (Campaña P2)';
const P2_STORY_NY_MEXICO_DESC =
  'Joseph Joestar y el apoyo de Stroheim en los incidentes de Nueva York y el búnker de México, armados con Clackers y trucos callejeros.';
const P2_STORY_NY_MEXICO_IDS = buildPart1Deck(
  ['char-joseph-joestar', 'char-rudol-von-stroheim'],
  [
    ...rep('item-clackers', 3),
    ...rep('item-carterista-de-nueva-york', 3),
    ...rep('item-entrenamiento-air-supplena', 2),
    ...rep('item-suministros-speedwagon', 3),
  ],
  [
    ['energy-electric', 24],
    ['energy-light', 9],
  ],
);

const P2_STORY_ROME_NAME = 'Linajes Unidos · Roma (Campaña P2)';
const P2_STORY_ROME_DESC =
  'Joseph Joestar y Caesar Zeppeli unen fuerzas en Roma frente al despertar de los Hombres del Pilar en el Coliseo subterráneo.';
const P2_STORY_ROME_IDS = buildPart1Deck(
  ['char-joseph-joestar', 'char-caesar-zeppeli'],
  [
    ...rep('item-clackers', 3),
    ...rep('item-cinta-de-caesar', 3),
    ...rep('item-carterista-de-nueva-york', 2),
    ...rep('item-suministros-speedwagon', 3),
  ],
  [
    ['energy-electric', 16],
    ['energy-water', 10],
    ['energy-light', 7],
  ],
);

const P2_STORY_VENICE_NAME = 'Entrenamiento de Venecia (Campaña P2)';
const P2_STORY_VENICE_DESC =
  'Joseph, Caesar y la maestra Lisa Lisa entrenando al límite en la isla Air Supplena antes de enfrentar a Esidisi.';
const P2_STORY_VENICE_IDS = buildPart1Deck(
  ['char-joseph-joestar', 'char-caesar-zeppeli', 'char-lisa-lisa'],
  [
    ...rep('item-clackers', 3),
    ...rep('item-cinta-de-caesar', 3),
    ...rep('item-entrenamiento-air-supplena', 3),
    ...rep('item-suministros-speedwagon', 3),
  ],
  [
    ['energy-electric', 16],
    ['energy-water', 9],
    ['energy-light', 6],
  ],
);

const P2_STORY_SWISS_NAME = 'Alianza en los Alpes · Suiza (Campaña P2)';
const P2_STORY_SWISS_DESC =
  'Joseph, Caesar, Lisa Lisa y el cyborg Stroheim reunidos en Suiza para impedir que Kars obtenga la Piedra Roja de Aja.';
const P2_STORY_SWISS_IDS = buildPart1Deck(
  [
    'char-joseph-joestar',
    'char-caesar-zeppeli',
    'char-lisa-lisa',
    'char-rudol-von-stroheim',
  ],
  [
    ...rep('item-clackers', 3),
    ...rep('item-cinta-de-caesar', 3),
    ...rep('item-suministros-speedwagon', 3),
    ...rep('item-piedra-roja-de-aja', 2),
  ],
  [
    ['energy-electric', 15],
    ['energy-water', 8],
    ['energy-light', 8],
  ],
);

const P2_STORY_FINALE_NAME = 'La Cinta de Caesar · Batalla Final (Campaña P2)';
const P2_STORY_FINALE_DESC =
  'Tras el sacrificio de Caesar, Joseph lucha llevando su cinta junto a Lisa Lisa y Stroheim frente a Wamuu y el Ser Definitivo.';
const P2_STORY_FINALE_IDS = buildPart1Deck(
  ['char-joseph-joestar', 'char-lisa-lisa', 'char-rudol-von-stroheim'],
  [
    ...rep('item-clackers', 3),
    ...rep('item-cinta-de-caesar', 3),
    ...rep('item-suministros-speedwagon', 3),
    ...rep('item-piedra-roja-de-aja', 2),
    'item-carterista-de-nueva-york',
  ],
  [
    ['energy-electric', 18],
    ['energy-light', 13],
  ],
);

const PART_2_STAGES: CampaignStageDef[] = [
  // ===================== ACTO I: NUEVA YORK Y MÉXICO (1–5) =====================
  {
    id: 'p2-s1',
    part: 2,
    stageNumber: 1,
    title: 'Pícaro en Nueva York',
    location: 'Calles de Nueva York · 1938',
    initialLocationId: 'loc-nueva-york',
    storyText:
      'Recién llegado a Nueva York, Joseph defiende al joven carterista Smokey Brown y demuestra su astucia callejera y su Hamon innato.',
    opponentName: 'Carterista & Trucos de NY',
    featuredCardId: 'item-carterista-de-nueva-york',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-donovan'],
      ['item-carterista-de-nueva-york', 'item-suministros-speedwagon'],
      [['energy-colorless', 43]],
    ),
    storyDeckName: P2_STORY_NY_MEXICO_NAME,
    storyDeckDescription: P2_STORY_NY_MEXICO_DESC,
    storyDeckIds: P2_STORY_NY_MEXICO_IDS,
    rewardCoins: 120,
  },
  {
    id: 'p2-s2',
    part: 2,
    stageNumber: 2,
    title: 'Traición en el Restaurante',
    location: 'Restaurante de Manhattan · 1938',
    initialLocationId: 'loc-nueva-york',
    storyText:
      'Tras traicionar a Speedwagon en México y ponerse la Máscara de Piedra, Straizo ataca a Joseph en pleno restaurante de Nueva York.',
    opponentName: 'Straizo · Vampiro',
    featuredCardId: 'char-straizo-vampiro',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-straizo-vampiro'],
      ['item-mascara-de-piedra', 'item-suministros-speedwagon'],
      [
        ['energy-electric', 12],
        ['energy-colorless', 31],
      ],
    ),
    storyDeckName: P2_STORY_NY_MEXICO_NAME,
    storyDeckDescription: P2_STORY_NY_MEXICO_DESC,
    storyDeckIds: P2_STORY_NY_MEXICO_IDS,
    rewardCoins: 130,
  },
  {
    id: 'p2-s3',
    part: 2,
    stageNumber: 3,
    title: 'Duelo en el Puente de Brooklyn',
    location: 'Puente de Brooklyn · Nueva York',
    initialLocationId: 'loc-nueva-york',
    storyText:
      'Joseph engaña a Straizo con un vaso de cristal para reflejar su Space Ripper Stingy Eyes. Antes de desintegrarse, Straizo advierte sobre el Hombre del Pilar.',
    opponentName: 'Straizo · Último Respiro',
    featuredCardId: 'char-straizo-vampiro',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-straizo-vampiro'],
      [...rep('item-mascara-de-piedra', 2), ...rep('item-suministros-speedwagon', 2)],
      [
        ['energy-electric', 18],
        ['energy-colorless', 23],
      ],
    ),
    storyDeckName: P2_STORY_NY_MEXICO_NAME,
    storyDeckDescription: P2_STORY_NY_MEXICO_DESC,
    storyDeckIds: P2_STORY_NY_MEXICO_IDS,
    rewardCoins: 145,
  },
  {
    id: 'p2-s4',
    part: 2,
    stageNumber: 4,
    title: 'Emboscada en el Desierto de México',
    location: 'Desierto de México · 1938',
    initialLocationId: 'loc-mexico',
    storyText:
      'Camino a la base subterránea donde retienen a Speedwagon, el espía alemán Donovan tiende una emboscada sigilosa entre los cactus.',
    opponentName: 'Donovan · Élite Alemana',
    featuredCardId: 'char-donovan',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-donovan'],
      [...rep('item-suministros-speedwagon', 2), 'item-mascara-de-piedra'],
      [['energy-colorless', 42]],
    ),
    storyDeckName: P2_STORY_NY_MEXICO_NAME,
    storyDeckDescription: P2_STORY_NY_MEXICO_DESC,
    storyDeckIds: P2_STORY_NY_MEXICO_IDS,
    rewardCoins: 160,
  },
  {
    id: 'p2-s5',
    part: 2,
    stageNumber: 5,
    title: 'El Despertar de Santana',
    location: 'Búnker Subterráneo · México',
    initialLocationId: 'loc-mexico',
    storyText:
      '¡MINIJEFE 1! El primer Hombre del Pilar despierta en la base de Stroheim y devora todo a su paso. ¡Petrifica a Santana con la luz del sol para ganar 1 Sobre de Parte 2!',
    opponentName: 'Santana · Hombre del Pilar',
    featuredCardId: 'char-santana',
    difficulty: 'HARD',
    isBoss: true,
    opponentDeckIds: buildPart1Deck(
      ['char-santana', 'char-donovan'],
      [
        ...rep('item-mascara-de-piedra', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [['energy-colorless', 40]],
    ),
    storyDeckName: P2_STORY_NY_MEXICO_NAME,
    storyDeckDescription: P2_STORY_NY_MEXICO_DESC,
    storyDeckIds: P2_STORY_NY_MEXICO_IDS,
    rewardCoins: 250,
    rewardPackId: 'pack-part-2',
    rewardPackCount: 1,
  },

  // ===================== ACTO II: ROMA Y ENTRENAMIENTO EN VENECIA (6–10) =====================
  {
    id: 'p2-s6',
    part: 2,
    stageNumber: 6,
    title: 'Choque de Linajes en Roma',
    location: 'Fuente de Roma · Italia',
    initialLocationId: 'loc-roma',
    storyText:
      'En busca de los otros Hombres del Pilar, Joseph conoce a Caesar Zeppeli y ambos miden su orgullo y sus técnicas de Hamon en una plaza romana.',
    opponentName: 'Caesar Zeppeli',
    featuredCardId: 'char-caesar-zeppeli',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-caesar-zeppeli', 'char-joseph-joestar'],
      [...rep('item-cinta-de-caesar', 2), ...rep('item-clackers', 2)],
      [
        ['energy-water', 16],
        ['energy-light', 12],
        ['energy-electric', 12],
      ],
    ),
    storyDeckName: P2_STORY_ROME_NAME,
    storyDeckDescription: P2_STORY_ROME_DESC,
    storyDeckIds: P2_STORY_ROME_IDS,
    rewardCoins: 170,
  },
  {
    id: 'p2-s7',
    part: 2,
    stageNumber: 7,
    title: 'El Muro del Coliseo Subterráneo',
    location: 'Catacumbas de Roma',
    initialLocationId: 'loc-roma',
    storyText:
      'Tras dos mil años de letargo, Wamuu, Esidisi y Kars despiertan en las catacumbas bajo el Coliseo de Roma con un poder aterrador.',
    opponentName: 'Los Tres Hombres del Pilar',
    featuredCardId: 'char-esidisi',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-esidisi', 'char-wamuu'],
      ['item-mascara-de-piedra'],
      [
        ['energy-fire', 10],
        ['energy-colorless', 33],
      ],
    ),
    storyDeckName: P2_STORY_ROME_NAME,
    storyDeckDescription: P2_STORY_ROME_DESC,
    storyDeckIds: P2_STORY_ROME_IDS,
    rewardCoins: 185,
  },
  {
    id: 'p2-s8',
    part: 2,
    stageNumber: 8,
    title: 'El Anillo de la Muerte',
    location: 'Salón Subterráneo · Roma',
    initialLocationId: 'loc-roma',
    storyText:
      'Wamuu acepta el desafío de Joseph y le implanta un anillo de veneno en la aorta (y Esidisi otro en la tráquea): tienes 33 días para volverte digno.',
    opponentName: 'Wamuu · Pacto de 33 Días',
    featuredCardId: 'char-wamuu',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-wamuu', 'char-esidisi'],
      ['item-mascara-de-piedra', ...rep('item-suministros-speedwagon', 2)],
      [
        ['energy-fire', 10],
        ['energy-colorless', 31],
      ],
    ),
    storyDeckName: P2_STORY_ROME_NAME,
    storyDeckDescription: P2_STORY_ROME_DESC,
    storyDeckIds: P2_STORY_ROME_IDS,
    rewardCoins: 195,
  },
  {
    id: 'p2-s9',
    part: 2,
    stageNumber: 9,
    title: 'La Prueba de Air Supplena',
    location: 'Isla Air Supplena · Venecia',
    initialLocationId: 'loc-isla-air-supplena',
    storyText:
      'Caesar lleva a Joseph ante la misteriosa maestra Lisa Lisa, quien les impone la máscara respiratoria para forjar su Hamon en 30 días.',
    opponentName: 'Entrenamiento de Air Supplena',
    featuredCardId: 'item-entrenamiento-air-supplena',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-lisa-lisa', 'char-caesar-zeppeli'],
      [
        ...rep('item-entrenamiento-air-supplena', 3),
        ...rep('item-cinta-de-caesar', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-electric', 16],
        ['energy-water', 12],
        ['energy-light', 9],
      ],
    ),
    storyDeckName: P2_STORY_VENICE_NAME,
    storyDeckDescription: P2_STORY_VENICE_DESC,
    storyDeckIds: P2_STORY_VENICE_IDS,
    rewardCoins: 210,
  },
  {
    id: 'p2-s10',
    part: 2,
    stageNumber: 10,
    title: 'La Torre del Infierno',
    location: 'Pilar Aceitado · Isla Air Supplena',
    initialLocationId: 'loc-isla-air-supplena',
    storyText:
      '¡MINIJEFE 2! Escala el pilar aceitado de 24 metros y supera la prueba definitiva de Hamon de la maestra Lisa Lisa para ganar 1 Sobre de Parte 2.',
    opponentName: 'Lisa Lisa · Maestra Hamon',
    featuredCardId: 'char-lisa-lisa',
    difficulty: 'HARD',
    isBoss: true,
    opponentDeckIds: buildPart1Deck(
      ['char-lisa-lisa', 'char-caesar-zeppeli', 'char-joseph-joestar'],
      [
        ...rep('item-entrenamiento-air-supplena', 3),
        ...rep('item-clackers', 3),
        ...rep('item-cinta-de-caesar', 2),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [
        ['energy-electric', 16],
        ['energy-water', 10],
        ['energy-light', 6],
      ],
    ),
    storyDeckName: P2_STORY_VENICE_NAME,
    storyDeckDescription: P2_STORY_VENICE_DESC,
    storyDeckIds: P2_STORY_VENICE_IDS,
    rewardCoins: 280,
    rewardPackId: 'pack-part-2',
    rewardPackCount: 1,
  },

  // ===================== ACTO III: ESIDISI Y EL SACRIFICIO DE CAESAR (11–15) =====================
  {
    id: 'p2-s11',
    part: 2,
    stageNumber: 11,
    title: 'Sangre Hirviendo en la Isla',
    location: 'Palacio de Air Supplena · Venecia',
    initialLocationId: 'loc-isla-air-supplena',
    storyText:
      'Esidisi se infiltra en Air Supplena, acaba con Loggins y desata su Modo Llama contra Joseph en un duelo mortal de ingenio y estrategia.',
    opponentName: 'Esidisi · Rey de la Llama',
    featuredCardId: 'char-esidisi',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-esidisi', 'char-santana'],
      [
        ...rep('item-mascara-de-piedra', 3),
        ...rep('item-piedra-roja-de-aja', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-fire', 22],
        ['energy-colorless', 15],
      ],
    ),
    storyDeckName: P2_STORY_VENICE_NAME,
    storyDeckDescription: P2_STORY_VENICE_DESC,
    storyDeckIds: P2_STORY_VENICE_IDS,
    rewardCoins: 220,
  },
  {
    id: 'p2-s12',
    part: 2,
    stageNumber: 12,
    title: 'La Venganza del Cerebro de Esidisi',
    location: 'Palacio de Venecia · Noche',
    initialLocationId: 'loc-venecia',
    storyText:
      'Reducido a un cerebro y sistema nervioso, Esidisi posee a Suzi Q para enviar la Piedra Roja de Aja a Suiza. ¡Coordina el Hamon con Caesar para derrotarlo!',
    opponentName: 'Esidisi · Última Voluntad',
    featuredCardId: 'char-esidisi',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-esidisi'],
      [
        ...rep('item-piedra-roja-de-aja', 2),
        ...rep('item-mascara-de-piedra', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-fire', 22],
        ['energy-colorless', 17],
      ],
    ),
    storyDeckName: P2_STORY_VENICE_NAME,
    storyDeckDescription: P2_STORY_VENICE_DESC,
    storyDeckIds: P2_STORY_VENICE_IDS,
    rewardCoins: 230,
  },
  {
    id: 'p2-s13',
    part: 2,
    stageNumber: 13,
    title: 'El Regreso de Stroheim Cyborg',
    location: 'Frontera de Suiza · 1939',
    storyText:
      'En los Alpes suizos, Rudol von Stroheim reaparece reconstruido con tecnología alemana superior para disputar a Kars la Piedra Roja de Aja.',
    opponentName: 'Kars · Modo Luz (Alpes)',
    featuredCardId: 'char-kars',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-kars', 'char-donovan'],
      [
        ...rep('item-piedra-roja-de-aja', 2),
        ...rep('item-mascara-de-piedra', 3),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-light', 23],
        ['energy-colorless', 14],
      ],
    ),
    storyDeckName: P2_STORY_SWISS_NAME,
    storyDeckDescription: P2_STORY_SWISS_DESC,
    storyDeckIds: P2_STORY_SWISS_IDS,
    rewardCoins: 245,
  },
  {
    id: 'p2-s14',
    part: 2,
    stageNumber: 14,
    title: 'El Orgullo de los Zeppeli',
    location: 'Hotel Abandonado · St. Moritz',
    storyText:
      'Desoyendo a Joseph, Caesar irrumpe solo en el hotel abandonado de St. Moritz para honrar el nombre de su padre y confrontar a Wamuu.',
    opponentName: 'Wamuu · Guardia del Hotel',
    featuredCardId: 'char-wamuu',
    difficulty: 'NORMAL',
    isBoss: false,
    initialLocationId: 'loc-hotel-gessler',
    opponentDeckIds: buildPart1Deck(
      ['char-wamuu', 'char-kars'],
      [
        ...rep('item-mascara-de-piedra', 3),
        ...rep('item-piedra-roja-de-aja', 2),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [
        ['energy-light', 18],
        ['energy-colorless', 18],
      ],
    ),
    storyDeckName: P2_STORY_SWISS_NAME,
    storyDeckDescription: P2_STORY_SWISS_DESC,
    storyDeckIds: P2_STORY_SWISS_IDS,
    rewardCoins: 260,
  },
  {
    id: 'p2-s15',
    part: 2,
    stageNumber: 15,
    title: 'El Último Hamon de Caesar',
    location: 'Salón en Ruinas · St. Moritz',
    storyText:
      '¡MINIJEFE 3! Caesar acorrala a Wamuu con sus Bubble Lenses antes de caer bajo la Tormenta de Arena Divina, dejando su cinta y su último Hamon a Joseph.',
    opponentName: 'Wamuu · Tormenta Divina',
    featuredCardId: 'char-wamuu',
    difficulty: 'HARD',
    isBoss: true,
    initialLocationId: 'loc-hotel-gessler',
    opponentDeckIds: buildPart1Deck(
      ['char-wamuu', 'char-kars', 'char-esidisi'],
      [
        ...rep('item-mascara-de-piedra', 3),
        ...rep('item-piedra-roja-de-aja', 3),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [
        ['energy-light', 15],
        ['energy-fire', 10],
        ['energy-colorless', 9],
      ],
    ),
    storyDeckName: P2_STORY_SWISS_NAME,
    storyDeckDescription: P2_STORY_SWISS_DESC,
    storyDeckIds: P2_STORY_SWISS_IDS,
    rewardCoins: 320,
    rewardPackId: 'pack-part-2',
    rewardPackCount: 1,
  },

  // ===================== ACTO IV: COLISEO DE ESQUELETOS Y EL VOLCÁN (16–20) =====================
  {
    id: 'p2-s16',
    part: 2,
    stageNumber: 16,
    title: 'Duelo de Carros en el Coliseo',
    location: 'Coliseo de Esqueletos · Suiza',
    storyText:
      'Llevando la cinta de Caesar en su frente, Joseph acepta el duelo de carruajes con caballos vampíricos contra Wamuu por el último antídoto.',
    opponentName: 'Wamuu · Duelo de Carros',
    featuredCardId: 'char-wamuu',
    difficulty: 'NORMAL',
    isBoss: false,
    initialLocationId: 'loc-piedra-del-tacon-esqueleto',
    opponentDeckIds: buildPart1Deck(
      ['char-wamuu', 'char-santana'],
      [
        ...rep('item-mascara-de-piedra', 2),
        'item-piedra-roja-de-aja',
        ...rep('item-suministros-speedwagon', 2),
      ],
      [['energy-colorless', 39]],
    ),
    storyDeckName: P2_STORY_FINALE_NAME,
    storyDeckDescription: P2_STORY_FINALE_DESC,
    storyDeckIds: P2_STORY_FINALE_IDS,
    rewardCoins: 270,
  },
  {
    id: 'p2-s17',
    part: 2,
    stageNumber: 17,
    title: 'El Guerrero del Viento: Modo Final',
    location: 'Arena del Coliseo de Esqueletos',
    storyText:
      'Wamuu se ciega a sí mismo para afinar su Sentido del Viento y desata Atmospheric Rift. Joseph vence con el pañuelo en llamas y Wamuu muere con honor.',
    opponentName: 'Wamuu · Modo Final',
    featuredCardId: 'char-wamuu',
    difficulty: 'NORMAL',
    isBoss: false,
    initialLocationId: 'loc-piedra-del-tacon-esqueleto',
    opponentDeckIds: buildPart1Deck(
      ['char-wamuu', 'char-esidisi', 'char-kars'],
      [
        ...rep('item-mascara-de-piedra', 3),
        ...rep('item-piedra-roja-de-aja', 3),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [
        ['energy-light', 14],
        ['energy-fire', 10],
        ['energy-colorless', 10],
      ],
    ),
    storyDeckName: P2_STORY_FINALE_NAME,
    storyDeckDescription: P2_STORY_FINALE_DESC,
    storyDeckIds: P2_STORY_FINALE_IDS,
    rewardCoins: 285,
  },
  {
    id: 'p2-s18',
    part: 2,
    stageNumber: 18,
    title: 'La Trampa del Templo de Suiza',
    location: 'Templo Piz Bernina · Suiza',
    storyText:
      'Kars rompe su juramento de duelo honorable contra Lisa Lisa, utiliza un doble para herirla a traición y se apodera de la Piedra Roja de Aja.',
    opponentName: 'Kars · Traición de Luz',
    featuredCardId: 'char-kars',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-kars', 'char-straizo-vampiro', 'char-donovan'],
      [
        ...rep('item-piedra-roja-de-aja', 3),
        ...rep('item-mascara-de-piedra', 3),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [
        ['energy-light', 20],
        ['energy-electric', 14],
      ],
    ),
    storyDeckName: P2_STORY_FINALE_NAME,
    storyDeckDescription: P2_STORY_FINALE_DESC,
    storyDeckIds: P2_STORY_FINALE_IDS,
    rewardCoins: 300,
  },
  {
    id: 'p2-s19',
    part: 2,
    stageNumber: 19,
    title: 'El Ejército de Vampiros y la Luz UV',
    location: 'Ruinas de Piz Bernina · Suiza',
    storyText:
      'Stroheim y la Fundación Speedwagon acorralan a Kars con proyectores ultravioleta, pero Kars une la Máscara de Piedra y la Piedra Roja de Aja.',
    opponentName: 'Kars & Legión Vampírica',
    featuredCardId: 'item-piedra-roja-de-aja',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      ['char-kars', 'char-straizo-vampiro', 'char-santana', 'char-wamuu'],
      [
        ...rep('item-piedra-roja-de-aja', 3),
        ...rep('item-mascara-de-piedra', 3),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [
        ['energy-light', 19],
        ['energy-electric', 14],
      ],
    ),
    storyDeckName: P2_STORY_FINALE_NAME,
    storyDeckDescription: P2_STORY_FINALE_DESC,
    storyDeckIds: P2_STORY_FINALE_IDS,
    rewardCoins: 315,
  },
  {
    id: 'p2-s20',
    part: 2,
    stageNumber: 20,
    title: 'El Ser Definitivo en el Volcán',
    location: 'Isla de Vulcano · Italia',
    storyText:
      '¡JEFE FINAL DE LA PARTE 2! Kars evoluciona a la Forma de Vida Definitiva y domina incluso el Hamon del Sol. ¡Lánzalo al espacio y llévate 2 Sobres de Parte 2!',
    opponentName: 'Kars · Forma de Vida Definitiva',
    featuredCardId: 'evo-kars-ultimate',
    initialLocationId: 'loc-isla-volcan',
    difficulty: 'HARD',
    isBoss: true,
    opponentDeckIds: buildPart1Deck(
      ['char-kars', 'char-wamuu', 'char-esidisi', 'char-santana', 'evo-kars-ultimate'],
      [
        ...rep('item-mascara-de-piedra', 3),
        ...rep('item-piedra-roja-de-aja', 3),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [
        ['energy-light', 20],
        ['energy-fire', 12],
      ],
    ),
    storyDeckName: P2_STORY_FINALE_NAME,
    storyDeckDescription: P2_STORY_FINALE_DESC,
    storyDeckIds: P2_STORY_FINALE_IDS,
    rewardCoins: 500,
    rewardPackId: 'pack-part-2',
    rewardPackCount: 2,
  },
];

// ===================== PART 3: STARDUST CRUSADERS STORY DECKS & STAGES =====================
const P3_STORY_TOKYO_NAME = 'Despertar en Tokio (Campaña P3)';
const P3_STORY_TOKYO_DESC =
  'Jotaro, Joseph Viejo, Avdol y Kakyoin en el arranque del viaje de 50 días desde Tokio hasta Hong Kong.';
const P3_STORY_TOKYO_IDS = buildPart1Deck(
  [
    'char-jotaro-kujo',
    'char-joseph-joestar-viejo',
    'char-muhammad-avdol',
    'char-noriaki-kakyoin',
    'stand-star-platinum',
    'stand-hermit-purple',
    'stand-magicians-red',
    'stand-hierophant-green',
  ],
  [
    ...rep('item-atraccion-usuarios-stand', 3),
    ...rep('item-flecha-de-stand', 2),
    ...rep('item-suministros-speedwagon', 3),
  ],
  [
    ['energy-psychic', 10],
    ['energy-fire', 7],
    ['energy-light', 3],
  ],
);

const P3_STORY_TAROT_NAME = 'Travesía del Tarot (Campaña P3)';
const P3_STORY_TAROT_DESC =
  'Jotaro, Joseph Viejo, Avdol, Kakyoin y Polnareff unidos frente a los asesinos del Tarot de Asia y Oriente Medio.';
const P3_STORY_TAROT_IDS = buildPart1Deck(
  [
    'char-jotaro-kujo',
    'char-jean-pierre-polnareff',
    'char-noriaki-kakyoin',
    'char-muhammad-avdol',
    'char-joseph-joestar-viejo',
    'stand-star-platinum',
    'stand-silver-chariot',
    'stand-hierophant-green',
    'stand-magicians-red',
    'stand-hermit-purple',
  ],
  [
    ...rep('item-atraccion-usuarios-stand', 3),
    ...rep('item-flecha-de-stand', 2),
    ...rep('item-suministros-speedwagon', 3),
  ],
  [
    ['energy-psychic', 10],
    ['energy-fire', 7],
    ['energy-light', 3],
  ],
);

const P3_STORY_EGYPT_NAME = 'Los 6 Crusaders en Egipto (Campaña P3)';
const P3_STORY_EGYPT_DESC =
  'Iggy y The Fool se unen a los Crusaders para enfrentarse a los 9 Dioses de la Enéada de Egipto.';
const P3_STORY_EGYPT_IDS = buildPart1Deck(
  [
    'char-iggy',
    'char-jean-pierre-polnareff',
    'char-noriaki-kakyoin',
    'char-muhammad-avdol',
    'char-joseph-joestar-viejo',
    'char-jotaro-kujo',
    'stand-the-fool',
    'stand-hermit-purple',
    'stand-silver-chariot',
    'stand-hierophant-green',
    'stand-magicians-red',
    'stand-star-platinum',
  ],
  [
    ...rep('item-atraccion-usuarios-stand', 3),
    ...rep('item-flecha-de-stand', 2),
    ...rep('item-suministros-speedwagon', 3),
  ],
  [
    ['energy-psychic', 10],
    ['energy-fire', 6],
    ['energy-light', 4],
  ],
);

const P3_STORY_FINALE_NAME = 'Stardust Crusaders · Mansión de DIO (Campaña P3)';
const P3_STORY_FINALE_DESC =
  'El equipo definitivo de los Crusaders con Star Platinum: The World para el asalto final a la Mansión de DIO y El Cairo.';
const P3_STORY_FINALE_IDS = buildPart1Deck(
  [
    'char-iggy',
    'char-jean-pierre-polnareff',
    'char-noriaki-kakyoin',
    'char-muhammad-avdol',
    'char-joseph-joestar-viejo',
    'char-jotaro-kujo',
    'stand-the-fool',
    'stand-hermit-purple',
    'stand-silver-chariot',
    'stand-hierophant-green',
    'stand-magicians-red',
    'stand-star-platinum',
    'evo-star-platinum-the-world',
  ],
  [
    ...rep('item-atraccion-usuarios-stand', 3),
    ...rep('item-flecha-de-stand', 2),
    ...rep('item-suministros-speedwagon', 3),
  ],
  [
    ['energy-psychic', 11],
    ['energy-fire', 5],
    ['energy-light', 4],
  ],
);

const PART_3_STAGES: CampaignStageDef[] = [
  // ===================== ACTO I: TOKIO → HONG KONG (NIVELES 1-5) =====================
  {
    id: 'p3-s1',
    part: 3,
    stageNumber: 1,
    title: 'La Celda de Tokio: Espíritu Maligno',
    location: 'Comisaría de Tokio · 1988',
    storyText:
      'Jotaro se encierra en una celda creyendo estar poseído por un espíritu maligno. Muhammad Avdol invoca a Magician’s Red para demostrarle el poder de un Stand.',
    opponentName: 'Muhammad Avdol · Magician’s Red',
    featuredCardId: 'stand-magicians-red',
    difficulty: 'EASY',
    isBoss: false,
    battleTrackId: 'p3-makuake',
    opponentDeckIds: buildPart1Deck(
      [
        'char-muhammad-avdol',
        'char-joseph-joestar-viejo',
        'char-gray-fly',
        'char-arabia-fats',
        'stand-magicians-red',
        'stand-hermit-purple',
      ],
      [...rep('item-atraccion-usuarios-stand', 2)],
      [
        ['energy-fire', 12],
        ['energy-light', 5],
        ['energy-psychic', 8],
      ],
    ),
    storyDeckName: P3_STORY_TOKYO_NAME,
    storyDeckDescription: P3_STORY_TOKYO_DESC,
    storyDeckIds: P3_STORY_TOKYO_IDS,
    rewardCoins: 150,
  },
  {
    id: 'p3-s2',
    part: 3,
    stageNumber: 2,
    title: 'La Espora de Carne: Hierophant Green',
    location: 'Instituto de Tokio · Japón',
    storyText:
      'Noriaki Kakyoin, controlado por la espora de carne de DIO, tiende una emboscada a Jotaro con el Emerald Splash de Hierophant Green.',
    opponentName: 'Noriaki Kakyoin · Hierophant Green',
    featuredCardId: 'stand-hierophant-green',
    difficulty: 'EASY',
    isBoss: false,
    battleTrackId: 'p3-koketsu-naru-kyoko',
    opponentDeckIds: buildPart1Deck(
      [
        'char-noriaki-kakyoin',
        'char-gray-fly',
        'char-mannish-boy',
        'char-kenny-g',
        'stand-hierophant-green',
        'stand-emperor',
      ],
      [...rep('item-atraccion-usuarios-stand', 2)],
      [['energy-psychic', 10]],
    ),
    storyDeckName: P3_STORY_TOKYO_NAME,
    storyDeckDescription: P3_STORY_TOKYO_DESC,
    storyDeckIds: P3_STORY_TOKYO_IDS,
    rewardCoins: 160,
  },
  {
    id: 'p3-s3',
    part: 3,
    stageNumber: 3,
    title: 'Masacre a 10.000 Metros',
    location: 'Vuelo Tokio → El Cairo',
    storyText:
      'El primer asesino enviado por DIO se infiltra en el avión: Gray Fly desata a Tower of Gray a toda velocidad sobre los pasajeros.',
    opponentName: 'Gray Fly · Tower of Gray',
    featuredCardId: 'stand-tower-of-gray',
    difficulty: 'EASY',
    isBoss: false,
    battleTrackId: 'p3-kinpaku',
    opponentDeckIds: buildPart1Deck(
      [
        'char-gray-fly',
        'char-capitan-tenille',
        'char-forever',
        'char-devo-el-maldito',
        'stand-tower-of-gray',
        'stand-ebony-devil',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-suministros-speedwagon', 1),
      ],
      [
        ['energy-fire', 5],
        ['energy-water', 5],
        ['energy-nature', 5],
        ['energy-psychic', 5],
        ['energy-light', 5],
      ],
    ),
    storyDeckName: P3_STORY_TOKYO_NAME,
    storyDeckDescription: P3_STORY_TOKYO_DESC,
    storyDeckIds: P3_STORY_TOKYO_IDS,
    rewardCoins: 170,
  },
  {
    id: 'p3-s4',
    part: 3,
    stageNumber: 4,
    title: 'El Caballero de Plata',
    location: 'Parque Tiger Balm · Hong Kong',
    storyText:
      'En Hong Kong aparece Jean Pierre Polnareff buscando al asesino de su hermana. Muhammad Avdol acepta su duelo de honor frente a Silver Chariot.',
    opponentName: 'Jean Pierre Polnareff · Silver Chariot',
    featuredCardId: 'stand-silver-chariot',
    difficulty: 'EASY',
    isBoss: false,
    battleTrackId: 'p3-honoo-no-jujutsushi',
    opponentDeckIds: buildPart1Deck(
      [
        'char-jean-pierre-polnareff',
        'char-gray-fly',
        'char-devo-el-maldito',
        'char-forever',
        'stand-silver-chariot',
        'stand-ebony-devil',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-suministros-speedwagon', 1),
      ],
      [['energy-psychic', 12]],
    ),
    storyDeckName: P3_STORY_TOKYO_NAME,
    storyDeckDescription: P3_STORY_TOKYO_DESC,
    storyDeckIds: P3_STORY_TOKYO_IDS,
    rewardCoins: 180,
  },
  {
    id: 'p3-s5',
    part: 3,
    stageNumber: 5,
    title: 'Emboscada en Alta Mar: Dark Blue Moon',
    location: 'Mar de China Meridional',
    storyText:
      '¡MINIBOSS DEL MAR! El falso Capitán Tenille arrastra a Jotaro bajo las olas con la Apnea Inhumana y los percebes de Dark Blue Moon. ¡Gana 1 Sobre de Parte 3!',
    opponentName: 'Capitán Tenille · Dark Blue Moon (Jefe)',
    featuredCardId: 'stand-dark-blue-moon',
    difficulty: 'HARD',
    isBoss: true,
    battleTrackId: 'p3-kyuhaku',
    opponentDeckIds: buildPart1Deck(
      [
        'char-capitan-tenille',
        'char-forever',
        'char-gray-fly',
        'char-devo-el-maldito',
        'char-rubber-soul',
        'stand-dark-blue-moon',
        'stand-strength',
        'stand-ebony-devil',
        'stand-yellow-temperance',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 1),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-water', 14],
        ['energy-psychic', 8],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 240,
    rewardPackId: 'pack-part-3',
    rewardPackCount: 1,
  },

  // ===================== ACTO II: SINGAPUR E INDIA (NIVELES 6-10) =====================
  {
    id: 'p3-s6',
    part: 3,
    stageNumber: 6,
    title: 'El Carguero Fantasma',
    location: 'Carguero Abandonado · Océano Índico',
    storyText:
      'Los Crusaders son rescatados por un carguero gigantesco que resulta ser Strength, el Stand del orangután Forever.',
    opponentName: 'Forever · Strength',
    featuredCardId: 'stand-strength',
    difficulty: 'EASY',
    isBoss: false,
    battleTrackId: 'p3-kinpaku',
    opponentDeckIds: buildPart1Deck(
      [
        'char-forever',
        'char-capitan-tenille',
        'char-devo-el-maldito',
        'char-rubber-soul',
        'stand-strength',
        'stand-dark-blue-moon',
        'stand-ebony-devil',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [['energy-water', 14]],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 190,
  },
  {
    id: 'p3-s7',
    part: 3,
    stageNumber: 7,
    title: 'La Venganza del Muñeco Maldito',
    location: 'Hotel de Singapur',
    storyText:
      'El rencor de Devo el Maldito posee un muñeco de madera con Ebony Devil para cazar a Polnareff en su habitación de hotel.',
    opponentName: 'Devo el Maldito · Ebony Devil',
    featuredCardId: 'stand-ebony-devil',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-kinpaku',
    opponentDeckIds: buildPart1Deck(
      [
        'char-devo-el-maldito',
        'char-rubber-soul',
        'char-forever',
        'char-gray-fly',
        'stand-ebony-devil',
        'stand-yellow-temperance',
        'stand-strength',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 1),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 10],
        ['energy-water', 6],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 200,
  },
  {
    id: 'p3-s8',
    part: 3,
    stageNumber: 8,
    title: 'El Falso Kakyoin',
    location: 'Teleférico de Singapur',
    storyText:
      '«¡Rero rero rero!» Rubber Soul se hace pasar por Kakyoin y cubre su cuerpo con la masa devoradora e indestructible de Yellow Temperance.',
    opponentName: 'Rubber Soul · Yellow Temperance',
    featuredCardId: 'stand-yellow-temperance',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-gekitotsu',
    opponentDeckIds: buildPart1Deck(
      [
        'char-rubber-soul',
        'char-devo-el-maldito',
        'char-capitan-tenille',
        'char-forever',
        'stand-yellow-temperance',
        'stand-ebony-devil',
        'stand-dark-blue-moon',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 1),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 12],
        ['energy-water', 8],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 210,
  },
  {
    id: 'p3-s9',
    part: 3,
    stageNumber: 9,
    title: 'El Pistolero de Calcuta',
    location: 'Calles de Calcuta · India',
    storyText:
      'Hol Horse apunta con las balas teledirigidas de Emperor en alianza con el hombre de las dos manos derechas. ¡Sobrevive a su emboscada!',
    opponentName: 'Hol Horse · Emperor',
    featuredCardId: 'char-hol-horse',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-gekitotsu',
    opponentDeckIds: buildPart1Deck(
      [
        'char-hol-horse',
        'char-j-geil',
        'char-rubber-soul',
        'char-devo-el-maldito',
        'stand-emperor',
        'stand-hanged-man',
        'stand-yellow-temperance',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 1),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-light', 10],
        ['energy-psychic', 8],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 220,
  },
  {
    id: 'p3-s10',
    part: 3,
    stageNumber: 10,
    title: 'Venganza en el Espejo: Hanged Man',
    location: 'Barrio de Calcuta · India',
    storyText:
      '¡MINIBOSS DE LA INDIA! J. Geil salta a la velocidad de la luz entre reflejos con Hanged Man junto a Hol Horse. ¡Polnareff y Kakyoin acorralan su trayectoria para ganar 1 Sobre de Parte 3!',
    opponentName: 'J. Geil & Hol Horse · Hanged Man (Jefe)',
    featuredCardId: 'stand-hanged-man',
    difficulty: 'HARD',
    isBoss: true,
    battleTrackId: 'p3-gekitotsu',
    opponentDeckIds: buildPart1Deck(
      [
        'char-j-geil',
        'char-hol-horse',
        'char-enyaba-geil',
        'char-rubber-soul',
        'char-devo-el-maldito',
        'stand-hanged-man',
        'stand-emperor',
        'stand-justice',
        'stand-yellow-temperance',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-light', 11],
        ['energy-psychic', 11],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 280,
    rewardPackId: 'pack-part-3',
    rewardPackCount: 1,
  },

  // ===================== ACTO III: PAKISTÁN Y EL DESIERTO (NIVELES 11-15) =====================
  {
    id: 'p3-s11',
    part: 3,
    stageNumber: 11,
    title: 'El Parásito en la Carne',
    location: 'Bazar de Benarés · India',
    storyText:
      'Un tumor parlante brota del brazo de Joseph Joestar: es Empress, el Stand parasitario de Nena que crece con cada segundo.',
    opponentName: 'Nena · Empress',
    featuredCardId: 'stand-empress',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-kyuhaku',
    opponentDeckIds: buildPart1Deck(
      [
        'char-nena',
        'char-hol-horse',
        'char-zeta-zeta',
        'char-steely-dan',
        'stand-empress',
        'stand-emperor',
        'stand-wheel-of-fortune',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 1),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 10],
        ['energy-nature', 8],
        ['energy-fire', 6],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 230,
  },
  {
    id: 'p3-s12',
    part: 3,
    stageNumber: 12,
    title: 'Duelo en la Carretera del Desierto',
    location: 'Paso Montañoso · Pakistán',
    storyText:
      'Un automóvil infernal embiste a los Crusaders en pleno precipicio: Zeta Zeta acelera a fondo con las Balas de Gasolina de Wheel of Fortune.',
    opponentName: 'Zeta Zeta · Wheel of Fortune',
    featuredCardId: 'stand-wheel-of-fortune',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-gekitotsu',
    opponentDeckIds: buildPart1Deck(
      [
        'char-zeta-zeta',
        'char-nena',
        'char-arabia-fats',
        'char-hol-horse',
        'stand-wheel-of-fortune',
        'stand-the-sun',
        'stand-emperor',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 1),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-fire', 14],
        ['energy-psychic', 6],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 240,
  },
  {
    id: 'p3-s13',
    part: 3,
    stageNumber: 13,
    title: 'El Pueblo de la Niebla Mortal',
    location: 'Pueblo Fantasma · Frontera de Pakistán',
    storyText:
      'Enyaba Geil, madre de J. Geil, envuelve todo un pueblo de cadáveres en la niebla de Justice para vengar a su hijo.',
    opponentName: 'Enyaba Geil · Justice',
    featuredCardId: 'stand-justice',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-kinpaku',
    opponentDeckIds: buildPart1Deck(
      [
        'char-enyaba-geil',
        'char-j-geil',
        'char-hol-horse',
        'char-steely-dan',
        'stand-justice',
        'stand-emperor',
        'stand-lovers',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 12],
        ['energy-nature', 8],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 250,
  },
  {
    id: 'p3-s14',
    part: 3,
    stageNumber: 14,
    title: 'El Asesino Más Despreciable',
    location: 'Mercado de Karachi · Pakistán',
    storyText:
      'Steely Dan infiltra a Lovers en el cerebro de Joseph y humilla a Jotaro. Cuando Kakyoin y Polnareff lo expulsan, llega la hora de pagar la factura.',
    opponentName: 'Steely Dan · Lovers',
    featuredCardId: 'stand-lovers',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-stardust-crusaders',
    opponentDeckIds: buildPart1Deck(
      [
        'char-steely-dan',
        'char-enyaba-geil',
        'char-nena',
        'char-arabia-fats',
        'stand-lovers',
        'stand-empress',
        'stand-the-sun',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-nature', 10],
        ['energy-psychic', 8],
        ['energy-fire', 6],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 260,
  },
  {
    id: 'p3-s15',
    part: 3,
    stageNumber: 15,
    title: '¡Lali-ho! Pesadilla en el Desierto',
    location: 'Desierto de Arabia · Mundo de los Sueños',
    storyText:
      '¡MINIBOSS DEL DESIERTO! Tras resistir el sol abrasador de Arabia Fats, Mannish Boy atrapa a los Crusaders dormidos con Death 13. ¡Solo Kakyoin recuerda la pesadilla! Gana 1 Sobre de Parte 3.',
    opponentName: 'Mannish Boy & Arabia Fats · Death 13 (Jefe)',
    featuredCardId: 'stand-death-13',
    difficulty: 'HARD',
    isBoss: true,
    battleTrackId: 'p3-koketsu-naru-kyoko',
    opponentDeckIds: buildPart1Deck(
      [
        'char-mannish-boy',
        'char-arabia-fats',
        'char-steely-dan',
        'char-enyaba-geil',
        'char-cameo',
        'stand-death-13',
        'stand-the-sun',
        'stand-justice',
        'stand-judgement',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 14],
        ['energy-fire', 8],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 320,
    rewardPackId: 'pack-part-3',
    rewardPackCount: 1,
  },

  // ===================== ACTO IV: MAR ROJO Y ALTO EGIPTO (NIVELES 16-20) =====================
  {
    id: 'p3-s16',
    part: 3,
    stageNumber: 16,
    title: 'Hail 2 U: Los Tres Deseos de Arcilla',
    location: 'Isla del Mar Rojo',
    storyText:
      'Cameo engaña a Polnareff con las ilusiones de Judgement, pero un viejo amigo regresa entre llamas: «¡YES! ¡I AM!» Muhammad Avdol vuelve a la batalla.',
    opponentName: 'Cameo · Judgement',
    featuredCardId: 'stand-judgement',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-honoo-no-jujutsushi',
    opponentDeckIds: buildPart1Deck(
      [
        'char-cameo',
        'char-midler',
        'char-mannish-boy',
        'char-arabia-fats',
        'stand-judgement',
        'stand-high-priestess',
        'stand-the-sun',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 12],
        ['energy-fire', 8],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 270,
  },
  {
    id: 'p3-s17',
    part: 3,
    stageNumber: 17,
    title: 'La Sacerdotisa de las Profundidades',
    location: 'Submarino · Fondo del Mar Rojo',
    storyText:
      'Último Stand del Tarot: Midler transforma todo el metal y el lecho marino en las fauces colosales de High Priestess.',
    opponentName: 'Midler · High Priestess',
    featuredCardId: 'stand-high-priestess',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-kyuhaku',
    opponentDeckIds: buildPart1Deck(
      [
        'char-midler',
        'char-cameo',
        'char-capitan-tenille',
        'char-forever',
        'stand-high-priestess',
        'stand-judgement',
        'stand-dark-blue-moon',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 10],
        ['energy-water', 10],
      ],
    ),
    storyDeckName: P3_STORY_TAROT_NAME,
    storyDeckDescription: P3_STORY_TAROT_DESC,
    storyDeckIds: P3_STORY_TAROT_IDS,
    rewardCoins: 280,
  },
  {
    id: 'p3-s18',
    part: 3,
    stageNumber: 18,
    title: 'El Agua Ciega del Desierto',
    location: 'Desierto de Asuán · Egipto',
    storyText:
      '¡Llega Iggy con The Fool! El primer Dios de Egipto, N’Doul, escucha cada pisada a kilómetros de distancia y ataca desde la arena con Geb.',
    opponentName: 'N’Doul · Geb',
    featuredCardId: 'stand-geb',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-gekitotsu',
    opponentDeckIds: buildPart1Deck(
      [
        'char-n-doul',
        'char-oingo',
        'char-boingo',
        'char-mariah',
        'stand-geb',
        'stand-tohth',
        'stand-bastet',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-water', 12],
        ['energy-psychic', 10],
      ],
    ),
    storyDeckName: P3_STORY_EGYPT_NAME,
    storyDeckDescription: P3_STORY_EGYPT_DESC,
    storyDeckIds: P3_STORY_EGYPT_IDS,
    rewardCoins: 290,
  },
  {
    id: 'p3-s19',
    part: 3,
    stageNumber: 19,
    title: 'La Profecía de Oingo y Boingo',
    location: 'Asuán · Egipto',
    storyText:
      '¡OINGO, BOINGO BROTHERS! Khnum cambia de rostro mientras el cómic de Tohth predice un destino infalible… aunque nunca salga como esperan.',
    opponentName: 'Oingo & Boingo · Khnum & Tohth',
    featuredCardId: 'char-oingo',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-makuake',
    opponentDeckIds: buildPart1Deck(
      [
        'char-oingo',
        'char-boingo',
        'char-n-doul',
        'char-hol-horse',
        'stand-khnum',
        'stand-tohth',
        'stand-emperor',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 12],
        ['energy-nature', 10],
      ],
    ),
    storyDeckName: P3_STORY_EGYPT_NAME,
    storyDeckDescription: P3_STORY_EGYPT_DESC,
    storyDeckIds: P3_STORY_EGYPT_IDS,
    rewardCoins: 300,
  },
  {
    id: 'p3-s20',
    part: 3,
    stageNumber: 20,
    title: 'La Espada Maldita: Anubis',
    location: 'Kom Ombo · Egipto',
    storyText:
      '¡MINIBOSS DEL ALTO EGIPTO! La espada consciente Anubis posee a Chaka y al barbero Khan, aprendiendo cada técnica de Silver Chariot y Star Platinum. ¡Véncela para ganar 1 Sobre de Parte 3!',
    opponentName: 'Chaka & Khan · Anubis (Jefe)',
    featuredCardId: 'stand-anubis',
    difficulty: 'HARD',
    isBoss: true,
    battleTrackId: 'p3-fight-to-antagonize',
    opponentDeckIds: buildPart1Deck(
      [
        'char-chaka',
        'char-khan',
        'char-n-doul',
        'char-oingo',
        'char-boingo',
        'stand-anubis',
        'stand-geb',
        'stand-tohth',
        'stand-khnum',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 12],
        ['energy-water', 6],
        ['energy-nature', 5],
      ],
    ),
    storyDeckName: P3_STORY_EGYPT_NAME,
    storyDeckDescription: P3_STORY_EGYPT_DESC,
    storyDeckIds: P3_STORY_EGYPT_IDS,
    rewardCoins: 360,
    rewardPackId: 'pack-part-3',
    rewardPackCount: 1,
  },

  // ===================== ACTO V: LUXOR Y EL CAIRO (NIVELES 21-25) =====================
  {
    id: 'p3-s21',
    part: 3,
    stageNumber: 21,
    title: 'Atracción Magnética Mortal',
    location: 'Estación de Luxor · Egipto',
    storyText:
      'Un simple enchufe en una roca convierte a Joseph y Avdol en imanes vivientes. Mariah desata toda la fuerza magnética de Bastet.',
    opponentName: 'Mariah · Bastet',
    featuredCardId: 'stand-bastet',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-honoo-no-jujutsushi',
    opponentDeckIds: buildPart1Deck(
      [
        'char-mariah',
        'char-alessi',
        'char-chaka',
        'char-khan',
        'stand-bastet',
        'stand-sethan',
        'stand-anubis',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 13],
        ['energy-nature', 8],
      ],
    ),
    storyDeckName: P3_STORY_EGYPT_NAME,
    storyDeckDescription: P3_STORY_EGYPT_DESC,
    storyDeckIds: P3_STORY_EGYPT_IDS,
    rewardCoins: 310,
  },
  {
    id: 'p3-s22',
    part: 3,
    stageNumber: 22,
    title: 'La Sombra que Rejuvenece',
    location: 'Calles de Luxor · Egipto',
    storyText:
      'Alessi solo se atreve con los débiles: su sombra Sethan rejuvenece a Polnareff y Jotaro en cuestión de segundos. ¡Cuidado con su hacha!',
    opponentName: 'Alessi · Sethan',
    featuredCardId: 'stand-sethan',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-kinpaku',
    opponentDeckIds: buildPart1Deck(
      [
        'char-alessi',
        'char-mariah',
        'char-chaka',
        'char-khan',
        'stand-sethan',
        'stand-bastet',
        'stand-anubis',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 12],
        ['energy-nature', 9],
      ],
    ),
    storyDeckName: P3_STORY_EGYPT_NAME,
    storyDeckDescription: P3_STORY_EGYPT_DESC,
    storyDeckIds: P3_STORY_EGYPT_IDS,
    rewardCoins: 320,
  },
  {
    id: 'p3-s23',
    part: 3,
    stageNumber: 23,
    title: 'Apuesta Todo: El Jugador de El Cairo',
    location: 'Café de El Cairo · Egipto',
    storyText:
      '«¡Subo la apuesta con el alma de mi madre!» Daniel J. D’Arby manipula las probabilidades y colecciona almas en fichas con Osiris.',
    opponentName: 'Daniel J. D’Arby · Osiris',
    featuredCardId: 'char-daniel-j-darby',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-gambler',
    opponentDeckIds: buildPart1Deck(
      [
        'char-daniel-j-darby',
        'char-mariah',
        'char-alessi',
        'char-boingo',
        'stand-osiris',
        'stand-sethan',
        'stand-bastet',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 12],
        ['energy-nature', 10],
      ],
    ),
    storyDeckName: P3_STORY_EGYPT_NAME,
    storyDeckDescription: P3_STORY_EGYPT_DESC,
    storyDeckIds: P3_STORY_EGYPT_IDS,
    rewardCoins: 330,
  },
  {
    id: 'p3-s24',
    part: 3,
    stageNumber: 24,
    title: 'El Dúo Improbable: Hol Horse y Boingo',
    location: 'Calles de El Cairo · Egipto',
    storyText:
      'Hol Horse forma equipo con Boingo para seguir al pie de la letra las predicciones imposibles de Tohth… con resultados explosivos.',
    opponentName: 'Hol Horse & Boingo · Emperor & Tohth',
    featuredCardId: 'stand-tohth',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-gekitotsu',
    opponentDeckIds: buildPart1Deck(
      [
        'char-hol-horse',
        'char-boingo',
        'char-oingo',
        'char-daniel-j-darby',
        'stand-emperor',
        'stand-tohth',
        'stand-osiris',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 12],
        ['energy-nature', 9],
      ],
    ),
    storyDeckName: P3_STORY_EGYPT_NAME,
    storyDeckDescription: P3_STORY_EGYPT_DESC,
    storyDeckIds: P3_STORY_EGYPT_IDS,
    rewardCoins: 340,
  },
  {
    id: 'p3-s25',
    part: 3,
    stageNumber: 25,
    title: 'El Guardián Alado de la Mansión',
    location: 'Muros de la Mansión de DIO · El Cairo',
    storyText:
      '¡MINIBOSS DE LAS PUERTAS DE DIO! El halcón Pet Shop congela el cielo de El Cairo con Horus. ¡Iggy lucha con orgullo para abrir paso y ganar 1 Sobre de Parte 3!',
    opponentName: 'Pet Shop · Horus (Jefe)',
    featuredCardId: 'stand-horus',
    difficulty: 'HARD',
    isBoss: true,
    battleTrackId: 'p3-kyuhaku',
    opponentDeckIds: buildPart1Deck(
      [
        'char-pet-shop',
        'char-n-doul',
        'char-daniel-j-darby',
        'char-mariah',
        'char-hol-horse',
        'stand-horus',
        'stand-geb',
        'stand-osiris',
        'stand-bastet',
        'stand-emperor',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-water', 11],
        ['energy-psychic', 8],
        ['energy-nature', 5],
      ],
    ),
    storyDeckName: P3_STORY_EGYPT_NAME,
    storyDeckDescription: P3_STORY_EGYPT_DESC,
    storyDeckIds: P3_STORY_EGYPT_IDS,
    rewardCoins: 400,
    rewardPackId: 'pack-part-3',
    rewardPackCount: 1,
  },

  // ===================== ACTO VI: LA MANSIÓN DE DIO Y EL CAIRO FINAL (NIVELES 26-30) =====================
  {
    id: 'p3-s26',
    part: 3,
    stageNumber: 26,
    title: '¡YES! ¡YES! ¡YES! El Mayordomo Gamer',
    location: 'Sótano de la Mansión de DIO',
    storyText:
      'Telence T. D’Arby reta a Kakyoin y Jotaro con la Lectura Binaria de Alma de Atum. ¿Podrás ganarle en su propio terreno?',
    opponentName: 'Telence T. D’Arby · Atum',
    featuredCardId: 'stand-atum',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-kakero-the-bluff',
    opponentDeckIds: buildPart1Deck(
      [
        'char-telence-t-darby',
        'char-daniel-j-darby',
        'char-kenny-g',
        'char-nukesaku',
        'stand-atum',
        'stand-osiris',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 12],
        ['energy-nature', 11],
      ],
    ),
    storyDeckName: P3_STORY_FINALE_NAME,
    storyDeckDescription: P3_STORY_FINALE_DESC,
    storyDeckIds: P3_STORY_FINALE_IDS,
    rewardCoins: 360,
  },
  {
    id: 'p3-s27',
    part: 3,
    stageNumber: 27,
    title: 'El Laberinto Ilusorio de la Mansión',
    location: 'Pasillos de la Mansión de DIO',
    storyText:
      'Las ilusiones de Kenny G distorsionan los pasillos mientras el vampiro Nukesaku intenta tender una trampa desesperada a los Crusaders.',
    opponentName: 'Kenny G & Nukesaku',
    featuredCardId: 'char-kenny-g',
    difficulty: 'NORMAL',
    isBoss: false,
    battleTrackId: 'p3-kinpaku',
    opponentDeckIds: buildPart1Deck(
      [
        'char-kenny-g',
        'char-nukesaku',
        'char-telence-t-darby',
        'char-vanilla-ice',
        'stand-atum',
        'stand-cream',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 12],
        ['energy-nature', 10],
      ],
    ),
    storyDeckName: P3_STORY_FINALE_NAME,
    storyDeckDescription: P3_STORY_FINALE_DESC,
    storyDeckIds: P3_STORY_FINALE_IDS,
    rewardCoins: 380,
  },
  {
    id: 'p3-s28',
    part: 3,
    stageNumber: 28,
    title: 'El Vacío Devorador: Cream',
    location: 'Salón Principal de la Mansión de DIO',
    storyText:
      'El fiel devoto Vanilla Ice borra todo rastro de materia con la Esfera del Vacío de Cream. ¡Polnareff lucha con todo por Avdol e Iggy!',
    opponentName: 'Vanilla Ice · Cream',
    featuredCardId: 'stand-cream',
    difficulty: 'HARD',
    isBoss: false,
    battleTrackId: 'p3-fight-to-antagonize',
    opponentDeckIds: buildPart1Deck(
      [
        'char-vanilla-ice',
        'char-telence-t-darby',
        'char-kenny-g',
        'char-nukesaku',
        'char-pet-shop',
        'stand-cream',
        'stand-atum',
        'stand-horus',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [
        ['energy-psychic', 14],
        ['energy-water', 6],
        ['energy-nature', 5],
      ],
    ),
    storyDeckName: P3_STORY_FINALE_NAME,
    storyDeckDescription: P3_STORY_FINALE_DESC,
    storyDeckIds: P3_STORY_FINALE_IDS,
    rewardCoins: 420,
  },
  {
    id: 'p3-s29',
    part: 3,
    stageNumber: 29,
    title: 'El Secreto de The World',
    location: 'Calles de El Cairo · Noche',
    storyText:
      '¡La Barrera de 20 Metros de Kakyoin desvela el secreto del tiempo detenido! Sobrevive al primer asalto de DIO antes del enfrentamiento definitivo.',
    opponentName: 'DIO · Vanguardia Nocturna',
    featuredCardId: 'stand-the-world',
    difficulty: 'HARD',
    isBoss: false,
    battleTrackId: 'p3-koketsu-naru-kyoko',
    opponentDeckIds: buildPart1Deck(
      [
        'char-dio',
        'char-vanilla-ice',
        'char-enyaba-geil',
        'char-pet-shop',
        'char-nukesaku',
        'stand-the-world',
        'stand-cream',
        'stand-justice',
        'stand-horus',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [
        ['energy-psychic', 14],
        ['energy-water', 6],
        ['energy-nature', 4],
      ],
    ),
    storyDeckName: P3_STORY_FINALE_NAME,
    storyDeckDescription: P3_STORY_FINALE_DESC,
    storyDeckIds: P3_STORY_FINALE_IDS,
    rewardCoins: 450,
  },
  {
    id: 'p3-s30',
    part: 3,
    stageNumber: 30,
    title: '¡RODA ROLLA DA! El Mundo de DIO',
    location: 'Puente de El Cairo · Medianoche',
    storyText:
      '¡JEFE FINAL DE LA PARTE 3! DIO detiene el tiempo con The World respaldado por la élite de su Mansión. ¡Despierta Star Platinum: The World y véncelo para ganar 2 Sobres de Parte 3!',
    opponentName: 'DIO · The World (Jefe Final)',
    featuredCardId: 'char-dio',
    difficulty: 'HARD',
    isBoss: true,
    battleTrackId: 'p3-kessen-no-toki',
    opponentDeckIds: buildPart1Deck(
      [
        'char-dio',
        'char-vanilla-ice',
        'char-enyaba-geil',
        'char-pet-shop',
        'char-telence-t-darby',
        'char-daniel-j-darby',
        'stand-the-world',
        'stand-cream',
        'stand-justice',
        'stand-horus',
        'stand-atum',
        'stand-osiris',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-suministros-speedwagon', 3),
      ],
      [
        ['energy-psychic', 12],
        ['energy-water', 5],
        ['energy-nature', 5],
      ],
    ),
    storyDeckName: P3_STORY_FINALE_NAME,
    storyDeckDescription: P3_STORY_FINALE_DESC,
    storyDeckIds: P3_STORY_FINALE_IDS,
    rewardCoins: 600,
    rewardPackId: 'pack-part-3',
    rewardPackCount: 2,
  },
];

// ===================== PART 4: DIAMOND IS UNBREAKABLE STORY DECKS & STAGES =====================
const P4_STORY_EARLY_NAME = 'Amigos de Morioh (Campaña P4)';
const P4_STORY_EARLY_DESC =
  'Josuke, Okuyasu, Koichi y Shigechi con Crazy Diamond, The Hand, Echoes Act 1, Harvest y Comida de Tonio.';
const P4_STORY_EARLY_IDS = buildPart1Deck(
  [
    'char-shigekiyo-yangu',
    'char-okuyasu-nijimura',
    'char-koichi-hirose',
    'char-josuke-higashikata',
    'stand-harvest',
    'stand-the-hand',
    'stand-echoes-act-1',
    'stand-crazy-diamond',
  ],
  [
    ...rep('item-atraccion-usuarios-stand', 3),
    ...rep('item-flecha-de-stand', 2),
    ...rep('item-comida-de-tonio', 3),
    ...rep('item-suministros-speedwagon', 2),
  ],
  [
    ['energy-psychic', 15],
    ['energy-nature', 7],
  ],
);

const P4_STORY_MID_NAME = 'Defensores de Morioh (Campaña P4)';
const P4_STORY_MID_DESC =
  'Los aliados de Morioh al completo: Josuke, Okuyasu, Koichi, Rohan, Yukako y Shigechi investigando la ciudad.';
const P4_STORY_MID_IDS = buildPart1Deck(
  [
    'char-shigekiyo-yangu',
    'char-okuyasu-nijimura',
    'char-koichi-hirose',
    'char-rohan-kishibe',
    'char-yukako-yamagishi',
    'char-josuke-higashikata',
    'stand-harvest',
    'stand-the-hand',
    'stand-echoes-act-1',
    'stand-heavens-door',
    'stand-love-deluxe',
    'stand-crazy-diamond',
  ],
  [
    ...rep('item-atraccion-usuarios-stand', 3),
    ...rep('item-flecha-de-stand', 2),
    ...rep('item-comida-de-tonio', 2),
    ...rep('item-suministros-speedwagon', 2),
  ],
  [
    ['energy-psychic', 13],
    ['energy-nature', 6],
  ],
);

const P4_STORY_FINALE_NAME = 'Corazón Dorado de Morioh (Campaña P4)';
const P4_STORY_FINALE_DESC =
  'Equipo definitivo de Morioh-cho equipado con curación de Tonio, buscadores de Stand y toda la fuerza de Crazy Diamond.';
const P4_STORY_FINALE_IDS = buildPart1Deck(
  [
    'char-shigekiyo-yangu',
    'char-okuyasu-nijimura',
    'char-koichi-hirose',
    'char-rohan-kishibe',
    'char-yukako-yamagishi',
    'char-josuke-higashikata',
    'stand-harvest',
    'stand-stray-cat',
    'stand-the-hand',
    'stand-echoes-act-1',
    'stand-heavens-door',
    'stand-love-deluxe',
    'stand-crazy-diamond',
  ],
  [
    ...rep('item-atraccion-usuarios-stand', 3),
    ...rep('item-flecha-de-stand', 2),
    ...rep('item-comida-de-tonio', 3),
    ...rep('item-suministros-speedwagon', 2),
  ],
  [
    ['energy-psychic', 12],
    ['energy-nature', 5],
  ],
);

const PART_4_STAGES: CampaignStageDef[] = [
  {
    id: 'p4-s1',
    part: 4,
    stageNumber: 1,
    title: 'La Casa de los Nijimura',
    location: 'Barrio de los Nijimura · Morioh 1999',
    storyText:
      'Okuyasu defiende la entrada de la casa familiar borrando el espacio mismo con el poder de The Hand.',
    opponentName: 'Okuyasu Nijimura · The Hand',
    featuredCardId: 'char-okuyasu-nijimura',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      [
        'char-shigekiyo-yangu',
        'char-okuyasu-nijimura',
        'stand-harvest',
        'stand-the-hand',
        'stand-stray-cat',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-comida-de-tonio', 2),
      ],
      [
        ['energy-psychic', 20],
        ['energy-colorless', 9],
      ],
    ),
    storyDeckName: P4_STORY_EARLY_NAME,
    storyDeckDescription: P4_STORY_EARLY_DESC,
    storyDeckIds: P4_STORY_EARLY_IDS,
    rewardCoins: 170,
  },
  {
    id: 'p4-s2',
    part: 4,
    stageNumber: 2,
    title: 'El Despertar de Echoes',
    location: 'Instituto Budogaoka · Morioh',
    storyText:
      'Atravesado por la Flecha, Koichi despierta a Echoes Act 1 e inunda el combate de onomatopeyas.',
    opponentName: 'Koichi Hirose · Echoes',
    featuredCardId: 'char-koichi-hirose',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      [
        'char-shigekiyo-yangu',
        'char-koichi-hirose',
        'char-okuyasu-nijimura',
        'stand-harvest',
        'stand-echoes-act-1',
        'stand-the-hand',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-comida-de-tonio', 2),
      ],
      [
        ['energy-psychic', 18],
        ['energy-colorless', 10],
      ],
    ),
    storyDeckName: P4_STORY_EARLY_NAME,
    storyDeckDescription: P4_STORY_EARLY_DESC,
    storyDeckIds: P4_STORY_EARLY_IDS,
    rewardCoins: 190,
  },
  {
    id: 'p4-s3',
    part: 4,
    stageNumber: 3,
    title: 'Obsesión en el Cabo Boing-Boing',
    location: 'Villa Costera · Morioh',
    storyText:
      'Yukako Yamagishi no dejará escapar a Koichi y atrapa a sus rivales con los cabellos de Love Deluxe.',
    opponentName: 'Yukako Yamagishi · Love Deluxe',
    featuredCardId: 'char-yukako-yamagishi',
    difficulty: 'EASY',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      [
        'char-shigekiyo-yangu',
        'char-yukako-yamagishi',
        'char-koichi-hirose',
        'stand-harvest',
        'stand-love-deluxe',
        'stand-echoes-act-1',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 2),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-comida-de-tonio', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 16],
        ['energy-colorless', 10],
      ],
    ),
    storyDeckName: P4_STORY_EARLY_NAME,
    storyDeckDescription: P4_STORY_EARLY_DESC,
    storyDeckIds: P4_STORY_EARLY_IDS,
    rewardCoins: 210,
  },
  {
    id: 'p4-s4',
    part: 4,
    stageNumber: 4,
    title: 'El Estudio del Mangaka',
    location: 'Casa de Rohan Kishibe',
    storyText:
      'Rohan lee tu mano al instante al entrar al campo y convierte a sus rivales en páginas con Heaven’s Door.',
    opponentName: 'Rohan Kishibe · Heaven’s Door',
    featuredCardId: 'char-rohan-kishibe',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      [
        'char-shigekiyo-yangu',
        'char-rohan-kishibe',
        'char-koichi-hirose',
        'stand-harvest',
        'stand-heavens-door',
        'stand-echoes-act-1',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-comida-de-tonio', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 20],
        ['energy-colorless', 5],
      ],
    ),
    storyDeckName: P4_STORY_MID_NAME,
    storyDeckDescription: P4_STORY_MID_DESC,
    storyDeckIds: P4_STORY_MID_IDS,
    rewardCoins: 230,
  },
  {
    id: 'p4-s5',
    part: 4,
    stageNumber: 5,
    title: 'El Puerto de Morioh: Red Hot Chili Pepper',
    location: 'Muelle Eléctrico de Morioh',
    storyText:
      '¡JEFE INTERMEDIO! Akira Otoishi absorbe toda la red eléctrica de Morioh para desatar el voltaje de Red Hot Chili Pepper. ¡Derrótalo para ganar 1 Sobre de Parte 4!',
    opponentName: 'Akira Otoishi · Chili Pepper (Jefe)',
    featuredCardId: 'char-akira-otoishi',
    difficulty: 'HARD',
    isBoss: true,
    opponentDeckIds: buildPart1Deck(
      [
        'char-akira-otoishi',
        'char-shigekiyo-yangu',
        'char-okuyasu-nijimura',
        'char-rohan-kishibe',
        'stand-red-hot-chilli-pepper',
        'stand-harvest',
        'stand-stray-cat',
        'stand-the-hand',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-comida-de-tonio', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-electric', 14],
        ['energy-psychic', 9],
      ],
    ),
    storyDeckName: P4_STORY_MID_NAME,
    storyDeckDescription: P4_STORY_MID_DESC,
    storyDeckIds: P4_STORY_MID_IDS,
    rewardCoins: 340,
    rewardPackId: 'pack-part-4',
    rewardPackCount: 1,
  },
  {
    id: 'p4-s6',
    part: 4,
    stageNumber: 6,
    title: 'La Horda de la Estación',
    location: 'Estación de Morioh',
    storyText:
      'Shigechi despliega a sus cientos de Harvest en busca de fortuna y recursos por toda la ciudad.',
    opponentName: 'Shigekiyo Yangu · Harvest',
    featuredCardId: 'char-shigekiyo-yangu',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      [
        'char-shigekiyo-yangu',
        'char-okuyasu-nijimura',
        'char-yukako-yamagishi',
        'stand-harvest',
        'stand-stray-cat',
        'stand-the-hand',
        'stand-love-deluxe',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-comida-de-tonio', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-psychic', 19],
        ['energy-colorless', 5],
      ],
    ),
    storyDeckName: P4_STORY_MID_NAME,
    storyDeckDescription: P4_STORY_MID_DESC,
    storyDeckIds: P4_STORY_MID_IDS,
    rewardCoins: 250,
  },
  {
    id: 'p4-s7',
    part: 4,
    stageNumber: 7,
    title: 'El Secreto de la Bolsa de Pan',
    location: 'Panadería St. Gentleman · Morioh',
    storyText:
      'Alguien que solo desea vivir una vida tranquila oculta un secreto mortal. Yoshikage Kira entra en escena.',
    opponentName: 'Yoshikage Kira',
    featuredCardId: 'char-yoshikage-kira',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      [
        'char-yoshikage-kira',
        'char-shigekiyo-yangu',
        'char-akira-otoishi',
        'stand-killer-queen',
        'stand-harvest',
        'stand-stray-cat',
        'stand-red-hot-chilli-pepper',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-comida-de-tonio', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-fire', 13],
        ['energy-electric', 11],
      ],
    ),
    storyDeckName: P4_STORY_MID_NAME,
    storyDeckDescription: P4_STORY_MID_DESC,
    storyDeckIds: P4_STORY_MID_IDS,
    rewardCoins: 280,
  },
  {
    id: 'p4-s8',
    part: 4,
    stageNumber: 8,
    title: 'La Sastrería Centipede: Sheer Heart Attack',
    location: 'Tienda de Zapatos Centipede',
    storyText:
      'La segunda bomba de Killer Queen no tiene debilidades: Sheer Heart Attack persigue el calor sin descanso.',
    opponentName: 'Yoshikage Kira · Killer Queen',
    featuredCardId: 'stand-killer-queen',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      [
        'char-yoshikage-kira',
        'char-shigekiyo-yangu',
        'char-rohan-kishibe',
        'char-akira-otoishi',
        'stand-killer-queen',
        'stand-stray-cat',
        'stand-harvest',
        'stand-heavens-door',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-comida-de-tonio', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-fire', 14],
        ['energy-psychic', 9],
      ],
    ),
    storyDeckName: P4_STORY_FINALE_NAME,
    storyDeckDescription: P4_STORY_FINALE_DESC,
    storyDeckIds: P4_STORY_FINALE_IDS,
    rewardCoins: 310,
  },
  {
    id: 'p4-s9',
    part: 4,
    stageNumber: 9,
    title: 'Identidad Robada: Kosaku Kawajiri',
    location: 'Residencia Kawajiri · Morioh',
    storyText:
      'Oculto bajo el rostro de Kosaku Kawajiri y aliado con las burbujas de aire de Stray Cat, el asesino acecha en casa.',
    opponentName: 'Kosaku Kawajiri & Stray Cat',
    featuredCardId: 'evo-kosaku-kawajiri',
    difficulty: 'NORMAL',
    isBoss: false,
    opponentDeckIds: buildPart1Deck(
      [
        'char-yoshikage-kira',
        'evo-kosaku-kawajiri',
        'char-shigekiyo-yangu',
        'char-akira-otoishi',
        'char-rohan-kishibe',
        'stand-killer-queen',
        'stand-stray-cat',
        'stand-harvest',
        'stand-heavens-door',
      ],
      [
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-flecha-de-stand', 2),
        ...rep('item-comida-de-tonio', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-fire', 13],
        ['energy-psychic', 9],
      ],
    ),
    storyDeckName: P4_STORY_FINALE_NAME,
    storyDeckDescription: P4_STORY_FINALE_DESC,
    storyDeckIds: P4_STORY_FINALE_IDS,
    rewardCoins: 350,
  },
  {
    id: 'p4-s10',
    part: 4,
    stageNumber: 10,
    title: 'Mañana Eterna: Bites The Dust',
    location: 'Calles de Morioh · Amanecer',
    storyText:
      '¡JEFE FINAL DE LA PARTE 4! Yoshikage Kira despierta la tercera bomba Killer Queen: Bites The Dust junto a Kosaku Kawajiri y Stray Cat. ¡Salva Morioh y gana 2 Sobres de Parte 4!',
    opponentName: 'Kira · Bites The Dust (Jefe Final)',
    featuredCardId: 'evo-killer-queen-bites-the-dust',
    difficulty: 'HARD',
    isBoss: true,
    opponentDeckIds: buildPart1Deck(
      [
        'char-yoshikage-kira',
        'evo-kosaku-kawajiri',
        'char-shigekiyo-yangu',
        'char-rohan-kishibe',
        'char-akira-otoishi',
        'stand-killer-queen',
        'evo-killer-queen-bites-the-dust',
        'stand-stray-cat',
        'stand-harvest',
        'stand-heavens-door',
      ],
      [
        ...rep('item-flecha-de-stand', 3),
        ...rep('item-atraccion-usuarios-stand', 3),
        ...rep('item-comida-de-tonio', 2),
        ...rep('item-suministros-speedwagon', 2),
      ],
      [
        ['energy-fire', 11],
        ['energy-psychic', 9],
      ],
    ),
    storyDeckName: P4_STORY_FINALE_NAME,
    storyDeckDescription: P4_STORY_FINALE_DESC,
    storyDeckIds: P4_STORY_FINALE_IDS,
    rewardCoins: 600,
    rewardPackId: 'pack-part-4',
    rewardPackCount: 2,
  },
];

export const CAMPAIGN_PARTS: CampaignPartDef[] = [
  {
    part: 1,
    name: 'Parte 1: Phantom Blood',
    subtitle: 'El linaje Joestar frente a Dio Brando y la Máscara de Piedra (15 niveles)',
    mapHeader: 'MAPA DE RUTA · INGLATERRA 1880–1889',
    badge: 'PARTE 1',
    accentHex: '#2952d9',
    patternUrl: '/assets/patterns/pattern1.png',
    packId: 'pack-part-1',
    available: true,
    stages: PART_1_STAGES,
  },
  {
    part: 2,
    name: 'Parte 2: Battle Tendency',
    subtitle: 'Joseph Joestar y los maestros del Hamon contra los Hombres del Pilar (20 niveles)',
    mapHeader: 'MAPA DE RUTA · MÉXICO · ITALIA · SUIZA 1938',
    badge: 'PARTE 2',
    accentHex: '#9333ea',
    patternUrl: '/assets/patterns/pattern5.png',
    packId: 'pack-part-2',
    available: true,
    stages: PART_2_STAGES,
  },
  {
    part: 3,
    name: 'Parte 3: Stardust Crusaders',
    subtitle: 'El viaje completo de 50 días desde Tokio hasta la Mansión de DIO en El Cairo (30 niveles)',
    mapHeader: 'MAPA DE RUTA · TOKIO → HONG KONG → CALCUTA → EL CAIRO 1988',
    badge: 'PARTE 3',
    accentHex: '#e6194b',
    patternUrl: '/assets/patterns/pattern2.png',
    packId: 'pack-part-3',
    available: true,
    stages: PART_3_STAGES,
  },
  {
    part: 4,
    name: 'Parte 4: Diamond is Unbreakable',
    subtitle: 'Josuke y los aliados de Morioh-cho frente a Red Hot Chili Pepper y Yoshikage Kira (10 niveles)',
    mapHeader: 'MAPA DE RUTA · CIUDAD DE MORIOH 1999',
    badge: 'PARTE 4',
    accentHex: '#00b87c',
    patternUrl: '/assets/patterns/pattern6.png',
    packId: 'pack-part-4',
    available: true,
    stages: PART_4_STAGES,
  },
];

export function getCampaignStageById(stageId: string): CampaignStageDef | undefined {
  for (const part of CAMPAIGN_PARTS) {
    const found = part.stages.find((s) => s.id === stageId);
    if (found) return found;
  }
  return undefined;
}

export function isValidCampaignStageId(stageId: string): boolean {
  return getCampaignStageById(stageId) !== undefined;
}

export const CAMPAIGN_FIRST_BOSS_ERROR_RATE = 0.42;
export const CAMPAIGN_FINAL_BOSS_ERROR_RATE = 0.18;

/**
 * Returns the AI mistake probability (0..1) for a Campaign Boss stage.
 * Homogenizes campaign difficulty by scaling linearly from high (~42%) on the first boss
 * down to low (~18%) on the final boss of each Part.
 * Returns undefined for non-boss stages so they use standard difficulty behavior.
 */
export function getCampaignBossErrorRate(stage: CampaignStageDef): number | undefined {
  if (typeof stage.aiErrorRate === 'number') {
    return Math.max(0, Math.min(1, stage.aiErrorRate));
  }
  if (!stage.isBoss) return undefined;

  const partDef = CAMPAIGN_PARTS.find((p) => p.part === stage.part);
  if (!partDef) return CAMPAIGN_FINAL_BOSS_ERROR_RATE;

  const bosses = partDef.stages
    .filter((s) => s.isBoss)
    .sort((a, b) => a.stageNumber - b.stageNumber);
  if (bosses.length <= 1) return CAMPAIGN_FINAL_BOSS_ERROR_RATE;

  const idx = bosses.findIndex((b) => b.id === stage.id);
  if (idx === -1) return CAMPAIGN_FINAL_BOSS_ERROR_RATE;

  const progress = idx / (bosses.length - 1);
  const rate =
    CAMPAIGN_FIRST_BOSS_ERROR_RATE -
    progress * (CAMPAIGN_FIRST_BOSS_ERROR_RATE - CAMPAIGN_FINAL_BOSS_ERROR_RATE);
  return Math.round(rate * 100) / 100;
}

export function isCampaignStageUnlocked(
  stage: CampaignStageDef,
  completedStageIds: readonly string[],
): boolean {
  if (stage.stageNumber <= 1) return true;
  const partDef = CAMPAIGN_PARTS.find((p) => p.part === stage.part);
  if (!partDef) return false;
  const prevStage = partDef.stages.find((s) => s.stageNumber === stage.stageNumber - 1);
  if (!prevStage) return true;
  return completedStageIds.includes(prevStage.id);
}
