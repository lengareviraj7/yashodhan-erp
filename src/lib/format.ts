export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function rupeesToPaise(rupees: number): number {
  const safe = Number.isFinite(rupees) ? rupees : 0;
  return Math.round((safe + Number.EPSILON) * 100);
}

export function paiseToRupees(paise: number): number {
  const safe = Number.isFinite(paise) ? paise : 0;
  return safe / 100;
}

export function roundRupee(value: number): { rounded: number; roundOff: number } {
  const exact = round2(value);
  const rounded = Math.round(exact);
  const roundOff = round2(rounded - exact);
  return { rounded, roundOff };
}

export function roundRupeePaise(exactPaise: number): {
  roundedPaise: number;
  roundOffPaise: number;
} {
  const intExact = Math.round(exactPaise);
  const roundedPaise = Math.round(intExact / 100) * 100;
  const roundOffPaise = roundedPaise - intExact;
  return { roundedPaise, roundOffPaise };
}

export function formatINR(amount: number, showDecimals = true): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 0,
  }).format(safe);
}

export function formatPaiseINR(amountPaise: number, showDecimals = true): string {
  return formatINR(paiseToRupees(amountPaise), showDecimals);
}

export function formatNumber(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return new Intl.NumberFormat("en-IN").format(safe);
}

export function formatDate(
  date: string | Date | null | undefined,
  dateFormat: "DD/MM/YYYY" | "DD MMM YYYY" | "YYYY-MM-DD" = "DD MMM YYYY",
  timeZone = "Asia/Kolkata"
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  if (dateFormat === "DD/MM/YYYY") {
    return new Intl.DateTimeFormat("en-GB", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      timeZone,
    }).format(d);
  }
  if (dateFormat === "YYYY-MM-DD") {
    return new Intl.DateTimeFormat("en-CA", {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      timeZone,
    }).format(d);
  }
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(d);
}

export function formatDateTime(
  date: string | Date | null | undefined,
  timeZone = "Asia/Kolkata"
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  }).format(d);
}

export function toISODateInput(date = new Date()): string {
  return date.toISOString().slice(0, 10);
}

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];

const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

function twoDigitWords(n: number): string {
  if (n === 0) return "";
  if (n < 20) return ONES[n];
  const tens = Math.floor(n / 10);
  const ones = n % 10;
  return ones > 0 ? `${TENS[tens]} ${ONES[ones]}` : TENS[tens];
}

function integerToIndianWords(num: number): string {
  const safe = Math.floor(Math.abs(num));
  if (safe === 0) return "Zero";

  const parts: string[] = [];

  const crore = Math.floor(safe / 10_000_000);
  const remAfterCrore = safe % 10_000_000;
  if (crore > 0) {
    parts.push(`${integerToIndianWords(crore)} Crore`);
  }

  const lakh = Math.floor(remAfterCrore / 100_000);
  const remAfterLakh = remAfterCrore % 100_000;
  if (lakh > 0) {
    parts.push(`${twoDigitWords(lakh)} Lakh`);
  }

  const thousand = Math.floor(remAfterLakh / 1000);
  const remAfterThousand = remAfterLakh % 1000;
  if (thousand > 0) {
    parts.push(`${twoDigitWords(thousand)} Thousand`);
  }

  const hundred = Math.floor(remAfterThousand / 100);
  const remLastTwo = remAfterThousand % 100;
  if (hundred > 0) {
    parts.push(`${ONES[hundred]} Hundred`);
  }

  if (remLastTwo > 0) {
    parts.push(twoDigitWords(remLastTwo));
  }

  return parts.join(" ");
}

export function amountInWordsINR(amountPaise: number): string {
  const safePaise = Number.isFinite(amountPaise) ? Math.round(Math.abs(amountPaise)) : 0;
  const rupees = Math.floor(safePaise / 100);
  const paise = safePaise % 100;

  const rupeesWords = integerToIndianWords(rupees);
  if (paise > 0) {
    const paiseWords = twoDigitWords(paise);
    return `Rupees ${rupeesWords} and ${paiseWords} Paise Only`;
  }
  return `Rupees ${rupeesWords} Only`;
}

export function formatTime(
  date: string | Date | null | undefined,
  timeZone = "Asia/Kolkata"
): string {
  if (!date) return "—";
  const d = typeof date === "string" ? new Date(date) : date;
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(d);
}

export function formatPlainINR(amountPaise: number): string {
  const safe = Number.isFinite(amountPaise) ? paiseToRupees(amountPaise) : 0;
  return new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export type PrintFormatOption = "CLASSIC" | "A5" | "A4" | "THERMAL_80";

export function normalizePrintFormat(
  raw?: string | null,
  fallback: PrintFormatOption = "CLASSIC"
): PrintFormatOption {
  const upper = (raw || "").trim().toUpperCase();
  if (upper === "CLASSIC" || upper === "STANDARD" || upper === "BILL") {
    return "CLASSIC";
  }
  if (upper === "A5") return "A5";
  if (upper === "A4") return "A4";
  if (upper === "THERMAL_80" || upper === "THERMAL" || upper === "80MM") {
    return "THERMAL_80";
  }
  return fallback;
}
