import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { z } from "zod";
import { StatementDialog } from "~/components/banking/StatementDialog";
import { CategoryPicker } from "~/components/dashboard/CategoryPicker";
import { EmptyState } from "~/components/dashboard/parts";
import { useQuickAdd } from "~/components/dashboard/QuickAdd";
import {
  showDescription,
  TransactionSheet,
} from "~/components/dashboard/TransactionSheet";
import Dialog, { DialogBody, DialogFooter } from "~/components/ui/Dialog";
import { CategoryIcon, Icon } from "~/components/ui/Icon";
import { Select } from "~/components/ui/Select";
import { useCompact } from "~/hooks/useMediaQuery";
import { useDashboard, useSpending } from "~/hooks/useSpending";
import { formatDay, formatWeekday } from "~/lib/dates";
import { formatCount, formatMoneyWhole, formatSignedMoney } from "~/lib/money";
import {
  ROWS_PER_PAGE,
  setPreferences,
  usePreferences,
  type RowsPerPage,
} from "~/lib/preferences";
import {
  accountLabel,
  MANUAL_ACCOUNT_ID,
  MANUAL_ACCOUNT_LABEL,
} from "~/lib/spending/accounts";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  categorySchema,
  isSpendingCategory,
} from "~/lib/spending/categories";
import type { DashboardTransaction } from "~/lib/spending/insights";
import { pageForFirstRow, pageWindow, rowsThatFit } from "~/lib/row-fit";

const sorts = ["date", "amount", "merchant"] as const;
type SortKey = (typeof sorts)[number];

export const Route = createFileRoute("/dashboard/transactions")({
  head: () => ({ meta: [{ title: "Transactions · ORORA" }] }),
  // Every filter lives in the URL, so a filtered view can be bookmarked or shared.
  validateSearch: z.object({
    q: z.string().max(80).optional().catch(undefined),
    category: categorySchema.optional().catch(undefined),
    flow: z.enum(["out", "in", "moves"]).optional().catch(undefined),
    account: z.string().max(64).optional().catch(undefined),
    source: z.enum(["bank", "manual", "statement"]).optional().catch(undefined),
    sort: z.enum(sorts).optional().catch(undefined),
    dir: z.enum(["asc", "desc"]).optional().catch(undefined),
    page: z.number().int().min(1).optional().catch(undefined),
  }),
  component: TransactionsPage,
});

const FLOW_LABELS = {
  out: "Money out",
  in: "Money in",
  moves: "Savings & debt",
} as const;

const SOURCE_LABELS = {
  bank: "From the bank",
  manual: "Added by me",
  statement: "From statements",
} as const;
type Source = keyof typeof SOURCE_LABELS;
const sourceOf = (t: DashboardTransaction): Source => t.source ?? "bank";

/** The quiet word after a row's date for anything that didn't come from a bank. */
const MARKERS: Partial<Record<Source, string>> = {
  manual: "added by you",
  statement: "imported",
};

/**
 * What someone typed as (the start of) an amount, as "1234.56": spaces, the R
 * and a thousands separator go, and the last comma or point is the decimal, so
 * "1 234,56", "1,234.56" and "1.234,56" all find R 1 234,56.
 */
function typedAmountOf(needle: string): string {
  const bare = needle.replace(/[\s\u00a0\u202fr]/g, "");
  const last = Math.max(bare.lastIndexOf(","), bare.lastIndexOf("."));
  if (last === -1) return bare;
  const whole = bare.slice(0, last).replace(/[.,]/g, "");
  return `${whole}.${bare.slice(last + 1)}`;
}

function matches(t: DashboardTransaction, needle: string) {
  if (!needle) return true;
  const amount = (Math.abs(t.amount) / 100).toFixed(2);
  const typedAmount = typedAmountOf(needle);
  return (
    t.merchant.toLowerCase().includes(needle) ||
    t.description.toLowerCase().includes(needle) ||
    CATEGORY_LABELS[t.category].toLowerCase().includes(needle) ||
    (/^\d+([.]\d*)?$/.test(typedAmount) && amount.startsWith(typedAmount))
  );
}

/** A phone row: h-16 (4rem), with a 1px hairline between rows. */
const ROW_REM = 4;
const ROW_DIVIDER = 1;
/** However short the screen, a page shows at least this many rows (they scroll if they must). */
const MIN_ROWS = 3;

/**
 * How many phone rows fit the list's room, kept live: it changes with the
 * window, a turn of the phone, the filter bar wrapping or a banner above it.
 * Measured before paint, so a page never shows the wrong number of rows.
 */
function useRowsThatFit(enabled: boolean) {
  const [node, setNode] = useState<HTMLElement | null>(null);
  const [room, setRoom] = useState({ height: 0, row: ROW_REM * 16 });
  useLayoutEffect(() => {
    if (!node || !enabled) return;
    const measure = () => {
      const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
      const next = { height: Math.floor(node.getBoundingClientRect().height), row: ROW_REM * rem };
      setRoom((prev) => (prev.height === next.height && prev.row === next.row ? prev : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [node, enabled]);
  const fit = rowsThatFit(room.height, room.row, MIN_ROWS, ROW_DIVIDER);
  return [setNode, fit] as const;
}

function TransactionsPage() {
  const d = useDashboard();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  // Large screens: the table, a chosen number of rows per page, scrolling inside itself when
  // longer than the room. Phones and small tablets: one-tap rows, as many to a page as fit the
  // screen, so neither the page nor the list ever scrolls (the pager turns pages instead).
  const compact = useCompact();
  const wide = !compact;
  const { rowsPerPage } = usePreferences();
  const {
    q = "",
    category,
    flow,
    account,
    source,
    sort = "date",
    dir = "desc",
    page = 1,
  } = search;
  const [query, setQuery] = useState(q);
  /** The transaction whose details are open; looked up fresh, so a change made in the sheet shows at once. */
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = openId
    ? (d.transactions.find((t) => t.id === openId) ?? null)
    : null;

  // Same page, new filters or page number: the page handles its own scrolling (see below),
  // so the router neither jumps to the top nor puts back an old scroll position.
  const update = (patch: Partial<typeof search>) =>
    void navigate({
      search: (prev) => ({ ...prev, page: undefined, ...patch }),
      replace: true,
      resetScroll: false,
    });

  // Results update as you type; the URL catches up after a short pause.
  useEffect(() => {
    const id = setTimeout(() => {
      if (query !== q) update({ q: query.trim() || undefined });
    }, 250);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = d.transactions.filter(
      (t) =>
        (!category || t.category === category) &&
        (!flow ||
          (flow === "moves"
            ? t.category === "savings" || t.category === "debt"
            : flow === "in"
              ? t.amount > 0 && t.category === "income"
              : t.amount < 0 && isSpendingCategory(t.category))) &&
        (!account || t.accountId === account) &&
        (!source || sourceOf(t) === source) &&
        matches(t, needle),
    );
    const factor = dir === "asc" ? 1 : -1;
    const compare: Record<
      SortKey,
      (a: DashboardTransaction, b: DashboardTransaction) => number
    > = {
      date: (a, b) => a.date.localeCompare(b.date) || a.id.localeCompare(b.id),
      amount: (a, b) => Math.abs(a.amount) - Math.abs(b.amount),
      merchant: (a, b) => a.merchant.localeCompare(b.merchant),
    };
    return [...list].sort((a, b) => factor * compare[sort](a, b));
  }, [d.transactions, query, category, flow, account, source, sort, dir]);

  const sectionRef = useRef<HTMLElement>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [measureList, fit] = useRowsThatFit(compact);
  const setListNode = useCallback(
    (node: HTMLDivElement | null) => {
      listRef.current = node;
      measureList(node);
    },
    [measureList],
  );

  // Large screens: a short page by default (the customer can choose a longer one), so the list ends
  // well before the bottom of a tall screen. Phones: what fits.
  const pageSize = compact ? fit : rowsPerPage;
  const { pages, current, first } = pageWindow(filtered.length, pageSize, page);
  const visible = filtered.slice(first, first + pageSize);

  // Phones: when the fit changes (a turn of the phone, the filter bar wrapping, the sync line
  // showing for a moment), stay with the row the reader had on top: open the page that holds it
  // rather than the same page number. That row is kept across re-fits, so a fit that shrinks and
  // grows back returns to the same page. Paging, a filter or a new period puts a new row on top.
  // Runs after every render, so it sees each change.
  const top = useRef<{ size: number; anchor: number; from: number | null } | null>(null);
  useLayoutEffect(() => {
    const t = top.current;
    if (!t) {
      top.current = { size: pageSize, anchor: first, from: null };
      return;
    }
    // A re-fit's page is on its way to the address: wait for it.
    if (t.from !== null) {
      if (page === t.from) return;
      t.from = null;
    }
    if (compact && t.size !== pageSize) {
      const target = pageForFirstRow(t.anchor, pageSize);
      t.size = pageSize;
      // Against the address, not just the page on show, so it never keeps a page past the end.
      if (target !== page) {
        t.from = page;
        update({ page: target > 1 ? target : undefined });
      }
      return;
    }
    t.size = pageSize;
    if (pageForFirstRow(t.anchor, pageSize) !== current) t.anchor = first;
  });

  // A new page starts at its first row, once it has rendered: the list scrolls inside itself on
  // large screens, and on phones the whole page scrolls, so bring the search bar back to the top.
  const shownPage = useRef(current);
  useEffect(() => {
    if (shownPage.current === current) return;
    shownPage.current = current;
    listRef.current?.scrollTo({ top: 0 });
    const section = sectionRef.current;
    const scroller = section?.closest<HTMLElement>("[data-page-scroller]");
    if (!section || !scroller) return;
    const above = section.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
    if (above < 0) scroller.scrollTop += above;
  }, [current]);
  const moneyOut = filtered
    .filter((t) => t.amount < 0 && isSpendingCategory(t.category))
    .reduce((s, t) => s - t.amount, 0);
  const moneyIn = filtered
    .filter((t) => t.amount > 0 && t.category === "income")
    .reduce((s, t) => s + t.amount, 0);
  const activeFilters =
    [category, flow, account, source].filter(Boolean).length +
    (query.trim() ? 1 : 0);

  const toggleSort = (key: SortKey) =>
    update(
      sort === key
        ? {
            sort: key === "date" && dir === "asc" ? undefined : key,
            dir: dir === "desc" ? "asc" : undefined,
          }
        : {
            sort: key === "date" ? undefined : key,
            dir: key === "merchant" ? "asc" : undefined,
          },
    );

  // Filters only where they'd offer a choice: one account or one source has nothing to narrow
  // (an active one stays, so it can be cleared).
  const accountOptions = [
    ...d.accounts.map((a) => ({
      value: a.id,
      label: `${a.name} ·· ${a.mask}`,
    })),
    ...(d.transactions.some((t) => t.accountId === MANUAL_ACCOUNT_ID)
      ? [{ value: MANUAL_ACCOUNT_ID, label: MANUAL_ACCOUNT_LABEL }]
      : []),
  ];
  const sources = (Object.keys(SOURCE_LABELS) as Source[]).filter((s) =>
    d.transactions.some((t) => sourceOf(t) === s),
  );

  const clearAll = () => {
    setQuery("");
    update({
      q: undefined,
      category: undefined,
      flow: undefined,
      account: undefined,
      source: undefined,
    });
  };

  // Nothing at all yet (a new account, or every bank removed): one calm way in, no filters or totals.
  if (d.empty) return <NoTransactionsYet />;

  return (
    // Large screens: as tall as its rows, not the screen; a page that's longer than the space scrolls
    // inside, under a header that stays put. Phones: the rest of the screen, with the pager at its foot.
    <section
      ref={sectionRef}
      aria-labelledby="transactions-title"
      className="flex min-h-0 flex-col border-t border-border-light max-lg:flex-1"
    >
      <h2 id="transactions-title" className="sr-only">
        Transactions, {d.window.label}
      </h2>

      <Filters
        query={query}
        onQuery={setQuery}
        activeCount={activeFilters}
        onClear={clearAll}
        controls={
          <>
            <FilterSelect
              label="Category"
              width="lg:w-40 xl:w-44"
              value={category ?? ""}
              onChange={(v) =>
                update({ category: v ? categorySchema.parse(v) : undefined })
              }
              options={[
                { value: "", label: "All categories" },
                ...CATEGORIES.map((c) => ({
                  value: c,
                  label: CATEGORY_LABELS[c],
                })),
              ]}
            />
            <FilterSelect
              label="Type"
              width="lg:w-40"
              value={flow ?? ""}
              onChange={(v) =>
                update({ flow: (v || undefined) as typeof flow })
              }
              options={[
                { value: "", label: "All types" },
                ...Object.entries(FLOW_LABELS).map(([value, label]) => ({
                  value,
                  label,
                })),
              ]}
            />
            {(accountOptions.length > 1 || account) && (
              <FilterSelect
                label="Account"
                width="lg:w-44 xl:w-52"
                value={account ?? ""}
                onChange={(v) => update({ account: v || undefined })}
                options={[
                  { value: "", label: "All accounts" },
                  ...accountOptions,
                ]}
              />
            )}
            {(sources.length > 1 || source) && (
              <FilterSelect
                label="Source"
                width="lg:w-40"
                value={source ?? ""}
                onChange={(v) =>
                  update({ source: (v || undefined) as typeof source })
                }
                options={[
                  { value: "", label: "All sources" },
                  ...(Object.keys(SOURCE_LABELS) as Source[]).map((s) => ({
                    value: s,
                    label: SOURCE_LABELS[s],
                  })),
                ]}
              />
            )}
          </>
        }
      />

      {/* Phones: the room between the filters and the pager, measured for the rows that fit. Rows fill
          it exactly, so it never scrolls; only a screen too short for the minimum ever would. */}
      <div
        ref={setListNode}
        tabIndex={-1}
        className={`min-h-0 focus-visible:outline-offset-[-3px] ${
          compact ? "flex-1 overflow-y-auto overscroll-contain" : "scroll-area"
        }`}
        aria-label="Transactions list"
      >
        {visible.length === 0 ? (
          d.transactions.length === 0 ? (
            <QuietPeriod />
          ) : (
            <EmptyState
              illustration="magnifier"
              title="No transactions match"
              action={
                activeFilters > 0 && (
                  <button
                    type="button"
                    onClick={clearAll}
                    className="btn btn-secondary px-4 text-sm"
                  >
                    Clear filters
                  </button>
                )
              }
            >
              Try another search, filter or period.
            </EmptyState>
          )
        ) : wide ? (
          <TransactionTable
            rows={visible}
            sort={sort}
            dir={dir}
            onSort={toggleSort}
            onOpen={setOpenId}
          />
        ) : (
          <TransactionList rows={visible} onOpen={setOpenId} />
        )}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border-light px-5 py-3 sm:px-7 lg:px-9">
        <ResultCount count={filtered.length} />
        <p className="text-xs text-foreground-secondary sm:text-sm">
          <span className="font-semibold text-ink">
            {formatCount(filtered.length)}
          </span>{" "}
          {filtered.length === 1 ? "transaction" : "transactions"}
          <span className="hidden sm:inline">
            {moneyOut > 0 && <> · {formatMoneyWhole(moneyOut)} out</>}
            {moneyIn > 0 && <> · {formatMoneyWhole(moneyIn)} in</>}
          </span>
          {/* Phones: the pager says where you are, and the screen decides the page length. */}
          {filtered.length > 0 && !compact && (
            <span className="text-foreground-muted">
              {" "}
              · showing {first + 1}–{first + visible.length}
            </span>
          )}
        </p>
        {/* Phones keep the pager's height even with one page, so the rows' room (and the fit) holds still. */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 max-lg:min-h-11">
          {!compact && (
            <RowsPerPageSelect
              value={rowsPerPage}
              onChange={(next) => {
                setPreferences({ rowsPerPage: next });
                update({});
              }}
            />
          )}
          {pages > 1 && (
            <Pager
              current={current}
              pages={pages}
              onPage={(p) => update({ page: p > 1 ? p : undefined })}
            />
          )}
        </div>
      </footer>

      <TransactionSheet
        transaction={opened}
        onClose={() => setOpenId(null)}
        // The row is gone: park focus on the list, so keyboard users aren't dropped to the top.
        onRemoved={() => listRef.current?.focus()}
      />
    </section>
  );
}

/** No transactions at all: add one, bring in a statement, or connect a bank. ORORA works with any of them. */
function NoTransactionsYet() {
  const d = useDashboard();
  const { openQuickAdd } = useQuickAdd();
  const [uploading, setUploading] = useState(false);
  return (
    <section
      aria-labelledby="transactions-title"
      className="flex min-h-0 flex-1 flex-col items-center justify-center border-t border-border-light py-8"
    >
      <h2 id="transactions-title" className="sr-only">
        Transactions
      </h2>
      <EmptyState
        illustration="receipt"
        title="No transactions yet"
        action={
          <div className="flex flex-col items-center gap-4">
            <div className="flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => openQuickAdd()}
                className="btn btn-primary px-4 text-sm"
              >
                Add a transaction
              </button>
              <button
                type="button"
                onClick={() => setUploading(true)}
                className="btn btn-secondary px-4 text-sm"
              >
                Upload a statement
              </button>
            </div>
            <Link
              to="/dashboard/accounts"
              search={{ connect: 1 }}
              className="text-sm text-accent-text underline-offset-2 hover:underline"
            >
              Connect a bank
            </Link>
          </div>
        }
      >
        Add what you spend yourself, or bring in a statement or a bank.
      </EmptyState>
      <StatementDialog
        open={uploading}
        dashboard={d}
        onClose={() => setUploading(false)}
      />
    </section>
  );
}

/** Transactions exist, just none in the period on screen. */
function QuietPeriod() {
  const d = useDashboard();
  const { period } = useSpending();
  const { defaultPeriod } = usePreferences();
  const navigate = useNavigate();
  return (
    <EmptyState
      illustration="magnifier"
      title={`Nothing in ${d.window.label}`}
      action={
        period !== "12m" && (
          <button
            type="button"
            onClick={() =>
              void navigate({
                to: ".",
                search: (prev: Record<string, unknown>) => ({
                  ...prev,
                  period: defaultPeriod === "12m" ? undefined : ("12m" as const),
                  page: undefined,
                }),
                replace: true,
              })
            }
            className="btn btn-secondary px-4 text-sm"
          >
            Show the last 12 months
          </button>
        )
      }
    />
  );
}

function Filters({
  query,
  onQuery,
  activeCount,
  onClear,
  controls,
}: {
  query: string;
  onQuery: (value: string) => void;
  activeCount: number;
  onClear: () => void;
  controls: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    // Phones: the page keeps the screen, so the bar simply sits above the rows.
    <div className="relative shrink-0 border-b border-border-light px-5 py-3 sm:px-7 lg:px-9">
      <div className="flex flex-wrap items-center gap-2">
        {/* A set width (not "whatever's left"), so nothing after it moves when filters change. */}
        <label className="relative min-w-48 flex-1 lg:w-48 lg:flex-none xl:w-72">
          <span className="sr-only">Search transactions</span>
          <Icon
            name="search"
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-foreground-muted"
          />
          <input
            type="search"
            className="field-input min-h-10 py-2 pr-9 pl-9"
            placeholder="Search"
            aria-description="Matches the merchant, category, note or amount"
            title="Search by merchant, category, note or amount"
            // The address keeps 80 characters of it (validateSearch); a longer search would be dropped.
            maxLength={80}
            value={query}
            onChange={(e) => onQuery(e.target.value)}
          />
          {query && (
            <button
              type="button"
              onClick={() => onQuery("")}
              className="absolute top-1/2 right-1.5 inline-flex size-7 -translate-y-1/2 items-center justify-center rounded-md text-foreground-muted hover:bg-surface hover:text-ink"
              aria-label="Clear search"
            >
              <Icon name="close" className="size-4" />
            </button>
          )}
        </label>
        <div className="hidden items-center gap-2 lg:flex">{controls}</div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-haspopup="dialog"
          // A set width, so the count appearing doesn't squeeze the search box.
          className="btn btn-secondary min-h-10 w-30 justify-center px-3 text-sm lg:hidden"
        >
          <Icon name="filter" className="size-4" />
          Filters
          {activeCount > 0 && (
            <span className="rounded-full bg-accent px-1.5 text-[11px] leading-4 text-on-accent">
              {activeCount}
            </span>
          )}
        </button>
        {/* Always laid out on large screens, and only shown with something to clear, so its arrival
            doesn't push anything. Phones clear from the Filters dialog instead. */}
        <button
          type="button"
          onClick={onClear}
          disabled={activeCount === 0}
          aria-hidden={activeCount === 0}
          tabIndex={activeCount === 0 ? -1 : undefined}
          className={`btn btn-ghost hidden min-h-10 px-3 text-sm lg:inline-flex ${activeCount === 0 ? "lg:invisible" : ""}`}
        >
          Clear
        </button>
      </div>
      <Dialog
        open={open}
        onClose={() => setOpen(false)}
        title="Filter transactions"
      >
        <DialogBody>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {controls}
          </div>
        </DialogBody>
        <DialogFooter>
          {activeCount > 0 && (
            <button
              type="button"
              onClick={onClear}
              className="btn btn-ghost mr-auto px-3 text-sm"
            >
              Clear all
            </button>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="btn btn-primary px-5 text-sm"
          >
            Show results
          </button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}

/** A filter dropdown with a set width on large screens, so picking a longer option doesn't move the others. */
function FilterSelect({
  label,
  width,
  value,
  onChange,
  options,
}: {
  label: string;
  width: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
}) {
  return (
    <Select
      aria-label={label}
      value={value}
      onChange={onChange}
      options={options}
      className={`min-h-10 py-2 text-sm ${width} ${value ? "border-accent text-accent-text" : ""}`}
    />
  );
}

/** "Rows per page" under the table; the choice is remembered on this device. */
function RowsPerPageSelect({
  value,
  onChange,
}: {
  value: RowsPerPage;
  onChange: (value: RowsPerPage) => void;
}) {
  return (
    <div className="flex items-center gap-2 text-sm text-foreground-secondary">
      {/* The control carries the name itself, so screen readers hear it once. */}
      <span aria-hidden="true">Rows per page</span>
      <Select
        aria-label="Rows per page"
        size="sm"
        value={String(value)}
        onChange={(next) =>
          onChange(ROWS_PER_PAGE.find((n) => String(n) === next) ?? 10)
        }
        options={ROWS_PER_PAGE.map((n) => ({
          value: String(n),
          label: String(n),
        }))}
        className="num min-h-9 w-19 py-1.5 text-sm"
      />
    </div>
  );
}

/** Compact numbered pager: 1 … 4 5 6 … 12 */
function Pager({
  current,
  pages,
  onPage,
}: {
  current: number;
  pages: number;
  onPage: (page: number) => void;
}) {
  const shown = new Set(
    [1, pages, current - 1, current, current + 1].filter(
      (p) => p >= 1 && p <= pages,
    ),
  );
  const list = [...shown].sort((a, b) => a - b);
  return (
    <nav aria-label="Pages" className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => onPage(current - 1)}
        disabled={current <= 1}
        className="btn btn-ghost size-9 min-h-9 p-0"
        aria-label="Previous page"
      >
        <Icon name="chevron-left" className="size-4" />
      </button>
      <span className="num px-2 text-sm font-semibold text-foreground-secondary sm:hidden">
        {current} / {pages}
      </span>
      {list.map((p, i) => (
        <span key={p} className="hidden items-center sm:flex">
          {i > 0 && p - (list[i - 1] ?? p) > 1 && (
            <span className="px-1 text-foreground-muted">…</span>
          )}
          <button
            type="button"
            onClick={() => onPage(p)}
            aria-current={p === current ? "page" : undefined}
            className="num inline-flex size-9 items-center justify-center rounded-control text-sm font-semibold text-foreground-secondary hover:bg-surface aria-[current=page]:bg-accent-bg aria-[current=page]:text-accent-text"
          >
            {p}
          </button>
        </span>
      ))}
      <button
        type="button"
        onClick={() => onPage(current + 1)}
        disabled={current >= pages}
        className="btn btn-ghost size-9 min-h-9 p-0"
        aria-label="Next page"
      >
        <Icon name="chevron-right" className="size-4" />
      </button>
    </nav>
  );
}

function SortHeader({
  label,
  column,
  sort,
  dir,
  onSort,
  align = "left",
  className = "",
}: {
  label: string;
  column: SortKey;
  sort: SortKey;
  dir: "asc" | "desc";
  onSort: (key: SortKey) => void;
  align?: "left" | "right";
  className?: string;
}) {
  const active = sort === column;
  return (
    <th
      scope="col"
      aria-sort={active ? (dir === "asc" ? "ascending" : "descending") : "none"}
      className={`px-3 font-semibold ${align === "right" ? "text-right" : ""} ${className}`}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className={`inline-flex items-center gap-0.5 rounded-md py-1 hover:text-ink ${active ? "text-ink" : ""} ${align === "right" ? "flex-row-reverse" : ""}`}
      >
        {label}
        <Icon
          name={
            active ? (dir === "asc" ? "sort-up" : "sort-down") : "sort-none"
          }
          className="size-3.5"
        />
      </button>
    </th>
  );
}

function TransactionTable({
  rows,
  sort,
  dir,
  onSort,
  onOpen,
}: {
  rows: DashboardTransaction[];
  sort: SortKey;
  dir: "asc" | "desc";
  onSort: (key: SortKey) => void;
  onOpen: (id: string) => void;
}) {
  const { accounts } = useDashboard();
  return (
    <table className="w-full table-fixed text-sm [&_tr>*:first-child]:pl-4 sm:[&_tr>*:first-child]:pl-6 lg:[&_tr>*:first-child]:pl-9 [&_tr>*:last-child]:pr-4 sm:[&_tr>*:last-child]:pr-6 lg:[&_tr>*:last-child]:pr-9">
      <thead className="sticky top-0 z-10 bg-page text-left text-xs text-foreground-secondary">
        <tr className="h-11 border-b border-border-light">
          <SortHeader
            label="Date"
            column="date"
            sort={sort}
            dir={dir}
            onSort={onSort}
            className="w-32 lg:w-40"
          />
          <SortHeader
            label="Merchant"
            column="merchant"
            sort={sort}
            dir={dir}
            onSort={onSort}
          />
          <th scope="col" className="w-44 px-3 font-semibold">
            Category
          </th>
          <th
            scope="col"
            className="hidden w-44 px-3 font-semibold xl:table-cell"
          >
            Account
          </th>
          <SortHeader
            label="Amount"
            column="amount"
            sort={sort}
            dir={dir}
            onSort={onSort}
            align="right"
            className="w-36"
          />
          <th scope="col" className="w-14 px-2 lg:w-20">
            <span className="sr-only">Details</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border-light">
        {rows.map((t) => {
          const marker = MARKERS[sourceOf(t)];
          const details = `Details for ${t.merchant} on ${formatDay(t.date)}`;
          return (
            // Not one big click target: the category stays a control of its own. The merchant and
            // the quiet chevron both open the details.
            <tr key={t.id} className="h-13.5 hover:bg-surface/60">
              <td className="num truncate px-3 whitespace-nowrap text-foreground-secondary">
                {formatWeekday(t.date)}
              </td>
              <td className="px-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <CategoryIcon category={t.category} className="size-8" />
                  <p className="min-w-0 truncate">
                    <button
                      type="button"
                      onClick={() => onOpen(t.id)}
                      aria-label={details}
                      className="rounded-sm font-medium text-ink underline-offset-2 hover:underline"
                    >
                      {t.merchant}
                    </button>
                    {showDescription(t) && (
                      <span className="text-foreground-muted">
                        {" "}
                        · {t.description}
                      </span>
                    )}
                    {marker && (
                      <span className="text-foreground-muted"> · {marker}</span>
                    )}
                  </p>
                </div>
              </td>
              <td className="px-3">
                <CategoryPicker transaction={t} />
              </td>
              <td className="hidden truncate px-3 text-foreground-secondary xl:table-cell">
                {accountLabel(t.accountId, accounts)}
              </td>
              <td className="w-36 px-3 text-right">
                <Amount cents={t.amount} />
              </td>
              <td className="w-12 px-2 text-right">
                {/* The merchant button is the keyboard way in; this is the same thing for the pointer. */}
                <button
                  type="button"
                  tabIndex={-1}
                  aria-hidden="true"
                  onClick={() => onOpen(t.id)}
                  className="btn btn-ghost size-8 min-h-8 p-0 text-foreground-muted"
                  title="Details"
                >
                  <Icon name="chevron-right" className="size-4" />
                </button>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Phones: each row is one tap target that opens the details, where the category is changed too. */
function TransactionList({
  rows,
  onOpen,
}: {
  rows: DashboardTransaction[];
  onOpen: (id: string) => void;
}) {
  return (
    <ul className="divide-y divide-border-light">
      {rows.map((t) => {
        const marker = MARKERS[sourceOf(t)];
        return (
          <li key={t.id}>
            <button
              type="button"
              onClick={() => onOpen(t.id)}
              className="flex h-16 w-full items-center gap-3 px-5 text-left transition-colors hover:bg-surface/60 focus-visible:outline-offset-[-3px] sm:px-7"
            >
              <CategoryIcon category={t.category} className="size-9" />
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-ink">{t.merchant}</span>
                  <Amount cents={t.amount} />
                </span>
                <span className="mt-0.5 block truncate text-xs text-foreground-muted">
                  {formatDay(t.date)} · {CATEGORY_LABELS[t.category]}
                  {marker && <> · {marker}</>}
                </span>
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}

/** Announces the number of results once typing settles, not on every keystroke. */
function ResultCount({ count }: { count: number }) {
  const [announced, setAnnounced] = useState(count);
  useEffect(() => {
    const id = setTimeout(() => setAnnounced(count), 600);
    return () => clearTimeout(id);
  }, [count]);
  return (
    <p className="sr-only" aria-live="polite">
      {formatCount(announced)}{" "}
      {announced === 1 ? "transaction" : "transactions"} found
    </p>
  );
}

function Amount({ cents }: { cents: number }) {
  return (
    <span
      className={`num font-medium whitespace-nowrap ${cents > 0 ? "text-success-text" : "text-ink"}`}
    >
      {formatSignedMoney(cents)}
    </span>
  );
}
