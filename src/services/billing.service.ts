import { Types, type ClientSession } from "mongoose";
import { ApiError } from "@/lib/errors";
import { hasPermission } from "@/lib/auth/permissions";
import { formatPaiseINR, rupeesToPaise } from "@/lib/format";
import {
  calculateAvailableCompleteSets,
  calculateSizeSetPricingPaise,
  calculateWholesaleInvoicePaise,
  compareShirtSizes,
  type BillingDiscountType,
} from "@/lib/domain/product-pricing";
import { escapeRegex } from "@/lib/validation/common";
import {
  getShopSettings,
  type InvoicePrintFormat,
  type ShopTaxMode,
} from "@/models/ShopSettings";
import type {
  ShopCurrencyCode,
  ShopDateFormat,
  ShopDefaultPaymentMethod,
  TaxCategoryConfig,
} from "@/lib/domain/settings-defaults";
import { InvoiceCounter, getNextSequence } from "@/models/InvoiceCounter";
import { ProductStyle, type IProductStyle } from "@/models/ProductStyle";
import { ProductVariant, type IProductVariant } from "@/models/ProductVariant";
import { SizeSet, type ISizeSet } from "@/models/SizeSet";
import { Customer } from "@/models/Customer";
import {
  SalesInvoice,
  type ISalesInvoice,
  type SalesInvoiceStatus,
  type SalesPaymentMode,
  type SalesPaymentStatus,
} from "@/models/SalesInvoice";
import {
  PaymentReceipt,
  type IPaymentReceipt,
  type ReceiptPaymentMode,
} from "@/models/PaymentReceipt";
import { SalesReturn } from "@/models/SalesReturn";
import { CustomerLedgerEntry } from "@/models/CustomerLedgerEntry";
import { StockMovement } from "@/models/StockMovement";
import { recordAuditLog } from "@/models/AuditLog";
import {
  recalculateCustomerLedger,
  serializeCustomer,
  serializePaymentReceipt,
  type CustomerDTO,
  type CustomerPaymentReceiptDTO,
} from "@/services/customer.service";
import type { UserRole } from "@/types/next-auth";

export interface BillingVariantDTO {
  _id: string;
  sku: string;
  size: string;
  wholesaleRatePaise: number;
  mrpPaise: number;
  costPricePaise?: number;
  currentStock: number;
  minStockLevel: number;
}

export interface BillingSizeSetDTO {
  _id: string;
  setName: string;
  setCode: string;
  color: string;
  isDefault: boolean;
  isInherited?: boolean;
  totalShirtsPerSet: number;
  computedSetPricePaise: number;
  discountAmountPaise: number;
  finalSetPricePaise: number;
  availableCompleteSets: number;
  limitingSize: string | null;
  items: Array<{
    productVariantId: string;
    sku: string;
    size: string;
    qty: number;
    currentStock: number;
    ratePerPiecePaise: number;
  }>;
}

export interface BillingColorOptionDTO {
  color: string;
  totalStockPieces: number;
  variants: BillingVariantDTO[];
  sizeSets: BillingSizeSetDTO[];
}

export interface BillingProductCatalogDTO {
  _id: string;
  styleCode: string;
  name: string;
  category: string;
  fabricType: string;
  hsnCode: string;
  gstRate: number;
  totalStockPieces: number;
  colors: BillingColorOptionDTO[];
}

export interface BillingCustomerOptionDTO {
  _id: string;
  customerCode: string;
  shopName: string;
  ownerName: string;
  phone: string;
  village: string;
  city: string;
  district: string;
  address: string;
  state: string;
  stateCode: string;
  gstin: string;
  creditLimitPaise: number;
  paymentTermsDays: number;
  outstandingBalancePaise: number;
}

export interface BillingShopHeaderDTO {
  companyName: string;
  businessCategory: string;
  tagline: string;
  logoUrl: string;
  ownerName: string;
  phone: string;
  email: string;
  address: string;
  village?: string;
  city: string;
  state: string;
  stateCode: string;
  pincode?: string;
  gstin: string;
  gstEnabled: boolean;
  defaultGstRate: number;
  taxCategories?: TaxCategoryConfig[];
  taxMode: ShopTaxMode;
  roundOffEnabled: boolean;
  defaultPrintFormat: InvoicePrintFormat;
  invoiceShowSizeBreakdown?: boolean;
  invoiceShowBankDetails?: boolean;
  currency?: ShopCurrencyCode;
  dateFormat?: ShopDateFormat;
  timeZone?: string;
  defaultPaymentMethod?: ShopDefaultPaymentMethod;
  upiId: string;
  upiName: string;
  bankName: string;
  bankAccountNo: string;
  bankIfsc: string;
  invoicePrefix: string;
  defaultCreditDays: number;
  termsAndConditions: string;
  returnPolicy: string;
  whatsappSettings?: {
    invoiceTemplate: string;
    reminderTemplate: string;
    publicLinkExpiryDays: number;
  };
}

export interface SalesInvoiceDTO {
  _id: string;
  invoiceNumber: string;
  customerId: string;
  customerCode?: string;
  customerName: string;
  customerOwnerName?: string;
  customerPhone: string;
  customerGstin: string;
  customerVillage: string;
  customerCity: string;
  customerDistrict?: string;
  customerAddress?: string;
  customerState?: string;
  customerStateCode?: string;
  invoiceDate: string;
  dueDate: string | null;
  place: string;
  isInterState: boolean;
  gstEnabled: boolean;
  taxMode: ShopTaxMode;
  sizeSetLines: Array<{
    sizeSetId: string;
    setCode: string;
    productStyleId: string;
    styleCode: string;
    productName: string;
    category: string;
    hsnCode?: string;
    color: string;
    setName: string;
    setCount: number;
    piecesPerSet: number;
    totalPieces: number;
    setRatePaise: number;
    grossAmountPaise: number;
    lineDiscountPaise: number;
    discountPaise: number;
    gstRate: number;
    taxableAmountPaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    lineTotalPaise: number;
    variantBreakdown: Array<{
      productVariantId: string;
      sku: string;
      size: string;
      qtyPerSet: number;
      totalQty: number;
      ratePerPiecePaise: number;
      costPerPiecePaise?: number;
    }>;
  }>;
  looseLines: Array<{
    productVariantId: string;
    productStyleId: string;
    sku: string;
    styleCode: string;
    productName: string;
    category: string;
    hsnCode?: string;
    color: string;
    size: string;
    quantity: number;
    ratePerPiecePaise: number;
    costPerPiecePaise?: number;
    grossAmountPaise: number;
    lineDiscountPaise: number;
    discountPaise: number;
    gstRate: number;
    taxableAmountPaise: number;
    cgstPaise: number;
    sgstPaise: number;
    igstPaise: number;
    lineTotalPaise: number;
  }>;
  totalSetCount: number;
  totalPieces: number;
  grossAmountPaise: number;
  subtotalTaxablePaise: number;
  lineDiscountTotalPaise: number;
  billDiscountPaise: number;
  discountPaise: number;
  cgstPaise: number;
  sgstPaise: number;
  igstPaise: number;
  totalGstPaise: number;
  roundOffPaise: number;
  grandTotalPaise: number;
  totalCogsPaise?: number;
  paidAmountPaise: number;
  returnedAmountPaise: number;
  balanceDuePaise: number;
  paymentMode: SalesPaymentMode;
  paymentReferenceNo: string;
  paymentReceiptId: string | null;
  paymentReceiptNumber?: string | null;
  paymentStatus: SalesPaymentStatus;
  status: SalesInvoiceStatus;
  notes: string;
  receivedBy: string;
  publicToken?: string;
  publicTokenExpiresAt?: string | null;
  publicTokenRevokedAt?: string | null;
  createdByName: string;
  createdAt: string;
}

export interface BillingBootstrapDTO {
  shopSettings: BillingShopHeaderDTO;
  nextInvoicePreviewNumber: string;
  customers: BillingCustomerOptionDTO[];
  catalogProducts: BillingProductCatalogDTO[];
  initialCustomerId: string | null;
}

export function serializeBillingShopHeader(
  settings: Awaited<ReturnType<typeof getShopSettings>>
): BillingShopHeaderDTO {
  const fullAddress = [settings.address, settings.village]
    .filter(Boolean)
    .join(", ");
  return {
    companyName: settings.companyName,
    businessCategory:
      settings.businessCategory || "Shirt Manufacturer & Wholesaler",
    tagline: settings.tagline || "",
    logoUrl: settings.logoUrl || "",
    ownerName: settings.ownerName || "",
    phone: settings.phone || "",
    email: settings.email || "",
    address: fullAddress || "",
    village: settings.village || "",
    city: settings.city || "",
    state: settings.state || "Maharashtra",
    stateCode: settings.stateCode || "27",
    pincode: settings.pincode || "",
    gstin: settings.gstin || "",
    gstEnabled: settings.gstEnabled ?? true,
    defaultGstRate: settings.defaultGstRate ?? 5,
    taxCategories: settings.taxCategories ?? [],
    taxMode: settings.taxMode ?? "EXCLUSIVE",
    roundOffEnabled: settings.roundOffEnabled ?? true,
    defaultPrintFormat: settings.defaultPrintFormat ?? "CLASSIC",
    invoiceShowSizeBreakdown: settings.invoiceShowSizeBreakdown ?? true,
    invoiceShowBankDetails: settings.invoiceShowBankDetails ?? true,
    currency: settings.currency ?? "INR",
    dateFormat: settings.dateFormat ?? "DD/MM/YYYY",
    timeZone: settings.timeZone ?? "Asia/Kolkata",
    defaultPaymentMethod: settings.defaultPaymentMethod ?? "CASH",
    upiId: settings.upiId || "",
    upiName: settings.upiName || settings.companyName,
    bankName: settings.bankName || "",
    bankAccountNo: settings.bankAccountNo || "",
    bankIfsc: settings.bankIfsc || "",
    invoicePrefix: settings.invoicePrefix || "VFL",
    defaultCreditDays: settings.defaultCreditDays ?? 15,
    termsAndConditions: settings.termsAndConditions || "",
    returnPolicy: settings.returnPolicy || "",
    ...(settings.whatsappSettings
      ? { whatsappSettings: settings.whatsappSettings }
      : {}),
  };
}

export function serializeSalesInvoice(
  inv: ISalesInvoice,
  role: UserRole,
  extras?: {
    customerCode?: string;
    customerOwnerName?: string;
    customerDistrict?: string;
    customerAddress?: string;
    customerState?: string;
    customerStateCode?: string;
    paymentReceiptNumber?: string | null;
    categoryByStyleId?: Map<string, string>;
  }
): SalesInvoiceDTO {
  const canViewCost = hasPermission(role, "products:cost");
  const totalSetCount = (inv.sizeSetLines ?? []).reduce(
    (sum, s) => sum + (s.setCount || 0),
    0
  );

  const computedGrossFallback =
    (inv.sizeSetLines ?? []).reduce(
      (sum, s) => sum + (s.grossAmountPaise || s.setRatePaise * s.setCount),
      0
    ) +
    (inv.looseLines ?? []).reduce(
      (sum, l) => sum + (l.grossAmountPaise || l.ratePerPiecePaise * l.quantity),
      0
    );

  const resolvedCustomerCode = inv.customerCode || extras?.customerCode || "";
  const resolvedOwnerName =
    inv.customerOwnerName || extras?.customerOwnerName || "";
  const resolvedDistrict = inv.customerDistrict || extras?.customerDistrict || "";
  const resolvedAddress = inv.customerAddress || extras?.customerAddress || "";
  const resolvedState = inv.customerState || extras?.customerState || "";
  const resolvedStateCode =
    inv.customerStateCode || extras?.customerStateCode || "";

  const dto: SalesInvoiceDTO = {
    _id: inv._id.toString(),
    invoiceNumber: inv.invoiceNumber,
    customerId: inv.customerId.toString(),
    ...(resolvedCustomerCode ? { customerCode: resolvedCustomerCode } : {}),
    customerName: inv.customerName,
    ...(resolvedOwnerName ? { customerOwnerName: resolvedOwnerName } : {}),
    customerPhone: inv.customerPhone || "",
    customerGstin: inv.customerGstin || "",
    customerVillage: inv.customerVillage || "",
    customerCity: inv.customerCity || "",
    ...(resolvedDistrict ? { customerDistrict: resolvedDistrict } : {}),
    ...(resolvedAddress ? { customerAddress: resolvedAddress } : {}),
    ...(resolvedState ? { customerState: resolvedState } : {}),
    ...(resolvedStateCode ? { customerStateCode: resolvedStateCode } : {}),
    invoiceDate: inv.invoiceDate.toISOString(),
    dueDate: inv.dueDate ? inv.dueDate.toISOString() : null,
    place: inv.place || inv.customerCity || inv.customerVillage || "",
    isInterState: Boolean(inv.isInterState),
    gstEnabled: inv.gstEnabled ?? true,
    taxMode: inv.taxMode ?? "EXCLUSIVE",
    sizeSetLines: (inv.sizeSetLines ?? []).map((s) => ({
      sizeSetId: s.sizeSetId.toString(),
      setCode: s.setCode || "",
      productStyleId: s.productStyleId.toString(),
      styleCode: s.styleCode,
      productName: s.productName,
      category:
        s.category ||
        extras?.categoryByStyleId?.get(s.productStyleId.toString()) ||
        "",
      hsnCode: s.hsnCode || "6205",
      color: s.color,
      setName: s.setName,
      setCount: s.setCount,
      piecesPerSet: s.piecesPerSet,
      totalPieces: s.totalPieces,
      setRatePaise: s.setRatePaise,
      grossAmountPaise: s.grossAmountPaise || s.setRatePaise * s.setCount,
      lineDiscountPaise: s.lineDiscountPaise ?? s.discountPaise ?? 0,
      discountPaise: s.discountPaise || 0,
      gstRate: s.gstRate,
      taxableAmountPaise: s.taxableAmountPaise,
      cgstPaise: s.cgstPaise,
      sgstPaise: s.sgstPaise,
      igstPaise: s.igstPaise,
      lineTotalPaise: s.lineTotalPaise,
      variantBreakdown: (s.variantBreakdown ?? []).map((vb) => {
        const row: SalesInvoiceDTO["sizeSetLines"][number]["variantBreakdown"][number] =
          {
            productVariantId: vb.productVariantId.toString(),
            sku: vb.sku,
            size: vb.size,
            qtyPerSet: vb.qtyPerSet,
            totalQty: vb.totalQty,
            ratePerPiecePaise: vb.ratePerPiecePaise,
          };
        if (canViewCost) {
          row.costPerPiecePaise = vb.costPerPiecePaise;
        }
        return row;
      }),
    })),
    looseLines: (inv.looseLines ?? []).map((l) => {
      const row: SalesInvoiceDTO["looseLines"][number] = {
        productVariantId: l.productVariantId.toString(),
        productStyleId: l.productStyleId.toString(),
        sku: l.sku,
        styleCode: l.styleCode,
        productName: l.productName,
        category:
          l.category ||
          extras?.categoryByStyleId?.get(l.productStyleId.toString()) ||
          "",
        hsnCode: l.hsnCode || "6205",
        color: l.color,
        size: l.size,
        quantity: l.quantity,
        ratePerPiecePaise: l.ratePerPiecePaise,
        grossAmountPaise:
          l.grossAmountPaise || l.ratePerPiecePaise * l.quantity,
        lineDiscountPaise: l.lineDiscountPaise ?? l.discountPaise ?? 0,
        discountPaise: l.discountPaise || 0,
        gstRate: l.gstRate,
        taxableAmountPaise: l.taxableAmountPaise,
        cgstPaise: l.cgstPaise,
        sgstPaise: l.sgstPaise,
        igstPaise: l.igstPaise,
        lineTotalPaise: l.lineTotalPaise,
      };
      if (canViewCost) {
        row.costPerPiecePaise = l.costPerPiecePaise;
      }
      return row;
    }),
    totalSetCount,
    totalPieces: inv.totalPieces,
    grossAmountPaise: inv.grossAmountPaise || computedGrossFallback,
    subtotalTaxablePaise: inv.subtotalTaxablePaise,
    lineDiscountTotalPaise:
      inv.lineDiscountTotalPaise ??
      (inv.billDiscountPaise !== undefined
        ? Math.max(0, (inv.discountPaise || 0) - inv.billDiscountPaise)
        : inv.discountPaise || 0),
    billDiscountPaise: inv.billDiscountPaise ?? 0,
    discountPaise: inv.discountPaise || 0,
    cgstPaise: inv.cgstPaise,
    sgstPaise: inv.sgstPaise,
    igstPaise: inv.igstPaise,
    totalGstPaise: inv.totalGstPaise,
    roundOffPaise: inv.roundOffPaise,
    grandTotalPaise: inv.grandTotalPaise,
    paidAmountPaise: inv.paidAmountPaise,
    returnedAmountPaise: inv.returnedAmountPaise || 0,
    balanceDuePaise: inv.balanceDuePaise,
    paymentMode: inv.paymentMode,
    paymentReferenceNo: inv.paymentReferenceNo || "",
    paymentReceiptId: inv.paymentReceiptId
      ? inv.paymentReceiptId.toString()
      : null,
    ...(extras?.paymentReceiptNumber !== undefined
      ? { paymentReceiptNumber: extras.paymentReceiptNumber }
      : {}),
    paymentStatus: inv.paymentStatus,
    status: inv.status,
    notes: inv.notes || "",
    receivedBy: inv.receivedBy || "",
    ...(inv.publicToken ? { publicToken: inv.publicToken } : {}),
    ...(inv.publicTokenExpiresAt
      ? { publicTokenExpiresAt: inv.publicTokenExpiresAt.toISOString() }
      : {}),
    ...(inv.publicTokenRevokedAt
      ? { publicTokenRevokedAt: inv.publicTokenRevokedAt.toISOString() }
      : {}),
    createdByName: inv.createdByName,
    createdAt: inv.createdAt.toISOString(),
  };

  if (canViewCost) {
    dto.totalCogsPaise = inv.totalCogsPaise;
  }

  return dto;
}

function buildBillingSizeSetDTO(params: {
  sizeSet: ISizeSet;
  colorName: string;
  resolvedItems: BillingSizeSetDTO["items"];
  defaultSizes?: readonly string[];
  isInherited?: boolean;
}): BillingSizeSetDTO {
  const { sizeSet, colorName, resolvedItems, defaultSizes, isInherited } = params;
  const sortedItems = [...resolvedItems].sort((a, b) =>
    compareShirtSizes(a.size, b.size, defaultSizes)
  );

  const pricing = calculateSizeSetPricingPaise({
    items: sortedItems.map((it) => ({
      wholesaleRatePaise: it.ratePerPiecePaise,
      qty: it.qty,
    })),
    discountType: sizeSet.discountType,
    discountPaise: sizeSet.discountPaise,
    discountPercentBps: sizeSet.discountPercentBps,
  });

  const avail = calculateAvailableCompleteSets(
    sortedItems.map((it) => ({
      size: it.size,
      qty: it.qty,
      currentStock: it.currentStock,
      isVariantActive: true,
    }))
  );

  return {
    _id: sizeSet._id.toString(),
    setName: sizeSet.setName,
    setCode: sizeSet.setCode || "",
    color: colorName,
    isDefault: Boolean(sizeSet.isDefault),
    ...(isInherited ? { isInherited: true } : {}),
    totalShirtsPerSet: sortedItems.reduce((sum, it) => sum + it.qty, 0),
    computedSetPricePaise: pricing.calculatedSetPricePaise,
    discountAmountPaise: pricing.discountAmountPaise,
    finalSetPricePaise: pricing.finalSetPricePaise,
    availableCompleteSets: avail.availableCompleteSets,
    limitingSize: avail.limitingSize,
    items: sortedItems,
  };
}

export async function getBillingBootstrapData(params: {
  role: UserRole;
  customerId?: string;
}): Promise<BillingBootstrapDTO> {
  const settings = await getShopSettings();
  const canViewCost = hasPermission(params.role, "products:cost");
  const year = String(new Date().getFullYear());
  const prefix = (settings.invoicePrefix || "VFL").trim().toUpperCase();

  const [counterDoc, rawCustomers, rawStyles, rawVariants, rawSizeSets] =
    await Promise.all([
      InvoiceCounter.findOne({
        counterKey: "SALES_INVOICE",
        fiscalYear: year,
      }).lean(),
      Customer.find({ isDeleted: false, isActive: true })
        .sort({ shopName: 1 })
        .lean(),
      ProductStyle.find({ isDeleted: false, status: "ACTIVE" })
        .sort({ name: 1 })
        .lean(),
      ProductVariant.find({ isDeleted: false, isActive: true }).lean(),
      SizeSet.find({ isDeleted: false, isActive: true })
        .sort({ isDefault: -1, setName: 1 })
        .lean(),
    ]);

  let previewSeq = (counterDoc?.seq ?? 0) + 1;
  let nextInvoicePreviewNumber = `${prefix}-${year}-${String(previewSeq).padStart(4, "0")}`;
  // Avoid previewing a number that was already manually/legacy seeded
  for (let i = 0; i < 20; i += 1) {
    const exists = await SalesInvoice.findOne({
      invoiceNumber: nextInvoicePreviewNumber,
    })
      .select("_id")
      .lean();
    if (!exists) break;
    previewSeq += 1;
    nextInvoicePreviewNumber = `${prefix}-${year}-${String(previewSeq).padStart(4, "0")}`;
  }

  const customers: BillingCustomerOptionDTO[] = rawCustomers.map((c) => ({
    _id: c._id.toString(),
    customerCode: c.customerCode,
    shopName: c.shopName,
    ownerName: c.ownerName || "",
    phone: c.phone || "",
    village: c.village || "",
    city: c.city || "",
    district: c.district || "",
    address: c.address || "",
    state: c.state || "Maharashtra",
    stateCode: c.stateCode || "27",
    gstin: c.gstin || "",
    creditLimitPaise: c.creditLimitPaise || 0,
    paymentTermsDays: c.paymentTermsDays ?? 15,
    outstandingBalancePaise: c.outstandingBalancePaise || 0,
  }));

  const variantsByStyle = new Map<string, IProductVariant[]>();
  const variantById = new Map<string, IProductVariant>();
  for (const v of rawVariants) {
    variantById.set(v._id.toString(), v as IProductVariant);
    const key = v.productStyleId.toString();
    const list = variantsByStyle.get(key) ?? [];
    list.push(v as IProductVariant);
    variantsByStyle.set(key, list);
  }

  const setsByStyleAndColor = new Map<string, ISizeSet[]>();
  const setsByStyle = new Map<string, ISizeSet[]>();
  for (const s of rawSizeSets) {
    const styleKey = s.productStyleId.toString();
    const colorKey = `${styleKey}::${s.color.trim().toLowerCase()}`;
    const colorList = setsByStyleAndColor.get(colorKey) ?? [];
    colorList.push(s as ISizeSet);
    setsByStyleAndColor.set(colorKey, colorList);

    const styleList = setsByStyle.get(styleKey) ?? [];
    styleList.push(s as ISizeSet);
    setsByStyle.set(styleKey, styleList);
  }

  const catalogProducts: BillingProductCatalogDTO[] = [];

  for (const style of rawStyles) {
    const styleIdStr = style._id.toString();
    const styleVariants = variantsByStyle.get(styleIdStr) ?? [];
    if (styleVariants.length === 0) continue;

    const colorMap = new Map<string, IProductVariant[]>();
    for (const v of styleVariants) {
      const colorName = v.color.trim();
      const existing = colorMap.get(colorName) ?? [];
      existing.push(v);
      colorMap.set(colorName, existing);
    }

    const colors: BillingColorOptionDTO[] = [];
    for (const [colorName, colorVariants] of Array.from(
      colorMap.entries()
    ).sort(([a], [b]) => a.localeCompare(b))) {
      const sortedVariants = [...colorVariants].sort((a, b) =>
        compareShirtSizes(a.size, b.size, settings.defaultSizes)
      );

      const variantBySize = new Map(
        sortedVariants.map((v) => [v.size.trim().toUpperCase(), v])
      );

      const matchingSets =
        setsByStyleAndColor.get(
          `${styleIdStr}::${colorName.trim().toLowerCase()}`
        ) ?? [];

      const sizeSets: BillingSizeSetDTO[] = [];
      const seenSetNames = new Set<string>();

      for (const s of matchingSets) {
        const resolvedItems: BillingSizeSetDTO["items"] = [];
        let validSet = true;

        for (const item of s.items) {
          const matchedVariant =
            variantById.get(item.productVariantId.toString()) ??
            variantBySize.get(item.size.trim().toUpperCase());
          if (!matchedVariant || matchedVariant.isDeleted || !matchedVariant.isActive) {
            validSet = false;
            break;
          }
          resolvedItems.push({
            productVariantId: matchedVariant._id.toString(),
            sku: matchedVariant.sku,
            size: matchedVariant.size,
            qty: item.qty,
            currentStock: matchedVariant.currentStock,
            ratePerPiecePaise: matchedVariant.wholesaleRatePaise,
          });
        }

        if (!validSet || resolvedItems.length === 0) continue;

        seenSetNames.add(s.setName.trim().toLowerCase());
        sizeSets.push(
          buildBillingSizeSetDTO({
            sizeSet: s,
            colorName,
            resolvedItems,
            defaultSizes: settings.defaultSizes,
          })
        );
      }

      // Also project compatible SizeSets configured on sibling colours of the same style
      // so every colour with matching active sizes can be billed as a Complete Size Set
      // without requiring duplicate SizeSet setup or altering existing stock records.
      const styleTemplateSets = setsByStyle.get(styleIdStr) ?? [];
      for (const s of styleTemplateSets) {
        const nameKey = s.setName.trim().toLowerCase();
        if (seenSetNames.has(nameKey)) continue;

        const resolvedItems: BillingSizeSetDTO["items"] = [];
        let validSet = true;

        for (const item of s.items) {
          const matchedVariant = variantBySize.get(item.size.trim().toUpperCase());
          if (!matchedVariant || matchedVariant.isDeleted || !matchedVariant.isActive) {
            validSet = false;
            break;
          }
          resolvedItems.push({
            productVariantId: matchedVariant._id.toString(),
            sku: matchedVariant.sku,
            size: matchedVariant.size,
            qty: item.qty,
            currentStock: matchedVariant.currentStock,
            ratePerPiecePaise: matchedVariant.wholesaleRatePaise,
          });
        }

        if (!validSet || resolvedItems.length === 0) continue;

        seenSetNames.add(nameKey);
        sizeSets.push(
          buildBillingSizeSetDTO({
            sizeSet: s,
            colorName,
            resolvedItems,
            defaultSizes: settings.defaultSizes,
            isInherited: true,
          })
        );
      }

      const totalColorStock = sortedVariants.reduce(
        (sum, v) => sum + v.currentStock,
        0
      );

      colors.push({
        color: colorName,
        totalStockPieces: totalColorStock,
        variants: sortedVariants.map((v) => {
          const dto: BillingVariantDTO = {
            _id: v._id.toString(),
            sku: v.sku,
            size: v.size,
            wholesaleRatePaise: v.wholesaleRatePaise,
            mrpPaise: v.mrpPaise || v.wholesaleRatePaise,
            currentStock: v.currentStock,
            minStockLevel: v.minStockLevel,
          };
          if (canViewCost) {
            dto.costPricePaise = v.costPricePaise;
          }
          return dto;
        }),
        sizeSets,
      });
    }

    if (colors.length === 0) continue;

    catalogProducts.push({
      _id: styleIdStr,
      styleCode: style.styleCode,
      name: style.name,
      category: style.category,
      fabricType: style.fabricType,
      hsnCode: style.hsnCode || "6205",
      gstRate: style.gstRate ?? settings.defaultGstRate ?? 5,
      totalStockPieces: colors.reduce((sum, c) => sum + c.totalStockPieces, 0),
      colors,
    });
  }

  const initialCustomerId =
    params.customerId &&
    customers.some((c) => c._id === params.customerId)
      ? params.customerId
      : null;

  return {
    shopSettings: serializeBillingShopHeader(settings),
    nextInvoicePreviewNumber,
    customers,
    catalogProducts,
    initialCustomerId,
  };
}

export interface ListSalesInvoicesParams {
  role: UserRole;
  search?: string;
  customerId?: string;
  paymentStatus?: string;
  paymentMode?: string;
  from?: string;
  to?: string;
  limit?: number;
}

async function resolveMissingStyleCategories(
  invoices: ISalesInvoice[]
): Promise<Map<string, string>> {
  const missingIds = new Set<string>();
  for (const inv of invoices) {
    for (const sl of inv.sizeSetLines ?? []) {
      if (!sl.category) missingIds.add(sl.productStyleId.toString());
    }
    for (const ll of inv.looseLines ?? []) {
      if (!ll.category) missingIds.add(ll.productStyleId.toString());
    }
  }
  const map = new Map<string, string>();
  if (missingIds.size === 0) return map;

  const styles = await ProductStyle.find({
    _id: { $in: Array.from(missingIds).map((id) => new Types.ObjectId(id)) },
  })
    .select("category")
    .lean();
  for (const st of styles) {
    map.set(st._id.toString(), st.category || "");
  }
  return map;
}

export async function listSalesInvoices(
  params: ListSalesInvoicesParams
): Promise<{
  invoices: SalesInvoiceDTO[];
  summary: {
    totalInvoices: number;
    totalBilledPaise: number;
    totalCollectedPaise: number;
    totalPendingPaise: number;
    totalPieces: number;
  };
}> {
  const query: Record<string, unknown> = {};

  if (params.search && params.search.trim().length > 0) {
    const regex = new RegExp(escapeRegex(params.search.trim().slice(0, 60)), "i");
    query.$or = [
      { invoiceNumber: regex },
      { customerName: regex },
      { customerPhone: regex },
      { customerVillage: regex },
    ];
  }

  if (params.customerId && Types.ObjectId.isValid(params.customerId)) {
    query.customerId = new Types.ObjectId(params.customerId);
  }

  if (
    params.paymentStatus &&
    ["UNPAID", "PARTIAL", "PAID"].includes(params.paymentStatus)
  ) {
    query.paymentStatus = params.paymentStatus;
  }

  if (
    params.paymentMode &&
    ["CASH", "UPI", "BANK_TRANSFER", "CHEQUE", "CREDIT", "MIXED"].includes(
      params.paymentMode
    )
  ) {
    query.paymentMode = params.paymentMode;
  }

  if (params.from || params.to) {
    const dateRange: Record<string, Date> = {};
    if (params.from) {
      const d = new Date(params.from);
      if (!Number.isNaN(d.getTime())) dateRange.$gte = d;
    }
    if (params.to) {
      const d = new Date(params.to);
      if (!Number.isNaN(d.getTime())) {
        d.setUTCHours(23, 59, 59, 999);
        dateRange.$lte = d;
      }
    }
    if (Object.keys(dateRange).length > 0) {
      query.invoiceDate = dateRange;
    }
  }

  const limit = Math.min(200, Math.max(1, params.limit ?? 50));

  const docs = await SalesInvoice.find(query)
    .sort({ invoiceDate: -1, createdAt: -1 })
    .limit(limit)
    .lean();

  const categoryByStyleId = await resolveMissingStyleCategories(
    docs as ISalesInvoice[]
  );
  const invoices = docs.map((doc) =>
    serializeSalesInvoice(doc as ISalesInvoice, params.role, {
      categoryByStyleId,
    })
  );

  const issuedDocs = docs.filter((d) => d.status === "ISSUED");
  return {
    invoices,
    summary: {
      totalInvoices: issuedDocs.length,
      totalBilledPaise: issuedDocs.reduce((s, d) => s + d.grandTotalPaise, 0),
      totalCollectedPaise: issuedDocs.reduce((s, d) => s + d.paidAmountPaise, 0),
      totalPendingPaise: issuedDocs.reduce((s, d) => s + d.balanceDuePaise, 0),
      totalPieces: issuedDocs.reduce((s, d) => s + d.totalPieces, 0),
    },
  };
}

export async function getSalesInvoiceDetail(
  id: string,
  role: UserRole
): Promise<{
  invoice: SalesInvoiceDTO;
  customer: CustomerDTO | null;
  paymentReceipt: CustomerPaymentReceiptDTO | null;
  shopSettings: BillingShopHeaderDTO;
}> {
  if (!Types.ObjectId.isValid(id)) {
    throw new ApiError(400, "Invalid invoice ID");
  }

  const [inv, settings] = await Promise.all([
    SalesInvoice.findById(id).lean(),
    getShopSettings(),
  ]);

  if (!inv) {
    throw new ApiError(404, "Sales invoice not found");
  }

  const [customerDoc, receiptDoc, categoryByStyleId] = await Promise.all([
    Customer.findById(inv.customerId).lean(),
    inv.paymentReceiptId
      ? PaymentReceipt.findById(inv.paymentReceiptId).lean()
      : Promise.resolve(null),
    resolveMissingStyleCategories([inv as ISalesInvoice]),
  ]);

  const liveHeader = serializeBillingShopHeader(settings);
  const sellerSnap = inv.sellerSnapshot;
  const shopSettings: BillingShopHeaderDTO =
    sellerSnap && sellerSnap.companyName
      ? {
          ...liveHeader,
          companyName: sellerSnap.companyName,
          businessCategory:
            sellerSnap.businessCategory || liveHeader.businessCategory,
          tagline: sellerSnap.tagline ?? liveHeader.tagline,
          logoUrl: sellerSnap.logoUrl ?? liveHeader.logoUrl,
          ownerName: sellerSnap.ownerName ?? liveHeader.ownerName,
          phone: sellerSnap.phone ?? liveHeader.phone,
          email: sellerSnap.email ?? liveHeader.email,
          address: sellerSnap.address ?? liveHeader.address,
          city: sellerSnap.city ?? liveHeader.city,
          state: sellerSnap.state ?? liveHeader.state,
          stateCode: sellerSnap.stateCode ?? liveHeader.stateCode,
          gstin: sellerSnap.gstin ?? liveHeader.gstin,
          upiId: sellerSnap.upiId ?? liveHeader.upiId,
          upiName: sellerSnap.upiName ?? liveHeader.upiName,
          bankName: sellerSnap.bankName ?? liveHeader.bankName,
          bankAccountNo: sellerSnap.bankAccountNo ?? liveHeader.bankAccountNo,
          bankIfsc: sellerSnap.bankIfsc ?? liveHeader.bankIfsc,
          termsAndConditions:
            sellerSnap.termsAndConditions ?? liveHeader.termsAndConditions,
          returnPolicy: sellerSnap.returnPolicy ?? liveHeader.returnPolicy,
        }
      : liveHeader;

  return {
    invoice: serializeSalesInvoice(inv as ISalesInvoice, role, {
      customerCode: inv.customerCode || customerDoc?.customerCode,
      customerOwnerName: inv.customerOwnerName || customerDoc?.ownerName,
      customerDistrict: inv.customerDistrict || customerDoc?.district,
      customerAddress: inv.customerAddress || customerDoc?.address,
      customerState: inv.customerState || customerDoc?.state,
      customerStateCode: inv.customerStateCode || customerDoc?.stateCode,
      paymentReceiptNumber: receiptDoc?.receiptNumber ?? null,
      categoryByStyleId,
    }),
    customer: customerDoc ? serializeCustomer(customerDoc) : null,
    paymentReceipt: receiptDoc
      ? serializePaymentReceipt(receiptDoc as IPaymentReceipt)
      : null,
    shopSettings,
  };
}

export interface CreateWholesaleInvoiceInput {
  customerId: string;
  invoiceDate: string;
  dueDate?: string;
  place?: string;
  customerName?: string;
  customerAddress?: string;
  customerPhone?: string;
  customerGstin?: string;
  isInterState?: boolean;
  sizeSetLines: Array<{
    sizeSetId: string;
    color?: string;
    setCount: number;
    gstRate?: number;
    discountType?: BillingDiscountType;
    discountValue?: number;
  }>;
  looseLines: Array<{
    productVariantId: string;
    quantity: number;
    gstRate?: number;
    discountType?: BillingDiscountType;
    discountValue?: number;
  }>;
  billDiscountType?: BillingDiscountType;
  billDiscountValue?: number;
  paymentMode: "CASH" | "UPI" | "BANK_TRANSFER" | "CHEQUE" | "CREDIT";
  amountReceived: number;
  referenceNo?: string;
  notes?: string;
  receivedBy?: string;
  idempotencyKey?: string;
}

export async function createWholesaleInvoice(params: {
  input: CreateWholesaleInvoiceInput;
  actor: { id: string; username: string; name: string; role: UserRole };
  session: ClientSession;
}): Promise<{
  invoice: SalesInvoiceDTO;
  customer: CustomerDTO;
  paymentReceipt: CustomerPaymentReceiptDTO | null;
  deduplicated: boolean;
}> {
  const { input, actor, session } = params;
  const actorId = new Types.ObjectId(actor.id);

  // 1. Prevent duplicate submissions if client sends an idempotencyKey
  if (input.idempotencyKey) {
    const existing = await SalesInvoice.findOne({
      idempotencyKey: input.idempotencyKey,
    })
      .session(session)
      .lean();
    if (existing) {
      const existingCustomer = await Customer.findById(existing.customerId)
        .session(session)
        .lean();
      const existingReceipt = existing.paymentReceiptId
        ? await PaymentReceipt.findById(existing.paymentReceiptId)
            .session(session)
            .lean()
        : null;
      return {
        invoice: serializeSalesInvoice(existing as ISalesInvoice, actor.role, {
          customerCode: existingCustomer?.customerCode,
          customerOwnerName: existingCustomer?.ownerName,
          customerDistrict: existingCustomer?.district,
          customerAddress: existingCustomer?.address,
          paymentReceiptNumber: existingReceipt?.receiptNumber ?? null,
        }),
        customer: existingCustomer
          ? serializeCustomer(existingCustomer)
          : ({
              _id: existing.customerId.toString(),
              customerCode: "",
              shopName: existing.customerName,
              ownerName: "",
              phone: existing.customerPhone,
              alternatePhone: "",
              email: "",
              village: existing.customerVillage || "",
              city: existing.customerCity || "",
              district: "",
              address: "",
              state: "Maharashtra",
              stateCode: "27",
              pincode: "",
              gstin: existing.customerGstin || "",
              creditLimitPaise: 0,
              paymentTermsDays: 15,
              openingBalancePaise: 0,
              totalInvoicedPaise: existing.grandTotalPaise,
              totalPaidPaise: existing.paidAmountPaise,
              totalReturnedPaise: 0,
              outstandingBalancePaise: existing.balanceDuePaise,
              notes: "",
              isActive: true,
            } satisfies CustomerDTO),
        paymentReceipt: existingReceipt
          ? serializePaymentReceipt(existingReceipt as IPaymentReceipt)
          : null,
        deduplicated: true,
      };
    }
  }

  // 2. Validate dates & settings & customer sequentially inside transaction
  const invoiceDate = new Date(input.invoiceDate);
  if (Number.isNaN(invoiceDate.getTime())) {
    throw new ApiError(400, "Invalid invoice date");
  }

  const settings = await getShopSettings();
  const customer = await Customer.findOne({
    _id: input.customerId,
    isDeleted: false,
  }).session(session);

  if (!customer) {
    throw new ApiError(404, "Selected retail shop customer not found");
  }
  if (!customer.isActive) {
    throw new ApiError(
      400,
      `Customer "${customer.shopName}" is inactive and cannot be billed`
    );
  }

  let dueDate: Date;
  if (input.dueDate && input.dueDate.trim()) {
    dueDate = new Date(input.dueDate);
    if (Number.isNaN(dueDate.getTime())) {
      throw new ApiError(400, "Invalid due date");
    }
  } else {
    const creditDays = customer.paymentTermsDays ?? settings.defaultCreditDays ?? 15;
    dueDate = new Date(invoiceDate.getTime() + creditDays * 24 * 60 * 60 * 1000);
  }

  const gstEnabled = settings.gstEnabled ?? true;
  const taxMode: ShopTaxMode = settings.taxMode ?? "EXCLUSIVE";
  const roundOffEnabled = settings.roundOffEnabled ?? true;
  const isInterState =
    input.isInterState !== undefined
      ? input.isInterState
      : Boolean(
          customer.stateCode &&
            settings.stateCode &&
            customer.stateCode.trim() !== settings.stateCode.trim()
        );

  // 3. Resolve SizeSets, Variants & ProductStyles authoritatively from DB
  const styleCache = new Map<string, IProductStyle>();
  const variantCache = new Map<string, IProductVariant>();

  async function getActiveStyle(styleId: Types.ObjectId): Promise<IProductStyle> {
    const key = styleId.toString();
    const cached = styleCache.get(key);
    if (cached) return cached;
    const style = await ProductStyle.findOne({
      _id: styleId,
      isDeleted: false,
    })
      .session(session)
      .lean();
    if (!style) {
      throw new ApiError(404, "Referenced shirt product style was not found");
    }
    if (style.status !== "ACTIVE") {
      throw new ApiError(
        400,
        `Product "${style.name}" (${style.styleCode}) is ${style.status} and cannot be sold`
      );
    }
    styleCache.set(key, style as IProductStyle);
    return style as IProductStyle;
  }

  async function getActiveVariant(variantId: string | Types.ObjectId): Promise<IProductVariant> {
    const key = variantId.toString();
    const cached = variantCache.get(key);
    if (cached) return cached;
    const variant = await ProductVariant.findOne({
      _id: variantId,
      isDeleted: false,
    })
      .session(session)
      .lean();
    if (!variant) {
      throw new ApiError(404, "Referenced shirt size variant was not found");
    }
    if (!variant.isActive) {
      throw new ApiError(
        400,
        `SKU ${variant.sku} (${variant.color} • ${variant.size}) is inactive and cannot be billed`
      );
    }
    variantCache.set(key, variant as IProductVariant);
    return variant as IProductVariant;
  }

  const setLineInputs = [];
  for (const sInput of input.sizeSetLines) {
    let sizeSet = await SizeSet.findOne({
      _id: sInput.sizeSetId,
      isDeleted: false,
    })
      .session(session)
      .lean();
    if (!sizeSet) {
      throw new ApiError(404, "Selected size set was not found");
    }
    if (!sizeSet.isActive) {
      throw new ApiError(
        400,
        `Size set "${sizeSet.setName}" is inactive and cannot be billed`
      );
    }
    const style = await getActiveStyle(sizeSet.productStyleId);

    const requestedColor = sInput.color?.trim() || sizeSet.color;
    const isSameColor =
      requestedColor.toLowerCase() === sizeSet.color.trim().toLowerCase();

    // If billing another colour using a sibling colour's SizeSet template, prefer an explicit
    // active SizeSet for that target colour if one exists; otherwise map sizes to target colour's variants.
    if (!isSameColor) {
      const explicitTargetSet = await SizeSet.findOne({
        productStyleId: style._id,
        color: new RegExp(`^${escapeRegex(requestedColor)}$`, "i"),
        setName: new RegExp(`^${escapeRegex(sizeSet.setName.trim())}$`, "i"),
        isDeleted: false,
        isActive: true,
      })
        .session(session)
        .lean();
      if (explicitTargetSet) {
        sizeSet = explicitTargetSet;
      }
    }

    const useDirectVariantIds =
      requestedColor.toLowerCase() === sizeSet.color.trim().toLowerCase();

    let resolvedLineColor = sizeSet.color;
    const breakdown = [];

    if (useDirectVariantIds) {
      for (const item of sizeSet.items) {
        const variant = await getActiveVariant(item.productVariantId);
        if (variant.productStyleId.toString() !== style._id.toString()) {
          throw new ApiError(
            400,
            `Variant ${variant.sku} does not belong to size set "${sizeSet.setName}"`
          );
        }
        breakdown.push({
          productVariantId: variant._id.toString(),
          sku: variant.sku,
          size: variant.size,
          qtyPerSet: item.qty,
          ratePerPiecePaise: variant.wholesaleRatePaise,
          costPerPiecePaise: variant.costPricePaise,
        });
      }
    } else {
      const colorVariants = await ProductVariant.find({
        productStyleId: style._id,
        isDeleted: false,
        isActive: true,
      })
        .session(session)
        .lean();
      const matchingColorVariants = colorVariants.filter(
        (v) => v.color.trim().toLowerCase() === requestedColor.toLowerCase()
      );
      if (matchingColorVariants.length === 0) {
        throw new ApiError(
          400,
          `Colour "${requestedColor}" has no active variants for ${style.styleCode}`
        );
      }
      resolvedLineColor = matchingColorVariants[0].color;
      const variantBySize = new Map<string, IProductVariant>();
      for (const v of matchingColorVariants) {
        variantCache.set(v._id.toString(), v as IProductVariant);
        variantBySize.set(v.size.trim().toUpperCase(), v as IProductVariant);
      }

      for (const item of sizeSet.items) {
        const variant = variantBySize.get(item.size.trim().toUpperCase());
        if (!variant) {
          throw new ApiError(
            400,
            `Size "${item.size}" in size set "${sizeSet.setName}" is not available for ${style.styleCode} (${resolvedLineColor})`
          );
        }
        breakdown.push({
          productVariantId: variant._id.toString(),
          sku: variant.sku,
          size: variant.size,
          qtyPerSet: item.qty,
          ratePerPiecePaise: variant.wholesaleRatePaise,
          costPerPiecePaise: variant.costPricePaise,
        });
      }
    }

    const catalogPricing = calculateSizeSetPricingPaise({
      items: breakdown.map((b) => ({
        wholesaleRatePaise: b.ratePerPiecePaise,
        qty: b.qtyPerSet,
      })),
      discountType: sizeSet.discountType,
      discountPaise: sizeSet.discountPaise,
      discountPercentBps: sizeSet.discountPercentBps,
    });

    const lineGstRate = !gstEnabled
      ? 0
      : sInput.gstRate !== undefined
        ? sInput.gstRate
        : (style.gstRate ?? settings.defaultGstRate ?? 5);

    setLineInputs.push({
      sizeSetId: sizeSet._id.toString(),
      setCode: sizeSet.setCode || "",
      setName: sizeSet.setName,
      productStyleId: style._id.toString(),
      styleCode: style.styleCode,
      productName: style.name,
      color: resolvedLineColor,
      setCount: sInput.setCount,
      setRatePaise: catalogPricing.finalSetPricePaise,
      gstRate: lineGstRate,
      discountType: sInput.discountType ?? "NONE",
      discountValue: sInput.discountValue ?? 0,
      variantBreakdown: breakdown,
    });
  }

  const looseLineInputs = [];
  for (const lInput of input.looseLines) {
    const variant = await getActiveVariant(lInput.productVariantId);
    const style = await getActiveStyle(variant.productStyleId);

    const lineGstRate = !gstEnabled
      ? 0
      : lInput.gstRate !== undefined
        ? lInput.gstRate
        : (style.gstRate ?? settings.defaultGstRate ?? 5);

    looseLineInputs.push({
      productVariantId: variant._id.toString(),
      productStyleId: style._id.toString(),
      sku: variant.sku,
      styleCode: style.styleCode,
      productName: style.name,
      color: variant.color,
      size: variant.size,
      quantity: lInput.quantity,
      ratePerPiecePaise: variant.wholesaleRatePaise,
      costPerPiecePaise: variant.costPricePaise,
      gstRate: lineGstRate,
      discountType: lInput.discountType ?? "NONE",
      discountValue: lInput.discountValue ?? 0,
    });
  }

  // 4. Authoritative server-side invoice math in integer paise
  const computed = calculateWholesaleInvoicePaise({
    gstEnabled,
    taxMode,
    roundOffEnabled,
    isInterState,
    sizeSetLines: setLineInputs,
    looseLines: looseLineInputs,
    billDiscountType: input.billDiscountType ?? "NONE",
    billDiscountValue: input.billDiscountValue ?? 0,
  });

  // 5. Validate Payment Mode & Amount Received
  const paidAmountPaise = rupeesToPaise(input.amountReceived ?? 0);
  if (paidAmountPaise < 0) {
    throw new ApiError(400, "Amount received cannot be negative");
  }
  if (paidAmountPaise > computed.grandTotalPaise) {
    throw new ApiError(
      400,
      `Amount received (${formatPaiseINR(paidAmountPaise)}) cannot exceed final payable bill (${formatPaiseINR(computed.grandTotalPaise)})`
    );
  }
  if (input.paymentMode === "CREDIT" && paidAmountPaise > 0) {
    throw new ApiError(
      400,
      "Credit sale cannot have an immediate amount received. Select Cash, UPI, Bank Transfer, or Cheque for partial/full payment."
    );
  }
  if (input.paymentMode !== "CREDIT" && paidAmountPaise <= 0) {
    throw new ApiError(
      400,
      `Enter an amount received for ${input.paymentMode.replaceAll("_", " ")}, or select Credit sale.`
    );
  }

  // 6. Combine stock deductions per variant across ALL Size Sets & Loose lines, then deduct atomically
  const demandByVariant = new Map<
    string,
    {
      variantId: string;
      sku: string;
      productStyleId: Types.ObjectId;
      color: string;
      size: string;
      totalQty: number;
      unitCostPaise: number;
    }
  >();

  for (const sl of computed.sizeSetLines) {
    for (const vb of sl.variantBreakdown) {
      const existing = demandByVariant.get(vb.productVariantId);
      if (existing) {
        existing.totalQty += vb.totalQty;
      } else {
        demandByVariant.set(vb.productVariantId, {
          variantId: vb.productVariantId,
          sku: vb.sku,
          productStyleId: new Types.ObjectId(sl.productStyleId),
          color: sl.color,
          size: vb.size,
          totalQty: vb.totalQty,
          unitCostPaise: vb.costPerPiecePaise,
        });
      }
    }
  }

  for (const ll of computed.looseLines) {
    const existing = demandByVariant.get(ll.productVariantId);
    if (existing) {
      existing.totalQty += ll.quantity;
    } else {
      demandByVariant.set(ll.productVariantId, {
        variantId: ll.productVariantId,
        sku: ll.sku,
        productStyleId: new Types.ObjectId(ll.productStyleId),
        color: ll.color,
        size: ll.size,
        totalQty: ll.quantity,
        unitCostPaise: ll.costPerPiecePaise,
      });
    }
  }

  const deductedVariants: Array<{
    variantId: Types.ObjectId;
    productStyleId: Types.ObjectId;
    sku: string;
    color: string;
    size: string;
    qty: number;
    balanceAfter: number;
    unitCostPaise: number;
  }> = [];

  for (const demand of demandByVariant.values()) {
    const updatedVariant = await ProductVariant.findOneAndUpdate(
      {
        _id: demand.variantId,
        isDeleted: false,
        isActive: true,
        currentStock: { $gte: demand.totalQty },
      },
      { $inc: { currentStock: -demand.totalQty } },
      { returnDocument: "after", session }
    );

    if (!updatedVariant) {
      const snapshot = variantCache.get(demand.variantId);
      const available = snapshot?.currentStock ?? 0;
      throw new ApiError(
        400,
        `Insufficient stock for ${demand.sku} (${demand.color} • ${demand.size}): available ${available} pcs, required ${demand.totalQty} pcs`
      );
    }

    deductedVariants.push({
      variantId: updatedVariant._id,
      productStyleId: demand.productStyleId,
      sku: demand.sku,
      color: demand.color,
      size: demand.size,
      qty: demand.totalQty,
      balanceAfter: updatedVariant.currentStock,
      unitCostPaise: demand.unitCostPaise,
    });
  }

  // 7. Generate collision-safe atomic invoice number
  const invoicePrefix = (settings.invoicePrefix || "VFL").trim().toUpperCase();
  let invoiceNumber = "";
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = await getNextSequence(
      "SALES_INVOICE",
      invoicePrefix,
      session,
      4
    );
    const conflict = await SalesInvoice.findOne({ invoiceNumber: candidate })
      .select("_id")
      .session(session)
      .lean();
    if (!conflict) {
      invoiceNumber = candidate;
      break;
    }
  }
  if (!invoiceNumber) {
    throw new ApiError(500, "Unable to allocate unique invoice number");
  }

  const balanceDuePaise = computed.grandTotalPaise - paidAmountPaise;
  const paymentStatus: SalesPaymentStatus =
    balanceDuePaise === 0
      ? "PAID"
      : paidAmountPaise > 0
        ? "PARTIAL"
        : "UNPAID";

  const referenceNo = (input.referenceNo ?? "").trim();
  const notes = (input.notes ?? "").trim();
  const receivedBy = (input.receivedBy ?? "").trim();
  const resolvedCustomerName =
    (input.customerName ?? "").trim() || customer.shopName;
  const resolvedCustomerPhone =
    (input.customerPhone ?? "").trim() || customer.phone || "";
  const resolvedCustomerGstin =
    input.customerGstin !== undefined
      ? input.customerGstin.trim().toUpperCase()
      : customer.gstin || "";
  const resolvedCustomerAddress =
    input.customerAddress !== undefined
      ? input.customerAddress.trim()
      : customer.address || "";
  const resolvedPlace =
    (input.place ?? "").trim() ||
    customer.village ||
    customer.city ||
    settings.city ||
    settings.village ||
    "";

  const hsnByStyleId = new Map<string, string>();
  const categoryByStyleId = new Map<string, string>();
  for (const [sid, st] of styleCache.entries()) {
    hsnByStyleId.set(sid, st.hsnCode || "6205");
    categoryByStyleId.set(sid, st.category || "");
  }

  // 8. Save SalesInvoice snapshot (immutable customer, seller, line product/size/price snapshot)
  const [createdInvoice] = await SalesInvoice.create(
    [
      {
        invoiceNumber,
        customerId: customer._id,
        customerCode: customer.customerCode || "",
        customerName: resolvedCustomerName,
        customerOwnerName: customer.ownerName || "",
        customerPhone: resolvedCustomerPhone,
        customerGstin: resolvedCustomerGstin,
        customerVillage: customer.village || "",
        customerCity: customer.city || customer.village || "",
        customerDistrict: customer.district || "",
        customerAddress: resolvedCustomerAddress,
        customerState: customer.state || "",
        customerStateCode: customer.stateCode || "",
        sellerSnapshot: {
          companyName: settings.companyName,
          businessCategory:
            settings.businessCategory || "Shirt Manufacturer & Wholesaler",
          tagline: settings.tagline || "",
          logoUrl: settings.logoUrl || "",
          ownerName: settings.ownerName || "",
          phone: settings.phone || "",
          email: settings.email || "",
          address: settings.address || "",
          city: settings.city || "",
          state: settings.state || "Maharashtra",
          stateCode: settings.stateCode || "27",
          gstin: settings.gstin || "",
          upiId: settings.upiId || "",
          upiName: settings.upiName || settings.companyName,
          bankName: settings.bankName || "",
          bankAccountNo: settings.bankAccountNo || "",
          bankIfsc: settings.bankIfsc || "",
          termsAndConditions: settings.termsAndConditions || "",
          returnPolicy: settings.returnPolicy || "",
        },
        invoiceDate,
        dueDate,
        place: resolvedPlace,
        isInterState,
        gstEnabled,
        taxMode,
        sizeSetLines: computed.sizeSetLines.map((sl) => ({
          sizeSetId: new Types.ObjectId(sl.sizeSetId),
          setCode: sl.setCode,
          productStyleId: new Types.ObjectId(sl.productStyleId),
          styleCode: sl.styleCode,
          productName: sl.productName,
          category: categoryByStyleId.get(sl.productStyleId) || "",
          hsnCode: hsnByStyleId.get(sl.productStyleId) || "6205",
          color: sl.color,
          setName: sl.setName,
          setCount: sl.setCount,
          piecesPerSet: sl.piecesPerSet,
          totalPieces: sl.totalPieces,
          setRatePaise: sl.setRatePaise,
          grossAmountPaise: sl.grossAmountPaise,
          lineDiscountPaise: sl.lineDiscountPaise,
          discountPaise: sl.discountPaise,
          gstRate: sl.gstRate,
          taxableAmountPaise: sl.taxableAmountPaise,
          cgstPaise: sl.cgstPaise,
          sgstPaise: sl.sgstPaise,
          igstPaise: sl.igstPaise,
          lineTotalPaise: sl.lineTotalPaise,
          variantBreakdown: sl.variantBreakdown.map((vb) => ({
            productVariantId: new Types.ObjectId(vb.productVariantId),
            sku: vb.sku,
            size: vb.size,
            qtyPerSet: vb.qtyPerSet,
            totalQty: vb.totalQty,
            ratePerPiecePaise: vb.ratePerPiecePaise,
            costPerPiecePaise: vb.costPerPiecePaise,
          })),
        })),
        looseLines: computed.looseLines.map((ll) => ({
          productVariantId: new Types.ObjectId(ll.productVariantId),
          productStyleId: new Types.ObjectId(ll.productStyleId),
          sku: ll.sku,
          styleCode: ll.styleCode,
          productName: ll.productName,
          category: categoryByStyleId.get(ll.productStyleId) || "",
          hsnCode: hsnByStyleId.get(ll.productStyleId) || "6205",
          color: ll.color,
          size: ll.size,
          quantity: ll.quantity,
          ratePerPiecePaise: ll.ratePerPiecePaise,
          costPerPiecePaise: ll.costPerPiecePaise,
          grossAmountPaise: ll.grossAmountPaise,
          lineDiscountPaise: ll.lineDiscountPaise,
          discountPaise: ll.discountPaise,
          gstRate: ll.gstRate,
          taxableAmountPaise: ll.taxableAmountPaise,
          cgstPaise: ll.cgstPaise,
          sgstPaise: ll.sgstPaise,
          igstPaise: ll.igstPaise,
          lineTotalPaise: ll.lineTotalPaise,
        })),
        totalPieces: computed.totalPieces,
        grossAmountPaise: computed.grossAmountPaise,
        subtotalTaxablePaise: computed.subtotalTaxablePaise,
        lineDiscountTotalPaise: computed.lineDiscountTotalPaise,
        billDiscountPaise: computed.billDiscountPaise,
        discountPaise: computed.discountPaise,
        cgstPaise: computed.cgstPaise,
        sgstPaise: computed.sgstPaise,
        igstPaise: computed.igstPaise,
        totalGstPaise: computed.totalGstPaise,
        roundOffPaise: computed.roundOffPaise,
        grandTotalPaise: computed.grandTotalPaise,
        totalCogsPaise: computed.totalCogsPaise,
        paidAmountPaise,
        returnedAmountPaise: 0,
        balanceDuePaise,
        paymentMode: input.paymentMode,
        paymentReferenceNo: referenceNo,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        paymentStatus,
        status: "ISSUED",
        notes,
        receivedBy,
        createdBy: actorId,
        createdByName: actor.name,
      },
    ],
    { session }
  );

  // 9. Create StockMovement rows sequentially inside session
  for (const item of deductedVariants) {
    await StockMovement.create(
      [
        {
          itemType: "FINISHED_GOOD",
          stockBucket: "SELLABLE",
          productStyleId: item.productStyleId,
          productVariantId: item.variantId,
          color: item.color,
          size: item.size,
          skuLabel: item.sku,
          movementType: "SALE_OUT",
          quantityDelta: -item.qty,
          balanceAfter: item.balanceAfter,
          unit: "PIECE",
          unitCostPaise: item.unitCostPaise,
          totalValuePaise: -(item.qty * item.unitCostPaise),
          referenceType: "SALES_INVOICE",
          referenceId: createdInvoice._id,
          referenceNumber: invoiceNumber,
          notes: `Sold ${item.qty} pcs to ${customer.shopName} (${invoiceNumber})`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );
  }

  // 10. Create Sales Invoice debit CustomerLedgerEntry
  await CustomerLedgerEntry.create(
    [
      {
        customerId: customer._id,
        entryDate: invoiceDate,
        entryType: "SALES_INVOICE",
        debitPaise: computed.grandTotalPaise,
        creditPaise: 0,
        runningBalancePaise: customer.outstandingBalancePaise + computed.grandTotalPaise,
        paymentMode: input.paymentMode,
        referenceType: "SALES_INVOICE",
        referenceId: createdInvoice._id,
        referenceNumber: invoiceNumber,
        description: `Wholesale bill ${invoiceNumber} (${computed.totalPieces} shirts)${computed.totalSetCount > 0 ? ` • ${computed.totalSetCount} set(s)` : ""}`,
        createdBy: actorId,
      },
    ],
    { session }
  );

  // 11. Record PaymentReceipt & Payment Credit CustomerLedgerEntry when paidAmountPaise > 0
  let createdReceipt: IPaymentReceipt | null = null;
  if (paidAmountPaise > 0 && input.paymentMode !== "CREDIT") {
    const receiptPrefix = (settings.receiptPrefix || "RCP").trim().toUpperCase();
    let receiptNumber = "";
    for (let attempt = 0; attempt < 100; attempt += 1) {
      const candidate = await getNextSequence(
        "PAYMENT_RECEIPT",
        receiptPrefix,
        session,
        4
      );
      const conflict = await PaymentReceipt.findOne({ receiptNumber: candidate })
        .select("_id")
        .session(session)
        .lean();
      if (!conflict) {
        receiptNumber = candidate;
        break;
      }
    }
    if (!receiptNumber) {
      throw new ApiError(500, "Unable to allocate unique receipt number");
    }

    const receiptMode = input.paymentMode as ReceiptPaymentMode;
    const [receiptDoc] = await PaymentReceipt.create(
      [
        {
          receiptNumber,
          customerId: customer._id,
          customerName: customer.shopName,
          receiptDate: invoiceDate,
          amountPaise: paidAmountPaise,
          paymentMode: receiptMode,
          referenceNo,
          allocations: [
            {
              salesInvoiceId: createdInvoice._id,
              invoiceNumber,
              allocatedPaise: paidAmountPaise,
            },
          ],
          unallocatedPaise: 0,
          status: "POSTED",
          notes:
            notes ||
            `Payment received at billing for ${invoiceNumber}`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );
    createdReceipt = receiptDoc;

    createdInvoice.paymentReceiptId = receiptDoc._id;
    await SalesInvoice.updateOne(
      { _id: createdInvoice._id },
      { $set: { paymentReceiptId: receiptDoc._id } },
      { session }
    );

    const modeLabel = receiptMode.replaceAll("_", " ");
    const refPart = referenceNo ? ` • Ref: ${referenceNo}` : "";
    await CustomerLedgerEntry.create(
      [
        {
          customerId: customer._id,
          entryDate: invoiceDate,
          entryType: "PAYMENT_RECEIPT",
          debitPaise: 0,
          creditPaise: paidAmountPaise,
          runningBalancePaise:
            customer.outstandingBalancePaise +
            computed.grandTotalPaise -
            paidAmountPaise,
          paymentMode: receiptMode,
          referenceType: "PAYMENT_RECEIPT",
          referenceId: receiptDoc._id,
          referenceNumber: receiptNumber,
          description: `Received via ${modeLabel} toward ${invoiceNumber}${refPart}`,
          createdBy: actorId,
        },
      ],
      { session }
    );
  }

  // 12. Deterministically recalculate customer aggregates & running balances inside transaction
  const updatedCustomer = await recalculateCustomerLedger(
    customer._id,
    session,
    actorId
  );

  // 13. AuditLog
  await recordAuditLog(
    {
      actor,
      action: "INVOICE_CREATED",
      entityType: "SALES_INVOICE",
      entityId: createdInvoice._id.toString(),
      entityLabel: `${invoiceNumber} (${customer.shopName})`,
      summary: `Created wholesale invoice ${invoiceNumber} for "${customer.shopName}" (${computed.totalPieces} shirts, ${formatPaiseINR(computed.grandTotalPaise)}, ${paymentStatus})`,
      afterSnapshot: {
        invoiceNumber,
        customerId: customer._id.toString(),
        customerName: customer.shopName,
        totalSetCount: computed.totalSetCount,
        totalPieces: computed.totalPieces,
        grandTotalPaise: computed.grandTotalPaise,
        paidAmountPaise,
        balanceDuePaise,
        paymentMode: input.paymentMode,
        paymentStatus,
        receiptNumber: createdReceipt?.receiptNumber ?? null,
      },
    },
    session
  );

  return {
    invoice: serializeSalesInvoice(createdInvoice, actor.role, {
      customerCode: updatedCustomer.customerCode,
      customerOwnerName: updatedCustomer.ownerName,
      customerDistrict: updatedCustomer.district,
      customerAddress: updatedCustomer.address,
      paymentReceiptNumber: createdReceipt?.receiptNumber ?? null,
      categoryByStyleId,
    }),
    customer: serializeCustomer(updatedCustomer),
    paymentReceipt: createdReceipt
      ? serializePaymentReceipt(createdReceipt)
      : null,
    deduplicated: false,
  };
}

export async function restoreSalesInvoice(params: {
  invoiceId: string;
  reason?: string;
  actor: { id: string; username: string; name: string; role: UserRole };
  session: ClientSession;
}): Promise<{
  invoice: SalesInvoiceDTO;
  customer: CustomerDTO;
  restoredPieces: number;
  reversedReceipts: string[];
}> {
  const { invoiceId, actor, session } = params;
  if (!Types.ObjectId.isValid(invoiceId)) {
    throw new ApiError(400, "Invalid invoice ID");
  }

  const actorId = new Types.ObjectId(actor.id);
  const cleanReason =
    (params.reason ?? "").trim() || "Test / mistaken bill restored";

  const invoice = await SalesInvoice.findById(invoiceId).session(session);
  if (!invoice) {
    throw new ApiError(404, "Sales invoice not found");
  }
  if (invoice.status === "CANCELLED") {
    throw new ApiError(400, `Invoice ${invoice.invoiceNumber} is already restored`);
  }

  const postedReturnsCount = await SalesReturn.countDocuments({
    salesInvoiceId: invoice._id,
    status: "POSTED",
  }).session(session);
  if (postedReturnsCount > 0) {
    throw new ApiError(
      400,
      `Invoice ${invoice.invoiceNumber} already has ${postedReturnsCount} posted product return(s) and cannot be fully restored`
    );
  }

  const customer = await Customer.findOne({
    _id: invoice.customerId,
    isDeleted: false,
  }).session(session);
  if (!customer) {
    throw new ApiError(404, "Linked customer account not found");
  }

  // 1. Aggregate sold pieces by variant across Size Sets + Loose lines and restore stock
  const restoreByVariant = new Map<
    string,
    {
      variantId: string;
      productStyleId: Types.ObjectId;
      sku: string;
      color: string;
      size: string;
      qty: number;
      unitCostPaise: number;
    }
  >();

  for (const sl of invoice.sizeSetLines ?? []) {
    for (const vb of sl.variantBreakdown ?? []) {
      const id = vb.productVariantId.toString();
      const prev = restoreByVariant.get(id);
      if (prev) {
        prev.qty += vb.totalQty;
      } else {
        restoreByVariant.set(id, {
          variantId: id,
          productStyleId: sl.productStyleId,
          sku: vb.sku,
          color: sl.color,
          size: vb.size,
          qty: vb.totalQty,
          unitCostPaise: vb.costPerPiecePaise ?? 0,
        });
      }
    }
  }

  for (const ll of invoice.looseLines ?? []) {
    const id = ll.productVariantId.toString();
    const prev = restoreByVariant.get(id);
    if (prev) {
      prev.qty += ll.quantity;
    } else {
      restoreByVariant.set(id, {
        variantId: id,
        productStyleId: ll.productStyleId,
        sku: ll.sku,
        color: ll.color,
        size: ll.size,
        qty: ll.quantity,
        unitCostPaise: ll.costPerPiecePaise ?? 0,
      });
    }
  }

  let restoredPieces = 0;
  for (const entry of restoreByVariant.values()) {
    const updatedVariant = await ProductVariant.findOneAndUpdate(
      { _id: entry.variantId, isDeleted: false },
      { $inc: { currentStock: entry.qty } },
      { returnDocument: "after", session }
    );
    if (!updatedVariant) {
      throw new ApiError(
        404,
        `Variant ${entry.sku} not found while restoring stock`
      );
    }
    restoredPieces += entry.qty;

    await StockMovement.create(
      [
        {
          itemType: "FINISHED_GOOD",
          stockBucket: "SELLABLE",
          productStyleId: entry.productStyleId,
          productVariantId: updatedVariant._id,
          color: entry.color,
          size: entry.size,
          skuLabel: entry.sku,
          movementType: "ADJUSTMENT_IN",
          quantityDelta: entry.qty,
          balanceAfter: updatedVariant.currentStock,
          unit: "PIECE",
          unitCostPaise: entry.unitCostPaise,
          totalValuePaise: entry.qty * entry.unitCostPaise,
          referenceType: "SALES_INVOICE",
          referenceId: invoice._id,
          referenceNumber: invoice.invoiceNumber,
          notes: `Restored ${entry.qty} pc(s) from cancelled bill ${invoice.invoiceNumber} — ${cleanReason}`,
          createdBy: actorId,
          createdByName: actor.name,
        },
      ],
      { session }
    );
  }

  // 2. Reverse or unlink PaymentReceipts allocated to this invoice
  const linkedReceipts = await PaymentReceipt.find({
    status: "POSTED",
    "allocations.salesInvoiceId": invoice._id,
  }).session(session);

  const reversedReceipts: string[] = [];
  const now = new Date();
  for (const receipt of linkedReceipts) {
    const matchingAlloc = (receipt.allocations ?? []).filter(
      (a) => a.salesInvoiceId.toString() === invoice._id.toString()
    );
    const matchingTotal = matchingAlloc.reduce(
      (sum, a) => sum + a.allocatedPaise,
      0
    );
    const otherAllocs = (receipt.allocations ?? []).filter(
      (a) => a.salesInvoiceId.toString() !== invoice._id.toString()
    );

    if (otherAllocs.length === 0 && (receipt.unallocatedPaise || 0) === 0) {
      receipt.status = "REVERSED";
      receipt.reversedAt = now;
      receipt.reversedBy = actorId;
      receipt.reversalReason = `Invoice ${invoice.invoiceNumber} restored: ${cleanReason}`;
      await receipt.save({ session });
      reversedReceipts.push(receipt.receiptNumber);

      await CustomerLedgerEntry.create(
        [
          {
            customerId: customer._id,
            entryDate: now,
            entryType: "REVERSAL",
            debitPaise: receipt.amountPaise,
            creditPaise: 0,
            runningBalancePaise: customer.outstandingBalancePaise + receipt.amountPaise,
            paymentMode: receipt.paymentMode,
            referenceType: "PAYMENT_RECEIPT",
            referenceId: receipt._id,
            referenceNumber: receipt.receiptNumber,
            description: `Reversed receipt ${receipt.receiptNumber} (invoice ${invoice.invoiceNumber} restored)`,
            createdBy: actorId,
          },
        ],
        { session }
      );
    } else {
      receipt.allocations = otherAllocs;
      receipt.unallocatedPaise = (receipt.unallocatedPaise || 0) + matchingTotal;
      await receipt.save({ session });
    }
  }

  // 3. Cancel invoice and post invoice reversal credit entry
  invoice.status = "CANCELLED";
  invoice.cancelledAt = now;
  invoice.cancelledBy = actorId;
  invoice.cancelReason = cleanReason;
  invoice.paidAmountPaise = 0;
  invoice.balanceDuePaise = 0;
  await invoice.save({ session });

  await CustomerLedgerEntry.create(
    [
      {
        customerId: customer._id,
        entryDate: now,
        entryType: "REVERSAL",
        debitPaise: 0,
        creditPaise: invoice.grandTotalPaise,
        runningBalancePaise: Math.max(
          0,
          customer.outstandingBalancePaise - invoice.grandTotalPaise
        ),
        referenceType: "SALES_INVOICE",
        referenceId: invoice._id,
        referenceNumber: invoice.invoiceNumber,
        description: `Restored / cancelled invoice ${invoice.invoiceNumber} (${restoredPieces} pcs restocked) — ${cleanReason}`,
        createdBy: actorId,
      },
    ],
    { session }
  );

  const updatedCustomer = await recalculateCustomerLedger(
    customer._id,
    session,
    actorId
  );

  const categoryByStyleId = await resolveMissingStyleCategories([invoice]);

  await recordAuditLog(
    {
      actor,
      action: "INVOICE_RESTORED",
      entityType: "SALES_INVOICE",
      entityId: invoice._id.toString(),
      entityLabel: `${invoice.invoiceNumber} (${customer.shopName})`,
      summary: `Restored & cancelled bill ${invoice.invoiceNumber} (${restoredPieces} pcs back to stock, ${formatPaiseINR(invoice.grandTotalPaise)} reversed)`,
      afterSnapshot: {
        invoiceNumber: invoice.invoiceNumber,
        status: invoice.status,
        restoredPieces,
        reversedReceipts,
        cancelReason: cleanReason,
      },
    },
    session
  );

  return {
    invoice: serializeSalesInvoice(invoice, actor.role, {
      customerCode: updatedCustomer.customerCode,
      customerOwnerName: updatedCustomer.ownerName,
      customerDistrict: updatedCustomer.district,
      customerAddress: updatedCustomer.address,
      categoryByStyleId,
    }),
    customer: serializeCustomer(updatedCustomer),
    restoredPieces,
    reversedReceipts,
  };
}
