import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Dialog, { DialogBody, DialogFooter } from "~/components/ui/Dialog";
import { z } from "zod";
import { EmptyState } from "~/components/dashboard/parts";
import { CategoryIcon, Icon } from "~/components/ui/Icon";
import { Select } from "~/components/ui/Select";
import { useSafeAction, useToast } from "~/components/ui/Toast";
import { useMediaQuery } from "~/hooks/useMediaQuery";
import { useDashboard, useSpending } from "~/hooks/useSpending";
import { track } from "~/lib/analytics";
import { formatDay, formatWeekday } from "~/lib/dates";
import { formatCount, formatMoneyWhole, formatSignedMoney } from "~/lib/money";
import {
  ROWS_PER_PAGE,
  setPreferences,
  usePreferences,
  type RowsPerPage,
} from "~/lib/preferences";
import {
  CATEGORIES,
  CATEGORY_LABELS,
  categorySchema,
  isSpendingCategory,
  SPENDING_CATEGORIES,
  type SpendingCategory,
} from "~/lib/spending/categories";
import type { DashboardTransaction } from "~/lib/spending/insights";
import type { Transaction } from "~/lib/spending/schema";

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
    source: z.enum(["bank", "manual"]).optional().catch(undefined),
    sort: z.enum(sorts).optional().catch(undefined),
    dir: z.enum(["asc", "desc"]).optional().catch(undefined),
    page: z.number().int().min(1).optional().catch(undefined),
  }),
  component: TransactionsPage,
});

/** Older entries stored "Added by you" as their note; the badge already says that. */
const showDescription = (t: DashboardTransaction) =>
  Boolean(t.description) &&
  !(t.source === "manual" && /^added by you$/i.test(t.description ?? ""));

const FLOW_LABELS = {
  out: "Money out",
  in: "Money in",
  moves: "Savings & debt",
} as const;

function matches(t: DashboardTransaction, needle: string) {
  if (!needle) return true;
  const amount = (Math.abs(t.amount) / 100).toFixed(2);
  const typedAmount = needle.replace(/\s|r/g, "").replace(",", ".");
  return (
    t.merchant.toLowerCase().includes(needle) ||
    t.description.toLowerCase().includes(needle) ||
    CATEGORY_LABELS[t.category].toLowerCase().includes(needle) ||
    (/^\d+([.]\d*)?$/.test(typedAmount) && amount.startsWith(typedAmount))
  );
}

function TransactionsPage() {
  const d = useDashboard();
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const wide = useMediaQuery("(min-width: 768px)");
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
        (!source || (t.source ?? "bank") === source) &&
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
  const listRef = useRef<HTMLDivElement>(null);

  // A short page by default (the customer can choose a longer one), so the list ends well before the bottom of a tall screen.
  const pageSize = rowsPerPage;
  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const current = Math.min(page, pages);
  const first = (current - 1) * pageSize;
  const visible = filtered.slice(first, first + pageSize);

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

  return (
    // As tall as its rows, not the screen; a page that's longer than the space scrolls inside, under a header that stays put.
    <section
      ref={sectionRef}
      aria-labelledby="transactions-title"
      className="flex min-h-0 flex-col border-t border-border-light"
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
            <FilterSelect
              label="Account"
              width="lg:w-44 xl:w-52"
              value={account ?? ""}
              onChange={(v) => update({ account: v || undefined })}
              options={[
                { value: "", label: "All accounts" },
                ...d.accounts.map((a) => ({
                  value: a.id,
                  label: `${a.name} ·· ${a.mask}`,
                })),
              ]}
            />
            <FilterSelect
              label="Source"
              width="lg:w-40"
              value={source ?? ""}
              onChange={(v) =>
                update({ source: (v || undefined) as typeof source })
              }
              options={[
                { value: "", label: "Bank & mine" },
                { value: "bank", label: "From the bank" },
                { value: "manual", label: "Added by me" },
              ]}
            />
          </>
        }
      />

      <div
        ref={listRef}
        tabIndex={-1}
        className="scroll-area min-h-0 focus-visible:outline-offset-[-3px]"
        aria-label="Transactions list"
      >
        {visible.length === 0 ? (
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
        ) : wide ? (
          <TransactionTable
            rows={visible}
            sort={sort}
            dir={dir}
            onSort={toggleSort}
          />
        ) : (
          <TransactionList rows={visible} />
        )}
      </div>

      <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border-light px-4 py-3 sm:px-6 lg:px-9">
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
          {filtered.length > 0 && (
            <span className="text-foreground-muted">
              {" "}
              · showing {first + 1}–{first + visible.length}
            </span>
          )}
        </p>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
          {/* Phones keep the default page length: the choice would take a line of its own. */}
          <div className="hidden sm:block">
            <RowsPerPageSelect
              value={rowsPerPage}
              onChange={(next) => {
                setPreferences({ rowsPerPage: next });
                update({});
              }}
            />
          </div>
          {pages > 1 && (
            <Pager
              current={current}
              pages={pages}
              onPage={(p) => update({ page: p > 1 ? p : undefined })}
            />
          )}
        </div>
      </footer>
    </section>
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
    // On phones the page scrolls as a whole, so search and filters stay pinned at the top of it.
    <div className="relative shrink-0 border-b border-border-light px-4 py-3 sm:px-6 lg:px-9 max-lg:sticky max-lg:top-0 max-lg:z-20 max-lg:bg-page/90 max-lg:backdrop-blur-md">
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
}: {
  rows: DashboardTransaction[];
  sort: SortKey;
  dir: "asc" | "desc";
  onSort: (key: SortKey) => void;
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
            <span className="sr-only">Actions</span>
          </th>
        </tr>
      </thead>
      <tbody className="divide-y divide-border-light">
        {rows.map((t) => {
          const acc = accounts.find((a) => a.id === t.accountId);
          return (
            <tr key={t.id} className="h-13.5 hover:bg-surface/60">
              <td className="num truncate px-3 whitespace-nowrap text-foreground-secondary">
                {formatWeekday(t.date)}
              </td>
              <td className="px-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <CategoryIcon category={t.category} className="size-8" />
                  <p className="min-w-0 truncate">
                    <span className="font-semibold text-ink">{t.merchant}</span>
                    {showDescription(t) && (
                      <span className="text-foreground-muted">
                        {" "}
                        · {t.description}
                      </span>
                    )}
                    {t.source === "manual" && (
                      <span className="ml-1.5 text-xs font-semibold text-accent-text">
                        added by you
                      </span>
                    )}
                  </p>
                </div>
              </td>
              <td className="px-3">
                <CategoryPicker transaction={t} />
              </td>
              <td className="hidden truncate px-3 text-foreground-secondary xl:table-cell">
                {acc ? `${acc.name} ·· ${acc.mask}` : "—"}
              </td>
              <td className="w-36 px-3 text-right">
                <Amount cents={t.amount} />
              </td>
              <td className="w-12 px-2 text-right">
                {t.source === "manual" && <DeleteButton transaction={t} />}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

function TransactionList({ rows }: { rows: DashboardTransaction[] }) {
  return (
    <ul className="divide-y divide-border-light">
      {rows.map((t) => (
        <li key={t.id} className="flex h-18 items-center gap-3 px-5 sm:px-7">
          <CategoryIcon category={t.category} className="size-9" />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-3">
              <p className="truncate font-semibold text-ink">{t.merchant}</p>
              <Amount cents={t.amount} />
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="truncate text-xs text-foreground-muted">
                {formatDay(t.date)}
                {t.source === "manual" && (
                  <span className="text-accent-text"> · added by you</span>
                )}
              </p>
              <span className="-mr-2 flex shrink-0 items-center">
                <CategoryPicker transaction={t} compact />
                {t.source === "manual" && <DeleteButton transaction={t} />}
              </span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** Every spending category, in picker order, for the inline category control. */
const CATEGORY_OPTIONS = SPENDING_CATEGORIES.map((c) => ({
  value: c,
  label: CATEGORY_LABELS[c],
}));

/**
 * Lets the customer move a purchase to the category they think it belongs in.
 * The choice shows at once and is saved straight away (moving through the
 * open list changes nothing until one is picked); it's rolled back with a
 * message if saving fails. The control never disables, so focus stays put.
 */
function CategoryPicker({
  transaction: t,
  compact = false,
}: {
  transaction: DashboardTransaction;
  compact?: boolean;
}) {
  const { recategorize } = useSpending();
  const { notify } = useToast();
  const [value, setValue] = useState(t.category);

  useEffect(() => setValue(t.category), [t.category]);

  if (t.amount > 0 || !isSpendingCategory(t.category)) {
    return (
      <span
        className={`text-foreground-secondary ${compact ? "px-2 text-xs" : "text-sm"}`}
      >
        {CATEGORY_LABELS[t.category]}
      </span>
    );
  }

  function commit(next: SpendingCategory) {
    if (next === t.category) return;
    recategorize(t.id, next === t.bankCategory ? null : next)
      .then(() => track("transaction_recategorized"))
      .catch(() => {
        setValue(t.category);
        notify({
          tone: "error",
          message: `Couldn’t move ${t.merchant} to ${CATEGORY_LABELS[next]}. Please try again.`,
        });
      });
  }

  return (
    <span className="inline-flex max-w-full items-center gap-0.5">
      <Select
        variant="quiet"
        size={compact ? "sm" : "md"}
        aria-label={`Category for ${t.merchant} on ${formatDay(t.date)}`}
        label="Categories"
        value={value}
        onChange={(next) => {
          setValue(next);
          commit(next as SpendingCategory);
        }}
        options={CATEGORY_OPTIONS}
      />
      {t.recategorized && (
        <span
          className="shrink-0 text-accent-text"
          title={`Changed by you (bank said ${CATEGORY_LABELS[t.bankCategory]})`}
        >
          <Icon name="pencil" className="size-3" />
          <span className="sr-only">Changed by you</span>
        </span>
      )}
    </span>
  );
}

/** Delete a transaction the customer added, with a moment to undo it (also ⌘Z / Ctrl+Z). */
function DeleteButton({
  transaction: t,
}: {
  transaction: DashboardTransaction;
}) {
  const { removeTransaction, addTransaction } = useSpending();
  const { notify } = useToast();
  const safely = useSafeAction();
  const ref = useRef<HTMLButtonElement>(null);

  async function remove() {
    const { bankCategory: _bank, recategorized: _edited, ...stored } = t;
    // The row is about to disappear: park focus on the list so keyboard users aren't dropped to the top.
    ref.current
      ?.closest<HTMLElement>('[aria-label="Transactions list"]')
      ?.focus();
    const ok = await safely(
      () => removeTransaction(t.id),
      `Couldn’t delete ${t.merchant}. Please try again.`,
    );
    if (!ok) return;
    track("transaction_deleted");
    notify({
      message: `Deleted ${t.merchant} (${formatSignedMoney(t.amount)})`,
      action: {
        label: "Undo",
        onClick: () => void safely(() => addTransaction(stored as Transaction)),
      },
    });
  }

  return (
    <button
      ref={ref}
      type="button"
      onClick={() => void remove()}
      className="btn btn-ghost size-8 min-h-8 p-0 text-foreground-muted hover:text-danger-text"
      aria-label={`Delete ${t.merchant} on ${formatDay(t.date)}`}
      title="Delete (you can undo)"
    >
      <Icon name="trash" className="size-4" />
    </button>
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
      className={`num font-semibold whitespace-nowrap ${cents > 0 ? "text-success-text" : "text-ink"}`}
    >
      {formatSignedMoney(cents)}
    </span>
  );
}
