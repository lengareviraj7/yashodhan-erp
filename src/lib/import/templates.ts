import { buildCsvDocument, normalizeHeaderKey } from "@/lib/import/csv-excel";

export type ImportEntityType =
  | "products"
  | "raw_materials"
  | "customers"
  | "suppliers";

export interface ImportTemplateDefinition {
  entityType: ImportEntityType;
  label: string;
  fileName: string;
  description: string;
  headers: string[];
  fieldAliases: Record<string, string[]>;
}

export const IMPORT_TEMPLATES: Record<ImportEntityType, ImportTemplateDefinition> = {
  products: {
    entityType: "products",
    label: "Products & Variants (Size-wise SKUs)",
    fileName: "vastraflow-products-template.csv",
    description:
      "Style name, style code, fabric, colour, size, SKU, unit cost, wholesale rate, opening stock, and minimum stock.",
    headers: [
      "Style Name",
      "Style Code",
      "Fabric",
      "Colour",
      "Size",
      "SKU",
      "Unit Cost",
      "Wholesale Rate",
      "Opening Stock",
      "Minimum Stock",
      "Category",
      "HSN Code",
      "GST Rate",
    ],
    fieldAliases: {
      styleName: ["style_name", "product_name", "design_name", "name", "style"],
      styleCode: ["style_code", "product_code", "design_code", "code"],
      fabric: ["fabric", "fabric_type", "material"],
      color: ["colour", "color", "shade"],
      size: ["size", "shirt_size"],
      sku: ["sku", "sku_code", "variant_sku", "barcode"],
      unitCost: [
        "unit_cost",
        "cost_price",
        "cost",
        "purchase_cost",
        "cost_per_piece",
      ],
      wholesaleRate: [
        "wholesale_rate",
        "wholesale_price",
        "rate",
        "selling_rate",
        "price",
      ],
      openingStock: ["opening_stock", "stock", "opening_qty", "qty", "quantity"],
      minStock: ["minimum_stock", "min_stock", "min_stock_level", "reorder_level"],
      category: ["category", "shirt_category"],
      hsnCode: ["hsn_code", "hsn"],
      gstRate: ["gst_rate", "gst", "tax_rate"],
    },
  },
  raw_materials: {
    entityType: "raw_materials",
    label: "Raw Material Opening Stock",
    fileName: "vastraflow-raw-materials-template.csv",
    description:
      "Fabric name, colour, available metres, average cost per metre, fabric type, fabric code, and minimum stock.",
    headers: [
      "Fabric Name",
      "Colour",
      "Available Metres",
      "Average Cost",
      "Fabric Type",
      "Fabric Code",
      "Minimum Stock",
      "GST Rate",
    ],
    fieldAliases: {
      fabricName: ["fabric_name", "material_name", "name", "raw_material"],
      color: ["colour", "color", "shade"],
      availableMetres: [
        "available_metres",
        "available_meters",
        "opening_stock",
        "metres",
        "meters",
        "quantity",
        "qty",
      ],
      averageCost: [
        "average_cost",
        "avg_cost",
        "cost_per_metre",
        "cost_per_meter",
        "rate",
        "rate_per_metre",
      ],
      fabricType: ["fabric_type", "type", "material_type"],
      fabricCode: ["fabric_code", "code", "material_code"],
      minStock: ["minimum_stock", "min_stock", "reorder_level"],
      gstRate: ["gst_rate", "gst", "tax_rate"],
    },
  },
  customers: {
    entityType: "customers",
    label: "Retailers / Customers",
    fileName: "vastraflow-customers-template.csv",
    description:
      "Retail shop name, owner name, 10-digit mobile number, village, opening outstanding balance, city, address, and GSTIN.",
    headers: [
      "Shop Name",
      "Owner",
      "Mobile",
      "Village",
      "Opening Outstanding",
      "City",
      "District",
      "Address",
      "GSTIN",
      "Notes",
    ],
    fieldAliases: {
      shopName: ["shop_name", "retail_shop_name", "customer_name", "firm_name"],
      ownerName: ["owner", "owner_name", "contact_person", "proprietor"],
      mobile: ["mobile", "mobile_number", "phone", "phone_number", "contact"],
      village: ["village", "town", "market_area"],
      openingOutstanding: [
        "opening_outstanding",
        "opening_balance",
        "outstanding_balance",
        "opening_due",
        "balance",
      ],
      city: ["city", "taluka"],
      district: ["district"],
      address: ["address", "full_address"],
      gstin: ["gstin", "gst_no", "gst_number"],
      notes: ["notes", "remarks"],
    },
  },
  suppliers: {
    entityType: "suppliers",
    label: "Suppliers & Job Workers",
    fileName: "vastraflow-suppliers-template.csv",
    description:
      "Supplier/job worker name, party type (FABRIC_SUPPLIER / JOB_WORKER / BOTH), contact person, mobile, city, address, GSTIN, and opening payable balance.",
    headers: [
      "Supplier Name",
      "Party Type",
      "Contact Person",
      "Mobile",
      "City",
      "Address",
      "GSTIN",
      "Stitching Rate",
      "Opening Payable",
      "Notes",
    ],
    fieldAliases: {
      supplierName: [
        "supplier_name",
        "name",
        "party_name",
        "job_worker",
        "garment_unit",
      ],
      partyType: ["party_type", "type", "supplier_type"],
      contactPerson: ["contact_person", "owner", "contact_name"],
      mobile: ["mobile", "mobile_number", "phone", "phone_number"],
      city: ["city", "village", "town"],
      address: ["address", "full_address"],
      gstin: ["gstin", "gst_no", "gst_number"],
      stitchingRate: [
        "stitching_rate",
        "per_shirt_rate",
        "default_stitching_rate",
        "job_rate",
      ],
      openingPayable: [
        "opening_payable",
        "opening_balance",
        "opening_outstanding",
        "payable_balance",
        "balance",
      ],
      notes: ["notes", "remarks"],
    },
  },
};

export function generateImportTemplateCsv(entityType: ImportEntityType): string {
  const def = IMPORT_TEMPLATES[entityType];
  return buildCsvDocument(def.headers, []);
}

/**
 * Extracts a canonical record object from normalized spreadsheet headers using template aliases.
 */
export function mapSpreadsheetRowByAliases(
  raw: Record<string, string>,
  aliases: Record<string, string[]>
): Record<string, string> {
  const normalizedMap: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw)) {
    normalizedMap[normalizeHeaderKey(k)] = (v ?? "").trim();
  }

  const out: Record<string, string> = {};
  for (const [targetField, candidateKeys] of Object.entries(aliases)) {
    let resolved = "";
    for (const key of candidateKeys) {
      if (normalizedMap[key] !== undefined && normalizedMap[key] !== "") {
        resolved = normalizedMap[key];
        break;
      }
    }
    out[targetField] = resolved;
  }
  return out;
}
