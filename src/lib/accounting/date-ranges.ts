import type { AccountingDatePreset } from "@/lib/accounting/constants";

export interface ResolvedAccountingDateRange {
  preset: AccountingDatePreset;
  fromDateStr: string;
  toDateStr: string;
  startDate?: Date;
  endDate?: Date;
  label: string;
}

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatYmdUTC(d: Date): string {
  return `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
}

function parseYmdToStartUTC(ymd: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const parsed = new Date(`${ymd}T00:00:00.000Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseYmdToEndUTC(ymd: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const parsed = new Date(`${ymd}T23:59:59.999Z`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function addDaysUTC(d: Date, deltaDays: number): Date {
  const copy = new Date(d.getTime());
  copy.setUTCDate(copy.getUTCDate() + deltaDays);
  return copy;
}

function formatReadableShort(ymd: string): string {
  const parsed = parseYmdToStartUTC(ymd);
  if (!parsed) return ymd;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

export function normalizeDatePreset(
  raw?: string | null,
  fallback: AccountingDatePreset = "THIS_MONTH"
): AccountingDatePreset {
  const upper = (raw || "").trim().toUpperCase();
  switch (upper) {
    case "TODAY":
    case "YESTERDAY":
    case "THIS_WEEK":
    case "THIS_MONTH":
    case "PREVIOUS_MONTH":
    case "FINANCIAL_YEAR":
    case "ALL_TIME":
    case "CUSTOM":
      return upper;
    default:
      return fallback;
  }
}

/**
 * Resolves Indian FY-aware accounting date range in deterministic UTC day boundaries.
 * Indian Financial Year runs April 1 through March 31.
 */
export function resolveAccountingDateRange(params?: {
  preset?: string | null;
  from?: string | null;
  to?: string | null;
  defaultPreset?: AccountingDatePreset;
  now?: Date;
}): ResolvedAccountingDateRange {
  const now = params?.now ?? new Date();
  const todayUtc = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  );
  const todayStr = formatYmdUTC(todayUtc);

  const requestedFrom = params?.from?.trim() ?? "";
  const requestedTo = params?.to?.trim() ?? "";
  const preset =
    !params?.preset && (requestedFrom || requestedTo)
      ? "CUSTOM"
      : normalizeDatePreset(params?.preset, params?.defaultPreset ?? "THIS_MONTH");

  if (preset === "ALL_TIME") {
    return {
      preset: "ALL_TIME",
      fromDateStr: "",
      toDateStr: "",
      label: "All Time",
    };
  }

  if (preset === "CUSTOM") {
    let fromStr = /^\d{4}-\d{2}-\d{2}$/.test(requestedFrom)
      ? requestedFrom
      : "";
    let toStr = /^\d{4}-\d{2}-\d{2}$/.test(requestedTo) ? requestedTo : "";

    if (!fromStr && !toStr) {
      fromStr = todayStr;
      toStr = todayStr;
    } else if (fromStr && toStr && fromStr > toStr) {
      [fromStr, toStr] = [toStr, fromStr];
    }

    const startDate = fromStr ? parseYmdToStartUTC(fromStr) ?? undefined : undefined;
    const endDate = toStr ? parseYmdToEndUTC(toStr) ?? undefined : undefined;

    const label =
      fromStr && toStr
        ? fromStr === toStr
          ? formatReadableShort(fromStr)
          : `${formatReadableShort(fromStr)} – ${formatReadableShort(toStr)}`
        : fromStr
          ? `From ${formatReadableShort(fromStr)}`
          : `Up to ${formatReadableShort(toStr)}`;

    return {
      preset: "CUSTOM",
      fromDateStr: fromStr,
      toDateStr: toStr,
      startDate,
      endDate,
      label,
    };
  }

  let fromStr = todayStr;
  let toStr = todayStr;
  let label = "Today";

  if (preset === "TODAY") {
    label = `Today (${formatReadableShort(todayStr)})`;
  } else if (preset === "YESTERDAY") {
    const y = addDaysUTC(todayUtc, -1);
    fromStr = formatYmdUTC(y);
    toStr = fromStr;
    label = `Yesterday (${formatReadableShort(fromStr)})`;
  } else if (preset === "THIS_WEEK") {
    // Monday (1) to Sunday (7)
    const dayOfWeek = todayUtc.getUTCDay(); // 0=Sun..6=Sat
    const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    const monday = addDaysUTC(todayUtc, diffToMonday);
    const sunday = addDaysUTC(monday, 6);
    fromStr = formatYmdUTC(monday);
    toStr = formatYmdUTC(sunday);
    label = `This Week (${formatReadableShort(fromStr)} – ${formatReadableShort(toStr)})`;
  } else if (preset === "THIS_MONTH") {
    const first = new Date(
      Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), 1)
    );
    const last = new Date(
      Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth() + 1, 0)
    );
    fromStr = formatYmdUTC(first);
    toStr = formatYmdUTC(last);
    const monthLabel = new Intl.DateTimeFormat("en-IN", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(first);
    label = `This Month (${monthLabel})`;
  } else if (preset === "PREVIOUS_MONTH") {
    const first = new Date(
      Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth() - 1, 1)
    );
    const last = new Date(
      Date.UTC(todayUtc.getUTCFullYear(), todayUtc.getUTCMonth(), 0)
    );
    fromStr = formatYmdUTC(first);
    toStr = formatYmdUTC(last);
    const monthLabel = new Intl.DateTimeFormat("en-IN", {
      month: "long",
      year: "numeric",
      timeZone: "UTC",
    }).format(first);
    label = `Previous Month (${monthLabel})`;
  } else if (preset === "FINANCIAL_YEAR") {
    const year = todayUtc.getUTCFullYear();
    const month = todayUtc.getUTCMonth(); // 0-indexed (3 = April)
    const fyStartYear = month >= 3 ? year : year - 1;
    const fyEndYear = fyStartYear + 1;
    fromStr = `${fyStartYear}-04-01`;
    toStr = `${fyEndYear}-03-31`;
    label = `FY ${fyStartYear}–${String(fyEndYear).slice(-2)}`;
  }

  return {
    preset,
    fromDateStr: fromStr,
    toDateStr: toStr,
    startDate: parseYmdToStartUTC(fromStr) ?? undefined,
    endDate: parseYmdToEndUTC(toStr) ?? undefined,
    label,
  };
}

export function buildDateMatch(
  range: ResolvedAccountingDateRange
): { $gte?: Date; $lte?: Date } | undefined {
  if (!range.startDate && !range.endDate) return undefined;
  const filter: { $gte?: Date; $lte?: Date } = {};
  if (range.startDate) filter.$gte = range.startDate;
  if (range.endDate) filter.$lte = range.endDate;
  return filter;
}
