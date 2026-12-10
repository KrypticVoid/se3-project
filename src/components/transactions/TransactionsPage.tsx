import { ParaglideMessage } from '@inlang/paraglide-js-react'
import { getRouteApi } from '@tanstack/react-router'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { EmptyState } from '~/components/ui/EmptyState'
import { useAskOrora } from '~/hooks/useAskOrora'
import { useCompact } from '~/hooks/useCompact'
import { useRowsThatFit } from '~/hooks/useRowsThatFit'
import { useDashboard } from '~/hooks/useDashboard'
import { formatCount, formatMoneyWhole } from '~/lib/money'
import { usePreferences } from '~/hooks/usePreferences'
import { setPreferences } from '~/lib/preferences'
import { pageForFirstRow, pageWindow } from '~/lib/row-fit'
import { isSpendingCategory } from '~/lib/spending/categories'
import { filterTransactions, sortTransactions, type SortKey } from '~/lib/spending/transaction-filters'
import * as messages from '~/paraglide/messages.js'
import { FilterControls } from './FilterControls'
import { Filters } from './Filters'
import { NoTransactionsYet } from './NoTransactionsYet'
import { Pager } from './Pager'
import { QuietPeriod } from './QuietPeriod'
import { ResultCount } from './ResultCount'
import { RowsPerPageSelect } from './RowsPerPageSelect'
import { TransactionList } from './TransactionList'
import { TransactionSheet } from './transaction-sheet/TransactionSheet'
import { TransactionTable } from './TransactionTable'

const routeApi = getRouteApi('/dashboard/transactions')

export function TransactionsPage() {
  const d = useDashboard()
  const search = routeApi.useSearch()
  const navigate = routeApi.useNavigate()
  // Phones fit as many one-tap rows as the screen holds, so nothing scrolls; the pager turns pages.
  const compact = useCompact()
  const { enabled: askShown } = useAskOrora()
  const wide = !compact
  const { rowsPerPage } = usePreferences()
  const { q = '', category, flow, account, source, sort = 'date', dir = 'desc', page = 1 } = search
  const [query, setQuery] = useState(q)
  // Looked up fresh, so a change made in the sheet shows at once.
  const [openId, setOpenId] = useState<string | null>(null)
  const opened = openId ? (d.transactions.find((t) => t.id === openId) ?? null) : null

  // The page handles its own scrolling, so the router neither jumps to the top nor restores a position.
  const update = (patch: Partial<typeof search>) =>
    void navigate({
      search: (prev) => ({ ...prev, page: undefined, ...patch }),
      replace: true,
      resetScroll: false,
    })

  // Results update as you type; the URL catches up after a short pause.
  useEffect(() => {
    const id = setTimeout(() => {
      if (query !== q) update({ q: query.trim() || undefined })
    }, 250)
    return () => clearTimeout(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps -- following q would type the old search back in
  }, [query])

  const filtered = useMemo(
    () => sortTransactions(filterTransactions(d.transactions, { query, category, flow, account, source }), sort, dir),
    [d.transactions, query, category, flow, account, source, sort, dir],
  )

  const sectionRef = useRef<HTMLElement>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const [measureList, fit] = useRowsThatFit(compact)
  const setListNode = useCallback(
    (node: HTMLDivElement | null) => {
      listRef.current = node
      measureList(node)
    },
    [measureList],
  )

  const pageSize = compact ? fit : rowsPerPage
  const { pages, current, first } = pageWindow(filtered.length, pageSize, page)
  const visible = filtered.slice(first, first + pageSize)

  // Phones: on a re-fit, open the page holding the row that was on top. No deps, so it sees every change.
  const top = useRef<{ size: number; anchor: number; from: number | null } | null>(null)
  useLayoutEffect(() => {
    const t = top.current
    if (!t) {
      top.current = { size: pageSize, anchor: first, from: null }
      return
    }
    // A re-fit's page is on its way to the address: wait for it.
    if (t.from !== null) {
      if (page === t.from) return
      t.from = null
    }
    if (compact && t.size !== pageSize) {
      const target = pageForFirstRow(t.anchor, pageSize)
      t.size = pageSize
      // Against the address, not just the page on show, so it never keeps a page past the end.
      if (target !== page) {
        t.from = page
        update({ page: target > 1 ? target : undefined })
      }
      return
    }
    t.size = pageSize
    if (pageForFirstRow(t.anchor, pageSize) !== current) t.anchor = first
  })

  // A new page starts at its first row; phones scroll the whole page, so bring the search bar back too.
  const shownPage = useRef(current)
  useEffect(() => {
    if (shownPage.current === current) return
    shownPage.current = current
    listRef.current?.scrollTo({ top: 0 })
    const section = sectionRef.current
    const scroller = section?.closest<HTMLElement>('[data-page-scroller]')
    if (!section || !scroller) return
    const above = section.getBoundingClientRect().top - scroller.getBoundingClientRect().top
    if (above < 0) scroller.scrollTop += above
  }, [current])
  const moneyOut = filtered.filter((t) => t.amount < 0 && isSpendingCategory(t.category)).reduce((s, t) => s - t.amount, 0)
  const moneyIn = filtered.filter((t) => t.amount > 0 && t.category === 'income').reduce((s, t) => s + t.amount, 0)
  const activeFilters = [category, flow, account, source].filter(Boolean).length + (query.trim() ? 1 : 0)

  const toggleSort = (key: SortKey) =>
    update(
      sort === key
        ? { sort: key === 'date' && dir === 'asc' ? undefined : key, dir: dir === 'desc' ? 'asc' : undefined }
        : { sort: key === 'date' ? undefined : key, dir: key === 'merchant' ? 'asc' : undefined },
    )

  const clearAll = () => {
    setQuery('')
    update({ q: undefined, category: undefined, flow: undefined, account: undefined, source: undefined })
  }

  if (d.empty) return <NoTransactionsYet />

  return (
    <section ref={sectionRef} aria-labelledby="transactions-title" className="flex min-h-0 flex-col border-t border-border-light max-lg:flex-1">
      <h2 id="transactions-title" className="sr-only">
        {messages.transactions_title_with_period({ period: d.window.label })}
      </h2>

      <Filters
        query={query}
        onQuery={setQuery}
        activeCount={activeFilters}
        onClear={clearAll}
        controls={<FilterControls category={category} flow={flow} account={account} source={source} onChange={update} />}
      />

      {/* Phones: measured for the rows that fit; it only scrolls when too short for the minimum. */}
      <div
        ref={setListNode}
        tabIndex={-1}
        // The table's header sticks to the top, so only the bottom edge fades.
        data-fade="bottom"
        className={`min-h-0 focus-visible:outline-offset-[-3px] ${compact ? 'flex-1 overflow-y-auto overscroll-contain' : 'scroll-area'}`}
        aria-label={messages.transactions_list_label()}
      >
        {visible.length === 0 ? (
          d.transactions.length === 0 ? (
            <QuietPeriod />
          ) : (
            <EmptyState
              illustration="magnifier"
              title={messages.transactions_no_match_title()}
              action={
                activeFilters > 0 && (
                  <button type="button" onClick={clearAll} className="btn btn-secondary px-4 text-sm">
                    {messages.transactions_no_match_clear_button()}
                  </button>
                )
              }
            >
              {messages.transactions_no_match_body()}
            </EmptyState>
          )
        ) : wide ? (
          <TransactionTable rows={visible} sort={sort} dir={dir} onSort={toggleSort} onOpen={setOpenId} />
        ) : (
          <TransactionList rows={visible} onOpen={setOpenId} />
        )}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border-light px-5 py-3 sm:px-7 lg:px-9">
        <ResultCount count={filtered.length} />
        <p className="text-xs text-foreground-secondary sm:text-sm">
          <ParaglideMessage
            message={messages.transactions_footer_count}
            inputs={{ count: filtered.length, shown: formatCount(filtered.length) }}
            markup={{ num: ({ children }) => <span className="font-semibold text-ink">{children}</span> }}
          />
          <span className="hidden sm:inline">
            {moneyOut > 0 && <> · {messages.transactions_footer_money_out({ amount: formatMoneyWhole(moneyOut) })}</>}
            {moneyIn > 0 && <> · {messages.transactions_footer_money_in({ amount: formatMoneyWhole(moneyIn) })}</>}
          </span>
          {/* Phones: the pager says where you are, and the screen decides the page length. */}
          {filtered.length > 0 && !compact && (
            <span className="text-foreground-muted">
              {' '}
              · {messages.transactions_footer_showing({ from: first + 1, to: first + visible.length })}
            </span>
          )}
        </p>
        {/* Phones keep the pager's height even with one page, so the rows' room (and the fit) holds still; Ask ORORA's launcher has the corner. */}
        <div className={`flex flex-wrap items-center gap-x-5 gap-y-2 max-lg:min-h-11 ${askShown ? 'lg:pr-7' : ''}`}>
          {!compact && (
            <RowsPerPageSelect
              value={rowsPerPage}
              onChange={(next) => {
                setPreferences({ rowsPerPage: next })
                update({})
              }}
            />
          )}
          {pages > 1 && <Pager current={current} pages={pages} onPage={(p) => update({ page: p > 1 ? p : undefined })} />}
        </div>
      </footer>

      <TransactionSheet
        transaction={opened}
        onClose={() => setOpenId(null)}
        // The row is gone: park focus on the list, so keyboard users aren't dropped to the top.
        onRemoved={() => listRef.current?.focus()}
      />
    </section>
  )
}
