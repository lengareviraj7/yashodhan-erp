export const EXPENSE_CATEGORY_ITEMS = [
  {
    value: "RENT",
    label: "Shop Rent",
    description: "Showroom, godown & office premises rent",
  },
  {
    value: "ELECTRICITY",
    label: "Electricity",
    description: "Power bills, generator fuel & utility charges",
  },
  {
    value: "SALARY_WAGES",
    label: "Salary",
    description: "Staff salaries, helpers & monthly wages",
  },
  {
    value: "TRANSPORT_FREIGHT",
    label: "Transportation",
    description: "Tempo, parcel transport, courier & outward freight",
  },
  {
    value: "PACKAGING",
    label: "Packaging",
    description: "Shirt boxes, polybags, tags, cartons & tape",
  },
  {
    value: "LOADING_UNLOADING",
    label: "Loading / Unloading",
    description: "Hamali, bale unloading & dispatch labour",
  },
  {
    value: "OFFICE_ADMIN",
    label: "Office Expenses",
    description: "Stationery, printing, tea, internet & phone bills",
  },
  {
    value: "MARKETING",
    label: "Marketing",
    description: "Catalogs, sample books, display & trader promotion",
  },
  {
    value: "REPAIRS",
    label: "Repairs",
    description: "Shop maintenance, electrical, AC & fixture repairs",
  },
  {
    value: "OTHER",
    label: "Other",
    description: "Miscellaneous operating expenses",
  },
] as const;

export type CanonicalExpenseCategory =
  (typeof EXPENSE_CATEGORY_ITEMS)[number]["value"];

export type StoredExpenseCategory = CanonicalExpenseCategory | "MAINTENANCE";

export const EXPENSE_PAYMENT_MODE_ITEMS = [
  { value: "CASH", label: "Cash" },
  { value: "UPI", label: "UPI" },
  { value: "BANK_TRANSFER", label: "Bank Transfer" },
  { value: "CHEQUE", label: "Cheque" },
] as const;

export type ExpensePaymentModeValue =
  (typeof EXPENSE_PAYMENT_MODE_ITEMS)[number]["value"];

export function normalizeExpenseCategory(
  category: string
): CanonicalExpenseCategory {
  const upper = (category || "").trim().toUpperCase();
  if (upper === "MAINTENANCE") return "REPAIRS";
  const matched = EXPENSE_CATEGORY_ITEMS.find((item) => item.value === upper);
  return matched ? matched.value : "OTHER";
}

export function getExpenseCategoryLabel(category: string): string {
  const normalized = normalizeExpenseCategory(category);
  return (
    EXPENSE_CATEGORY_ITEMS.find((item) => item.value === normalized)?.label ??
    "Other"
  );
}

export type AccountingDatePreset =
  | "TODAY"
  | "YESTERDAY"
  | "THIS_WEEK"
  | "THIS_MONTH"
  | "PREVIOUS_MONTH"
  | "FINANCIAL_YEAR"
  | "ALL_TIME"
  | "CUSTOM";

export const ACCOUNTING_DATE_PRESETS: ReadonlyArray<{
  value: AccountingDatePreset;
  label: string;
}> = [
  { value: "TODAY", label: "Today" },
  { value: "YESTERDAY", label: "Yesterday" },
  { value: "THIS_WEEK", label: "This Week" },
  { value: "THIS_MONTH", label: "This Month" },
  { value: "PREVIOUS_MONTH", label: "Previous Month" },
  { value: "FINANCIAL_YEAR", label: "Financial Year" },
  { value: "CUSTOM", label: "Custom Range" },
  { value: "ALL_TIME", label: "All Time" },
];

export type SalesGranularity = "DAILY" | "WEEKLY" | "MONTHLY" | "YEARLY";

export type ReportExportType =
  | "pnl"
  | "sales_trend"
  | "product_sales"
  | "size_sales"
  | "color_sales"
  | "customer_sales"
  | "expenses"
  | "inventory_valuation"
  | "production_cost"
  | "supplier_payables"
  | "customer_receivables";

export function csvCell(value: string | number | boolean | null | undefined): string {
  const raw = value == null ? "" : String(value);
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replaceAll('"', '""')}"`;
}

export function paiseToDecimalString(paise: number): string {
  return ((Number.isFinite(paise) ? paise : 0) / 100).toFixed(2);
}

export function buildCsvDocument(headers: string[], rows: Array<Array<string | number | boolean | null | undefined>>): string {
  const lines = [
    headers.map((h) => csvCell(h)).join(","),
    ...rows.map((row) => row.map((cell) => csvCell(cell)).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}`;
}
