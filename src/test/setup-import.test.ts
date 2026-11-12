import { describe, it, expect, vi, beforeEach } from "vitest";
import type { Session } from "next-auth";
import { zipSync, strToU8 } from "fflate";

const mockSessionHolder = vi.hoisted(() => ({
  value: null as Session | null,
}));

vi.mock("@/auth", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/auth")>();
  return {
    ...actual,
    auth: vi.fn(async () => mockSessionHolder.value),
  };
});

import { dbConnect } from "@/lib/db";
import {
  AuditLog,
  Customer,
  CustomerLedgerEntry,
  DataImportBatch,
  ProductStyle,
  ProductVariant,
  SizeSet,
  StockMovement,
  Supplier,
  SupplierLedgerEntry,
  User,
  getShopSettings,
  hashPassword,
} from "@/models";
import { GET as statusGet } from "@/app/api/setup/status/route";
import { GET as templatesGet } from "@/app/api/setup/templates/route";
import { POST as parsePost } from "@/app/api/setup/parse/route";
import { POST as validatePost } from "@/app/api/setup/validate/route";
import { POST as commitPost } from "@/app/api/setup/commit/route";
import { POST as skipPost } from "@/app/api/setup/skip/route";
import { GET as historyGet } from "@/app/api/setup/history/route";
import type { UserRole } from "@/types/next-auth";

async function seedUser(role: UserRole = "ADMIN") {
  const passwordHash = await hashPassword("VastraFlow@2026");
  return User.create({
    username: `setup_${role.toLowerCase()}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    name: `${role} Setup User`,
    passwordHash,
    role,
    isActive: true,
    sessionVersion: 1,
  });
}

function setSession(user: {
  _id: { toString(): string };
  username: string;
  name: string;
  role: UserRole;
  sessionVersion?: number;
}) {
  mockSessionHolder.value = {
    user: {
      id: user._id.toString(),
      username: user.username,
      name: user.name,
      role: user.role,
      sessionVersion: user.sessionVersion ?? 1,
    },
    expires: new Date(Date.now() + 3600_000).toISOString(),
  } as Session;
}

function escapeXml(val: string): string {
  return val
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildMinimalXlsxBuffer(rows: Array<Array<string | number>>): Buffer {
  const sheetRowsXml = rows
    .map((row, rIdx) => {
      const cellsXml = row
        .map((cell, cIdx) => {
          const colLetter = String.fromCharCode(65 + cIdx);
          const ref = `${colLetter}${rIdx + 1}`;
          if (typeof cell === "number") {
            return `<c r="${ref}"><v>${cell}</v></c>`;
          }
          return `<c r="${ref}" t="inlineStr"><is><t>${escapeXml(String(cell))}</t></is></c>`;
        })
        .join("");
      return `<row r="${rIdx + 1}">${cellsXml}</row>`;
    })
    .join("");

  const files: Record<string, Uint8Array> = {
    "[Content_Types].xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>` +
        `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
        `<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>` +
        `<Default Extension="xml" ContentType="application/xml"/>` +
        `<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>` +
        `<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>` +
        `</Types>`
    ),
    "_rels/.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>` +
        `</Relationships>`
    ),
    "xl/workbook.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>` +
        `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">` +
        `<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>` +
        `</workbook>`
    ),
    "xl/_rels/workbook.xml.rels": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>` +
        `<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        `<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>` +
        `</Relationships>`
    ),
    "xl/worksheets/sheet1.xml": strToU8(
      `<?xml version="1.0" encoding="UTF-8"?>` +
        `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">` +
        `<sheetData>${sheetRowsXml}</sheetData>` +
        `</worksheet>`
    ),
  };

  return Buffer.from(zipSync(files));
}

describe("Milestone 13 — Initial Business Setup & Bulk Data Import", () => {
  beforeEach(async () => {
    await dbConnect();
    mockSessionHolder.value = null;
  });

  it("enforces ADMIN-only RBAC (403 Forbidden for STAFF, MANAGER, BILLING, ACCOUNTANT)", async () => {
    const staff = await seedUser("STAFF");
    const manager = await seedUser("MANAGER");
    const billing = await seedUser("BILLING");
    const accountant = await seedUser("ACCOUNTANT");

    for (const nonAdmin of [staff, manager, billing, accountant]) {
      setSession(nonAdmin);
      const r1 = await statusGet();
      expect(r1.status).toBe(403);

      const r2 = await templatesGet(
        new Request("http://localhost/api/setup/templates?type=products")
      );
      expect(r2.status).toBe(403);

      const r3 = await validatePost(
        new Request("http://localhost/api/setup/validate", {
          method: "POST",
          body: JSON.stringify({}),
        })
      );
      expect(r3.status).toBe(403);

      const r4 = await commitPost(
        new Request("http://localhost/api/setup/commit", {
          method: "POST",
          body: JSON.stringify({ mode: "STANDALONE_IMPORT" }),
        })
      );
      expect(r4.status).toBe(403);

      const r5 = await skipPost();
      expect(r5.status).toBe(403);

      const r6 = await historyGet();
      expect(r6.status).toBe(403);
    }
  });

  it("downloads CSV templates and parses real .xlsx workbooks via read-excel-file/node", async () => {
    const admin = await seedUser("ADMIN");
    setSession(admin);

    for (const type of [
      "products",
      "raw_materials",
      "customers",
      "suppliers",
    ]) {
      const res = await templatesGet(
        new Request(`http://localhost/api/setup/templates?type=${type}`)
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("content-type")).toContain("text/csv");
      const csvText = await res.text();
      expect(csvText.length).toBeGreaterThan(40);
    }

    // Build genuine .xlsx workbook for Raw Materials
    const xlsxBuf = buildMinimalXlsxBuffer([
      ["Fabric Name", "Colour", "Available Metres", "Average Cost", "Fabric Type"],
      ["Pure Belgian Linen", "Olive Green", 125.5, 220, "Linen"],
      ["Combed Oxford Cotton", "White", 300, 140, "Cotton"],
    ]);

    const fd = new FormData();
    fd.append("entityType", "raw_materials");
    fd.append(
      "file",
      new File([new Uint8Array(xlsxBuf)], "fabrics.xlsx", {
        type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
    );

    const parseRes = await parsePost(
      new Request("http://localhost/api/setup/parse", {
        method: "POST",
        body: fd,
      })
    );
    expect(parseRes.status).toBe(200);
    const parsedJson = await parseRes.json();
    expect(parsedJson.fileType).toBe("xlsx");
    expect(parsedJson.validation.canCommit).toBe(true);
    expect(parsedJson.validation.rawMaterials).toHaveLength(2);
    expect(parsedJson.validation.rawMaterials[0].normalized.availableMetres).toBe(
      125.5
    );
    expect(parsedJson.validation.rawMaterials[0].normalized.averageCostPaise).toBe(
      22000
    );
  });

  it("detects duplicate SKUs, invalid mobile numbers, missing mandatory fields, and rejects invalid commits", async () => {
    const admin = await seedUser("ADMIN");
    setSession(admin);

    // Seed an existing product in DB so DB duplicate SKU detection also fires
    const existingStyle = await ProductStyle.create({
      name: "Classic Oxford",
      styleCode: "OX001",
      fabricType: "Cotton",
      status: "ACTIVE",
      createdBy: admin._id,
    });
    await ProductVariant.create({
      productStyleId: existingStyle._id,
      color: "White",
      size: "M",
      sku: "OX001-WHT-M",
      costPricePaise: 24000,
      wholesaleRatePaise: 31000,
      currentStock: 10,
      minStockLevel: 5,
      createdBy: admin._id,
    });

    // CSV with intra-file duplicate SKU, DB duplicate SKU, and missing Wholesale Rate
    const dirtyProductsCsv = [
      "Style Name,Style Code,Fabric,Colour,Size,SKU,Unit Cost,Wholesale Rate,Opening Stock,Minimum Stock",
      "Linen Shirt,LN001,Linen,Black,S,LN001-BLK-S,250,300,20,8",
      "Linen Shirt,LN001,Linen,Black,M,LN001-BLK-S,260,320,30,10", // Duplicate SKU with row above!
      "Oxford Dup,OX002,Cotton,Blue,L,OX001-WHT-M,250,310,12,5", // Collides with existing DB SKU!
      "Missing Rate,LN002,Linen,Olive,XL,LN002-OLV-XL,280,,15,5", // Missing Wholesale Rate!
    ].join("\n");

    const fdProd = new FormData();
    fdProd.append("entityType", "products");
    fdProd.append(
      "file",
      new File([dirtyProductsCsv], "dirty-products.csv", { type: "text/csv" })
    );
    const parseProdRes = await parsePost(
      new Request("http://localhost/api/setup/parse", {
        method: "POST",
        body: fdProd,
      })
    );
    expect(parseProdRes.status).toBe(200);
    const prodData = await parseProdRes.json();
    expect(prodData.validation.canCommit).toBe(false);
    expect(prodData.validation.summary.duplicateSkuCount).toBe(3); // 2 intra-file + 1 DB
    expect(prodData.validation.summary.missingFieldCount).toBe(1);

    // Dirty customers CSV with invalid mobile & missing village
    const dirtyCustCsv = [
      "Shop Name,Owner,Mobile,Village,Opening Outstanding",
      "Sai Collection,Rahul Patil,12345,Vita,5000", // Invalid mobile!
      "No Village Store,Vikram Joshi,9876543210,,1000", // Missing village!
    ].join("\n");

    const fdCust = new FormData();
    fdCust.append("entityType", "customers");
    fdCust.append(
      "file",
      new File([dirtyCustCsv], "dirty-customers.csv", { type: "text/csv" })
    );
    const parseCustRes = await parsePost(
      new Request("http://localhost/api/setup/parse", {
        method: "POST",
        body: fdCust,
      })
    );
    expect(parseCustRes.status).toBe(200);
    const custData = await parseCustRes.json();
    expect(custData.validation.canCommit).toBe(false);
    expect(custData.validation.summary.invalidMobileCount).toBe(1);
    expect(custData.validation.summary.missingFieldCount).toBe(1);

    // Attempting to commit invalid rows MUST be rejected with 400 and insert NOTHING!
    const badCommitRes = await commitPost(
      new Request("http://localhost/api/setup/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "STANDALONE_IMPORT",
          products: prodData.validation.products.map((p: { input: unknown }) => p.input),
          customers: custData.validation.customers.map((c: { input: unknown }) => c.input),
        }),
      })
    );
    expect(badCommitRes.status).toBe(400);
    expect(await ProductStyle.countDocuments({ styleCode: "LN001" })).toBe(0);
    expect(await Customer.countDocuments({ shopName: "Sai Collection" })).toBe(0);
  });

  it("commits full 7-step onboarding atomically (profile, products, size sets, raw materials, customers, suppliers, movements, ledgers, batch history)", async () => {
    const admin = await seedUser("ADMIN");
    setSession(admin);

    // Verify fresh onboarding status initially
    const initialStatus = await (await statusGet()).json();
    expect(initialStatus.onboardingCompleted).toBe(false);

    // Defer / Skip test first -> marks dismissedAt, leaves onboardingCompleted false
    const skipRes = await skipPost();
    expect(skipRes.status).toBe(200);
    const afterSkip = await getShopSettings();
    expect(afterSkip.onboardingCompleted).toBe(false);
    expect(afterSkip.onboardingDismissedAt).toBeDefined();

    // Now prepare valid CSVs / rows for Steps 2, 4, 5, 6 and Size Sets for Step 3
    const validProdCsv = [
      "Style Name,Style Code,Fabric,Colour,Size,SKU,Unit Cost,Wholesale Rate,Opening Stock,Minimum Stock",
      "Linen Shirt,LN001,Linen,Black,S,LN001-BLK-S,250,300,20,8",
      "Linen Shirt,LN001,Linen,Black,M,LN001-BLK-M,260,320,30,10",
      "Linen Shirt,LN001,Linen,Black,L,LN001-BLK-L,270,340,25,10",
    ].join("\n");

    const fdProd = new FormData();
    fdProd.append("entityType", "products");
    fdProd.append(
      "file",
      new File([validProdCsv], "linen-products.csv", { type: "text/csv" })
    );
    const parsedProd = await (
      await parsePost(
        new Request("http://localhost/api/setup/parse", {
          method: "POST",
          body: fdProd,
        })
      )
    ).json();
    expect(parsedProd.validation.canCommit).toBe(true);

    const productInputs = parsedProd.validation.products.map(
      (r: { input: unknown }) => r.input
    );

    const sizeSetInputs = [
      {
        id: "set-ln001-blk",
        styleCode: "LN001",
        color: "Black",
        setName: "Standard S-M-L Assorted",
        setCode: "LN001-BLK-3PC",
        quantities: { S: 1, M: 2, L: 1 },
        isDefault: true,
      },
    ];

    const rawMaterialInputs = [
      {
        rowId: "rm-1",
        rowNumber: 2,
        fabricName: "Belgian Linen 60 Lea",
        color: "Black",
        availableMetres: "150",
        averageCost: "190",
        fabricType: "Linen",
        fabricCode: "FAB-LIN-BLK-01",
        minStock: "40",
      },
    ];

    const customerInputs = [
      {
        rowId: "cust-1",
        rowNumber: 2,
        shopName: "Sai Collection",
        ownerName: "Rahul Patil",
        mobile: "+91 9876543210",
        village: "Vita",
        openingOutstanding: "12500",
        city: "Vita",
        gstin: "",
      },
    ];

    const supplierInputs = [
      {
        rowId: "sup-1",
        rowNumber: 2,
        supplierName: "Ichalkaranji Looms",
        partyType: "FABRIC_SUPPLIER",
        contactPerson: "Mahesh Kulkarni",
        mobile: "9823456789",
        city: "Ichalkaranji",
        address: "Plot 14, MIDC",
        stitchingRate: "0",
        openingPayable: "45000",
      },
    ];

    // Validate combined payload first
    const valRes = await validatePost(
      new Request("http://localhost/api/setup/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          products: productInputs,
          sizeSets: sizeSetInputs,
          rawMaterials: rawMaterialInputs,
          customers: customerInputs,
          suppliers: supplierInputs,
        }),
      })
    );
    expect(valRes.status).toBe(200);
    const valJson = await valRes.json();
    expect(valJson.validation.canCommit).toBe(true);

    // Commit full onboarding batch
    const commitRes = await commitPost(
      new Request("http://localhost/api/setup/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: "ONBOARDING_WIZARD",
          profile: {
            companyName: "Yashodhan Wholesale Shirts",
            ownerName: "Rajesh Deshmukh",
            phone: "9822011223",
            email: "sales@yashodhan.in",
            address: "Shop 8, Textile Market, Ichalkaranji",
            city: "Ichalkaranji",
            state: "Maharashtra",
            stateCode: "27",
            pincode: "416115",
            gstEnabled: true,
            gstin: "27AABCY1234F1Z5",
            defaultGstRate: 5,
            taxMode: "EXCLUSIVE",
            roundOffEnabled: true,
            defaultPrintFormat: "A5",
            invoicePrefix: "YSH",
            defaultSizes: ["S", "M", "L", "XL", "XXL", "3XL"],
          },
          products: productInputs,
          sizeSets: sizeSetInputs,
          rawMaterials: rawMaterialInputs,
          customers: customerInputs,
          suppliers: supplierInputs,
          fileNames: { products: "linen-products.csv" },
          notes: "Initial FY onboarding",
        }),
      })
    );

    expect(commitRes.status).toBe(201);
    const commitJson = await commitRes.json();
    expect(commitJson.onboardingCompleted).toBe(true);
    expect(commitJson.batch.batchNumber).toMatch(/^IMP-\d{4}-\d{4}$/);
    expect(commitJson.batch.summary.stylesCreated).toBe(1);
    expect(commitJson.batch.summary.variantsCreated).toBe(3);
    expect(commitJson.batch.summary.sizeSetsCreated).toBe(1);
    expect(commitJson.batch.summary.rawMaterialsCreated).toBe(1);
    expect(commitJson.batch.summary.customersCreated).toBe(1);
    expect(commitJson.batch.summary.suppliersCreated).toBe(1);
    expect(commitJson.batch.summary.totalOpeningPieces).toBe(75);
    expect(commitJson.batch.summary.totalOpeningMetres).toBe(150);
    expect(commitJson.batch.summary.totalCustomerOpeningBalancePaise).toBe(1250000);
    expect(commitJson.batch.summary.totalSupplierOpeningPayablePaise).toBe(4500000);

    // Verify persisted documents across collections
    const updatedSettings = await getShopSettings();
    expect(updatedSettings.companyName).toBe("Yashodhan Wholesale Shirts");
    expect(updatedSettings.invoicePrefix).toBe("YSH");
    expect(updatedSettings.onboardingCompleted).toBe(true);

    const ln001 = await ProductStyle.findOne({ styleCode: "LN001" }).lean();
    expect(ln001).not.toBeNull();
    const variants = await ProductVariant.find({
      productStyleId: ln001!._id,
    }).lean();
    expect(variants).toHaveLength(3);

    const sizeSet = await SizeSet.findOne({
      productStyleId: ln001!._id,
      color: "Black",
    }).lean();
    expect(sizeSet).not.toBeNull();
    expect(sizeSet!.totalShirtsPerSet).toBe(4);
    expect(sizeSet!.items).toHaveLength(3);

    const fgMovements = await StockMovement.find({
      itemType: "FINISHED_GOOD",
      movementType: "OPENING_STOCK",
      referenceNumber: commitJson.batch.batchNumber,
    }).lean();
    expect(fgMovements).toHaveLength(3);

    const rmMovements = await StockMovement.find({
      itemType: "RAW_MATERIAL",
      movementType: "OPENING_STOCK",
      referenceNumber: commitJson.batch.batchNumber,
    }).lean();
    expect(rmMovements).toHaveLength(1);
    expect(rmMovements[0].quantityDelta).toBe(150);

    const cust = await Customer.findOne({ shopName: "Sai Collection" }).lean();
    expect(cust).not.toBeNull();
    expect(cust!.phone).toBe("9876543210");
    expect(cust!.outstandingBalancePaise).toBe(1250000);
    const custLedger = await CustomerLedgerEntry.findOne({
      customerId: cust!._id,
      entryType: "OPENING_BALANCE",
    }).lean();
    expect(custLedger).not.toBeNull();
    expect(custLedger!.debitPaise).toBe(1250000);

    const sup = await Supplier.findOne({ name: "Ichalkaranji Looms" }).lean();
    expect(sup).not.toBeNull();
    expect(sup!.outstandingPayablePaise).toBe(4500000);
    const supLedger = await SupplierLedgerEntry.findOne({
      supplierId: sup!._id,
      entryType: "OPENING_BALANCE",
    }).lean();
    expect(supLedger).not.toBeNull();
    expect(supLedger!.creditPaise).toBe(4500000);

    const batchCount = await DataImportBatch.countDocuments({
      batchNumber: commitJson.batch.batchNumber,
    });
    expect(batchCount).toBe(1);

    const auditCount = await AuditLog.countDocuments({
      action: "ONBOARDING_COMPLETED",
      entityLabel: commitJson.batch.batchNumber,
    });
    expect(auditCount).toBe(1);

    // History API lists committed batch
    const histRes = await historyGet();
    expect(histRes.status).toBe(200);
    const histJson = await histRes.json();
    expect(histJson.batches.length).toBeGreaterThanOrEqual(1);
    expect(histJson.batches[0].batchNumber).toBe(commitJson.batch.batchNumber);
  });
});
