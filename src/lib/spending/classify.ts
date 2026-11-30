import { CATEGORY_LABELS, type SpendingCategory } from './categories'

// Category suggestions for a transaction the customer types in. Two signals:
//  1. their own history: merchants they've paid before, and the category those
//     purchases ended up in (including their own corrections);
//  2. keyword rules for merchants they haven't used yet.
// Pure and synchronous, so suggestions update on every keystroke.

/** One known merchant, built on the server from the customer's history. */
export type MerchantHint = {
  merchant: string
  category: SpendingCategory
  count: number
  /** Most recent amount spent there, in cents (positive). */
  lastAmount: number
}

export type Suggestion = {
  category: SpendingCategory
  /** 0–1. At or above AUTO_PICK it's confident enough to pick for the customer. */
  confidence: number
  reason: string
  /** The customer's own history with this merchant, or the app's keyword rules. */
  source: 'history' | 'keyword'
}

// Whole words only (\b…\b), so "training" isn't Transport and "current account" isn't Home.
const KEYWORDS: [RegExp, SpendingCategory][] = [
  [/\b(grocer(y|ies)|supermarket|checkers|pick ?n ?pay|spar|woolworths food|food lover'?s|shoprite|boxer|makro food|butcher(y)?|bakery|fruit ?(and|&) ?veg)\b/, 'groceries'],
  [/\b(restaurant|caf[eé]|coffee|pizza|burger|sushi|kfc|mcdonald'?s|nando'?s|steers|wimpy|take-?away|uber ?eats|mr ?d( food)?|pub|lunch|dinner|breakfast|bistro)\b/, 'dining'],
  [/\b(uber trip|bolt trip|uber|bolt|taxi|fuel|petrol|diesel|engen|shell|bp|sasol|caltex|toll|parking|gautrain|bus fare|train ticket|car wash|car service)\b/, 'transport'],
  [/\b(takealot|amazon|mr ?price|clothing|shoes|superbalist|zara|cotton on|incredible connection|electronics|gift|hardware|builders|ikea)\b/, 'shopping'],
  [/\b(rent|bond|levy|levies|home loan|furniture|plumber|electrician|garden service|cleaning|domestic)\b/, 'home'],
  [/\b(electricity|prepaid electricity|water( and| &)? lights|municipal|city power|eskom|airtime|mobile data|vodacom|mtn|telkom|cell ?c|fibre|internet|insurance|outsurance|bank fee|account fee)\b/, 'bills'],
  [/\b(netflix|spotify|showmax|dstv|youtube premium|icloud|apple one|disney\+?|prime video|subscription|patreon|chatgpt|google one)\b/, 'subscriptions'],
  [/\b(pharmacy|dis-?chem|clicks|doctor|dentist|clinic|hospital|medical|gym|virgin active|planet fitness|physio|optometrist|vitamins)\b/, 'health'],
  [/\b(movies?|cinema|ster-?kinekor|nu ?metro|concert|tickets?|computicket|steam|playstation|xbox|festival|bowling)\b/, 'entertainment'],
  [/\b(flights?|airline|flysafair|airlink|hotel|airbnb|booking\.com|lodge|holiday|car hire|avis|hertz)\b/, 'travel'],
]

/**
 * Confidence needed to choose a category without asking: a merchant from the
 * customer's own history, or exactly one keyword rule matching. When rules
 * disagree, the options are only suggested.
 */
export const AUTO_PICK = 0.7

const normalize = (text: string) => text.trim().toLowerCase().replace(/\s+/g, ' ')

/** Up to three ranked category suggestions for what the customer typed. */
export function suggestCategories(text: string, merchants: MerchantHint[]): Suggestion[] {
  const query = normalize(text)
  if (query.length < 2) return []
  const best = new Map<SpendingCategory, Suggestion>()
  const offer = (s: Suggestion) => {
    const current = best.get(s.category)
    if (!current || s.confidence > current.confidence) best.set(s.category, s)
  }

  for (const hint of merchants) {
    const name = normalize(hint.merchant)
    const match = name === query ? 1 : name.startsWith(query) || query.startsWith(name) ? 0.9 : name.includes(query) ? 0.72 : 0
    if (!match) continue
    const times = hint.count === 1 ? 'once' : `${hint.count} times`
    offer({
      category: hint.category,
      // More history with a merchant, more trust in the match.
      confidence: Math.min(0.98, match * (0.85 + Math.min(hint.count, 20) / 133)),
      reason: `You've paid ${hint.merchant} ${times}, filed under ${CATEGORY_LABELS[hint.category]}`,
      source: 'history',
    })
  }

  const keywordHits = KEYWORDS.filter(([pattern]) => pattern.test(query)).map(([, category]) => category)
  const unambiguous = new Set(keywordHits).size === 1
  for (const category of keywordHits) {
    offer({
      category,
      confidence: unambiguous ? 0.72 : 0.55,
      reason: `Looks like ${CATEGORY_LABELS[category].toLowerCase()}`,
      source: 'keyword',
    })
  }

  return [...best.values()].sort((a, b) => b.confidence - a.confidence).slice(0, 3)
}

/** Known merchants matching what's typed, best first, for autocomplete. */
export function matchMerchants(text: string, merchants: MerchantHint[], limit = 5): MerchantHint[] {
  const query = normalize(text)
  if (!query) return []
  return merchants
    .map((hint) => {
      const name = normalize(hint.merchant)
      const rank = name.startsWith(query) ? 0 : name.split(' ').some((word) => word.startsWith(query)) ? 1 : name.includes(query) ? 2 : 3
      return { hint, rank }
    })
    .filter((m) => m.rank < 3)
    .sort((a, b) => a.rank - b.rank || b.hint.count - a.hint.count)
    .slice(0, limit)
    .map((m) => m.hint)
}
