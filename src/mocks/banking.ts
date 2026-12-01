import { delay, http, HttpResponse } from 'msw'
import { z } from 'zod'
import {
  CONSENT_DAYS,
  ORORA_CONNECTION_ID,
  ORORA_INSTITUTION,
  STATEMENT_MAX_BYTES,
  type Connection,
  type Institution,
  type ParsedStatement,
} from '~/lib/banking/schema'
import { parseCsvStatement, parseOfxStatement, type StatementRow } from '~/lib/banking/statement'
import { addDays, addMonths, endOfMonth, startOfMonth, todayIso } from '~/lib/dates'
import type { Account } from '~/lib/spending/schema'
import type { User } from '~/lib/auth'
import { accountsFor, generateExternalTransactions, hash, seeded } from './bank'
import { mockDb } from './db'
import { currentOroraLink, ororaConnection } from './orora'
import { apiError, LATENCY_MS, readJson, requestUser } from './utils'

// Mock open-banking aggregator and statement reader.
//
// Connecting a bank is a consent flow: ORORA asks for read-only access, the
// customer approves it on their bank's side (simulated here with a single
// "approve" call; no banking password ever passes through ORORA), and then
// picks which of the offered accounts to link. Consent lasts 90 days.
//
// ORORA Bank goes through the same steps (./orora.ts): it's listed to connect
// while it isn't linked, its accounts can be chosen like any bank's, and it
// can be removed. Its consent never runs out, so there's nothing to renew.

export const INSTITUTIONS: Institution[] = [
  { id: 'absa', name: 'Absa', initials: 'AB' },
  { id: 'capitec', name: 'Capitec', initials: 'CA' },
  { id: 'discovery', name: 'Discovery Bank', initials: 'DB' },
  { id: 'fnb', name: 'FNB', initials: 'FN' },
  { id: 'investec', name: 'Investec', initials: 'IN' },
  { id: 'nedbank', name: 'Nedbank', initials: 'NE' },
  { id: 'standard', name: 'Standard Bank', initials: 'SB' },
  { id: 'tyme', name: 'TymeBank', initials: 'TY' },
]

const DAY_MS = 86_400_000

/** What the bank offers once the customer approves: an everyday account, often a card, sometimes savings. */
function offeredAccounts(connectionId: string, institution: Institution): Account[] {
  const rand = seeded(hash(`offer:${connectionId}`))
  const mask = () => String(1000 + Math.floor(rand() * 9000))
  const accounts: Account[] = [
    {
      id: `ext_${connectionId}_chq`,
      name: `${institution.name} everyday`,
      kind: 'cheque',
      mask: mask(),
      balance: Math.round((1500 + rand() * 9000) * 100),
      institution: institution.name,
      origin: 'connected',
    },
  ]
  if (rand() > 0.3) {
    accounts.push({
      id: `ext_${connectionId}_cc`,
      name: `${institution.name} credit card`,
      kind: 'credit',
      mask: mask(),
      balance: -Math.round((500 + rand() * 6000) * 100),
      institution: institution.name,
      origin: 'connected',
    })
  }
  if (rand() > 0.4) {
    accounts.push({
      id: `ext_${connectionId}_sav`,
      name: `${institution.name} savings`,
      kind: 'savings',
      mask: mask(),
      balance: Math.round((4000 + rand() * 40000) * 100),
      institution: institution.name,
      origin: 'connected',
    })
  }
  return accounts
}

/** Consent past its expiry date shows as expired until renewed. */
function withStatus(connection: Connection): Connection {
  if (connection.status === 'active' && Date.parse(connection.consentExpiresAt) < Date.now()) {
    return { ...connection, status: 'expired' }
  }
  return connection
}

const linkSchema = z.object({ linkedAccountIds: z.array(z.string().max(64)).min(1, 'Pick at least one account').max(10) })

/** ORORA Bank as the customer has it linked now, or null while it isn't. */
const orora = (user: User) => ororaConnection(currentOroraLink(user), accountsFor(user.id))

/** A request to link ORORA Bank, before the customer approves it. */
function ororaRequest(): Connection {
  const now = new Date().toISOString()
  return {
    id: ORORA_CONNECTION_ID,
    institutionId: ORORA_INSTITUTION.id,
    institutionName: ORORA_INSTITUTION.name,
    status: 'pending',
    createdAt: now,
    consentExpiresAt: '9999-12-31T00:00:00.000Z',
    lastSyncedAt: null,
    available: [],
    linkedAccountIds: [],
  }
}

export const bankingHandlers = [
  http.get('/api/institutions', async ({ request }) => {
    await delay(LATENCY_MS / 2)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    // ORORA Bank first, while there's something to connect.
    return HttpResponse.json({ institutions: currentOroraLink(user).linked ? INSTITUTIONS : [ORORA_INSTITUTION, ...INSTITUTIONS] })
  }),

  http.get('/api/connections', async ({ request }) => {
    await delay(LATENCY_MS / 2)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    const own = orora(user)
    return HttpResponse.json({ connections: [...(own ? [own] : []), ...mockDb.connections(user.id).map(withStatus)] })
  }),

  /** Start a consent request. The customer then approves it at their bank. */
  http.post('/api/connections', async ({ request }) => {
    await delay(LATENCY_MS)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    const body = z.object({ institutionId: z.string() }).safeParse(await readJson(request))
    // Nothing is stored for ORORA Bank until the customer approves.
    if (body.data?.institutionId === ORORA_INSTITUTION.id) return HttpResponse.json({ connection: ororaRequest() }, { status: 201 })
    const institution = INSTITUTIONS.find((i) => i.id === body.data?.institutionId)
    if (!institution) return apiError(400, 'validation_error', 'Choose a bank to connect.')
    const now = new Date()
    const connection: Connection = {
      id: `con_${crypto.randomUUID().replaceAll('-', '').slice(0, 10)}`,
      institutionId: institution.id,
      institutionName: institution.name,
      status: 'pending',
      createdAt: now.toISOString(),
      consentExpiresAt: new Date(now.getTime() + CONSENT_DAYS * DAY_MS).toISOString(),
      lastSyncedAt: null,
      available: [],
      linkedAccountIds: [],
    }
    return HttpResponse.json({ connection: mockDb.saveConnection(user.id, connection) }, { status: 201 })
  }),

  /** Simulates the customer approving access on the bank's side. */
  http.post('/api/connections/:id/approve', async ({ request, params }) => {
    await delay(LATENCY_MS * 3)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    if (params.id === ORORA_CONNECTION_ID) {
      // Approved, with no accounts chosen yet: like any bank, it's unfinished until some are.
      const link = currentOroraLink(user)
      const since = link.linked ? link.since : new Date().toISOString()
      mockDb.saveOroraLink(user.id, { linked: true, linkedAccountIds: [], since })
      return HttpResponse.json({ connection: orora(user) })
    }
    const connection = mockDb.connections(user.id).find((c) => c.id === params.id)
    const institution = INSTITUTIONS.find((i) => i.id === connection?.institutionId)
    if (!connection || !institution) return apiError(404, 'not_found', 'That connection request no longer exists.')
    return HttpResponse.json({
      connection: mockDb.saveConnection(user.id, {
        ...connection,
        status: 'active',
        available: offeredAccounts(connection.id, institution),
      }),
    })
  }),

  /** Choose which offered accounts to bring into ORORA. */
  http.patch('/api/connections/:id', async ({ request, params }) => {
    await delay(LATENCY_MS)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    const connection = params.id === ORORA_CONNECTION_ID ? orora(user) : mockDb.connections(user.id).find((c) => c.id === params.id)
    if (!connection) return apiError(404, 'not_found', 'That connection no longer exists.')
    const body = linkSchema.safeParse(await readJson(request))
    if (!body.success) return apiError(400, 'validation_error', body.error.issues[0]?.message ?? 'Pick at least one account.')
    const offered = new Set(connection.available.map((a) => a.id))
    if (connection.id === ORORA_CONNECTION_ID) {
      const chosen = body.data.linkedAccountIds.filter((id) => offered.has(id))
      if (!chosen.length) return apiError(400, 'validation_error', 'Pick at least one account.')
      mockDb.saveOroraLink(user.id, { ...currentOroraLink(user), linked: true, linkedAccountIds: chosen })
      return HttpResponse.json({ connection: orora(user) })
    }
    return HttpResponse.json({
      connection: mockDb.saveConnection(user.id, {
        ...connection,
        linkedAccountIds: body.data.linkedAccountIds.filter((id) => offered.has(id)),
        lastSyncedAt: new Date().toISOString(),
      }),
    })
  }),

  /** Re-approve access for another 90 days. */
  http.post('/api/connections/:id/renew', async ({ request, params }) => {
    await delay(LATENCY_MS * 2)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    if (params.id === ORORA_CONNECTION_ID) {
      // Never expires, so there's nothing to renew.
      const own = orora(user)
      return own ? HttpResponse.json({ connection: own }) : apiError(404, 'not_found', 'That connection no longer exists.')
    }
    const connection = mockDb.connections(user.id).find((c) => c.id === params.id)
    if (!connection) return apiError(404, 'not_found', 'That connection no longer exists.')
    return HttpResponse.json({
      connection: mockDb.saveConnection(user.id, {
        ...connection,
        status: 'active',
        consentExpiresAt: new Date(Date.now() + CONSENT_DAYS * DAY_MS).toISOString(),
        lastSyncedAt: new Date().toISOString(),
      }),
    })
  }),

  /** Revoke access. Transactions already fetched disappear on the next sync. */
  http.delete('/api/connections/:id', async ({ request, params }) => {
    await delay(LATENCY_MS)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')
    if (params.id === ORORA_CONNECTION_ID) {
      mockDb.saveOroraLink(user.id, { ...currentOroraLink(user), linked: false, linkedAccountIds: null })
    } else {
      mockDb.deleteConnection(user.id, String(params.id))
    }
    return new HttpResponse(null, { status: 204 })
  }),

  /**
   * Statement reader. CSV and OFX are parsed for real. PDFs would need OCR,
   * which is simulated: it returns a believable month of transactions.
   */
  http.post('/api/statements', async ({ request }) => {
    await delay(LATENCY_MS * 2.5)
    const user = requestUser(request)
    if (!user) return apiError(401, 'unauthorized', 'Your session has expired. Please sign in again.')

    let file: FormDataEntryValue | null = null
    try {
      file = (await request.formData()).get('file')
    } catch {
      return apiError(400, 'validation_error', 'Upload a statement file.')
    }
    if (!(file instanceof File)) return apiError(400, 'validation_error', 'Upload a statement file.')
    if (file.size === 0) return apiError(422, 'empty_file', 'That file is empty.')
    if (file.size > STATEMENT_MAX_BYTES) return apiError(413, 'too_large', 'Statements can be up to 5 MB.')

    const extension = file.name.split('.').pop()?.toLowerCase() ?? ''
    let format: ParsedStatement['format']
    let rows: StatementRow[]
    let warnings: string[]
    const head = await file.slice(0, 2048).text()

    if (extension === 'csv' || (file.type === 'text/csv' && extension !== 'pdf')) {
      format = 'csv'
      ;({ rows, warnings } = parseCsvStatement(await file.text()))
    } else if (extension === 'ofx' || extension === 'qfx' || /<OFX>/i.test(head)) {
      format = 'ofx'
      ;({ rows, warnings } = parseOfxStatement(await file.text()))
    } else if (extension === 'pdf' || head.startsWith('%PDF')) {
      if (!head.startsWith('%PDF')) return apiError(415, 'unsupported', 'That doesn’t look like a PDF.')
      format = 'pdf'
      rows = simulatedPdfRows(file.name, file.size)
      warnings = ['Read from a PDF (simulated). Check the amounts before you import.']
    } else {
      return apiError(415, 'unsupported', 'Upload a CSV, OFX or PDF statement.')
    }

    if (!rows.length) {
      return apiError(422, 'no_transactions', warnings[0] ?? 'We couldn’t find any transactions in that file.')
    }
    rows = rows.sort((a, b) => a.date.localeCompare(b.date)).slice(0, 2000)
    const institution =
      INSTITUTIONS.find((i) => `${file.name} ${head}`.toLowerCase().includes(i.name.toLowerCase()))?.name ?? 'Other bank'
    // Last four digits of an account number in the file's header lines or its name, else a stable stand-in.
    const accountNumber = head.match(/\b\d{8,16}\b/)?.[0] ?? file.name.match(/\d{4,}/)?.[0]
    const mask = accountNumber?.slice(-4) ?? String(1000 + (hash(file.name) % 9000))

    const parsed: ParsedStatement = {
      fileName: file.name.slice(0, 200),
      format,
      institution,
      accountName: `${institution === 'Other bank' ? 'Imported' : institution} account`,
      mask,
      from: rows[0]!.date,
      to: rows.at(-1)!.date,
      rows,
      warnings: warnings.slice(0, 10),
    }
    return HttpResponse.json({ statement: parsed })
  }),
]

/** A month of everyday transactions, as if read from the PDF. Stable for the same file. */
function simulatedPdfRows(name: string, size: number): StatementRow[] {
  const month = addMonths(todayIso(), -1)
  const from = startOfMonth(month)
  const to = endOfMonth(month)
  const account: Account = {
    id: `pdf_${hash(`${name}:${size}`).toString(36)}`,
    name: 'Imported',
    kind: 'cheque',
    mask: '0000',
    balance: null,
    institution: 'Other bank',
    origin: 'statement',
  }
  const rows = generateExternalTransactions(account, from, to).map((t) => ({
    date: t.date,
    description: `POS PURCHASE ${t.merchant.toUpperCase()}`,
    amount: t.amount,
  }))
  // Every statement has a few debit orders and a salary-type credit too.
  rows.push({ date: addDays(from, 0), description: 'DEBIT ORDER GYM MEMBERSHIP', amount: -45_900 })
  rows.push({ date: addDays(from, 24), description: 'SALARY CREDIT', amount: 1_850_000 })
  return rows
}
