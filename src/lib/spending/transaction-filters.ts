import * as messages from '~/paraglide/messages.js'
import { CATEGORY_LABELS, isSpendingCategory, type Category } from './categories'
import type { DashboardTransaction } from './insights'

export const SORT_KEYS = ['date', 'amount', 'merchant'] as const
export type SortKey = (typeof SORT_KEYS)[number]
export type SortDir = 'asc' | 'desc'

export const FLOWS = ['out', 'in', 'moves'] as const
export type Flow = (typeof FLOWS)[number]

export const FLOW_LABELS: Record<Flow, () => string> = {
  out: messages.transactions_flow_out,
  in: messages.transactions_flow_in,
  moves: messages.transactions_flow_moves,
}

export const SOURCES = ['bank', 'manual', 'statement'] as const
export type Source = (typeof SOURCES)[number]

export const SOURCE_LABELS: Record<Source, () => string> = {
  bank: messages.transactions_source_filter_bank,
  manual: messages.transactions_source_filter_manual,
  statement: messages.transactions_source_filter_statement,
}

export const sourceOf = (transaction: DashboardTransaction): Source => transaction.source ?? 'bank'

/** The quiet word after a row's date for anything that didn't come from a bank. */
export const SOURCE_MARKERS: Partial<Record<Source, () => string>> = {
  manual: messages.transactions_source_marker_manual,
  statement: messages.transactions_source_marker_statement,
}

/** As "1234.56": the last comma or point is the decimal, so "1 234,56" and "1,234.56" both match. */
export function typedAmountOf(needle: string): string {
  const bare = needle.replace(/[\s  r]/g, '')
  const last = Math.max(bare.lastIndexOf(','), bare.lastIndexOf('.'))
  if (last === -1) return bare
  const whole = bare.slice(0, last).replace(/[.,]/g, '')
  return `${whole}.${bare.slice(last + 1)}`
}

/** `needle` is already trimmed and lower case; matches merchant, note, category or amount. */
export function matchesSearch(transaction: DashboardTransaction, needle: string) {
  if (!needle) return true
  const amount = (Math.abs(transaction.amount) / 100).toFixed(2)
  const typedAmount = typedAmountOf(needle)
  return (
    transaction.merchant.toLowerCase().includes(needle) ||
    transaction.description.toLowerCase().includes(needle) ||
    CATEGORY_LABELS[transaction.category].toLowerCase().includes(needle) ||
    (/^\d+([.]\d*)?$/.test(typedAmount) && amount.startsWith(typedAmount))
  )
}

export type TransactionFilters = {
  /** What's typed in the search box, as typed. */
  query: string
  category?: Category
  flow?: Flow
  account?: string
  source?: Source
}

export function filterTransactions(transactions: readonly DashboardTransaction[], { query, category, flow, account, source }: TransactionFilters) {
  const needle = query.trim().toLowerCase()
  return transactions.filter(
    (transaction) =>
      (!category || transaction.category === category) &&
      (!flow ||
        (flow === 'moves'
          ? transaction.category === 'savings' || transaction.category === 'debt'
          : flow === 'in'
            ? transaction.amount > 0 && transaction.category === 'income'
            : transaction.amount < 0 && isSpendingCategory(transaction.category))) &&
      (!account || transaction.accountId === account) &&
      (!source || sourceOf(transaction) === source) &&
      matchesSearch(transaction, needle),
  )
}

/** Date ties break by id so the order holds still; amount sorts by size either way. */
export function sortTransactions(transactions: readonly DashboardTransaction[], sort: SortKey, dir: SortDir) {
  const factor = dir === 'asc' ? 1 : -1
  const compare: Record<SortKey, (a: DashboardTransaction, b: DashboardTransaction) => number> = {
    date: (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
    amount: (a, b) => Math.abs(a.amount) - Math.abs(b.amount),
    merchant: (a, b) => a.merchant.localeCompare(b.merchant),
  }
  return [...transactions].sort((a, b) => factor * compare[sort](a, b))
}
