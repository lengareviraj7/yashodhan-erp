import { readSheet, type CellValue } from "read-excel-file/node";

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 2000;

export interface ParsedSpreadsheetRow {
  rowNumber: number; // 1-based Excel row (first data row = 2)
  raw: Record<string, string>;
}

export interface ParsedSpreadsheetResult {
  fileType: "csv" | "xlsx";
  headers: string[];
  rows: ParsedSpreadsheetRow[];
}

export function normalizeHeaderKey(header: string): string {
  return header
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function cellToCleanString(value: CellValue | null | undefined): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string") return value.trim();
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return "";
    // Avoid scientific notation for integers like 10-digit Indian mobile numbers
    if (Number.isInteger(value)) {
      return value.toLocaleString("fullwide", { useGrouping: false });
    }
    return String(value);
  }
  if (typeof value === "boolean") return value ? "TRUE" : "FALSE";
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? "" : value.toISOString().slice(0, 10);
  }
  return String(value).trim();
}

/**
 * RFC-4180 compliant CSV parser handling UTF-8 BOM, quoted fields, escaped quotes,
 * CRLF/LF newlines, and empty trailing lines.
 */
export function parseCsvMatrix(csvText: string): string[][] {
  const clean = csvText.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i];

    if (inQuotes) {
      if (ch === '"') {
        const next = clean[i + 1];
        if (next === '"') {
          currentField += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentField += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      currentRow.push(currentField.trim());
      currentField = "";
    } else if (ch === "\r") {
      if (clean[i + 1] === "\n") {
        i += 1;
      }
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== "")) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else if (ch === "\n") {
      currentRow.push(currentField.trim());
      if (currentRow.some((cell) => cell !== "")) {
        rows.push(currentRow);
      }
      currentRow = [];
      currentField = "";
    } else {
      currentField += ch;
    }
  }

  if (currentField.length > 0 || currentRow.length > 0) {
    currentRow.push(currentField.trim());
    if (currentRow.some((cell) => cell !== "")) {
      rows.push(currentRow);
    }
  }

  return rows;
}

export async function parseSpreadsheetBuffer(params: {
  buffer: Buffer;
  fileName: string;
}): Promise<ParsedSpreadsheetResult> {
  const { buffer, fileName } = params;
  if (!buffer || buffer.length === 0) {
    throw new Error("Uploaded file is empty");
  }
  if (buffer.length > MAX_IMPORT_FILE_BYTES) {
    throw new Error("Uploaded file exceeds the 5 MB limit");
  }

  const lowerName = fileName.trim().toLowerCase();
  let fileType: "csv" | "xlsx";
  if (lowerName.endsWith(".csv")) {
    fileType = "csv";
  } else if (lowerName.endsWith(".xlsx")) {
    fileType = "xlsx";
  } else if (lowerName.endsWith(".xls")) {
    throw new Error(
      "Legacy .xls binary format is not supported. Please save your Excel workbook as .xlsx or .csv."
    );
  } else {
    throw new Error("Unsupported file type. Please upload a .csv or .xlsx spreadsheet.");
  }

  let matrix: string[][];
  if (fileType === "csv") {
    const text = buffer.toString("utf8");
    matrix = parseCsvMatrix(text);
  } else {
    const sheetData = await readSheet(buffer);
    matrix = sheetData
      .map((row) => row.map(cellToCleanString))
      .filter((row) => row.some((cell) => cell !== ""));
  }

  if (matrix.length === 0) {
    throw new Error("Spreadsheet contains no header row or data");
  }

  const rawHeaders = matrix[0].map((h) => h.trim());
  const normalizedHeaders = rawHeaders.map(normalizeHeaderKey);
  if (normalizedHeaders.every((h) => h === "")) {
    throw new Error("Spreadsheet header row is empty");
  }

  const dataRows = matrix.slice(1);
  if (dataRows.length === 0) {
    throw new Error("Spreadsheet has headers but zero data rows");
  }
  if (dataRows.length > MAX_IMPORT_ROWS) {
    throw new Error(
      `Spreadsheet has ${dataRows.length} rows, exceeding the maximum batch size of ${MAX_IMPORT_ROWS} rows`
    );
  }

  const rows: ParsedSpreadsheetRow[] = [];
  for (let idx = 0; idx < dataRows.length; idx++) {
    const rowCells = dataRows[idx];
    const record: Record<string, string> = {};
    let hasValue = false;

    for (let c = 0; c < normalizedHeaders.length; c++) {
      const key = normalizedHeaders[c];
      if (!key) continue;
      const val = (rowCells[c] ?? "").trim();
      if (val !== "") hasValue = true;
      record[key] = val;
    }

    if (hasValue) {
      rows.push({
        rowNumber: idx + 2,
        raw: record,
      });
    }
  }

  if (rows.length === 0) {
    throw new Error("No non-empty data rows found below the header row");
  }

  return {
    fileType,
    headers: rawHeaders,
    rows,
  };
}

function escapeCsvCell(value: string | number): string {
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  const str = String(value ?? "");
  // Prevent CSV spreadsheet formula injection on string cells
  const safe = /^[=+\-@\t\r]/.test(str) && !/^-\d+(\.\d+)?$/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildCsvDocument(
  headers: readonly string[],
  rows: ReadonlyArray<ReadonlyArray<string | number>>
): string {
  const lines = [
    headers.map((h) => escapeCsvCell(h)).join(","),
    ...rows.map((r) => r.map((c) => escapeCsvCell(c)).join(",")),
  ];
  return `\uFEFF${lines.join("\r\n")}\r\n`;
}
