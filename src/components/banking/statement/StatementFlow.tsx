import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { useCallback, useEffect, useId, useMemo, useRef, useState, type DragEvent } from 'react'
import { DialogBody } from '~/components/ui/DialogBody'
import { DialogFooter } from '~/components/ui/DialogFooter'
import { FormAlert } from '~/components/ui/FormAlert'
import { Icon } from '~/components/ui/Icon'
import { useAiMode } from '~/hooks/useAiMode'
import { useSafeAction } from '~/hooks/useSafeAction'
import { useSpending } from '~/hooks/useSpending'
import { useToast } from '~/hooks/useToast'
import { sortWithAi } from '~/lib/ai/client'
import { track } from '~/lib/analytics'
import { ApiError } from '~/lib/api'
import { readStatement } from '~/lib/banking/client'
import { STATEMENT_ACCEPT, type ParsedStatement } from '~/lib/banking/schema'
import { formatRange } from '~/lib/dates'
import { formatMoney } from '~/lib/money'
import { checkDuplicates } from '~/lib/spending/client'
import type { Dashboard } from '~/lib/spending/insights'
import type { Statement, Transaction } from '~/lib/spending/schema'
import * as messages from '~/paraglide/messages.js'
import type { AiSorting } from './ai-sorting'
import { AiSortBar } from './AiSortBar'
import { classifyRows, isSure, sortable, type ReviewRow } from './review-rows'
import { ReviewLine } from './ReviewLine'
import { sampleCsv } from './sample-csv'
import { statementFileProblem } from './statement-file'

const shortId = () => crypto.randomUUID().replaceAll('-', '').slice(0, 12)
const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '').slice(0, 16) || 'bank'

export function StatementFlow({
  dashboard,
  onClose,
  onImported,
}: {
  dashboard: Dashboard
  onClose: () => void
  onImported?: (statement: Statement) => void
}) {
  const { user, importStatement, removeStatement } = useSpending()
  const { notify } = useToast()
  const safely = useSafeAction()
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
  // Bumped per statement and when AI turns off, so a late answer for an earlier file is ignored.
  const generation = useRef(0)
  const pending = rows.filter(sortable).length

  // AI turned off mid-review: drop any sort under way; the rows keep their own guesses.
  useEffect(() => {
    if (aiOn) return
    generation.current += 1
    setAi({ status: 'idle' })
  }, [aiOn])

  const included = useMemo(() => rows.filter((row) => row.include), [rows])
  const totals = useMemo(
    () => ({
      out: included.filter((row) => row.amount < 0).reduce((total, row) => total - row.amount, 0),
      in: included.filter((row) => row.amount > 0).reduce((total, row) => total + row.amount, 0),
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
      const reviewed = classifyRows(statement.rows, dashboard, duplicates)
      generation.current += 1
      setParsed(statement)
      setAccountName(statement.accountName)
      setRows(reviewed)
      setAi({ status: 'idle' })
      setStep('review')
      if (aiOn && aiSort && reviewed.some(sortable)) void sortRows(reviewed, true)
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : messages.banking_statement_read_error())
      setStep('pick')
    }
  }

  function onDrop(event: DragEvent) {
    event.preventDefault()
    setDragging(false)
    const files = event.dataTransfer.files
    if (files.length > 1) return setError(messages.banking_statement_one_file())
    const file = files[0]
    if (file) void read(file)
  }

  // Stable, so a change to one row leaves the others alone (ReviewLine is memoised).
  const update = useCallback(
    (key: number, patch: Partial<ReviewRow>) => setRows((previous) => previous.map((row) => (row.key === key ? { ...row, ...patch } : row))),
    [],
  )

  // Only merchant text (long numbers hidden) and amounts are sent; a row changed meanwhile keeps its choice.
  async function sortRows(current: ReviewRow[], automatic: boolean) {
    const asked = current.filter(sortable)
    if (!asked.length) return
    const mine = generation.current
    setAi({ status: 'running', asked: asked.length })
    try {
      const answers = await sortWithAi(asked, dashboard.merchantIndex)
      if (generation.current !== mine) return
      const byKey = new Map(answers.map((answer) => [answer.key, answer]))
      setRows((previous) =>
        previous.map((row) => {
          const answer = byKey.get(row.key)
          return answer && sortable(row) ? { ...row, category: answer.category, picked: 'ai', confidence: answer.confidence } : row
        }),
      )
      track('statement_ai_sorted', { automatic })
      setAi({ status: 'done', sorted: answers.length, unsure: answers.filter((answer) => answer.confidence === 'low').length })
    } catch (failure) {
      if (generation.current !== mine) return
      // Stopped because AI was turned off: nothing went wrong, so say nothing.
      if (failure instanceof ApiError && failure.code === 'aborted') return setAi({ status: 'idle' })
      setAi({ status: 'failed', message: failure instanceof Error && failure.message ? failure.message : messages.banking_statement_ai_unavailable() })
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
        // Statements for the same bank and last four digits share one account.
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
    const transactions: Transaction[] = included.map((row, i) => ({
      id: `stm_${id.slice(3)}_${i}`,
      date: row.date,
      merchant: row.merchant,
      description: row.description,
      category: row.category,
      amount: row.amount,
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
        message: messages.banking_toast_statement_imported({ count: transactions.length, fileName: parsed.fileName }),
        action: { label: messages.common_undo(), onClick: () => void safely(() => removeStatement(id)) },
      })
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : messages.banking_statement_save_error())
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
              onDragOver={(event) => {
                event.preventDefault()
                setDragging(true)
              }}
              onDragLeave={() => setDragging(false)}
              onDrop={onDrop}
              className={`flex cursor-pointer flex-col items-center justify-center gap-2 rounded-card border-2 border-dashed px-6 py-10 text-center transition-colors has-[:focus-visible]:outline-3 has-[:focus-visible]:outline-focus ${
                dragging ? 'border-accent bg-accent-bg' : 'border-border-control hover:border-accent hover:bg-surface'
              }`}
            >
              <Icon name="upload" className="size-8 text-accent-text" />
              <span className="font-semibold text-ink">{messages.banking_statement_drop_title()}</span>
              <span className="text-sm text-foreground-secondary">{messages.banking_statement_drop_hint()}</span>
              <input
                ref={input}
                id={inputId}
                data-autofocus
                type="file"
                accept={STATEMENT_ACCEPT}
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  if (file) void read(file)
                  event.target.value = ''
                }}
              />
            </label>
            <div className="mt-4 rounded-control bg-surface p-3 text-sm text-foreground-secondary">
              <p className="font-semibold text-ink">{messages.banking_statement_help_title()}</p>
              <p className="mt-0.5">
                <ParaglideMessage message={messages.banking_statement_help_body} markup={{ em: ({ children }) => <em>{children}</em> }} />{' '}
                <button type="button" onClick={() => void read(sampleCsv())} className="font-semibold text-accent-text hover:underline">
                  {messages.banking_statement_try_sample()}
                </button>
              </p>
            </div>
          </div>
        )}

        {step === 'reading' && (
          <div className="flex flex-col items-center py-12 text-center" aria-busy="true">
            <Icon name="refresh" className="size-8 animate-spin text-accent-text" />
            <p className="mt-3 font-semibold text-ink">{messages.banking_statement_reading_title()}</p>
            <p className="text-sm text-foreground-secondary">{messages.banking_statement_reading_body()}</p>
          </div>
        )}

        {step === 'review' && parsed && (
          <div>
            <div className="flex flex-wrap items-end gap-3">
              <label className="min-w-48 flex-1 text-sm font-semibold text-ink">
                {messages.banking_statement_account_name_label()}
                <input className="field-input mt-1 min-h-10 py-2" value={accountName} maxLength={60} onChange={(event) => setAccountName(event.target.value)} />
              </label>
              <p className="text-sm text-foreground-secondary">
                {parsed.institution} ·· {parsed.mask}
                <br />
                {formatRange({ from: parsed.from, to: parsed.to })} · {parsed.format.toUpperCase()}
              </p>
            </div>
            {parsed.warnings.length > 0 && (
              <ul className="mt-3 rounded-control bg-warning-soft px-3 py-2 text-xs text-warning-text">
                {parsed.warnings.map((warning) => (
                  <li key={warning} className="flex gap-1.5">
                    <Icon name="alert" className="mt-0.5 size-3.5 shrink-0" />
                    {warning}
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
              <caption className="sr-only">{messages.banking_statement_table_caption({ fileName: parsed.fileName })}</caption>
              <thead className="sticky -top-4 z-10 bg-card text-left text-xs text-foreground-secondary">
                <tr className="border-b border-border-light">
                  <th scope="col" className="w-9 py-2">
                    <input
                      type="checkbox"
                      aria-label={messages.banking_statement_include_all_label()}
                      checked={rows.length > 0 && rows.every((row) => row.include)}
                      onChange={(event) => setRows((previous) => previous.map((row) => ({ ...row, include: event.target.checked })))}
                      className="size-4 accent-[var(--color-accent)]"
                    />
                  </th>
                  <th scope="col" className="w-16 py-2 font-semibold">{messages.banking_statement_column_date()}</th>
                  <th scope="col" className="py-2 font-semibold">{messages.banking_statement_column_description()}</th>
                  <th scope="col" className="w-36 py-2 font-semibold">{messages.banking_statement_column_category()}</th>
                  <th scope="col" className="w-28 py-2 text-right font-semibold">{messages.banking_statement_column_amount()}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border-light">
                {rows.map((row) => (
                  <ReviewLine key={row.key} row={row} aiSlot={ai.status === 'done'} onUpdate={update} />
                ))}
              </tbody>
            </table>
            {rows.some((row) => !isSure(row)) && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-warning-text">
                <Icon name="alert" className="size-3.5" />
                {messages.banking_statement_guess_note()}
              </p>
            )}
          </div>
        )}
      </DialogBody>

      <DialogFooter>
        {step === 'review' && (
          <p className="mr-auto text-xs text-foreground-secondary">
            {messages.banking_statement_summary({
              selected: included.length,
              total: rows.length,
              moneyOut: formatMoney(totals.out),
              moneyIn: formatMoney(totals.in),
            })}
          </p>
        )}
        <button type="button" onClick={onClose} className="btn btn-ghost px-4">
          {messages.common_cancel()}
        </button>
        {step === 'review' && (
          <>
            <button type="button" onClick={() => setStep('pick')} className="btn btn-secondary px-4">
              {messages.banking_statement_choose_another()}
            </button>
            <button type="button" onClick={() => void save()} disabled={saving || included.length === 0} className="btn btn-primary px-5">
              {saving ? messages.banking_statement_importing() : messages.banking_statement_import({ count: included.length })}
            </button>
          </>
        )}
      </DialogFooter>
    </div>
  )
}
