import type { LocationCard } from '../schemas/cardTypes';

/**
 * Official Location (Lugar) cards.
 * Only 1 copy of each Location card is allowed per deck.
 * When played, a Location sits horizontally between both players, affects BOTH players,
 * and remains active until replaced by another Location or removed by an ability.
 */
export const LOCATION_CARDS: LocationCard[] = [
  {
    id: 'loc-mansion-de-los-joestar',
    name: 'Mansión de los Joestar',
    type: 'LOCATION',
    part: 1,
    imageId: 'mansion-de-los-joestar',
    assetFolder: 'locations',
    description:
      'La residencia de la familia Joestar, dónde todo empezó. Una vez esbelta y majestuosa, ahora reducida a cenizas. Al estar en activo: Potencia en 10 puntos la vida y el daño de todos los Joestar y sus stands.',
    effects: [{ kind: 'JOESTAR_HP_AND_DAMAGE_BONUS', bonusHp: 10, bonusDamage: 10 }],
    tags: ['official', 'location', 'joestar'],
  },
  {
    id: 'loc-ogre-street',
    name: 'Ogre Street',
    type: 'LOCATION',
    part: 1,
    imageId: 'ogre-street',
    assetFolder: 'locations',
    description:
      'Una de las calles más peligrosas de Lóndres. Aquí encontrarás a la peor calaña que existe. Al estar en activo: Al final del turno, ambos jugadores lanzan una moneda. Si a alguno le sale cara, el personaje activo de ese jugador pasa a tener sangrado.',
    effects: [{ kind: 'END_TURN_BOTH_PLAYERS_COIN_BLEED' }],
    tags: ['official', 'location', 'ogre-street'],
  },
  {
    id: 'loc-windknights-lot',
    name: "Windknight's Lot",
    type: 'LOCATION',
    part: 1,
    imageId: 'windknights-lot',
    assetFolder: 'locations',
    description:
      'Un pequeño y tranquilo pueblo escondido tras unas montañas, ahora convertido en una fábrica de zombies por Dio Brando. Al entrar en activo: Cada uno de los dos jugadores busca en su mazo a (P)luck. Si alguno de los dos jugadores la encuentra, (P)luck se une inmediatamente al personaje activo (si no lo está ya). Al estar en activo: (P)luck otorga 10 puntos extra de daño.',
    effects: [{ kind: 'PLUCK_EQUIP_AND_BONUS', itemCardId: 'item-pluck', bonusDamage: 10 }],
    tags: ['official', 'location', 'windknights-lot', 'pluck'],
  },
  {
    id: 'loc-castillo-de-dio',
    name: 'Castillo de Dio',
    type: 'LOCATION',
    part: 1,
    imageId: 'castillo-de-dio',
    assetFolder: 'locations',
    description:
      'La fortaleza de Dio Brando, rey de los vampiros. Al estar en activo: La habilidad REGENERACIÓN VAMPÍRICA de los vampiros se activa incluso aunque hayan recibido daño.',
    effects: [{ kind: 'VAMPIRE_REGEN_IGNORE_DAMAGE' }],
    tags: ['official', 'location', 'vampire', 'dio'],
  },
  {
    id: 'loc-transatlantico-rumbo-a-america',
    name: 'Transatlántico Rumbo a América',
    type: 'LOCATION',
    part: 1,
    imageId: 'transatlantico-rumbo-a-america',
    assetFolder: 'locations',
    description:
      'El barco en el que los recien casados Jonathan Joestar y Erina Joestar iban a coger para poner rumbo a América. Al estar en activo: Al final del turno, ambos jugadores lanzan una moneda. Si a alguno le sale cara, el personaje activo de ese jugador pasa a estar quemado.',
    effects: [{ kind: 'END_TURN_BOTH_PLAYERS_COIN_BURN' }],
    tags: ['official', 'location', 'ship', 'burn'],
  },
  {
    id: 'loc-nueva-york',
    name: 'Nueva York',
    type: 'LOCATION',
    part: 2,
    imageId: 'nueva-york',
    assetFolder: 'locations',
    description:
      'La ciudad de las oportunidades, como algunos la llaman. Al estar en activo: Todos los personajes se pueden retirar a banca en cualquier momento.',
    effects: [{ kind: 'ALL_FREE_RETREAT' }],
    tags: ['official', 'location', 'new-york', 'retreat'],
  },
  {
    id: 'loc-mexico',
    name: 'México',
    type: 'LOCATION',
    part: 2,
    imageId: 'mexico',
    assetFolder: 'locations',
    description:
      'El desierto de México. Un lugar inhóspito, donde solo sobreviven escarabajos, escorpiones y serpientes de cascabel. Al estar en activo: Los Vampiros y Hombres del Pilar no pueden usar REGENERACIÓN VAMPÍRICA y reciben 10 puntos extra de daño de ataques que usan energías de Hamon / Rayo.',
    effects: [{ kind: 'DISABLE_VAMPIRE_REGEN_AND_ELECTRIC_BONUS_VS_UNDEAD', bonusDamage: 10 }],
    tags: ['official', 'location', 'mexico', 'desert', 'hamon'],
  },
  {
    id: 'loc-roma',
    name: 'Roma',
    type: 'LOCATION',
    part: 2,
    imageId: 'roma',
    assetFolder: 'locations',
    description:
      'La ciudad del maravilloso Coliseo Romano. Al estar en activo: Todos los Hombres del Pilar ganan +10 PV y sus ataques infligen +10 de daño.',
    effects: [{ kind: 'PILLAR_MAN_HP_AND_DAMAGE_BONUS', bonusHp: 10, bonusDamage: 10 }],
    tags: ['official', 'location', 'roma', 'colosseum', 'pillar-man'],
  },
  {
    id: 'loc-venecia',
    name: 'Venecia',
    type: 'LOCATION',
    part: 2,
    imageId: 'venecia',
    assetFolder: 'locations',
    description:
      'Venecia, la ciudad de los canales y las góndolas. Al entrar en activo: Cura el efecto quemado de cualquier personaje. Al estar en activo: Ningún personaje puede quedar Quemado y los ataques que usen energía de Agua infligen +10 de daño.',
    effects: [{ kind: 'BURN_IMMUNITY_AND_WATER_DAMAGE_BONUS', bonusDamage: 10 }],
    tags: ['official', 'location', 'venecia', 'water', 'burn-immunity'],
  },
  {
    id: 'loc-isla-air-supplena',
    name: 'Isla Air Supplena',
    type: 'LOCATION',
    part: 2,
    imageId: 'isla-air-supplena',
    assetFolder: 'locations',
    description:
      'Una isla en la costa de Italia, preparada con las pruebas más difíciles para cualquiera que quiera entrenar su Hamon. Al estar en activo: Al final de tu turno, si tu personaje activo tiene 3 o más energías unidas, roba una carta extra.',
    effects: [{ kind: 'END_TURN_DRAW_IF_ACTIVE_ENERGIES_AT_LEAST', minEnergies: 3, drawCount: 1 }],
    tags: ['official', 'location', 'air-supplena', 'hamon', 'draw'],
  },
  {
    id: 'loc-hotel-gessler',
    name: 'Hotel Gessler',
    type: 'LOCATION',
    part: 2,
    imageId: 'hotel-gessler',
    assetFolder: 'locations',
    description:
      'El fatídico hotel donde Caesar le dio su último hamon a Joseph. Al estar en activo: Cuando un personaje es derrotado, el jugador dueño del personaje puede mover una energía unida a ese personaje hacia un aliado en su banca.',
    effects: [{ kind: 'ON_KO_TRANSFER_ONE_ENERGY_TO_BENCH' }],
    tags: ['official', 'location', 'hotel-gessler', 'caesar', 'hamon'],
  },
  {
    id: 'loc-piedra-del-tacon-esqueleto',
    name: 'Piedra del Tacón Esqueleto',
    type: 'LOCATION',
    part: 2,
    imageId: 'piedra-del-tacon-esqueleto',
    assetFolder: 'locations',
    description:
      'Antiguamente un lugar de reunión y entretenimiento, hoy elegido por Wamuu para su enfrentamiento final con Joseph. Al estar en activo: Durante la fase de preparación, ambos jugadores pueden unir hasta dos energías básicas por turno (en lugar de una).',
    effects: [{ kind: 'EXTRA_BASIC_ENERGY_ATTACHMENTS_PER_TURN', extraAttachments: 1 }],
    tags: ['official', 'location', 'skeleton-heel-stone', 'wamuu', 'chariot', 'energy'],
  },
  {
    id: 'loc-isla-volcan',
    name: 'Isla Volcán',
    type: 'LOCATION',
    part: 2,
    imageId: 'isla-volcan',
    assetFolder: 'locations',
    description:
      'Una pequeña isla con un volcán cerca de Cerdeña. Al estar en activo: Los ataques que usen alguna energía de fuego infligen 10 puntos de daño extra. Además, el daño por quemadura al final del turno pasa a ser de 20 puntos (en lugar de 10).',
    effects: [{ kind: 'FIRE_DAMAGE_BONUS_AND_BURN_DAMAGE_OVERRIDE', bonusDamage: 10, burnDamage: 20 }],
    tags: ['official', 'location', 'volcano', 'fire', 'burn', 'kars'],
  },
];
