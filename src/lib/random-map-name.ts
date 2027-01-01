// A default name for a new map. No word list for names existed in the project, so these lists are written here: about 60 adjectives and 60 nouns,
// and a few patterns (plain, with "The", "X of the Y", "X of Y"), so two maps started in a row rarely share a name. English on purpose: the
// name is written into the map. No apostrophes or punctuation: the name also becomes part of file names and text ids.

const ADJECTIVES = [
  'Ashen', 'Barren', 'Black', 'Bleak', 'Blighted', 'Broken', 'Burning', 'Crimson', 'Crystal', 'Dark', 'Distant', 'Dread', 'Eastern', 'Emerald',
  'Fallen', 'Forgotten', 'Frozen', 'Golden', 'Gilded', 'Grim', 'Hallowed', 'Hidden', 'Hollow', 'Iron', 'Ivory', 'Jagged', 'Lonely', 'Lost',
  'Mighty', 'Misty', 'Northern', 'Old', 'Pale', 'Quiet', 'Red', 'Restless', 'Rising', 'Sacred', 'Savage', 'Scarlet', 'Shattered', 'Silent',
  'Silver', 'Southern', 'Storm', 'Sunken', 'Twilight', 'Untamed', 'Verdant', 'Wandering', 'Western', 'White', 'Wild', 'Winter', 'Wicked',
]

const NOUNS = [
  'Barrows', 'Bastion', 'Basin', 'Bridge', 'Citadel', 'Cliffs', 'Crossing', 'Crown', 'Dominion', 'Dunes', 'Fens', 'Fields', 'Forest', 'Fortress',
  'Frontier', 'Garden', 'Glade', 'Gorge', 'Harbor', 'Highlands', 'Hollow', 'Isles', 'Keep', 'Kingdom', 'Lake', 'Marches', 'Marsh', 'Moors',
  'Mountains', 'Oasis', 'Outpost', 'Pass', 'Peaks', 'Plains', 'Realm', 'Reach', 'River', 'Ruins', 'Sanctum', 'Shores', 'Spire', 'Steppe',
  'Swamp', 'Temple', 'Throne', 'Tower', 'Trail', 'Valley', 'Vale', 'Wastes', 'Watch', 'Woods',
]

// Words that follow "of the": "Heart of the Moors", "Edge of the Wastes". Singular head nouns, so they read well in front of a place.
const HEADS = ['Heart', 'Edge', 'Gate', 'Shadow', 'Crown', 'Fall', 'Rise', 'Road', 'Song', 'Tears', 'Echo', 'Dawn', 'Curse', 'Legacy', 'Wrath']

type Pattern = (adjective: string, noun: string, head: string) => string
const PATTERNS: { weight: number; build: Pattern }[] = [
  { weight: 5, build: (a, n) => `${a} ${n}` },
  { weight: 3, build: (a, n) => `The ${a} ${n}` },
  { weight: 1, build: (_a, n) => `The ${n}` },
  { weight: 2, build: (a, n, h) => `${h} of the ${a} ${n}` },
  { weight: 1, build: (_a, n, h) => `${h} of the ${n}` },
  { weight: 1, build: (a, n) => `${n} of the ${a}` },
]

const pickOne = <T,>(list: T[]): T => list[Math.floor(Math.random() * list.length)]

function pickPattern(): Pattern {
  let roll = Math.random() * PATTERNS.reduce((sum, p) => sum + p.weight, 0)
  for (const p of PATTERNS) {
    roll -= p.weight
    if (roll < 0) return p.build
  }
  return PATTERNS[0].build
}

/** `previous` is the name on show: the new one always differs from it, so a re-roll is never mistaken for "nothing happened". */
export function randomMapName(previous = ''): string {
  for (let attempt = 0; attempt < 20; attempt++) {
    const name = pickPattern()(pickOne(ADJECTIVES), pickOne(NOUNS), pickOne(HEADS))
    if (name !== previous) return name
  }
  return `${pickOne(ADJECTIVES)} ${pickOne(NOUNS)}`
}
