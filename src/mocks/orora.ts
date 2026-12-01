import { ORORA_CONNECTION_ID, ORORA_INSTITUTION, type Connection } from '~/lib/banking/schema'
import type { User } from '~/lib/auth'
import type { Account } from '~/lib/spending/schema'
import { mockDb, type OroraLink } from './db'

// Free of msw, so bank.ts, banking.ts and node tests can all use it without importing each other.

// Accounts created before this start with ORORA Bank linked, as it always was; newer ones start
// with no bank. It sits a little after the release that made the bank removable.
export const ORORA_LINKED_BEFORE = '2026-12-02T00:00:00.000Z'

/** ORORA Bank never asks for consent to be renewed: it's the customer's own bank. */
const NEVER_EXPIRES = '9999-12-31T00:00:00.000Z'

/** The link a customer starts with: the demo and older accounts are linked to every ORORA account. */
export function defaultOroraLink(user: Pick<User, 'createdAt' | 'demo'>): OroraLink {
  const linked = Boolean(user.demo) || Date.parse(user.createdAt) < Date.parse(ORORA_LINKED_BEFORE)
  return { linked, linkedAccountIds: null, since: user.createdAt }
}

export const ororaLinkFor = (user: Pick<User, 'createdAt' | 'demo'>, stored: OroraLink | undefined): OroraLink =>
  stored ?? defaultOroraLink(user)

/** The ORORA accounts that sync, out of the ones the bank holds (ids it no longer holds drop out). */
export function linkedOroraIds(link: OroraLink, accounts: Pick<Account, 'id'>[]): Set<string> {
  if (!link.linked) return new Set()
  const all = accounts.map((a) => a.id)
  const chosen = link.linkedAccountIds
  return new Set(chosen ? all.filter((id) => chosen.includes(id)) : all)
}

/** Made fresh on every read so balances stay current; null while not linked. */
export function ororaConnection(link: OroraLink, accounts: Account[], now = new Date().toISOString()): Connection | null {
  if (!link.linked) return null
  return {
    id: ORORA_CONNECTION_ID,
    institutionId: ORORA_INSTITUTION.id,
    institutionName: ORORA_INSTITUTION.name,
    status: 'active',
    createdAt: link.since,
    consentExpiresAt: NEVER_EXPIRES,
    lastSyncedAt: now,
    available: accounts,
    linkedAccountIds: [...linkedOroraIds(link, accounts)],
  }
}

/** The signed-in customer's link, from this device's mock memory. */
export const currentOroraLink = (user: User) => ororaLinkFor(user, mockDb.ororaLink(user.id))
