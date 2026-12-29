// A default name for a new map. No word list for names existed in the project; two short lists give 24 × 24 = 576 pairs,
// enough that two maps started in a row rarely share a name. English on purpose: the name is written into the map.

const ADJECTIVES = [
  'Ashen', 'Broken', 'Crimson', 'Distant', 'Emerald', 'Forgotten', 'Golden', 'Hidden', 'Iron', 'Jagged', 'Lost', 'Misty',
  'Northern', 'Old', 'Pale', 'Quiet', 'Rising', 'Silent', 'Twilight', 'Untamed', 'Verdant', 'Wandering', 'Western', 'Wild',
]

const NOUNS = [
  'Barrows', 'Bastion', 'Crossing', 'Dominion', 'Fields', 'Frontier', 'Gorge', 'Harbor', 'Highlands', 'Hollow', 'Isles', 'Keep',
  'Marches', 'Moors', 'Outpost', 'Pass', 'Reach', 'Ruins', 'Shores', 'Spire', 'Throne', 'Valley', 'Vale', 'Wastes',
]

export function randomMapName(): string {
  const pick = (list: string[]) => list[Math.floor(Math.random() * list.length)]
  return `${pick(ADJECTIVES)} ${pick(NOUNS)}`
}
