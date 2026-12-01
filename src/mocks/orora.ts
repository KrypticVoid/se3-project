import { ORORA_CONNECTION_ID, ORORA_INSTITUTION, type Connection } from '~/lib/banking/schema'
import type { User } from '~/lib/auth'
import type { Account } from '~/lib/spending/schema'
import { mockDb, type OroraLink } from './db'

// ORORA Bank as an ordinary connection. The bank's own history is generated
// (./bank.ts); this decides which of its accounts the customer brought into
// the app, and presents that as a connection like any other bank's, so it can
// be narrowed to some accounts, removed and connected again.
//
// Kept apart from bank.ts and banking.ts (and free of msw), so both can use it
// without importing each other, and node tests can load it.

/**
 * Accounts created before this start with ORORA Bank linked, as it always was,
 * so existing customers lose nothing. Newer ones start with no bank at all and
 * choose how to begin: connect a bank, upload a statement or add their own.
 * It sits a little after the release that made ORORA Bank removable, so nobody
 * who signed up on the old code (where it was always there) loses it; anyone
 * who signs up in between simply starts with it linked, and can remove it.
 */
export const ORORA_LINKED_BEFORE = '2026-12-02T00:00:00.000Z'

/** ORORA Bank never asks for consent to be renewed: it's the customer's own bank. */
const NEVER = '9999-12-31T00:00:00.000Z'

/** The link a customer starts with: the demo and older accounts are linked to every ORORA account. */
export function defaultOroraLink(user: Pick<User, 'createdAt' | 'demo'>): OroraLink {
  const linked = Boolean(user.demo) || Date.parse(user.createdAt) < Date.parse(ORORA_LINKED_BEFORE)
  return { linked, linkedAccountIds: null, since: user.createdAt }
}

/** What the customer chose last, or the default for their account. */
export const ororaLinkFor = (user: Pick<User, 'createdAt' | 'demo'>, stored: OroraLink | undefined): OroraLink =>
  stored ?? defaultOroraLink(user)

/** The ORORA accounts that sync, out of the ones the bank holds (ids it no longer holds drop out). */
export function linkedOroraIds(link: OroraLink, accounts: Pick<Account, 'id'>[]): Set<string> {
  if (!link.linked) return new Set()
  const all = accounts.map((a) => a.id)
  return new Set(link.linkedAccountIds ? all.filter((id) => link.linkedAccountIds!.includes(id)) : all)
}

/**
 * ORORA Bank as a connection, made fresh on every read so balances stay
 * current. Null while it isn't linked. Linked with no accounts chosen yet (the
 * customer approved but didn't pick) shows as unfinished, like any bank.
 */
export function ororaConnection(link: OroraLink, accounts: Account[], now = new Date().toISOString()): Connection | null {
  if (!link.linked) return null
  return {
    id: ORORA_CONNECTION_ID,
    institutionId: ORORA_INSTITUTION.id,
    institutionName: ORORA_INSTITUTION.name,
    status: 'active',
    createdAt: link.since,
    consentExpiresAt: NEVER,
    lastSyncedAt: now,
    available: accounts,
    linkedAccountIds: [...linkedOroraIds(link, accounts)],
  }
}

/** The signed-in customer's link, from this device's mock memory. */
export const currentOroraLink = (user: User) => ororaLinkFor(user, mockDb.ororaLink(user.id))
