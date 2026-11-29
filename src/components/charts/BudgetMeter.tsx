import { formatMoneyWhole } from "~/lib/money";
import type { BudgetRow, BudgetStatus } from "~/lib/spending/insights";

const FILL: Record<BudgetStatus, string> = {
  ok: "bg-chart-bar",
  near: "bg-warning",
  over: "bg-danger",
};

export function PaceBar({
  used,
  gone,
  status,
  size = "sm",
  label,
  valueText,
  className = "",
}: {
  /** Share of the limit spent; above 1 is over. */
  used: number;
  /** Share of the time gone, or null to leave the mark out. */
  gone: number | null;
  status: BudgetStatus;
  size?: "sm" | "md";
  /** With a label the bar is a meter for screen readers; without one it's decoration beside words that say it. */
  label?: string;
  valueText?: string;
  className?: string;
}) {
  const filled = used > 0 ? Math.max(1.5, Math.min(used, 1) * 100) : 0;
  const over = used > 1;
  const a11y = label
    ? {
        role: "meter",
        "aria-label": label,
        "aria-valuemin": 0,
        "aria-valuemax": 100,
        "aria-valuenow": Math.round(Math.min(used, 1) * 100),
        "aria-valuetext": valueText,
      }
    : { "aria-hidden": true };
  const height = size === "md" ? "h-2" : "h-1.5";

  if (over) {
    return (
      <div className={`flex w-full gap-0.5 ${height} ${className}`} {...a11y}>
        <div
          className="h-full rounded-full bg-chart-bar"
          style={{ width: `${100 / used}%` }}
        />
        <div className="h-full min-w-0.75 flex-1 rounded-full bg-danger" />
      </div>
    );
  }

  return (
    <div
      className={`relative w-full rounded-full bg-chart-track ${height} ${className}`}
      {...a11y}
    >
      <div
        className={`h-full rounded-full ${FILL[status]}`}
        style={{ width: `${filled}%` }}
      />
      {gone !== null && gone > 0 && gone < 1 && (
        <span
          aria-hidden="true"
          className={`absolute top-1/2 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ${size === "md" ? "h-4" : "h-3"}`}
          style={{ left: `${gone * 100}%` }}
        />
      )}
    </div>
  );
}

/**
 * A budget's state in a few words: what's over, where it's heading, or what's
 * left. Only the budgets that need attention get a colour; the rest stay quiet.
 */
export function budgetStatus(row: BudgetRow): {
  text: string;
  className: string;
} {
  if (row.phase === "upcoming")
    return { text: "Not started", className: "text-foreground-muted" };
  if (row.status === "over")
    return {
      text: `${formatMoneyWhole(row.spent - row.limit)} over`,
      className: "text-danger-text",
    };
  if (row.status === "near") {
    const text =
      row.projected > row.limit
        ? `Heading for ${formatMoneyWhole(row.projected)}`
        : `${formatMoneyWhole(row.remaining)} left`;
    return { text, className: "text-warning-text" };
  }
  return {
    text: `${formatMoneyWhole(row.remaining)} left`,
    className: "text-foreground-muted",
  };
}
