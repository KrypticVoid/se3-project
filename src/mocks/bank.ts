import { delay, http, HttpResponse } from 'msw'
import { z } from 'zod'
import {
  addDays,
  addMonths,
  dayOfMonth,
  daysInMonth,
  isoDateSchema,
  monthKey,
  startOfMonth,
  toDate,
  todayIso,
  weekday,
  type IsoDate,
} from '~/lib/dates'
import type { Category } from '~/lib/spending/categories'
import { HISTORY_MONTHS } from '~/lib/spending/periods'
import type { Account, Transaction } from '~/lib/spending/schema'
import { mockDb } from './db'
import { currentOroraLink, linkedOroraIds } from './orora'
import { apiError, LATENCY_MS, requestUser } from './utils'

// Mock core-banking API: a deterministic, realistic transaction history per
// customer. The same user and day always produce the same transactions, so
// re-syncing is stable. A few stories are planted for the insights to find:
// a streaming price rise, a cancelled subscription, eating out creeping up,
// Black Friday and December spikes, and winter electricity bills.

/** 32-bit string hash (FNV-1a). */
export function hash(input: string) {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return h >>> 0
}

/** Small seeded PRNG (mulberry32): same seed, same sequence. */
export function seeded(seed: number) {
  let a = seed
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

type Rand = () => number
const between = (rand: Rand, min: number, max: number) => min + rand() * (max - min)
const chance = (rand: Rand, p: number) => rand() < p
function pick<T>(rand: Rand, items: readonly T[]): T {
  return items[Math.floor(rand() * items.length) % items.length] as T
}

type Merchant = { name: string; min: number; max: number; description: string }

const GROCERIES: Merchant[] = [
  { name: 'Woolworths Food', min: 220, max: 950, description: 'Card purchase' },
  { name: 'Checkers', min: 280, max: 1450, description: 'Card purchase' },
  { name: 'Pick n Pay', min: 200, max: 1200, description: 'Card purchase' },
  { name: 'Spar', min: 70, max: 360, description: 'Tap to pay' },
]
const DINING: Merchant[] = [
  { name: 'Mr D Food', min: 140, max: 390, description: 'Online order' },
  { name: 'Uber Eats', min: 120, max: 420, description: 'Online order' },
  { name: 'Vida e Caffè', min: 42, max: 98, description: 'Tap to pay' },
  { name: 'Seattle Coffee Co.', min: 38, max: 92, description: 'Tap to pay' },
  { name: "Nando's", min: 160, max: 430, description: 'Card purchase' },
  { name: 'Kauai', min: 85, max: 165, description: 'Tap to pay' },
  { name: 'Ocean Basket', min: 380, max: 920, description: 'Card purchase' },
  { name: 'Tashas', min: 240, max: 680, description: 'Card purchase' },
]
const RIDES: Merchant[] = [
  { name: 'Uber', min: 55, max: 240, description: 'Trip' },
  { name: 'Bolt', min: 48, max: 210, description: 'Trip' },
]
const FUEL: Merchant[] = [
  { name: 'Engen', min: 650, max: 1150, description: 'Fuel' },
  { name: 'Shell', min: 640, max: 1180, description: 'Fuel' },
  { name: 'BP', min: 600, max: 1100, description: 'Fuel' },
]
const SHOPPING: Merchant[] = [
  { name: 'Takealot', min: 150, max: 2400, description: 'Online purchase' },
  { name: 'Mr Price', min: 120, max: 720, description: 'Card purchase' },
  { name: 'Woolworths', min: 300, max: 1250, description: 'Clothing' },
  { name: 'Superbalist', min: 350, max: 1600, description: 'Online purchase' },
  { name: 'Incredible Connection', min: 400, max: 3800, description: 'Card purchase' },
]
const PHARMACY: Merchant[] = [
  { name: 'Dis-Chem', min: 80, max: 650, description: 'Card purchase' },
  { name: 'Clicks', min: 60, max: 420, description: 'Card purchase' },
]
const ENTERTAINMENT: Merchant[] = [
  { name: 'Ster-Kinekor', min: 120, max: 380, description: 'Tickets' },
  { name: 'Computicket', min: 250, max: 1300, description: 'Tickets' },
  { name: 'Steam', min: 90, max: 640, description: 'Online purchase' },
]

const EMPLOYERS = ['Acme Holdings', 'Northwind Trading', 'Kgotla Systems', 'Blue Crane Media']

function profileFor(userId: string) {
  const rand = seeded(hash(`profile:${userId}`))
  return {
    employer: pick(rand, EMPLOYERS),
    salary: Math.round(between(rand, 38_000, 52_000) / 100) * 100,
    rent: Math.round(between(rand, 10_500, 14_500) / 50) * 50,
    salaryDay: 25,
    cardMask: String(1000 + Math.floor(rand() * 9000)),
    chequeMask: String(1000 + Math.floor(rand() * 9000)),
  }
}

export function accountsFor(userId: string): Account[] {
  const profile = profileFor(userId)
  const rand = seeded(hash(`balances:${userId}:${todayIso()}`))
  return [
    {
      id: `acc_${hash(userId).toString(36)}_chq`,
      name: 'Everyday cheque',
      kind: 'cheque',
      mask: profile.chequeMask,
      balance: Math.round(between(rand, 8_000, 26_000) * 100),
      institution: 'ORORA',
      origin: 'orora',
    },
    {
      id: `acc_${hash(userId).toString(36)}_cc`,
      name: 'Credit card',
      kind: 'credit',
      mask: profile.cardMask,
      balance: -Math.round(between(rand, 2_000, 9_000) * 100),
      institution: 'ORORA',
      origin: 'orora',
    },
  ]
}

/** Payday moves to the Friday before when the 25th falls on a weekend. */
function isPayday(day: IsoDate, salaryDay: number) {
  const date = toDate(day)
  let payday = Math.min(salaryDay, daysInMonth(date.getUTCFullYear(), date.getUTCMonth()))
  const target = `${day.slice(0, 8)}${String(payday).padStart(2, '0')}`
  const wd = weekday(target)
  if (wd === 5) payday -= 1
  if (wd === 6) payday -= 2
  return dayOfMonth(day) === payday
}

export function generateTransactions(userId: string, from: IsoDate, to: IsoDate): Transaction[] {
  const profile = profileFor(userId)
  const [cheque, card] = accountsFor(userId)
  const anchor = monthKey(todayIso())
  const monthsAgo = (iso: IsoDate) => {
    const [ay, am] = anchor.split('-').map(Number) as [number, number]
    const [y, m] = iso.split('-').map(Number) as [number, number]
    return (ay - y) * 12 + (am - m)
  }
  const out: Transaction[] = []

  for (let day = from; day <= to; day = addDays(day, 1)) {
    const rand = seeded(hash(`${userId}:${day}`))
    const dom = dayOfMonth(day)
    const month = toDate(day).getUTCMonth()
    const wd = weekday(day)
    const weekend = wd >= 5
    const ago = monthsAgo(day)
    let index = 0

    const add = (merchant: string, category: Category, rands: number, description: string, onCard = false) => {
      const cents = Math.round(rands * 100)
      out.push({
        id: `tx_${day.replaceAll('-', '')}_${String(index++).padStart(2, '0')}_${hash(`${userId}${day}${index}`).toString(36).slice(0, 4)}`,
        date: day,
        merchant,
        description,
        category,
        amount: category === 'income' ? cents : -cents,
        accountId: (onCard ? card : cheque)?.id ?? 'acc_unknown',
      })
    }
    const spend = (merchants: Merchant[], category: Category, scale = 1, onCardOdds = 0.6) => {
      const m = pick(rand, merchants)
      add(m.name, category, Math.round(between(rand, m.min, m.max) * scale * 100) / 100, m.description, chance(rand, onCardOdds))
    }

    // Money in
    if (isPayday(day, profile.salaryDay)) add(`Salary: ${profile.employer}`, 'income', profile.salary, 'Salary')
    if (dom === daysInMonth(toDate(day).getUTCFullYear(), month)) {
      add('Interest earned', 'income', Math.round(between(rand, 12, 48) * 100) / 100, 'Interest')
    }

    // Fixed monthly debits
    if (dom === 1) {
      add('Sunset Court Rentals', 'home', profile.rent, 'Debit order')
      add('Discovery Health', 'health', 2650, 'Debit order')
      add('Virgin Active', 'health', 649, 'Debit order')
      add('ORORA monthly fee', 'bills', 75, 'Account fee')
    }
    if (dom === 2) add('iCloud+', 'subscriptions', 49.99, 'Subscription', true)
    if (dom === 3) {
      // Winter (Jun–Aug) electricity runs higher.
      const winter = month >= 5 && month <= 7 ? 1.45 : 1
      add('City Power', 'bills', Math.round(between(rand, 720, 980) * winter), 'Prepaid electricity')
    }
    if (dom === 5) add('Vodacom', 'bills', 599, 'Debit order')
    if (dom === 6) add('Vumatel Fibre', 'bills', 899, 'Debit order')
    if (dom === 7) add('Netflix', 'subscriptions', ago <= 3 ? 199 : 179, 'Subscription', true)
    if (dom === 12) add('Spotify', 'subscriptions', 69.99, 'Subscription', true)
    if (dom === 15) add('OUTsurance', 'bills', 1089, 'Debit order')
    if (dom === 18) add('YouTube Premium', 'subscriptions', 71.99, 'Subscription', true)
    if (dom === 20 && ago >= 6) add('Showmax', 'subscriptions', 99, 'Subscription', true)

    // Day-to-day spending
    const holiday = month === 11 ? 1.25 : month === 0 ? 0.85 : 1
    const blackFriday = month === 10 && dom >= 24 && dom <= 30
    const diningBoost = ago <= 1 ? 1.35 : 1

    if (chance(rand, weekend ? 0.55 : 0.24)) spend(GROCERIES, 'groceries', holiday, 0.4)
    const diningOdds = (wd === 4 ? 0.55 : wd === 5 ? 0.62 : wd === 6 ? 0.45 : 0.28) * diningBoost
    if (chance(rand, Math.min(0.95, diningOdds))) spend(DINING, 'dining', holiday, 0.75)
    if (chance(rand, 0.18 * diningBoost)) spend(DINING.slice(2, 4), 'dining', 1, 0.75)
    if (chance(rand, weekend ? 0.3 : 0.22)) spend(RIDES, 'transport', 1, 0.8)
    if (chance(rand, 0.085)) spend(FUEL, 'transport', 1, 0.5)
    if (!weekend && chance(rand, 0.04)) add('Gautrain', 'transport', Math.round(between(rand, 46, 96)), 'Tap to pay', true)
    if (chance(rand, blackFriday ? 0.85 : (weekend ? 0.18 : 0.1) * holiday)) {
      spend(SHOPPING, 'shopping', blackFriday ? 1.4 : holiday, 0.8)
    }
    if (chance(rand, 0.09)) spend(PHARMACY, 'health', 1, 0.5)
    if (chance(rand, weekend ? 0.09 : 0.025)) spend(ENTERTAINMENT, 'entertainment', 1, 0.8)
    if (chance(rand, 0.03)) add('ATM withdrawal', 'other', Math.round(between(rand, 3, 10)) * 100, 'Cash')

    // Trips: a December holiday and an April long weekend.
    if (month === 11 && dom === 16) add('FlySafair', 'travel', Math.round(between(rand, 2400, 4200)), 'Flights', true)
    if (month === 11 && dom === 18) add('Airbnb', 'travel', Math.round(between(rand, 3800, 6500)), 'Accommodation', true)
    if (month === 3 && dom === 9) add('Booking.com', 'travel', Math.round(between(rand, 1800, 3200)), 'Accommodation', true)
    if (month === 6 && dom === 4) add('Lift Airline', 'travel', Math.round(between(rand, 1900, 2900)), 'Flights', true)
  }
  return out
}

const OTHER_GROCERIES: Merchant[] = [
  { name: 'Shoprite', min: 90, max: 780, description: 'Card purchase' },
  { name: 'Checkers Hyper', min: 350, max: 1600, description: 'Card purchase' },
  { name: "Food Lover's Market", min: 120, max: 640, description: 'Card purchase' },
]
const OTHER_DINING: Merchant[] = [
  { name: 'Steers', min: 70, max: 190, description: 'Card purchase' },
  { name: 'Wimpy', min: 90, max: 260, description: 'Card purchase' },
  { name: 'KFC', min: 65, max: 210, description: 'Card purchase' },
]
const OTHER_FUEL: Merchant[] = [
  { name: 'Sasol', min: 500, max: 1100, description: 'Fuel' },
  { name: 'Caltex', min: 450, max: 1000, description: 'Fuel' },
]
const OTHER_SHOPPING: Merchant[] = [
  { name: 'Makro', min: 300, max: 2800, description: 'Card purchase' },
  { name: 'Builders', min: 120, max: 1900, description: 'Card purchase' },
  { name: 'Game', min: 150, max: 2200, description: 'Card purchase' },
]

/**
 * A linked account at another bank. Smaller and more focused than the main
 * ORORA history: an everyday account for groceries and fuel, a card for big
 * shops, or a savings pot that only earns interest.
 */
export function generateExternalTransactions(account: Account, from: IsoDate, to: IsoDate): Transaction[] {
  const out: Transaction[] = []
  for (let day = from; day <= to; day = addDays(day, 1)) {
    const rand = seeded(hash(`${account.id}:${day}`))
    const dom = dayOfMonth(day)
    const weekend = weekday(day) >= 5
    let index = 0
    const add = (merchant: string, category: Category, rands: number, description: string) => {
      const cents = Math.round(rands * 100)
      out.push({
        id: `tx_${account.id.slice(-10)}_${day.replaceAll('-', '')}_${index++}`,
        date: day,
        merchant,
        description,
        category,
        amount: category === 'income' ? cents : -cents,
        accountId: account.id,
      })
    }
    const spend = (merchants: Merchant[], category: Category) => {
      const m = pick(rand, merchants)
      add(m.name, category, Math.round(between(rand, m.min, m.max) * 100) / 100, m.description)
    }

    if (account.kind === 'savings') {
      if (dom === daysInMonth(toDate(day).getUTCFullYear(), toDate(day).getUTCMonth())) {
        add('Interest earned', 'income', Math.round(between(rand, 40, 160) * 100) / 100, 'Interest')
      }
      continue
    }
    if (account.kind === 'cheque') {
      if (dom === 28) add('Freelance income', 'income', Math.round(between(rand, 2500, 6500)), 'EFT received')
      if (chance(rand, weekend ? 0.3 : 0.12)) spend(OTHER_GROCERIES, 'groceries')
      if (chance(rand, 0.06)) spend(OTHER_FUEL, 'transport')
      if (chance(rand, weekend ? 0.18 : 0.08)) spend(OTHER_DINING, 'dining')
    } else {
      if (chance(rand, weekend ? 0.12 : 0.05)) spend(OTHER_SHOPPING, 'shopping')
      if (chance(rand, 0.05)) spend(OTHER_DINING, 'dining')
    }
  }
  return out
}

/** Transactions for every account the customer linked from other banks, up to when consent lapses. */
function connectedTransactions(userId: string, from: IsoDate, to: IsoDate) {
  const accounts: Account[] = []
  const transactions: Transaction[] = []
  for (const connection of mockDb.connections(userId)) {
    if (connection.status !== 'active' && connection.status !== 'expired') continue
    const until = connection.consentExpiresAt.slice(0, 10) < to ? connection.consentExpiresAt.slice(0, 10) : to
    for (const account of connection.available.filter((a) => connection.linkedAccountIds.includes(a.id))) {
      accounts.push(account)
      transactions.push(...generateExternalTransactions(account, from, until))
    }
  }
  return { accounts, transactions }
}

const querySchema = z.object({ from: isoDateSchema, to: isoDateSchema })

export const bankHandlers = [
  http.get('/api/transactions', async ({ request }) => {
    await delay(LATENCY_MS + 150)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')

    const url = new URL(request.url)
    const parsed = querySchema.safeParse({ from: url.searchParams.get('from'), to: url.searchParams.get('to') })
    if (!parsed.success || parsed.data.from > parsed.data.to) {
      return apiError(400, 'validation_error', 'Use ?from=YYYY-MM-DD&to=YYYY-MM-DD.')
    }

    // The bank serves at most HISTORY_MONTHS of history, and nothing from the future.
    const today = todayIso()
    const earliest = startOfMonth(addMonths(today, -(HISTORY_MONTHS - 1)))
    const from = parsed.data.from < earliest ? earliest : parsed.data.from
    const to = parsed.data.to > today ? today : parsed.data.to

    // ORORA Bank only for the accounts the customer brought in (none once they removed it). The
    // whole history is generated and then filtered, so every transaction keeps the same id.
    const ororaIds = linkedOroraIds(currentOroraLink(user), accountsFor(user.id))
    const orora = ororaIds.size ? generateTransactions(user.id, from, to).filter((t) => ororaIds.has(t.accountId)) : []
    const connected = connectedTransactions(user.id, from, to)
    return HttpResponse.json({
      transactions: [...orora, ...connected.transactions],
      accounts: [...accountsFor(user.id).filter((a) => ororaIds.has(a.id)), ...connected.accounts],
    })
  }),
]
