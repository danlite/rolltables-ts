/**
 * What the Perilous Void app saves, and what it knows about each type of entity.
 * Everything else about an entity is read from its rolls.
 */
import type {Address, Saved, Values} from '@rolltables/core'

/* ---- What is saved ---- */

/** Goes up when settings saved before a change can't be read as they are. */
export const VERSION = 1

export type Setting = {
  version: number
  name: string
  notes: string
  /** The nonhuman species, most common first. */
  species: Link[]
  /** One flat list. Entities never hold each other. */
  entities: Record<Id, Entity>
}

export type Id = string

export type Entity = Details & {
  id: Id
  type: TypeId
  /** One of its type's `kinds`. */
  kind?: string
  /** What a person called it. Until then, its rolled name shows. */
  name?: string
  notes: string
  where?: Where
  /** Numbers set by hand, under the tables' names for them: `systemType: 2`. */
  values?: Values
  /** Only on a place: the people there. */
  community?: Details
  /** Nothing in it can be rerolled or edited until it is unlocked. */
  locked?: true
}

/**
 * What an entity and a community both have, so that a community can become an
 * entity of its own by moving this across.
 */
export type Details = {
  /** The engine's own record of each roll: its table, inputs, dice and edits. */
  rolls: Partial<Record<RollName, Saved>>
  /** Lines written by hand. */
  lines: {label: string; text: string}[]
  /** By slot. `related` is open to every type, for ties no table suggests. */
  links: Record<string, Link[]>
  /**
   * Rolled lines that a person emptied. They stay empty through a reroll of the
   * whole, until they are rolled themselves. A deferred line needs no mark here:
   * its roll is closed again.
   */
  cleared?: RolledLine[]
}

export type RolledLine = {roll: RollName; at: Address}

export type RollName =
  | 'main'
  | 'name'
  /** A society's roll from before it was given a parent, to go back to. */
  | 'alone'
  /** An NPC's, when it was rolled on another table than the main roll uses. */
  | 'occupation'
  /** In a list, added one at a time: `details 1`. A number that is linked to isn't used again. */
  | `${'inhabitants' | 'locations' | 'details'} ${number}`
  /** A community's. */
  | 'society'
  | 'profile'
  | 'problem'
  | 'situation'

/** Kept on one side only. The other entity finds it by looking for its id. */
export type Link = {
  to: Id
  /** What the tie is, such as "rivals". */
  label?: string
  /** The rolled line it stands in for, which comes back if the link goes. */
  replaces?: RolledLine
  /**
   * Which of a settlement's districts it is, from 1, the base ones first. It is
   * kept by number, not by line, so that it stays when the settlement is rerolled.
   */
  nth?: number
}

export type Where = {
  in: Id
  /** In a sector, such as `0407`. */
  hex?: string
  /** In a system, from 1 to 10. */
  orbit?: number
  /** Anywhere else, in words: "under the northern ice". */
  spot?: string
}

/* ---- What the app knows about each type ---- */

export type TypeId =
  | 'npc'
  | 'society'
  | 'place'
  | 'site'
  | 'lifeform'
  | 'spaceship'
  | 'robot'
  | 'space'
  | 'development'
  | 'faction'
  | 'world'
  | 'system'
  | 'sector'

/** A table, by its path under `/perilous-void/`. */
type Table = string

/**
 * A rolled line, by the table it came from (or one beneath that), or by the
 * label it starts with: `Population:`. `*` stands for anything. A card shows the
 * first of several that the roll has; a slot takes any of them, whole.
 */
type Line = string | string[]

type Slot = {
  to: TypeId[]
  many?: true
  line?: Line
  /** A list that starts empty. Each one added is a roll of its own on one of these. */
  tables?: string[]
}

/** Where a roll's input comes from: a linked entity, or one that this is in. */
type Source = ({link: string} | {in: TypeId}) & {
  /** What the value is called there, if not the same. */
  as?: string
}

export type TypeDef = {
  label: string
  /** What its main roll is, by kind if it has kinds. Without one, it is made by hand. */
  table?: Table
  kinds?: Record<string, Table>
  /** The tables that name it. They are rolled apart unless its main roll has them. */
  name?: Table[]
  card: Record<string, Line>
  links: Record<string, Slot>
  /**
   * Lists of rolls that can't be links, by the tables that each is rolled on.
   * They work as a slot's `tables` do, and show in place of the main roll's own.
   */
  lists?: Record<string, {tables: Table[]}>
  /**
   * Other tables that a line can be rolled on. That is a roll of its own, which
   * shows in the line's place. It names its table, so the choice is saved.
   */
  sources?: Partial<Record<RollName, {line: string; tables: string[]}>>
  /**
   * Copied into the roll's inputs, for the tables that have that input. If the
   * source changes later, the roll keeps the old value until a person asks for
   * the new one.
   */
  takes?: Record<string, Source>
}

const OWNER: Slot = {to: ['faction', 'npc']}
const ANY: TypeId[] = [
  'npc', 'society', 'place', 'site', 'lifeform', 'spaceship', 'robot',
  'space', 'development', 'faction', 'world', 'system', 'sector',
]

export const TYPES: Record<TypeId, TypeDef> = {
  npc: {
    label: 'NPC',
    table: 'npc',
    name: ['other/npc-name', 'other/npc-surname'],
    card: {
      Occupation: 'npc/occupation',
      Species: 'npc/species',
      Motivation: 'npc/motivation',
      Faction: 'faction/profile/type',
    },
    links: {
      species: {to: ['lifeform', 'robot'], line: 'npc/species'},
      faction: {to: ['faction'], line: 'faction/profile/type'},
    },
    lists: {details: {tables: ['npc/detail']}},
    sources: {
      occupation: {
        line: 'npc/occupation',
        tables: [
          'development/job/*-npc',
          'community/district/*/inhabitant',
          'community/*/basic-inhabitant',
        ],
      },
    },
  },

  society: {
    label: 'Society',
    // With a parent, `society/with-parent-society`.
    table: 'society',
    name: ['other/faction-name'],
    card: {
      'Tech level': ['Tech level:', 'society/tech-level'],
      // Its own, not the parent's, which may be rolled first.
      Politics: [
        'Political system:',
        'society/political-system/by-parent-society',
        'society/political-system',
      ],
      Condition: 'society/condition',
    },
    links: {
      parent: {to: ['society']},
      species: {to: ['lifeform'], many: true},
      relations: {to: ['society'], many: true},
    },
    takes: {
      parentTechLevel: {link: 'parent', as: 'techLevel'},
      parentPoliticalSystem: {link: 'parent', as: 'politicalSystem'},
      systemType: {in: 'system'},
    },
  },

  /** A settlement, or a district, which is `where.in` its settlement. */
  place: {
    label: 'Place',
    kinds: {
      outpost: 'community/outpost',
      'space-station': 'community/space-station',
      colony: 'community/colony',
      village: 'community/village',
      town: 'community/town',
      city: 'community/city',
      megacity: 'community/megacity',
      district: 'community/district',
    },
    name: ['other/settlement-district-name'],
    card: {
      Population: 'Population:',
      Function: 'community/*/primary-function',
      Complication: 'community/profile/complication',
    },
    links: {
      // One slot for each district rolled. Until it is developed, it is only a type.
      districts: {to: ['place'], many: true},
      // The tables for the settlement's kind, or for the types of its districts.
      inhabitants: {
        to: ['npc'],
        many: true,
        tables: ['community/*/basic-inhabitant', 'community/district/*/inhabitant'],
      },
      locations: {
        to: ['site'],
        many: true,
        tables: ['community/*/basic-location', 'community/district/*/location'],
      },
    },
  },

  site: {
    label: 'Site',
    kinds: {
      derelict: 'site/derelict',
      facility: 'site/facility',
      ruin: 'site/ruin',
    },
    card: {Theme: 'site/*/theme', Threat: 'site/*/threat'},
    links: {},
  },

  lifeform: {
    label: 'Lifeform',
    kinds: {
      species: 'lifeform/nonhuman-species',
      complex: 'lifeform/native-complex-lifeform',
      simple: 'lifeform/simple-lifeform',
      microbial: 'lifeform/microbial-lifeform',
    },
    card: {
      Archetype: 'lifeform/nonhuman-species/archetype',
      Ability: 'lifeform/nonhuman-species/special-ability',
      Form: 'lifeform/*-lifeform/form',
      Trait: 'lifeform/*-lifeform/characteristic',
      Size: 'lifeform/complex-lifeform/size',
    },
    links: {},
    takes: {worldType: {in: 'world'}, gravity: {in: 'world'}},
  },

  spaceship: {
    label: 'Spaceship',
    table: 'other/spaceship',
    card: {
      Size: 'other/spaceship/size',
      Function: 'other/spaceship/function-by-size',
    },
    links: {owner: OWNER},
  },

  robot: {
    label: 'Robot',
    table: 'other/robot-droid',
    card: {
      Chassis: 'other/robot-droid/chassis',
      Feature: 'other/robot-droid/feature',
    },
    links: {owner: OWNER},
  },

  space: {
    label: 'Space object',
    kinds: {
      asteroid: 'system/asteroid',
      'gas-giant': 'system/gas-giant',
      'artificial-satellite': 'system/artificial-satellite',
      'stellar-phenomenon': 'system/stellar-phenomenon',
      nebula: 'sector/nebula',
      anomaly: 'sector/anomaly',
    },
    name: ['other/star-satellite-name'],
    card: {
      Feature: ['system/asteroid/feature', 'system/gas-giant/feature'],
      Type: [
        'system/gas-giant/type', 'system/asteroid',
        'system/artificial-satellite', 'system/stellar-phenomenon',
        'sector/nebula', 'sector/anomaly',
      ],
    },
    links: {},
  },

  development: {
    label: 'Development',
    kinds: {
      situation: 'development/situation',
      event: 'development/event',
      incident: 'development/incident',
      activity: 'development/activity',
      job: 'development/job',
      offer: 'development/offer',
      discovery: 'development/discovery',
      encounter: 'development/encounter',
    },
    card: {
      // Those that can hold others come first.
      What: [
        'development/encounter', 'development/offer', 'development/discovery',
        'development/situation/action', 'development/job', 'development/event',
        'development/incident', 'development/activity',
      ],
      Subject: 'development/situation/subject',
      Object: 'development/situation/object',
    },
    links: {
      subject: {to: ANY, line: 'development/situation/subject'},
      object: {to: ANY, line: 'development/situation/object'},
      involved: {to: ANY, many: true},
    },
    takes: {systemType: {in: 'system'}},
  },

  faction: {
    label: 'Faction',
    table: 'faction',
    name: ['other/faction-name'],
    card: {
      Type: 'faction/profile/type',
      Reach: 'faction/profile/reach',
      Goal: 'Goal:',
    },
    links: {
      leader: {to: ['npc'], line: 'npc'},
      society: {to: ['society']},
    },
  },

  world: {
    label: 'World',
    kinds: {planet: 'world', moon: 'world'},
    name: ['other/star-satellite-name'],
    card: {
      // The climate's table gives the world type.
      Type: 'world/climate',
      Position: 'world/position-climate',
      Size: 'world/size/size',
      Gravity: 'world/size/gravity',
    },
    links: {
      life: {to: ['lifeform'], many: true, line: 'lifeform'},
      societies: {to: ['society'], many: true},
    },
    takes: {hostSize: {in: 'world', as: 'worldSize'}},
  },

  system: {
    label: 'System',
    name: ['other/star-satellite-name'],
    card: {'Star type': 'Star type:'},
    links: {
      // Its population centers, primary first. Its satellites are what orbits in it.
      popCenters: {to: ['world', 'place'], many: true},
      claimedBy: {to: ['society']},
      factions: {to: ['faction'], many: true},
      routes: {to: ['system'], many: true},
    },
  },

  sector: {
    label: 'Sector',
    name: ['other/star-satellite-name'],
    card: {},
    links: {},
  },
}

/** What any place can carry for the people there. All of it is optional. */
export const COMMUNITY: {
  rolls: Partial<Record<RollName, Table>>
  links: Record<string, Slot>
} = {
  rolls: {
    // Its own tech level and politics, when no society entity is linked.
    society: 'society',
    // Only for a place whose main roll has no profile, such as a district.
    profile: 'community/profile',
    problem: 'community/problem',
    situation: 'development/situation',
  },
  links: {society: {to: ['society']}},
}
