import { useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react'
import Dialog, { DialogBody, DialogFooter } from '~/components/ui/Dialog'
import FormAlert from '~/components/ui/FormAlert'
import { Icon } from '~/components/ui/Icon'
import { Select } from '~/components/ui/Select'
import { useToast } from '~/components/ui/Toast'
import { useSpending } from '~/hooks/useSpending'
import { readStatement } from '~/lib/banking/client'
import { STATEMENT_ACCEPT, type ParsedStatement } from '~/lib/banking/schema'
import { statementFileProblem } from './statement-file'
import { merchantFromDescription } from '~/lib/banking/statement'
import { addMonths, formatDay, formatRange, startOfMonth, todayIso } from '~/lib/dates'
import { formatMoney, formatSignedMoney } from '~/lib/money'
import { CATEGORY_LABELS, SPENDING_CATEGORIES, type Category, type SpendingCategory } from '~/lib/spending/categories'
import { suggestCategories } from '~/lib/spending/classify'
import { useAiMode } from '~/components/ai/useAiMode'
import { sortWithAi } from '~/lib/ai/client'
import type { Confidence } from '~/lib/ai/sorting'
import { ApiError } from '~/lib/api'
import { checkDuplicates } from '~/lib/spending/client'
import type { Dashboard } from '~/lib/spending/insights'
import type { Statement, Transaction } from '~/lib/spending/schema'
import { track } from '~/lib/analytics'

/** How a row's category was chosen, so the review can say how sure it is. */
type Picked =
  /** A merchant the customer has paid before: the category they've used for it. */
  | 'history'
  /** One of the app's keyword rules matched. */
  | 'rule'
  /** Nothing matched: filed under Other until someone looks. */
  | 'guess'
  /** Sorted by AI, with its confidence. */
  | 'ai'
  /** The customer picked it here. */
  | 'you'

type ReviewRow = {
  key: number
  date: string
  description: string
  merchant: string
  amount: number
  category: Category
  picked: Picked
  /** Set when the AI sorted it. */
  confidence?: Confidence
  include: boolean
  duplicate: boolean
}

/** Rows whose category is a real choice, not a guess to check. */
const isSure = (r: ReviewRow) => r.amount > 0 || r.picked === 'history' || r.picked === 'rule' || r.picked === 'you' || (r.picked === 'ai' && r.confidence !== 'low')

/** Purchases the AI may sort: ones not matched from the customer's own history, and not already chosen by them. */
const sortable = (r: ReviewRow) => r.amount < 0 && (r.picked === 'rule' || r.picked === 'guess')

const shortId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 12)
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 16) || 'bank'

/** A small, realistic CSV to try the importer with. */
function sampleCsv() {
  const start = startOfMonth(addMonths(todayIso(), -1))
  const day = (n: number) => `${start.slice(0, 8)}${String(n).padStart(2, '0')}`
  const lines = [
    'Account,Capitec Savings,1234567890',
    '',
    'Date,Description,Amount,Balance',
    `${day(1)},Opening balance,,8450.00`,
    `${day(2)},POS PURCHASE SHOPRITE BRACKENFELL,-412.35,8037.65`,
    `${day(3)},DEBIT ORDER VIRGIN ACTIVE,-649.00,7388.65`,
    `${day(5)},POS PURCHASE WOOLWORTHS FOOD,-286.90,7101.75`,
    `${day(8)},ENGEN FUEL N1 CITY,-850.00,6251.75`,
    `${day(12)},UBER *TRIP,-123.40,6128.35`,
    `${day(15)},"MR D FOOD, ORDER 5531",-214.00,5914.35`,
    `${day(20)},NETFLIX.COM,-199.00,5715.35`,
    `${day(25)},SALARY ACME HOLDINGS,18500.00,24215.35`,
    `${day(27)},TAKEALOT.COM,-1349.00,22866.35`,
    `${day(28)},Closing balance,,22866.35`,
  ]
  return new File([lines.join('\n')], 'capitec-statement-sample.csv', { type: 'text/csv' })
}

function classify(rows: ParsedStatement['rows'], d: Dashboard, duplicates: Set<number>): ReviewRow[] {
  return rows.map((row, index) => {
    const merchant = merchantFromDescription(row.description)
    const base = { key: index, date: row.date, description: row.description, merchant, amount: row.amount, include: !duplicates.has(index), duplicate: duplicates.has(index) }
    if (row.amount > 0) return { ...base, category: 'income', picked: 'history' }
    const [best] = suggestCategories(merchant, d.merchantIndex)
    if (!best || best.confidence < 0.6) return { ...base, category: 'other', picked: 'guess' }
    return { ...base, category: best.category, picked: best.source === 'history' ? 'history' : 'rule' }
  })
}

type AiSorting =
  | { status: 'idle' }
  | { status: 'running'; asked: number }
  | { status: 'done'; sorted: number; unsure: number }
  | { status: 'failed'; message: string }

const purchases = (n: number) => `${n} ${n === 1 ? 'purchase' : 'purchases'}`

/**
 * Above the review: the purchases ORORA hasn't seen before, and sorting them
 * with AI. Says exactly what's sent before anything is, and offers to do it
 * for every statement.
 */
function AiSortBar({
  ai,
  pending,
  always,
  onAlways,
  onSort,
}: {
  ai: AiSorting
  pending: number
  always: boolean
  onAlways: (always: boolean) => void
  onSort: () => void
}) {
  return (
    <div role="status" className="mt-3 rounded-control bg-accent-bg/60 px-3.5 py-2.5 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <Icon name="sparkle" className={`size-4 shrink-0 text-accent-text ${ai.status === 'running' ? 'animate-pulse' : ''}`} />
        <p className="mr-auto min-w-0 flex-1 text-ink">
          {ai.status === 'running'
            ? `Sorting ${purchases(ai.asked)} with AI…`
            : ai.status === 'done'
              ? `AI sorted ${purchases(ai.sorted)}${ai.unsure ? ` and outlined ${ai.unsure} it wasn’t sure about` : ''}. Check ${ai.sorted === 1 ? 'it' : 'them'} before importing.`
              : ai.status === 'failed'
                ? ai.message
                : `${purchases(pending)} ${pending === 1 ? 'is' : 'are'} new to ORORA.`}
        </p>
        {(ai.status === 'idle' || ai.status === 'failed') && pending > 0 && (
          <button type="button" onClick={onSort} className="btn btn-secondary min-h-8 shrink-0 px-3 text-xs">
            {ai.status === 'failed' ? 'Try again' : 'Sort with AI'}
          </button>
        )}
      </div>
      {ai.status === 'idle' && (
        <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 pl-7 text-xs text-foreground-secondary">
          <p>Only their names and amounts are sent, to Claude from Anthropic. You still review every row.</p>
          <label className="flex cursor-pointer items-center gap-1.5">
            <input
              type="checkbox"
              checked={always}
              onChange={(e) => onAlways(e.target.checked)}
              className="size-3.5 accent-[var(--color-accent)]"
            />
            Do this for every statement
          </label>
        </div>
      )}
    </div>
  )
}

export function StatementDialog({
  open,
  dashboard,
  onClose,
  onImported,
}: {
  open: boolean
  dashboard: Dashboard
  onClose: () => void
  /** After a statement is saved (and the dialog has closed): the welcome page moves on from here. */
  onImported?: (statement: Statement) => void
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Upload a statement"
      description="Import transactions from a CSV, OFX or PDF statement. You review everything before it’s saved."
      size="wide"
    >
      {open && <StatementFlow dashboard={dashboard} onClose={onClose} onImported={onImported} />}
    </Dialog>
  )
}

function StatementFlow({
  dashboard: d,
  onClose,
  onImported,
}: {
  dashboard: Dashboard
  onClose: () => void
  onImported?: (statement: Statement) => void
}) {
  const { user, importStatement, removeStatement } = useSpending()
  const { notify } = useToast()
  const inputId = useId()
  const input = useRef<HTMLInputElement>(null)
  const [step, setStep] = useState<'pick' | 'reading' | 'review'>('pick')
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [parsed, setParsed] = useState<ParsedStatement | null>(null)
  const [rows, setRows] = useState<ReviewRow[]>([])
  const [accountName, setAccountName] = useState('')
  const [saving, setSaving] = useState(false)
  const { on: aiOn, sort: aiSort, setSort } = useAiMode()
  const [ai, setAi] = useState<AiSorting>({ status: 'idle' })
  /** Bumped for each statement read (and when AI is turned off), so a late AI answer for an earlier file is ignored. */
  const generation = useRef(0)
  const pending = rows.filter(sortable).length

  // AI turned off mid-review (another tab, the account menu): drop any sort under way; the rows keep their own guesses.
  useEffect(() => {
    if (aiOn) return
    generation.current += 1
    setAi({ status: 'idle' })
  }, [aiOn])

  const included = rows.filter((r) => r.include)
  const totals = useMemo(
    () => ({
      out: included.filter((r) => r.amount < 0).reduce((s, r) => s - r.amount, 0),
      in: included.filter((r) => r.amount > 0).reduce((s, r) => s + r.amount, 0),
    }),
    [included],
  )

  async function read(file: File) {
    setError(null)
    const problem = statementFileProblem(file)
    if (problem) return setError(problem)
    setStep('reading')
    try {
      const statement = await readStatement(file)
      const duplicates = await checkDuplicates(user.id, statement.rows)
      const reviewed = classify(statement.rows, d, duplicates)
      generation.current += 1
      setParsed(statement)
      setAccountName(statement.accountName)
      setRows(reviewed)
      setAi({ status: 'idle' })
      setStep('review')
      if (aiOn && aiSort && reviewed.some(sortable)) void sortRows(reviewed, true)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'We couldn’t read that file.')
      setStep('pick')
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    const files = event.dataTransfer.files
    if (files.length > 1) return setError('One statement at a time, please: drop just one file.')
    const file = files[0]
    if (file) void read(file)
  }

  const update = (key: number, patch: Partial<ReviewRow>) =>
    setRows((prev) => prev.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  /**
   * Ask the AI about the purchases ORORA hasn't seen before. Only their
   * merchant text (long numbers hidden) and amounts are sent; a row the
   * customer has changed meanwhile keeps their choice.
   */
  async function sortRows(current: ReviewRow[], automatic: boolean) {
    const asked = current.filter(sortable)
    if (!asked.length) return
    const mine = generation.current
    setAi({ status: 'running', asked: asked.length })
    try {
      const answers = await sortWithAi(asked, d.merchantIndex)
      if (generation.current !== mine) return
      const byKey = new Map(answers.map((a) => [a.key, a]))
      setRows((prev) =>
        prev.map((r) => {
          const answer = byKey.get(r.key)
          return answer && sortable(r) ? { ...r, category: answer.category, picked: 'ai', confidence: answer.confidence } : r
        }),
      )
      track('statement_ai_sorted', { automatic })
      setAi({ status: 'done', sorted: answers.length, unsure: answers.filter((a) => a.confidence === 'low').length })
    } catch (e) {
      if (generation.current !== mine) return
      // Stopped because AI was turned off: nothing went wrong, so say nothing.
      if (e instanceof ApiError && e.code === 'aborted') return setAi({ status: 'idle' })
      setAi({ status: 'failed', message: e instanceof Error && e.message ? e.message : 'AI sorting isn’t available just now.' })
    }
  }

  async function save() {
    if (!parsed || !included.length) return
    setSaving(true)
    setError(null)
    const id = `st_${shortId()}`
    const institution = parsed.institution
    const statement: Statement = {
      id,
      fileName: parsed.fileName,
      format: parsed.format,
      institution,
      account: {
        // Statements for the same account (bank + last four digits) share one account.
        id: `stmacc_${slug(institution)}_${parsed.mask}`,
        name: accountName.trim() || parsed.accountName,
        kind: 'cheque',
        mask: parsed.mask,
        balance: null,
        institution,
        origin: 'statement',
      },
      from: parsed.from,
      to: parsed.to,
      imported: included.length,
      uploadedAt: new Date().toISOString(),
    }
    const transactions: Transaction[] = included.map((r, i) => ({
      id: `stm_${id.slice(3)}_${i}`,
      date: r.date,
      merchant: r.merchant,
      description: r.description,
      category: r.category,
      amount: r.amount,
      accountId: statement.account.id,
      source: 'statement',
      statementId: id,
    }))
    try {
      await importStatement(statement, transactions)
      track('statement_imported', { format: parsed.format })
      onClose()
      onImported?.(statement)
      notify({
        message: `Imported ${transactions.length} transactions from ${parsed.fileName}`,
        action: { label: 'Undo', onClick: () => void removeStatement(id) },
      })
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The import didn’t save. Please try again.')
      setSaving(false)
    }
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <DialogBody>
        <FormAlert message={error} />

        {step === 'pick' && (
          <div>
            <label
              htmlFor={inputId}
              onDragOver={(e) => {
                e.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus ${
                dragging ? 'border-accent bg-accent-bg' : 'border-border-control hover:border-accent hover:bg-surface'
              }`}
            >
              <Icon name="upload" className="size-8 text-accent-text" />
              <span className="font-semibold text-ink">Drop a statement here, or choose a file</span>
              <span className="text-sm text-foreground-secondary">CSV, OFX/QFX or PDF · up to 5 MB</span>
              <input
                ref={input}
                id={inputId}
                data-autofocus
                type="file"
                accept={STATEMENT_ACCEPT}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0]
                  if (file) void read(file)
                  e.target.value = ''
                }}
              />
            </label>
            <div className="mt-4 rounded-control bg-surface p-3 text-sm text-foreground-secondary">
              <p className="font-semibold text-ink">Where to find one</p>
              <p className="mt-0.5">
                In your bank’s online banking or app, look for <em>Statements</em> or <em>Transaction history</em> and choose
                CSV (best), OFX or PDF.{' '}
                <button type="button" onClick={() => void read(sampleCsv())} className="font-semibold text-accent-text hover:underline">
                  Try a sample statement
                </button>
              </p>
            </div>
          </div>
        )}

        {step === 'reading' && (
          <div className="flex flex-col items-center py-12 text-center" aria-busy="true">
            <Icon name="refresh" className="size-8 animate-spin text-accent-text" />
            <p className="mt-3 font-semibold text-ink">Reading your statement…</p>
            <p className="text-sm text-foreground-secondary">Finding transactions and checking for ones you already have.</p>
          </div>
        )}

        {step === 'review' && parsed && (
          <div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-48 flex-1 text-sm font-semibold text-ink">
                Account name
                <input className="field-input mt-1 min-h-10 py-2" value={accountName} maxLength={60} onChange={(e) => setAccountName(e.target.value)} />
              </label>
              <p className="text-sm text-foreground-secondary">
                {parsed.institution} ·· {parsed.mask}
                <br />
                {formatRange({ from: parsed.from, to: parsed.to })} · {parsed.format.toUpperCase()}
              </p>
            </div>
            {parsed.warnings.length > 0 && (
              <ul className="mt-3 rounded-control bg-warning-soft px-3 py-2 text-xs text-warning-text">
                {parsed.warnings.map((w) => (
                  <li key={w} className="flex gap-1.5">
                    <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" />
                    {w}
                  </li>
                ))}
              </ul>
            )}

            {aiOn && (pending > 0 || ai.status !== 'idle') && (
              <AiSortBar
                ai={ai}
                pending={pending}
                always={aiSort}
                onAlways={(always) => setSort(always, 'statement')}
                onSort={() => void sortRows(rows, false)}
              />
            )}

            <table className="mt-3 w-full table-fixed text-sm">
              <caption className="sr-only">Transactions found in {parsed.fileName}</caption>
              <thead className="sticky -top-4 z-10 bg-card text-left text-xs text-foreground-secondary">
                <tr className="border-b border-border-light">
                  <th scope="col" className="w-9 py-2">
                    <input
                      type="checkbox"
                      aria-label="Include all"
                      checked={rows.length > 0 && rows.every((r) => r.include)}
                      onChange={(e) => setRows((prev) => prev.map((r) => ({ ...r, include: e.target.checked })))}
                      className="size-4 accent-[var(--color-accent)]"
                    />
                  </th>
                  <th scope="col" className="w-16 py-2 font-semibold">Date</th>
                  <th scope="col" className="py-2 font-semibold">Description</th>
                  <th scope="col" className="w-36 py-2 font-semibold">Category</th>
                  <th scope="col" className="w-28 py-2 text-right font-semibold">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light">
                {rows.map((r) => (
                  <tr key={r.key} className={r.include ? '' : 'opacity-55'}>
                    <td className="py-1.5">
                      <input
                        type="checkbox"
                        checked={r.include}
                        onChange={(e) => update(r.key, { include: e.target.checked })}
                        aria-label={`Include ${r.merchant} on ${formatDay(r.date)}`}
                        className="size-4 accent-[var(--color-accent)]"
                      />
                    </td>
                    <td className="num py-1.5 text-xs text-foreground-secondary">{formatDay(r.date)}</td>
                    <td className="py-1.5 pr-2">
                      <p className="truncate font-semibold text-ink">{r.merchant}</p>
                      <p className="truncate text-xs text-foreground-muted">
                        {r.duplicate ? (
                          <span className="font-semibold text-warning-text">Already in ORORA · skipped</span>
                        ) : (
                          r.description
                        )}
                      </p>
                    </td>
                    <td className="py-1.5 pr-2">
                      {r.amount > 0 ? (
                        <span className="text-xs text-foreground-secondary">{CATEGORY_LABELS.income}</span>
                      ) : (
                        <div className="flex items-center gap-1">
                          <Select
                            variant="quiet"
                            size="sm"
                            aria-label={`Category for ${r.merchant}`}
                            label="Categories"
                            value={r.category}
                            onChange={(next) => update(r.key, { category: next as SpendingCategory, picked: 'you', confidence: undefined })}
                            options={SPENDING_CATEGORIES.map((c) => ({ value: c, label: CATEGORY_LABELS[c] }))}
                            className={`min-w-0 flex-1 ${isSure(r) ? '' : 'border-warning text-warning-text'}`}
                          />
                          {/* A slot on every row once AI has sorted any, so the dropdowns stay in line. */}
                          {r.picked === 'ai' ? (
                            <Icon
                              name="sparkle"
                              className="size-3.5 shrink-0 text-accent-text"
                              title={r.confidence === 'low' ? 'Sorted by AI, unsure: check it' : `Sorted by AI (${r.confidence} confidence)`}
                            />
                          ) : (
                            ai.status === 'done' && <span aria-hidden="true" className="size-3.5 shrink-0" />
                          )}
                        </div>
                      )}
                    </td>
                    <td className={`num py-1.5 text-right font-semibold whitespace-nowrap ${r.amount > 0 ? 'text-success-text' : 'text-ink'}`}>
                      {formatSignedMoney(r.amount)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {rows.some((r) => !isSure(r)) && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-warning-text">
                <Icon name="alert" className="size-3.5" />
                Categories outlined in amber were a guess. Check them before importing.
              </p>
            )}
          </div>
        )}
      </DialogBody>

      <DialogFooter>
        {step === 'review' && (
          <p className="mr-auto text-xs text-foreground-secondary">
            {included.length} of {rows.length} selected · {formatMoney(totals.out)} out · {formatMoney(totals.in)} in
          </p>
        )}
        <button type="button" onClick={onClose} className="btn btn-ghost px-4">
          Cancel
        </button>
        {step === 'review' && (
          <>
            <button type="button" onClick={() => setStep('pick')} className="btn btn-secondary px-4">
              Choose another
            </button>
            <button type="button" onClick={() => void save()} disabled={saving || included.length === 0} className="btn btn-primary px-5">
              {saving ? 'Importing…' : `Import ${included.length}`}
            </button>
          </>
        )}
      </DialogFooter>
    </div>
  )
}
