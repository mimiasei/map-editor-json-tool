// The map search box: words must all be found, and a word with a leading "-" must not be, like in a web search ("mountain -water").

export interface SearchTerms {
  include: string[]
  exclude: string[]
}

export function parseSearchQuery(query: string): SearchTerms {
  const include: string[] = []
  const exclude: string[] = []
  for (const word of query.toLowerCase().split(/\s+/)) {
    if (!word) continue
    // A lone "-" is just a character being typed, and "-" inside a word ("random-squad") is part of the word.
    if (word.startsWith('-')) { if (word.length > 1) exclude.push(word.slice(1)) } else include.push(word)
  }
  return { include, exclude }
}

/** True when every included word is in some field and no excluded word is in any field. A query with no included word matches nothing. */
export function matchesSearch(fields: (string | undefined)[], terms: SearchTerms): boolean {
  if (terms.include.length === 0) return false
  const haystack = fields.filter((f): f is string => !!f).map((f) => f.toLowerCase())
  const has = (word: string) => haystack.some((f) => f.includes(word))
  return terms.include.every(has) && !terms.exclude.some(has)
}
