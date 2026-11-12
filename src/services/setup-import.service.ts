import { Types } from "mongoose";
import { withTransaction } from "@/lib/db";
import { ApiError } from "@/lib/errors";
import { rupeesToPaise } from "@/lib/format";
import { normalizeSizeConfiguration } from "@/lib/domain/settings-defaults";
import {
  parseSpreadsheetBuffer,
  type ParsedSpreadsheetRow,
} from "@/lib/import/csv-excel";
import {
  IMPORT_TEMPLATES,
  mapSpreadsheetRowByAliases,
  type ImportEntityType,
} from "@/lib/import/templates";
import {
  GSTIN_REGEX,
  INDIAN_MOBILE_REGEX,
  normalizeIndianMobile,
  setupBusinessProfileSchema,
  type SetupCustomerRowInput,
  type SetupProductRowInput,
  type SetupRawMaterialRowInput,
  type SetupSizeSetInput,
  type SetupSupplierRowInput,
} from "@/lib/validation/setup-import";
import { ShopSettings, getShopSettings } from "@/models/ShopSettings";
import { ProductStyle, type IProductStyle } from "@/models/ProductStyle";
import { ProductVariant } from "@/models/ProductVariant";
import { SizeSet } from "@/models/SizeSet";
import { RawMaterial } from "@/models/RawMaterial";
import { Customer } from "@/models/Customer";
import { CustomerLedgerEntry } from "@/models/CustomerLedgerEntry";
import { Supplier, type SupplierPartyType } from "@/models/Supplier";
import { SupplierLedgerEntry } from "@/models/SupplierLedgerEntry";
import { StockMovement } from "@/models/StockMovement";
import { getNextSequence } from "@/models/InvoiceCounter";
import { recordAuditLog } from "@/models/AuditLog";
import {
  DataImportBatch,
  type DataImportScope,
  type IDataImportBatchSummary,
} from "@/models/DataImportBatch";
import type { AuthenticatedActor } from "@/lib/auth-guards";

export interface ValidatedRowFlags {
  duplicateSku: boolean;
  invalidMobile: boolean;
  missingRequired: boolean;
  unconfiguredSize: boolean;
}

export interface ValidatedImportRow<TInput, TNormalized> {
  rowId: string;
  rowNumber: number;
  input: TInput;
  normalized: TNormalized | null;
  isValid: boolean;
  errors: string[];
  warnings: string[];
  flags: ValidatedRowFlags;
}

export interface NormalizedProductRow {
  styleName: string;
  styleCode: string;
  fabric: string;
  color: string;
  size: string;
  sku: string;
  unitCostRupees: number;
  unitCostPaise: number;
  wholesaleRateRupees: number;
  wholesaleRatePaise: number;
  openingStock: number;
  minStock: number;
  category: string;
  hsnCode: string;
  gstRate: number;
}

export interface NormalizedRawMaterialRow {
  fabricName: string;
  color: string;
  availableMetres: number;
  averageCostRupees: number;
  averageCostPaise: number;
  fabricType: string;
  fabricCode: string;
  minStock: number;
  gstRate: number;
}

export interface NormalizedCustomerRow {
  shopName: string;
  ownerName: string;
  mobile: string;
  village: string;
  openingOutstandingRupees: number;
  openingOutstandingPaise: number;
  city: string;
  district: string;
  address: string;
  gstin: string;
  notes: string;
}

export interface NormalizedSupplierRow {
  supplierName: string;
  partyType: SupplierPartyType;
  contactPerson: string;
  mobile: string;
  city: string;
  address: string;
  gstin: string;
  stitchingRateRupees: number;
  stitchingRatePaise: number;
  openingPayableRupees: number;
  openingPayablePaise: number;
  notes: string;
}

export interface NormalizedSizeSetConfig {
  id: string;
  styleCode: string;
  color: string;
  setName: string;
  setCode: string;
  items: Array<{ size: string; qty: number }>;
  totalShirtsPerSet: number;
  isDefault: boolean;
}

export interface ValidatedSizeSetRow {
  id: string;
  input: SetupSizeSetInput;
  normalized: NormalizedSizeSetConfig | null;
  isValid: boolean;
  errors: string[];
}

export interface ValidationSummaryCounts {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  duplicateSkuCount: number;
  invalidMobileCount: number;
  missingFieldCount: number;
  unconfiguredSizeCount: number;
}

export interface SetupValidationResult {
  canCommit: boolean;
  configuredSizes: string[];
  missingSizesDiscovered: string[];
  blockingErrors: string[];
  warnings: string[];
  summary: ValidationSummaryCounts;
  products: Array<ValidatedImportRow<SetupProductRowInput, NormalizedProductRow>>;
  rawMaterials: Array<
    ValidatedImportRow<SetupRawMaterialRowInput, NormalizedRawMaterialRow>
  >;
  customers: Array<
    ValidatedImportRow<SetupCustomerRowInput, NormalizedCustomerRow>
  >;
  suppliers: Array<
    ValidatedImportRow<SetupSupplierRowInput, NormalizedSupplierRow>
  >;
  sizeSets: ValidatedSizeSetRow[];
  existingStylesSummary: Array<{
    styleCode: string;
    styleName: string;
    colors: Array<{ color: string; sizes: string[] }>;
  }>;
}

function toStr(v: unknown): string {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}

function parseFiniteNumber(
  raw: unknown
): { ok: true; value: number } | { ok: false } {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? { ok: true, value: raw } : { ok: false };
  }
  const s = toStr(raw).replace(/,/g, "");
  if (!s) return { ok: false };
  const n = Number(s);
  return Number.isFinite(n) ? { ok: true, value: n } : { ok: false };
}

function slugCode(text: string, maxLen = 8): string {
  const clean = text
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "")
    .slice(0, maxLen);
  return clean || "MAT";
}

function normalizePartyType(raw: string): SupplierPartyType | null {
  const clean = raw
    .trim()
    .toUpperCase()
    .replace(/[\s-]+/g, "_");
  if (!clean || clean === "FABRIC_SUPPLIER" || clean === "FABRIC" || clean === "SUPPLIER") {
    return "FABRIC_SUPPLIER";
  }
  if (
    clean === "JOB_WORKER" ||
    clean === "JOBWORK" ||
    clean === "JOB" ||
    clean === "TAILOR" ||
    clean === "STITCHING" ||
    clean === "GARMENT_UNIT"
  ) {
    return "JOB_WORKER";
  }
  if (clean === "BOTH" || clean === "ALL") {
    return "BOTH";
  }
  return null;
}

function rawRowToProductInput(
  row: ParsedSpreadsheetRow
): SetupProductRowInput {
  const mapped = mapSpreadsheetRowByAliases(
    row.raw,
    IMPORT_TEMPLATES.products.fieldAliases
  );
  return {
    rowId: `prod-${row.rowNumber}`,
    rowNumber: row.rowNumber,
    styleName: mapped.styleName || "",
    styleCode: (mapped.styleCode || "").toUpperCase(),
    fabric: mapped.fabric || "",
    color: mapped.color || "",
    size: (mapped.size || "").toUpperCase(),
    sku: (mapped.sku || "").toUpperCase(),
    unitCost: mapped.unitCost || "",
    wholesaleRate: mapped.wholesaleRate || "",
    openingStock: mapped.openingStock || "0",
    minStock: mapped.minStock || "10",
    category: mapped.category || "Formal",
    hsnCode: mapped.hsnCode || "6205",
    gstRate: mapped.gstRate || "5",
  };
}

function rawRowToRawMaterialInput(
  row: ParsedSpreadsheetRow
): SetupRawMaterialRowInput {
  const mapped = mapSpreadsheetRowByAliases(
    row.raw,
    IMPORT_TEMPLATES.raw_materials.fieldAliases
  );
  return {
    rowId: `rm-${row.rowNumber}`,
    rowNumber: row.rowNumber,
    fabricName: mapped.fabricName || "",
    color: mapped.color || "",
    availableMetres: mapped.availableMetres || "",
    averageCost: mapped.averageCost || "",
    fabricType: mapped.fabricType || "Cotton",
    fabricCode: (mapped.fabricCode || "").toUpperCase(),
    minStock: mapped.minStock || "50",
    gstRate: mapped.gstRate || "5",
  };
}

function rawRowToCustomerInput(
  row: ParsedSpreadsheetRow
): SetupCustomerRowInput {
  const mapped = mapSpreadsheetRowByAliases(
    row.raw,
    IMPORT_TEMPLATES.customers.fieldAliases
  );
  return {
    rowId: `cust-${row.rowNumber}`,
    rowNumber: row.rowNumber,
    shopName: mapped.shopName || "",
    ownerName: mapped.ownerName || "",
    mobile: mapped.mobile || "",
    village: mapped.village || "",
    openingOutstanding: mapped.openingOutstanding || "0",
    city: mapped.city || "",
    district: mapped.district || "",
    address: mapped.address || "",
    gstin: (mapped.gstin || "").toUpperCase(),
    notes: mapped.notes || "",
  };
}

function rawRowToSupplierInput(
  row: ParsedSpreadsheetRow
): SetupSupplierRowInput {
  const mapped = mapSpreadsheetRowByAliases(
    row.raw,
    IMPORT_TEMPLATES.suppliers.fieldAliases
  );
  return {
    rowId: `sup-${row.rowNumber}`,
    rowNumber: row.rowNumber,
    supplierName: mapped.supplierName || "",
    partyType: mapped.partyType || "FABRIC_SUPPLIER",
    contactPerson: mapped.contactPerson || "",
    mobile: mapped.mobile || "",
    city: mapped.city || "",
    address: mapped.address || "",
    gstin: (mapped.gstin || "").toUpperCase(),
    stitchingRate: mapped.stitchingRate || "0",
    openingPayable: mapped.openingPayable || "0",
    notes: mapped.notes || "",
  };
}

export async function parseAndValidateSpreadsheetUpload(params: {
  buffer: Buffer;
  fileName: string;
  entityType: ImportEntityType;
  configuredSizes?: string[];
  autoRegisterMissingSizes?: boolean;
}) {
  let parsed;
  try {
    parsed = await parseSpreadsheetBuffer({
      buffer: params.buffer,
      fileName: params.fileName,
    });
  } catch (err) {
    throw new ApiError(
      400,
      err instanceof Error ? err.message : "Failed to parse spreadsheet file"
    );
  }

  const productInputs =
    params.entityType === "products"
      ? parsed.rows.map(rawRowToProductInput)
      : [];
  const rawMaterialInputs =
    params.entityType === "raw_materials"
      ? parsed.rows.map(rawRowToRawMaterialInput)
      : [];
  const customerInputs =
    params.entityType === "customers"
      ? parsed.rows.map(rawRowToCustomerInput)
      : [];
  const supplierInputs =
    params.entityType === "suppliers"
      ? parsed.rows.map(rawRowToSupplierInput)
      : [];

  const validation = await validateSetupImportBatch({
    products: productInputs,
    rawMaterials: rawMaterialInputs,
    customers: customerInputs,
    suppliers: supplierInputs,
    configuredSizes: params.configuredSizes,
    autoRegisterMissingSizes: params.autoRegisterMissingSizes,
  });

  return {
    fileType: parsed.fileType,
    fileName: params.fileName,
    headers: parsed.headers,
    entityType: params.entityType,
    validation,
  };
}

export async function validateSetupImportBatch(params: {
  products?: Partial<SetupProductRowInput>[];
  rawMaterials?: Partial<SetupRawMaterialRowInput>[];
  customers?: Partial<SetupCustomerRowInput>[];
  suppliers?: Partial<SetupSupplierRowInput>[];
  sizeSets?: SetupSizeSetInput[];
  configuredSizes?: string[];
  autoRegisterMissingSizes?: boolean;
}): Promise<SetupValidationResult> {
  const settings = await getShopSettings();
  const baseSizes = (
    params.configuredSizes && params.configuredSizes.length > 0
      ? params.configuredSizes
      : settings.defaultSizes
  )
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  const configuredSizeSet = new Set(baseSizes);

  const [
    existingStyles,
    existingVariants,
    existingRawMaterials,
    existingCustomers,
    existingSuppliers,
    existingSizeSets,
  ] = await Promise.all([
    ProductStyle.find({ isDeleted: false })
      .select("_id name styleCode gstRate hsnCode category fabricType")
      .lean(),
    ProductVariant.find({ isDeleted: false })
      .select("_id productStyleId color size sku")
      .lean(),
    RawMaterial.find({ isDeleted: false }).select("_id code name color").lean(),
    Customer.find({ isDeleted: false }).select("_id shopName phone").lean(),
    Supplier.find({ isDeleted: false }).select("_id name phone").lean(),
    SizeSet.find({ isDeleted: false }).select("productStyleId color setName").lean(),
  ]);

  const styleByCode = new Map<string, (typeof existingStyles)[number]>();
  const styleById = new Map<string, (typeof existingStyles)[number]>();
  for (const s of existingStyles) {
    styleByCode.set(s.styleCode.toUpperCase(), s);
    styleById.set(s._id.toString(), s);
  }

  const dbSkuSet = new Set<string>();
  const dbVariantTupleSet = new Set<string>(); // `${styleCode}::${colorUpper}::${size}`
  const existingStylesSummaryMap = new Map<
    string,
    { styleCode: string; styleName: string; colorMap: Map<string, Set<string>> }
  >();

  for (const s of existingStyles) {
    existingStylesSummaryMap.set(s.styleCode.toUpperCase(), {
      styleCode: s.styleCode.toUpperCase(),
      styleName: s.name,
      colorMap: new Map(),
    });
  }

  for (const v of existingVariants) {
    dbSkuSet.add(v.sku.toUpperCase());
    const styleDoc = styleById.get(v.productStyleId.toString());
    if (styleDoc) {
      const sc = styleDoc.styleCode.toUpperCase();
      const colorUpper = v.color.trim().toUpperCase();
      const sizeUpper = v.size.trim().toUpperCase();
      dbVariantTupleSet.add(`${sc}::${colorUpper}::${sizeUpper}`);
      const entry = existingStylesSummaryMap.get(sc);
      if (entry) {
        if (!entry.colorMap.has(v.color.trim())) {
          entry.colorMap.set(v.color.trim(), new Set());
        }
        entry.colorMap.get(v.color.trim())!.add(sizeUpper);
      }
    }
  }

  // First pass: sanitize product rows and count intra-batch SKUs and tuples
  const rawProductList = (params.products ?? []).map((p, idx) => ({
    rowId: toStr(p.rowId) || `prod-${idx + 2}`,
    rowNumber: typeof p.rowNumber === "number" ? p.rowNumber : idx + 2,
    styleName: toStr(p.styleName),
    styleCode: toStr(p.styleCode).toUpperCase(),
    fabric: toStr(p.fabric),
    color: toStr(p.color),
    size: toStr(p.size).toUpperCase(),
    sku: toStr(p.sku).toUpperCase(),
    unitCost: p.unitCost ?? "",
    wholesaleRate: p.wholesaleRate ?? "",
    openingStock: p.openingStock ?? "0",
    minStock: p.minStock ?? "10",
    category: toStr(p.category) || "Formal",
    hsnCode: toStr(p.hsnCode) || "6205",
    gstRate: p.gstRate ?? String(settings.defaultGstRate ?? 5),
  }));

  const skuCountInBatch = new Map<string, number>();
  const variantTupleCountInBatch = new Map<string, number>();
  for (const row of rawProductList) {
    if (row.sku) {
      skuCountInBatch.set(row.sku, (skuCountInBatch.get(row.sku) ?? 0) + 1);
    }
    if (row.styleCode && row.color && row.size) {
      const tupleKey = `${row.styleCode}::${row.color.toUpperCase()}::${row.size}`;
      variantTupleCountInBatch.set(
        tupleKey,
        (variantTupleCountInBatch.get(tupleKey) ?? 0) + 1
      );
    }
  }

  const missingSizesDiscoveredSet = new Set<string>();
  const validatedProducts: Array<
    ValidatedImportRow<SetupProductRowInput, NormalizedProductRow>
  > = [];

  for (const input of rawProductList) {
    const errors: string[] = [];
    const warnings: string[] = [];
    let missingRequired = false;
    let duplicateSku = false;
    let unconfiguredSize = false;

    if (!input.styleName || input.styleName.length < 2) {
      missingRequired = true;
      errors.push("Style Name is required (min 2 chars)");
    }
    if (!input.styleCode || input.styleCode.length < 2) {
      missingRequired = true;
      errors.push("Style Code is required (min 2 chars)");
    }
    if (!input.fabric) {
      missingRequired = true;
      errors.push("Fabric is required");
    }
    if (!input.color) {
      missingRequired = true;
      errors.push("Colour is required");
    }
    if (!input.size) {
      missingRequired = true;
      errors.push("Size is required");
    }
    if (!input.sku || input.sku.length < 3) {
      missingRequired = true;
      errors.push("SKU is required (min 3 chars)");
    }

    const costParsed = parseFiniteNumber(input.unitCost);
    if (!costParsed.ok) {
      missingRequired = true;
      errors.push("Unit Cost must be a valid number");
    } else if (costParsed.value < 0) {
      errors.push("Unit Cost cannot be negative");
    }

    const rateParsed = parseFiniteNumber(input.wholesaleRate);
    if (!rateParsed.ok) {
      missingRequired = true;
      errors.push("Wholesale Rate must be a valid number");
    } else if (rateParsed.value < 0) {
      errors.push("Wholesale Rate cannot be negative");
    }

    const stockStr = toStr(input.openingStock);
    const openingParsed =
      stockStr === "" ? { ok: true as const, value: 0 } : parseFiniteNumber(stockStr);
    if (!openingParsed.ok || !Number.isInteger(openingParsed.value) || openingParsed.value < 0) {
      errors.push("Opening Stock must be a non-negative whole number");
    }

    const minStr = toStr(input.minStock);
    const minParsed =
      minStr === "" ? { ok: true as const, value: 10 } : parseFiniteNumber(minStr);
    if (!minParsed.ok || !Number.isInteger(minParsed.value) || minParsed.value < 0) {
      errors.push("Minimum Stock must be a non-negative whole number");
    }

    const gstStr = toStr(input.gstRate);
    const gstParsed =
      gstStr === ""
        ? { ok: true as const, value: settings.defaultGstRate ?? 5 }
        : parseFiniteNumber(gstStr);
    if (!gstParsed.ok || gstParsed.value < 0 || gstParsed.value > 40) {
      errors.push("GST Rate must be between 0 and 40");
    }

    if (input.sku) {
      if ((skuCountInBatch.get(input.sku) ?? 0) > 1) {
        duplicateSku = true;
        errors.push(`Duplicate SKU "${input.sku}" in uploaded rows`);
      }
      if (dbSkuSet.has(input.sku)) {
        duplicateSku = true;
        errors.push(`SKU "${input.sku}" already exists in Product Catalog`);
      }
    }

    if (input.styleCode && input.color && input.size) {
      const tupleKey = `${input.styleCode}::${input.color.toUpperCase()}::${input.size}`;
      if ((variantTupleCountInBatch.get(tupleKey) ?? 0) > 1) {
        duplicateSku = true;
        errors.push(
          `Duplicate combination ${input.styleCode} / ${input.color} / ${input.size} in upload`
        );
      }
      if (dbVariantTupleSet.has(tupleKey)) {
        duplicateSku = true;
        errors.push(
          `Variant ${input.styleCode} / ${input.color} / ${input.size} already exists`
        );
      }
    }

    if (input.size && !configuredSizeSet.has(input.size)) {
      missingSizesDiscoveredSet.add(input.size);
      if (!params.autoRegisterMissingSizes) {
        unconfiguredSize = true;
        errors.push(
          `Size "${input.size}" is not in configured sizes (${baseSizes.join(", ")})`
        );
      } else {
        warnings.push(`Size "${input.size}" will be added to Size Settings`);
      }
    }

    if (
      costParsed.ok &&
      rateParsed.ok &&
      rateParsed.value >= 0 &&
      rateParsed.value < costParsed.value
    ) {
      warnings.push("Wholesale rate is below unit cost");
    }

    const isValid = errors.length === 0;
    validatedProducts.push({
      rowId: input.rowId,
      rowNumber: input.rowNumber,
      input,
      normalized:
        isValid &&
        costParsed.ok &&
        rateParsed.ok &&
        openingParsed.ok &&
        minParsed.ok &&
        gstParsed.ok
          ? {
              styleName: input.styleName,
              styleCode: input.styleCode,
              fabric: input.fabric,
              color: input.color,
              size: input.size,
              sku: input.sku,
              unitCostRupees: costParsed.value,
              unitCostPaise: rupeesToPaise(costParsed.value),
              wholesaleRateRupees: rateParsed.value,
              wholesaleRatePaise: rupeesToPaise(rateParsed.value),
              openingStock: openingParsed.value,
              minStock: minParsed.value,
              category: input.category || "Formal",
              hsnCode: input.hsnCode || "6205",
              gstRate: gstParsed.value,
            }
          : null,
      isValid,
      errors,
      warnings,
      flags: {
        duplicateSku,
        invalidMobile: false,
        missingRequired,
        unconfiguredSize,
      },
    });
  }

  // Validate Raw Materials
  const dbMaterialCodes = new Set(
    existingRawMaterials.map((r) => r.code.toUpperCase())
  );
  const rawMaterialList = (params.rawMaterials ?? []).map((rm, idx) => {
    const fabricName = toStr(rm.fabricName);
    const color = toStr(rm.color);
    const rawCode = toStr(rm.fabricCode).toUpperCase();
    const derivedCode =
      rawCode ||
      `RM-${slugCode(fabricName, 6)}-${slugCode(color || "STD", 4)}-${idx + 1}`;
    return {
      rowId: toStr(rm.rowId) || `rm-${idx + 2}`,
      rowNumber: typeof rm.rowNumber === "number" ? rm.rowNumber : idx + 2,
      fabricName,
      color,
      availableMetres: rm.availableMetres ?? "",
      averageCost: rm.averageCost ?? "",
      fabricType: toStr(rm.fabricType) || "Cotton",
      fabricCode: derivedCode,
      minStock: rm.minStock ?? "50",
      gstRate: rm.gstRate ?? String(settings.defaultGstRate ?? 5),
    };
  });

  const rmCodeCount = new Map<string, number>();
  for (const rm of rawMaterialList) {
    rmCodeCount.set(rm.fabricCode, (rmCodeCount.get(rm.fabricCode) ?? 0) + 1);
  }

  const validatedRawMaterials: Array<
    ValidatedImportRow<SetupRawMaterialRowInput, NormalizedRawMaterialRow>
  > = [];

  for (const input of rawMaterialList) {
    const errors: string[] = [];
    const warnings: string[] = [];
    let missingRequired = false;

    if (!input.fabricName || input.fabricName.length < 2) {
      missingRequired = true;
      errors.push("Fabric Name is required");
    }
    if (!input.color) {
      missingRequired = true;
      errors.push("Colour is required");
    }

    const metresParsed = parseFiniteNumber(input.availableMetres);
    if (!metresParsed.ok) {
      missingRequired = true;
      errors.push("Available Metres must be a valid number");
    } else if (metresParsed.value < 0) {
      errors.push("Available Metres cannot be negative");
    }

    const avgCostParsed = parseFiniteNumber(input.averageCost);
    if (!avgCostParsed.ok) {
      missingRequired = true;
      errors.push("Average Cost must be a valid number");
    } else if (avgCostParsed.value < 0) {
      errors.push("Average Cost cannot be negative");
    }

    const minStr = toStr(input.minStock);
    const minParsed =
      minStr === "" ? { ok: true as const, value: 50 } : parseFiniteNumber(minStr);
    if (!minParsed.ok || minParsed.value < 0) {
      errors.push("Minimum Stock must be non-negative");
    }

    const gstStr = toStr(input.gstRate);
    const gstParsed =
      gstStr === ""
        ? { ok: true as const, value: settings.defaultGstRate ?? 5 }
        : parseFiniteNumber(gstStr);
    if (!gstParsed.ok || gstParsed.value < 0 || gstParsed.value > 40) {
      errors.push("GST Rate must be between 0 and 40");
    }

    if ((rmCodeCount.get(input.fabricCode) ?? 0) > 1) {
      errors.push(`Duplicate Fabric Code "${input.fabricCode}" in upload`);
    }
    if (dbMaterialCodes.has(input.fabricCode)) {
      errors.push(`Fabric Code "${input.fabricCode}" already exists`);
    }

    const isValid = errors.length === 0;
    validatedRawMaterials.push({
      rowId: input.rowId,
      rowNumber: input.rowNumber,
      input,
      normalized:
        isValid &&
        metresParsed.ok &&
        avgCostParsed.ok &&
        minParsed.ok &&
        gstParsed.ok
          ? {
              fabricName: input.fabricName,
              color: input.color,
              availableMetres: Math.round(metresParsed.value * 100) / 100,
              averageCostRupees: avgCostParsed.value,
              averageCostPaise: rupeesToPaise(avgCostParsed.value),
              fabricType: input.fabricType || "Cotton",
              fabricCode: input.fabricCode,
              minStock: Math.round(minParsed.value * 100) / 100,
              gstRate: gstParsed.value,
            }
          : null,
      isValid,
      errors,
      warnings,
      flags: {
        duplicateSku: false,
        invalidMobile: false,
        missingRequired,
        unconfiguredSize: false,
      },
    });
  }

  // Validate Customers
  const dbCustomerKeys = new Set(
    existingCustomers.map(
      (c) =>
        `${c.shopName.trim().toLowerCase()}::${normalizeIndianMobile(c.phone)}`
    )
  );

  const rawCustomerList = (params.customers ?? []).map((c, idx) => ({
    rowId: toStr(c.rowId) || `cust-${idx + 2}`,
    rowNumber: typeof c.rowNumber === "number" ? c.rowNumber : idx + 2,
    shopName: toStr(c.shopName),
    ownerName: toStr(c.ownerName),
    mobile: toStr(c.mobile),
    village: toStr(c.village),
    openingOutstanding: c.openingOutstanding ?? "0",
    city: toStr(c.city),
    district: toStr(c.district),
    address: toStr(c.address),
    gstin: toStr(c.gstin).toUpperCase(),
    notes: toStr(c.notes),
  }));

  const customerKeyCount = new Map<string, number>();
  for (const c of rawCustomerList) {
    const key = `${c.shopName.toLowerCase()}::${normalizeIndianMobile(c.mobile)}`;
    if (c.shopName && c.mobile) {
      customerKeyCount.set(key, (customerKeyCount.get(key) ?? 0) + 1);
    }
  }

  const validatedCustomers: Array<
    ValidatedImportRow<SetupCustomerRowInput, NormalizedCustomerRow>
  > = [];

  for (const input of rawCustomerList) {
    const errors: string[] = [];
    const warnings: string[] = [];
    let missingRequired = false;
    let invalidMobile = false;

    if (!input.shopName || input.shopName.length < 2) {
      missingRequired = true;
      errors.push("Shop Name is required");
    }
    if (!input.ownerName || input.ownerName.length < 2) {
      missingRequired = true;
      errors.push("Owner Name is required");
    }
    if (!input.village) {
      missingRequired = true;
      errors.push("Village is required");
    }

    const normalizedMobile = normalizeIndianMobile(input.mobile);
    if (!input.mobile) {
      missingRequired = true;
      invalidMobile = true;
      errors.push("Mobile number is required");
    } else if (!INDIAN_MOBILE_REGEX.test(normalizedMobile)) {
      invalidMobile = true;
      errors.push(
        `Invalid mobile "${input.mobile}" — must be a 10-digit Indian number starting with 6-9`
      );
    }

    const balStr = toStr(input.openingOutstanding);
    const balParsed =
      balStr === "" ? { ok: true as const, value: 0 } : parseFiniteNumber(balStr);
    if (!balParsed.ok) {
      errors.push("Opening Outstanding must be a valid number");
    }

    if (input.gstin && !GSTIN_REGEX.test(input.gstin)) {
      errors.push(`Invalid GSTIN format "${input.gstin}"`);
    }

    if (input.shopName && normalizedMobile) {
      const key = `${input.shopName.toLowerCase()}::${normalizedMobile}`;
      if ((customerKeyCount.get(key) ?? 0) > 1) {
        errors.push(`Duplicate retailer "${input.shopName}" + ${normalizedMobile} in upload`);
      }
      if (dbCustomerKeys.has(key)) {
        errors.push(`Retailer "${input.shopName}" (${normalizedMobile}) already exists`);
      }
    }

    const isValid = errors.length === 0;
    validatedCustomers.push({
      rowId: input.rowId,
      rowNumber: input.rowNumber,
      input,
      normalized:
        isValid && balParsed.ok
          ? {
              shopName: input.shopName,
              ownerName: input.ownerName,
              mobile: normalizedMobile,
              village: input.village,
              openingOutstandingRupees: balParsed.value,
              openingOutstandingPaise: rupeesToPaise(balParsed.value),
              city: input.city || input.village,
              district: input.district || "",
              address: input.address || input.village,
              gstin: input.gstin,
              notes: input.notes,
            }
          : null,
      isValid,
      errors,
      warnings,
      flags: {
        duplicateSku: false,
        invalidMobile,
        missingRequired,
        unconfiguredSize: false,
      },
    });
  }

  // Validate Suppliers
  const dbSupplierKeys = new Set(
    existingSuppliers.map(
      (s) => `${s.name.trim().toLowerCase()}::${normalizeIndianMobile(s.phone)}`
    )
  );

  const rawSupplierList = (params.suppliers ?? []).map((s, idx) => ({
    rowId: toStr(s.rowId) || `sup-${idx + 2}`,
    rowNumber: typeof s.rowNumber === "number" ? s.rowNumber : idx + 2,
    supplierName: toStr(s.supplierName),
    partyType: toStr(s.partyType) || "FABRIC_SUPPLIER",
    contactPerson: toStr(s.contactPerson),
    mobile: toStr(s.mobile),
    city: toStr(s.city),
    address: toStr(s.address),
    gstin: toStr(s.gstin).toUpperCase(),
    stitchingRate: s.stitchingRate ?? "0",
    openingPayable: s.openingPayable ?? "0",
    notes: toStr(s.notes),
  }));

  const supplierKeyCount = new Map<string, number>();
  for (const s of rawSupplierList) {
    const key = `${s.supplierName.toLowerCase()}::${normalizeIndianMobile(s.mobile)}`;
    if (s.supplierName && s.mobile) {
      supplierKeyCount.set(key, (supplierKeyCount.get(key) ?? 0) + 1);
    }
  }

  const validatedSuppliers: Array<
    ValidatedImportRow<SetupSupplierRowInput, NormalizedSupplierRow>
  > = [];

  for (const input of rawSupplierList) {
    const errors: string[] = [];
    const warnings: string[] = [];
    let missingRequired = false;
    let invalidMobile = false;

    if (!input.supplierName || input.supplierName.length < 2) {
      missingRequired = true;
      errors.push("Supplier Name is required");
    }
    if (!input.contactPerson || input.contactPerson.length < 2) {
      missingRequired = true;
      errors.push("Contact Person is required");
    }
    if (!input.city) {
      missingRequired = true;
      errors.push("City / Village is required");
    }

    const normalizedParty = normalizePartyType(input.partyType);
    if (!normalizedParty) {
      errors.push(
        `Invalid Party Type "${input.partyType}". Use FABRIC_SUPPLIER, JOB_WORKER, or BOTH`
      );
    }

    const normalizedMobile = normalizeIndianMobile(input.mobile);
    if (!input.mobile) {
      missingRequired = true;
      invalidMobile = true;
      errors.push("Mobile number is required");
    } else if (!INDIAN_MOBILE_REGEX.test(normalizedMobile)) {
      invalidMobile = true;
      errors.push(
        `Invalid mobile "${input.mobile}" — must be a 10-digit Indian number starting with 6-9`
      );
    }

    const payStr = toStr(input.openingPayable);
    const payParsed =
      payStr === "" ? { ok: true as const, value: 0 } : parseFiniteNumber(payStr);
    if (!payParsed.ok) {
      errors.push("Opening Payable must be a valid number");
    }

    const stitchStr = toStr(input.stitchingRate);
    const stitchParsed =
      stitchStr === ""
        ? { ok: true as const, value: 0 }
        : parseFiniteNumber(stitchStr);
    if (!stitchParsed.ok || stitchParsed.value < 0) {
      errors.push("Stitching Rate must be a non-negative number");
    }

    if (input.gstin && !GSTIN_REGEX.test(input.gstin)) {
      errors.push(`Invalid GSTIN format "${input.gstin}"`);
    }

    if (input.supplierName && normalizedMobile) {
      const key = `${input.supplierName.toLowerCase()}::${normalizedMobile}`;
      if ((supplierKeyCount.get(key) ?? 0) > 1) {
        errors.push(`Duplicate supplier "${input.supplierName}" + ${normalizedMobile} in upload`);
      }
      if (dbSupplierKeys.has(key)) {
        errors.push(`Supplier "${input.supplierName}" (${normalizedMobile}) already exists`);
      }
    }

    const isValid = errors.length === 0;
    validatedSuppliers.push({
      rowId: input.rowId,
      rowNumber: input.rowNumber,
      input,
      normalized:
        isValid && normalizedParty && payParsed.ok && stitchParsed.ok
          ? {
              supplierName: input.supplierName,
              partyType: normalizedParty,
              contactPerson: input.contactPerson,
              mobile: normalizedMobile,
              city: input.city,
              address: input.address || input.city,
              gstin: input.gstin,
              stitchingRateRupees: stitchParsed.value,
              stitchingRatePaise: rupeesToPaise(stitchParsed.value),
              openingPayableRupees: payParsed.value,
              openingPayablePaise: rupeesToPaise(payParsed.value),
              notes: input.notes,
            }
          : null,
      isValid,
      errors,
      warnings,
      flags: {
        duplicateSku: false,
        invalidMobile,
        missingRequired,
        unconfiguredSize: false,
      },
    });
  }

  // Validate Size Sets against combined virtual pool (valid imported products + existing DB variants)
  const availableVariantPool = new Map<string, Set<string>>(); // `${styleCode}::${COLOR_UPPER}` -> Set<SIZE>
  for (const tuple of dbVariantTupleSet) {
    const [sc, col, sz] = tuple.split("::");
    const groupKey = `${sc}::${col}`;
    if (!availableVariantPool.has(groupKey)) {
      availableVariantPool.set(groupKey, new Set());
    }
    availableVariantPool.get(groupKey)!.add(sz);
  }
  for (const vp of validatedProducts) {
    if (vp.isValid && vp.normalized) {
      const groupKey = `${vp.normalized.styleCode}::${vp.normalized.color.toUpperCase()}`;
      if (!availableVariantPool.has(groupKey)) {
        availableVariantPool.set(groupKey, new Set());
      }
      availableVariantPool.get(groupKey)!.add(vp.normalized.size);
    }
  }

  const dbSizeSetKeys = new Set<string>();
  for (const ss of existingSizeSets) {
    const styleDoc = styleById.get(ss.productStyleId.toString());
    if (styleDoc) {
      dbSizeSetKeys.add(
        `${styleDoc.styleCode.toUpperCase()}::${ss.color.trim().toUpperCase()}::${ss.setName.trim().toLowerCase()}`
      );
    }
  }

  const validatedSizeSets: ValidatedSizeSetRow[] = [];
  const batchSizeSetKeys = new Set<string>();

  for (const ss of params.sizeSets ?? []) {
    const errors: string[] = [];
    const styleCode = ss.styleCode.trim().toUpperCase();
    const color = ss.color.trim();
    const setName = ss.setName.trim();
    const groupKey = `${styleCode}::${color.toUpperCase()}`;
    const pool = availableVariantPool.get(groupKey);

    if (!styleCode || !color || !setName) {
      errors.push("Style Code, Colour, and Set Name are required");
    }

    const items: Array<{ size: string; qty: number }> = [];
    let totalShirtsPerSet = 0;

    for (const [rawSize, qty] of Object.entries(ss.quantities ?? {})) {
      const size = rawSize.trim().toUpperCase();
      if (!size || !qty || qty <= 0) continue;
      if (!Number.isInteger(qty) || qty < 1) {
        errors.push(`Size ${size} quantity must be a positive whole number`);
        continue;
      }
      if (!pool || !pool.has(size)) {
        errors.push(
          `Size ${size} is not available in ${styleCode} (${color}) variants`
        );
      }
      items.push({ size, qty });
      totalShirtsPerSet += qty;
    }

    if (items.length === 0) {
      errors.push("Select at least one size with quantity >= 1");
    }

    const dupKey = `${styleCode}::${color.toUpperCase()}::${setName.toLowerCase()}`;
    if (batchSizeSetKeys.has(dupKey)) {
      errors.push(`Duplicate size set name "${setName}" for ${styleCode} (${color})`);
    }
    if (dbSizeSetKeys.has(dupKey)) {
      errors.push(`Size set "${setName}" already exists for ${styleCode} (${color})`);
    }
    batchSizeSetKeys.add(dupKey);

    const isValid = errors.length === 0;
    validatedSizeSets.push({
      id: ss.id,
      input: ss,
      normalized: isValid
        ? {
            id: ss.id,
            styleCode,
            color,
            setName,
            setCode: (ss.setCode || "").trim().toUpperCase(),
            items,
            totalShirtsPerSet,
            isDefault: ss.isDefault !== false,
          }
        : null,
      isValid,
      errors,
    });
  }

  const allEntityRows = [
    ...validatedProducts,
    ...validatedRawMaterials,
    ...validatedCustomers,
    ...validatedSuppliers,
  ];

  const duplicateSkuCount = validatedProducts.filter(
    (r) => r.flags.duplicateSku
  ).length;
  const invalidMobileCount =
    validatedCustomers.filter((r) => r.flags.invalidMobile).length +
    validatedSuppliers.filter((r) => r.flags.invalidMobile).length;
  const missingFieldCount = allEntityRows.filter(
    (r) => r.flags.missingRequired
  ).length;
  const unconfiguredSizeCount = validatedProducts.filter(
    (r) => r.flags.unconfiguredSize
  ).length;
  const invalidSizeSetsCount = validatedSizeSets.filter((s) => !s.isValid).length;

  const invalidRows =
    allEntityRows.filter((r) => !r.isValid).length + invalidSizeSetsCount;
  const validRows =
    allEntityRows.filter((r) => r.isValid).length +
    validatedSizeSets.filter((s) => s.isValid).length;

  const blockingErrors: string[] = [];
  if (duplicateSkuCount > 0) {
    blockingErrors.push(
      `${duplicateSkuCount} product row(s) have duplicate SKUs or variant combinations.`
    );
  }
  if (invalidMobileCount > 0) {
    blockingErrors.push(
      `${invalidMobileCount} customer/supplier row(s) have invalid 10-digit Indian mobile numbers.`
    );
  }
  if (missingFieldCount > 0) {
    blockingErrors.push(
      `${missingFieldCount} row(s) are missing mandatory fields.`
    );
  }
  if (unconfiguredSizeCount > 0) {
    blockingErrors.push(
      `${unconfiguredSizeCount} product row(s) use sizes not in Size Settings (${Array.from(
        missingSizesDiscoveredSet
      ).join(", ")}).`
    );
  }
  if (invalidSizeSetsCount > 0) {
    blockingErrors.push(
      `${invalidSizeSetsCount} size set configuration(s) have validation errors.`
    );
  }
  const otherRowInvalidCount =
    invalidRows -
    new Set([
      ...validatedProducts
        .filter(
          (r) =>
            !r.isValid &&
            (r.flags.duplicateSku || r.flags.missingRequired || r.flags.unconfiguredSize)
        )
        .map((r) => r.rowId),
      ...validatedRawMaterials
        .filter((r) => !r.isValid && r.flags.missingRequired)
        .map((r) => r.rowId),
      ...validatedCustomers
        .filter((r) => !r.isValid && (r.flags.invalidMobile || r.flags.missingRequired))
        .map((r) => r.rowId),
      ...validatedSuppliers
        .filter((r) => !r.isValid && (r.flags.invalidMobile || r.flags.missingRequired))
        .map((r) => r.rowId),
      ...validatedSizeSets.filter((s) => !s.isValid).map((s) => s.id),
    ]).size;

  if (otherRowInvalidCount > 0 && blockingErrors.length === 0) {
    blockingErrors.push(`${invalidRows} row(s) failed validation checks.`);
  }

  const warnings: string[] = [];
  for (const r of allEntityRows) {
    if (r.warnings.length > 0) {
      warnings.push(`Row #${r.rowNumber}: ${r.warnings.join("; ")}`);
    }
  }

  const existingStylesSummary = Array.from(existingStylesSummaryMap.values())
    .map((item) => ({
      styleCode: item.styleCode,
      styleName: item.styleName,
      colors: Array.from(item.colorMap.entries()).map(([color, sizes]) => ({
        color,
        sizes: Array.from(sizes),
      })),
    }))
    .filter((s) => s.colors.length > 0);

  return {
    canCommit: invalidRows === 0,
    configuredSizes: baseSizes,
    missingSizesDiscovered: Array.from(missingSizesDiscoveredSet),
    blockingErrors,
    warnings,
    summary: {
      totalRows: allEntityRows.length + validatedSizeSets.length,
      validRows,
      invalidRows,
      duplicateSkuCount,
      invalidMobileCount,
      missingFieldCount,
      unconfiguredSizeCount,
    },
    products: validatedProducts,
    rawMaterials: validatedRawMaterials,
    customers: validatedCustomers,
    suppliers: validatedSuppliers,
    sizeSets: validatedSizeSets,
    existingStylesSummary,
  };
}

export async function commitSetupAndImport(params: {
  actor: AuthenticatedActor;
  mode: "ONBOARDING_WIZARD" | "STANDALONE_IMPORT";
  profile?: unknown;
  configuredSizes?: string[];
  autoRegisterMissingSizes?: boolean;
  products?: Partial<SetupProductRowInput>[];
  sizeSets?: SetupSizeSetInput[];
  rawMaterials?: Partial<SetupRawMaterialRowInput>[];
  customers?: Partial<SetupCustomerRowInput>[];
  suppliers?: Partial<SetupSupplierRowInput>[];
  fileNames?: {
    products?: string;
    rawMaterials?: string;
    customers?: string;
    suppliers?: string;
  };
  notes?: string;
}) {
  const { actor, mode } = params;

  let parsedProfile: ReturnType<typeof setupBusinessProfileSchema.parse> | null =
    null;
  if (mode === "ONBOARDING_WIZARD" || params.profile !== undefined) {
    const profileCheck = setupBusinessProfileSchema.safeParse(params.profile);
    if (!profileCheck.success) {
      throw new ApiError(
        400,
        "Business profile validation failed",
        profileCheck.error.flatten()
      );
    }
    parsedProfile = profileCheck.data;
  }

  const validation = await validateSetupImportBatch({
    products: params.products,
    rawMaterials: params.rawMaterials,
    customers: params.customers,
    suppliers: params.suppliers,
    sizeSets: params.sizeSets,
    configuredSizes:
      params.configuredSizes ?? parsedProfile?.defaultSizes,
    autoRegisterMissingSizes: params.autoRegisterMissingSizes,
  });

  if (!validation.canCommit) {
    throw new ApiError(
      400,
      `Cannot import batch: ${validation.blockingErrors.join(" ")}`,
      {
        summary: validation.summary,
        blockingErrors: validation.blockingErrors,
      }
    );
  }

  if (
    mode === "STANDALONE_IMPORT" &&
    validation.products.length === 0 &&
    validation.sizeSets.length === 0 &&
    validation.rawMaterials.length === 0 &&
    validation.customers.length === 0 &&
    validation.suppliers.length === 0
  ) {
    throw new ApiError(400, "No import rows or size sets provided to commit");
  }

  const result = await withTransaction(async (session) => {
    const now = new Date();
    const actorObjId = new Types.ObjectId(actor.id);
    const batchNumber = await getNextSequence("DATA_IMPORT", "IMP", session, 4);

    // 1. Update ShopSettings (Profile, Sizes, Onboarding flag)
    const existingSettings = await ShopSettings.findOne({ key: "DEFAULT" })
      .session(session)
      .lean();

    const baseSizesList =
      params.configuredSizes && params.configuredSizes.length > 0
        ? params.configuredSizes
        : parsedProfile?.defaultSizes ?? existingSettings?.defaultSizes ?? [];

    const combinedSizes = params.autoRegisterMissingSizes
      ? Array.from(
          new Set([
            ...baseSizesList.map((s) => s.trim().toUpperCase()),
            ...validation.missingSizesDiscovered,
          ])
        )
      : baseSizesList;

    const { sizeCatalog, defaultSizes } = normalizeSizeConfiguration({
      existingCatalog: existingSettings?.sizeCatalog,
      incomingDefaultSizes: combinedSizes.length > 0 ? combinedSizes : undefined,
    });

    const settingsUpdate: Record<string, unknown> = {
      key: "DEFAULT",
      defaultSizes,
      sizeCatalog,
      updatedBy: actorObjId,
    };

    if (parsedProfile) {
      settingsUpdate.companyName = parsedProfile.companyName;
      settingsUpdate.businessCategory = parsedProfile.businessCategory;
      settingsUpdate.tagline = parsedProfile.tagline;
      settingsUpdate.ownerName = parsedProfile.ownerName;
      settingsUpdate.phone = parsedProfile.phone;
      settingsUpdate.email = parsedProfile.email ?? "";
      settingsUpdate.address = parsedProfile.address;
      settingsUpdate.village = parsedProfile.village;
      settingsUpdate.city = parsedProfile.city;
      settingsUpdate.state = parsedProfile.state;
      settingsUpdate.stateCode = parsedProfile.stateCode;
      settingsUpdate.pincode = parsedProfile.pincode;
      settingsUpdate.logoUrl = parsedProfile.logoUrl;
      settingsUpdate.gstEnabled = parsedProfile.gstEnabled;
      settingsUpdate.gstin = parsedProfile.gstin;
      settingsUpdate.defaultGstRate = parsedProfile.defaultGstRate;
      settingsUpdate.taxMode = parsedProfile.taxMode;
      settingsUpdate.roundOffEnabled = parsedProfile.roundOffEnabled;
      settingsUpdate.defaultPrintFormat = parsedProfile.defaultPrintFormat;
      settingsUpdate.invoicePrefix = parsedProfile.invoicePrefix;
      settingsUpdate.invoiceShowSizeBreakdown =
        parsedProfile.invoiceShowSizeBreakdown;
      settingsUpdate.invoiceShowBankDetails =
        parsedProfile.invoiceShowBankDetails;
      settingsUpdate.upiId = parsedProfile.upiId;
      settingsUpdate.upiName =
        parsedProfile.upiName || parsedProfile.companyName;
      settingsUpdate.bankName = parsedProfile.bankName;
      settingsUpdate.bankAccountNo = parsedProfile.bankAccountNo;
      settingsUpdate.bankIfsc = parsedProfile.bankIfsc;
      if (parsedProfile.termsAndConditions) {
        settingsUpdate.termsAndConditions = parsedProfile.termsAndConditions;
      }
      if (parsedProfile.returnPolicy) {
        settingsUpdate.returnPolicy = parsedProfile.returnPolicy;
      }
    }

    if (mode === "ONBOARDING_WIZARD") {
      settingsUpdate.onboardingCompleted = true;
      settingsUpdate.onboardingCompletedAt = now;
      settingsUpdate.onboardingCompletedBy = actorObjId;
    }

    await ShopSettings.findOneAndUpdate(
      { key: "DEFAULT" },
      { $set: settingsUpdate },
      { upsert: true, returnDocument: "after", session }
    );

    // 2. Create/Resolve ProductStyles & ProductVariants
    const styleDocByCode = new Map<string, IProductStyle>();
    const existingStyles = await ProductStyle.find({ isDeleted: false })
      .session(session)
      .lean();
    for (const s of existingStyles) {
      styleDocByCode.set(s.styleCode.toUpperCase(), s as IProductStyle);
    }

    let stylesCreated = 0;
    let variantsCreated = 0;
    let totalOpeningPieces = 0;
    let totalStockMovements = 0;

    // Group new product rows by styleCode so each style is created once cleanly
    const validProductRows = validation.products
      .map((r) => r.normalized)
      .filter((n): n is NormalizedProductRow => n !== null);

    const variantIdByTuple = new Map<string, Types.ObjectId>();
    const existingVariants = await ProductVariant.find({ isDeleted: false })
      .select("_id productStyleId color size")
      .session(session)
      .lean();
    const styleCodeById = new Map<string, string>();
    for (const s of existingStyles) {
      styleCodeById.set(s._id.toString(), s.styleCode.toUpperCase());
    }
    for (const v of existingVariants) {
      const sc = styleCodeById.get(v.productStyleId.toString());
      if (sc) {
        variantIdByTuple.set(
          `${sc}::${v.color.trim().toUpperCase()}::${v.size.trim().toUpperCase()}`,
          v._id
        );
      }
    }

    const batchId = new Types.ObjectId();

    for (const prod of validProductRows) {
      let styleDoc = styleDocByCode.get(prod.styleCode);
      if (!styleDoc) {
        const [createdStyle] = await ProductStyle.create(
          [
            {
              name: prod.styleName,
              styleCode: prod.styleCode,
              category: prod.category || "Formal",
              fabricType: prod.fabric || "Cotton",
              sleeveType: "FULL_SLEEVE",
              fitType: "REGULAR_FIT",
              description: "",
              referenceImageUrl: "",
              hsnCode: prod.hsnCode || "6205",
              gstRate: prod.gstRate,
              status: "ACTIVE",
              createdBy: actorObjId,
              updatedBy: actorObjId,
            },
          ],
          { session }
        );
        styleDoc = createdStyle.toObject() as IProductStyle;
        styleDocByCode.set(prod.styleCode, styleDoc);
        stylesCreated += 1;
      }

      const [createdVariant] = await ProductVariant.create(
        [
          {
            productStyleId: styleDoc._id,
            color: prod.color,
            size: prod.size,
            sku: prod.sku,
            costPricePaise: prod.unitCostPaise,
            wholesaleRatePaise: prod.wholesaleRatePaise,
            mrpPaise: 0,
            currentStock: prod.openingStock,
            defectiveStock: 0,
            minStockLevel: prod.minStock,
            isActive: true,
            createdBy: actorObjId,
            updatedBy: actorObjId,
          },
        ],
        { session }
      );
      variantsCreated += 1;
      variantIdByTuple.set(
        `${prod.styleCode}::${prod.color.toUpperCase()}::${prod.size}`,
        createdVariant._id
      );

      if (prod.openingStock > 0) {
        totalOpeningPieces += prod.openingStock;
        await StockMovement.create(
          [
            {
              itemType: "FINISHED_GOOD",
              stockBucket: "SELLABLE",
              productStyleId: styleDoc._id,
              productVariantId: createdVariant._id,
              color: prod.color,
              size: prod.size,
              skuLabel: prod.sku,
              movementType: "OPENING_STOCK",
              quantityDelta: prod.openingStock,
              balanceAfter: prod.openingStock,
              unit: "PIECE",
              unitCostPaise: prod.unitCostPaise,
              totalValuePaise: prod.openingStock * prod.unitCostPaise,
              referenceType: "OPENING_BALANCE",
              referenceId: batchId,
              referenceNumber: batchNumber,
              notes: `Opening stock imported via ${batchNumber}`,
              createdBy: actorObjId,
              createdByName: actor.name,
            },
          ],
          { session }
        );
        totalStockMovements += 1;
      }
    }

    // 3. Create SizeSets
    let sizeSetsCreated = 0;
    const validSizeSets = validation.sizeSets
      .map((s) => s.normalized)
      .filter((n): n is NormalizedSizeSetConfig => n !== null);

    for (const ss of validSizeSets) {
      const styleDoc = styleDocByCode.get(ss.styleCode);
      if (!styleDoc) {
        throw new ApiError(
          400,
          `Referenced style "${ss.styleCode}" not found for size set "${ss.setName}"`
        );
      }

      const resolvedItems = ss.items.map((item) => {
        const variantId = variantIdByTuple.get(
          `${ss.styleCode}::${ss.color.toUpperCase()}::${item.size}`
        );
        if (!variantId) {
          throw new ApiError(
            400,
            `Variant missing for ${ss.styleCode} (${ss.color}) size ${item.size}`
          );
        }
        return {
          productVariantId: variantId,
          size: item.size,
          qty: item.qty,
        };
      });

      await SizeSet.create(
        [
          {
            setName: ss.setName,
            setCode: ss.setCode,
            productStyleId: styleDoc._id,
            color: ss.color,
            items: resolvedItems,
            totalShirtsPerSet: ss.totalShirtsPerSet,
            discountType: "NONE",
            discountPaise: 0,
            discountPercentBps: 0,
            isDefault: ss.isDefault,
            isActive: true,
            createdBy: actorObjId,
            updatedBy: actorObjId,
          },
        ],
        { session }
      );
      sizeSetsCreated += 1;
    }

    // 4. Create Raw Materials + OPENING_STOCK StockMovements
    let rawMaterialsCreated = 0;
    let totalOpeningMetres = 0;
    const validRawMaterials = validation.rawMaterials
      .map((r) => r.normalized)
      .filter((n): n is NormalizedRawMaterialRow => n !== null);

    for (const rm of validRawMaterials) {
      const [createdRm] = await RawMaterial.create(
        [
          {
            code: rm.fabricCode,
            name: rm.fabricName,
            materialType: "FABRIC",
            fabricType: rm.fabricType || "Cotton",
            color: rm.color,
            unit: "METER",
            currentStock: rm.availableMetres,
            reorderLevel: rm.minStock,
            avgCostPerUnitPaise: rm.averageCostPaise,
            lastPurchaseRatePaise: rm.averageCostPaise,
            hsnCode: "5208",
            gstRate: rm.gstRate,
            isActive: true,
            createdBy: actorObjId,
            updatedBy: actorObjId,
          },
        ],
        { session }
      );
      rawMaterialsCreated += 1;

      if (rm.availableMetres > 0) {
        totalOpeningMetres =
          Math.round((totalOpeningMetres + rm.availableMetres) * 100) / 100;
        await StockMovement.create(
          [
            {
              itemType: "RAW_MATERIAL",
              stockBucket: "SELLABLE",
              rawMaterialId: createdRm._id,
              color: rm.color,
              skuLabel: `${createdRm.code} · ${rm.fabricName}`,
              movementType: "OPENING_STOCK",
              quantityDelta: rm.availableMetres,
              balanceAfter: rm.availableMetres,
              unit: "METER",
              unitCostPaise: rm.averageCostPaise,
              totalValuePaise: Math.round(
                rm.availableMetres * rm.averageCostPaise
              ),
              referenceType: "OPENING_BALANCE",
              referenceId: batchId,
              referenceNumber: batchNumber,
              notes: `Opening fabric stock imported via ${batchNumber}`,
              createdBy: actorObjId,
              createdByName: actor.name,
            },
          ],
          { session }
        );
        totalStockMovements += 1;
      }
    }

    // 5. Create Customers + OPENING_BALANCE CustomerLedgerEntry
    let customersCreated = 0;
    let totalCustomerOpeningBalancePaise = 0;
    const validCustomers = validation.customers
      .map((r) => r.normalized)
      .filter((n): n is NormalizedCustomerRow => n !== null);

    for (const cust of validCustomers) {
      let customerCode = await getNextSequence("CUSTOMER", "CUST", session, 4);
      while (
        await Customer.exists({ customerCode }).session(session)
      ) {
        customerCode = await getNextSequence("CUSTOMER", "CUST", session, 4);
      }

      const [createdCust] = await Customer.create(
        [
          {
            customerCode,
            shopName: cust.shopName,
            ownerName: cust.ownerName,
            phone: cust.mobile,
            village: cust.village,
            city: cust.city,
            district: cust.district,
            address: cust.address,
            state: parsedProfile?.state ?? existingSettings?.state ?? "Maharashtra",
            stateCode:
              parsedProfile?.stateCode ?? existingSettings?.stateCode ?? "27",
            gstin: cust.gstin,
            creditLimitPaise: 0,
            paymentTermsDays: existingSettings?.defaultCreditDays ?? 15,
            openingBalancePaise: cust.openingOutstandingPaise,
            totalInvoicedPaise: 0,
            totalPaidPaise: 0,
            totalReturnedPaise: 0,
            outstandingBalancePaise: cust.openingOutstandingPaise,
            notes: cust.notes,
            isActive: true,
            createdBy: actorObjId,
            updatedBy: actorObjId,
          },
        ],
        { session }
      );
      customersCreated += 1;
      totalCustomerOpeningBalancePaise += cust.openingOutstandingPaise;

      if (cust.openingOutstandingPaise !== 0) {
        await CustomerLedgerEntry.create(
          [
            {
              customerId: createdCust._id,
              entryDate: now,
              entryType: "OPENING_BALANCE",
              debitPaise: Math.max(0, cust.openingOutstandingPaise),
              creditPaise: Math.max(0, -cust.openingOutstandingPaise),
              runningBalancePaise: cust.openingOutstandingPaise,
              referenceType: "CUSTOMER",
              referenceId: createdCust._id,
              referenceNumber: customerCode,
              description: `Opening balance from setup import (${batchNumber})`,
              createdBy: actorObjId,
            },
          ],
          { session }
        );
      }
    }

    // 6. Create Suppliers + OPENING_BALANCE SupplierLedgerEntry
    let suppliersCreated = 0;
    let totalSupplierOpeningPayablePaise = 0;
    const validSuppliers = validation.suppliers
      .map((r) => r.normalized)
      .filter((n): n is NormalizedSupplierRow => n !== null);

    for (const sup of validSuppliers) {
      const [createdSup] = await Supplier.create(
        [
          {
            name: sup.supplierName,
            partyType: sup.partyType,
            contactPerson: sup.contactPerson,
            phone: sup.mobile,
            city: sup.city,
            address: sup.address,
            gstin: sup.gstin,
            stateCode:
              parsedProfile?.stateCode ?? existingSettings?.stateCode ?? "27",
            defaultStitchingRatePaise: sup.stitchingRatePaise,
            openingBalancePaise: sup.openingPayablePaise,
            totalBilledPaise: 0,
            totalPaidPaise: 0,
            outstandingPayablePaise: sup.openingPayablePaise,
            notes: sup.notes,
            isActive: true,
            createdBy: actorObjId,
            updatedBy: actorObjId,
          },
        ],
        { session }
      );
      suppliersCreated += 1;
      totalSupplierOpeningPayablePaise += sup.openingPayablePaise;

      if (sup.openingPayablePaise !== 0) {
        await SupplierLedgerEntry.create(
          [
            {
              supplierId: createdSup._id,
              entryDate: now,
              entryType: "OPENING_BALANCE",
              creditPaise: Math.max(0, sup.openingPayablePaise),
              debitPaise: Math.max(0, -sup.openingPayablePaise),
              runningBalancePaise: sup.openingPayablePaise,
              referenceType: "SUPPLIER",
              referenceId: createdSup._id,
              referenceNumber: batchNumber,
              description: `Opening payable balance from setup import (${batchNumber})`,
              createdBy: actorObjId,
            },
          ],
          { session }
        );
      }
    }

    const summary: IDataImportBatchSummary = {
      stylesCreated,
      variantsCreated,
      sizeSetsCreated,
      rawMaterialsCreated,
      customersCreated,
      suppliersCreated,
      totalOpeningPieces,
      totalOpeningMetres,
      totalCustomerOpeningBalancePaise,
      totalSupplierOpeningPayablePaise,
      totalStockMovements,
    };

    const scope: DataImportScope =
      mode === "ONBOARDING_WIZARD"
        ? "ONBOARDING_WIZARD"
        : (() => {
            const scopes: DataImportScope[] = [];
            if (variantsCreated > 0) scopes.push("PRODUCTS");
            if (sizeSetsCreated > 0) scopes.push("SIZE_SETS");
            if (rawMaterialsCreated > 0) scopes.push("RAW_MATERIALS");
            if (customersCreated > 0) scopes.push("CUSTOMERS");
            if (suppliersCreated > 0) scopes.push("SUPPLIERS");
            return scopes.length === 1 ? scopes[0] : "MULTI";
          })();

    const [batchDoc] = await DataImportBatch.create(
      [
        {
          _id: batchId,
          batchNumber,
          importScope: scope,
          sourceMode: mode === "ONBOARDING_WIZARD" ? "WIZARD" : "STANDALONE_IMPORT",
          status: "COMPLETED",
          fileNames: params.fileNames ?? {},
          summary,
          validationWarnings: validation.warnings.slice(0, 50),
          notes: params.notes || "",
          importedBy: actorObjId,
          importedByName: actor.name,
          completedAt: now,
        },
      ],
      { session }
    );

    await recordAuditLog(
      {
        actor,
        action:
          mode === "ONBOARDING_WIZARD"
            ? "ONBOARDING_COMPLETED"
            : "DATA_IMPORT_COMMITTED",
        entityType: "DATA_IMPORT_BATCH",
        entityId: batchDoc._id.toString(),
        entityLabel: batchNumber,
        summary: `${actor.name} completed ${
          mode === "ONBOARDING_WIZARD"
            ? "initial business onboarding"
            : "bulk data import"
        } (${batchNumber}): ${variantsCreated} variants, ${sizeSetsCreated} sets, ${rawMaterialsCreated} fabrics, ${customersCreated} retailers, ${suppliersCreated} suppliers`,
        metadata: {
          mode,
          batchNumber,
          summary,
        },
      },
      session
    );

    return {
      batch: {
        _id: batchDoc._id.toString(),
        batchNumber: batchDoc.batchNumber,
        importScope: batchDoc.importScope,
        sourceMode: batchDoc.sourceMode,
        status: batchDoc.status,
        completedAt: batchDoc.completedAt.toISOString(),
        summary,
      },
      onboardingCompleted:
        mode === "ONBOARDING_WIZARD"
          ? true
          : Boolean(existingSettings?.onboardingCompleted),
      defaultSizes,
    };
  });

  return result;
}

export async function getSetupStatusOverview() {
  const [
    settings,
    productsCount,
    variantsCount,
    sizeSetsCount,
    rawMaterialsCount,
    customersCount,
    suppliersCount,
    recentBatches,
    existingStyles,
    existingVariants,
  ] = await Promise.all([
    getShopSettings(),
    ProductStyle.countDocuments({ isDeleted: false }),
    ProductVariant.countDocuments({ isDeleted: false }),
    SizeSet.countDocuments({ isDeleted: false }),
    RawMaterial.countDocuments({ isDeleted: false }),
    Customer.countDocuments({ isDeleted: false }),
    Supplier.countDocuments({ isDeleted: false }),
    DataImportBatch.find().sort({ completedAt: -1 }).limit(15).lean(),
    ProductStyle.find({ isDeleted: false })
      .select("_id name styleCode")
      .lean(),
    ProductVariant.find({ isDeleted: false })
      .select("productStyleId color size")
      .lean(),
  ]);

  const styleById = new Map(existingStyles.map((s) => [s._id.toString(), s]));
  const stylesSummaryMap = new Map<
    string,
    { styleCode: string; styleName: string; colorMap: Map<string, Set<string>> }
  >();
  for (const s of existingStyles) {
    stylesSummaryMap.set(s.styleCode.toUpperCase(), {
      styleCode: s.styleCode.toUpperCase(),
      styleName: s.name,
      colorMap: new Map(),
    });
  }
  for (const v of existingVariants) {
    const s = styleById.get(v.productStyleId.toString());
    if (!s) continue;
    const entry = stylesSummaryMap.get(s.styleCode.toUpperCase());
    if (!entry) continue;
    const c = v.color.trim();
    if (!entry.colorMap.has(c)) entry.colorMap.set(c, new Set());
    entry.colorMap.get(c)!.add(v.size.trim().toUpperCase());
  }

  return {
    onboardingCompleted: Boolean(settings.onboardingCompleted),
    onboardingCompletedAt: settings.onboardingCompletedAt
      ? settings.onboardingCompletedAt.toISOString()
      : null,
    onboardingDismissedAt: settings.onboardingDismissedAt
      ? settings.onboardingDismissedAt.toISOString()
      : null,
    isFreshWorkspace:
      productsCount === 0 &&
      rawMaterialsCount === 0 &&
      customersCount === 0 &&
      suppliersCount === 0,
    profile: {
      companyName: settings.companyName,
      businessCategory: settings.businessCategory,
      tagline: settings.tagline,
      logoUrl: settings.logoUrl,
      ownerName: settings.ownerName,
      phone: settings.phone,
      email: settings.email,
      address: settings.address,
      village: settings.village,
      city: settings.city,
      state: settings.state,
      stateCode: settings.stateCode,
      pincode: settings.pincode,
      gstEnabled: settings.gstEnabled,
      gstin: settings.gstin,
      defaultGstRate: settings.defaultGstRate,
      taxCategories: settings.taxCategories,
      taxMode: settings.taxMode,
      roundOffEnabled: settings.roundOffEnabled,
      defaultPrintFormat: settings.defaultPrintFormat,
      invoicePrefix: settings.invoicePrefix,
      invoiceShowSizeBreakdown: settings.invoiceShowSizeBreakdown,
      invoiceShowBankDetails: settings.invoiceShowBankDetails,
      upiId: settings.upiId,
      upiName: settings.upiName,
      bankName: settings.bankName,
      bankAccountNo: settings.bankAccountNo,
      bankIfsc: settings.bankIfsc,
      termsAndConditions: settings.termsAndConditions,
      returnPolicy: settings.returnPolicy,
      defaultSizes: settings.defaultSizes,
      productCategories: settings.productCategories,
      fabricTypes: settings.fabricTypes,
      colorCatalog: settings.colorCatalog,
      lowStockThreshold: settings.lowStockThreshold,
    },
    counts: {
      products: productsCount,
      variants: variantsCount,
      sizeSets: sizeSetsCount,
      rawMaterials: rawMaterialsCount,
      customers: customersCount,
      suppliers: suppliersCount,
    },
    existingStylesSummary: Array.from(stylesSummaryMap.values())
      .map((item) => ({
        styleCode: item.styleCode,
        styleName: item.styleName,
        colors: Array.from(item.colorMap.entries()).map(([color, sizes]) => ({
          color,
          sizes: Array.from(sizes),
        })),
      }))
      .filter((s) => s.colors.length > 0),
    recentBatches: recentBatches.map((b) => ({
      _id: b._id.toString(),
      batchNumber: b.batchNumber,
      importScope: b.importScope,
      sourceMode: b.sourceMode,
      status: b.status,
      fileNames: b.fileNames,
      summary: b.summary,
      importedByName: b.importedByName,
      completedAt: b.completedAt.toISOString(),
    })),
  };
}

export async function deferOnboarding(actor: AuthenticatedActor) {
  const now = new Date();
  await ShopSettings.findOneAndUpdate(
    { key: "DEFAULT" },
    {
      $set: {
        onboardingDismissedAt: now,
        updatedBy: new Types.ObjectId(actor.id),
      },
    },
    { upsert: true }
  );

  await recordAuditLog({
    actor,
    action: "ONBOARDING_DEFERRED",
    entityType: "SHOP_SETTINGS",
    entityId: "DEFAULT",
    summary: `${actor.name} deferred initial setup wizard to finish later`,
  });

  return { onboardingDismissedAt: now.toISOString() };
}
