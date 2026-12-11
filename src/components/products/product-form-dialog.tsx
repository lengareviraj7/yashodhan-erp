"use client";

import React, { useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  ImagePlus,
  Layers,
  Minus,
  Plus,
  Shirt,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { NativeSelect } from "@/components/ui/native-select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { formatPaiseINR, paiseToRupees, rupeesToPaise } from "@/lib/format";
import {
  calculateSizeSetPricingPaise,
  compareShirtSizes,
  suggestShortColorCode,
  suggestShortVariantSku,
} from "@/lib/domain/product-pricing";
import {
  buildTaxSelectOptions,
  DEFAULT_COLOR_CATALOG,
  DEFAULT_FABRIC_TYPES,
  DEFAULT_FIT_TYPES,
  DEFAULT_PRODUCT_CATEGORIES,
  DEFAULT_SLEEVE_TYPES,
  mergeDistinctStrings,
  mergeNamedCodeOptions,
  type NamedCodeOption,
  type SizeCatalogItem,
  type TaxCategoryConfig,
} from "@/lib/domain/settings-defaults";
import type { HydratedProductDTO } from "@/services/product.service";
import type { ProductStyleStatus } from "@/models/ProductStyle";
import type { SizeSetDiscountType } from "@/models/SizeSet";

export interface VariantFormRow {
  _id?: string;
  color: string;
  size: string;
  sku: string;
  skuCustom: boolean;
  openingStock: number;
  currentStock: number;
  existingStock: number;
  isExistingVariant: boolean;
  unitCost: number;
  wholesalePrice: number;
  mrp: number;
  minStockLevel: number;
  isActive: boolean;
}

export interface ProductSizeSetDraft {
  uid: string;
  name: string;
  colors: string[];
  colorsSynced: boolean;
  qtyBySize: Record<string, number>;
  discountType: SizeSetDiscountType;
  discountValue: string;
  isDefault: boolean;
}

interface ProductFormState {
  name: string;
  styleCode: string;
  fabricType: string;
  fabricDescription: string;
  referenceImageUrl: string;
  status: ProductStyleStatus;
  category: string;
  sleeveType: string;
  fitType: string;
  hsnCode: string;
  gstRate: number;
  colors: string[];
  variants: VariantFormRow[];
  createSetEnabled: boolean;
  sizeSetDrafts: ProductSizeSetDraft[];
}

function makeSizeSetDraft(params: {
  name: string;
  colors: string[];
  qtyBySize: Record<string, number>;
  isDefault: boolean;
}): ProductSizeSetDraft {
  return {
    uid: `ss-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    name: params.name,
    colors: [...params.colors],
    colorsSynced: true,
    qtyBySize: { ...params.qtyBySize },
    discountType: "NONE",
    discountValue: "0",
    isDefault: params.isDefault,
  };
}

function buildInitialVariantRows(
  styleCode: string,
  color: string,
  sizes: string[],
  defaultLowStockThreshold: number,
  templateRows?: VariantFormRow[]
): VariantFormRow[] {
  const effectiveSizes = sizes.length > 0 ? sizes : ["S", "M", "L", "XL"];
  return effectiveSizes.map((rawSize) => {
    const size = rawSize.trim().toUpperCase();
    const template = templateRows?.find((t) => t.size === size);
    return {
      color,
      size,
      sku: suggestShortVariantSku(styleCode || "STYLE", color, size),
      skuCustom: false,
      openingStock: 0,
      currentStock: 0,
      existingStock: 0,
      isExistingVariant: false,
      unitCost: template?.unitCost ?? 0,
      wholesalePrice: template?.wholesalePrice ?? 0,
      mrp: template?.mrp ?? 0,
      minStockLevel: template?.minStockLevel ?? defaultLowStockThreshold,
      isActive: true,
    };
  });
}

function resolveDefaultTaxHsn(
  taxCategories: readonly TaxCategoryConfig[] | undefined,
  defaultGstRate: number
): string {
  const active = (taxCategories ?? []).filter((c) => c.isActive);
  const byDefault = active.find((c) => c.isDefault);
  if (byDefault?.hsnCode) return byDefault.hsnCode;
  const byRate = active.find((c) => c.gstRate === defaultGstRate);
  if (byRate?.hsnCode) return byRate.hsnCode;
  return active[0]?.hsnCode || "6205";
}

function buildFormStateFromProduct(
  product: HydratedProductDTO | null,
  defaults: {
    defaultSizes: string[];
    defaultGstRate: number;
    defaultLowStockThreshold: number;
    availableColors: string[];
    availableCategories: string[];
    availableFabrics: string[];
    sleeveTypes: NamedCodeOption[];
    fitTypes: NamedCodeOption[];
    taxCategories?: TaxCategoryConfig[];
  }
): ProductFormState {
  if (!product) {
    const firstColor = defaults.availableColors[0] ?? "";
    const initialColors = firstColor ? [firstColor] : [];
    const defaultFabric = defaults.availableFabrics[0] ?? "";
    const defaultCategory = defaults.availableCategories[0] ?? "";
    const defaultSleeve = defaults.sleeveTypes[0]?.code ?? "FULL_SLEEVE";
    const defaultFit = defaults.fitTypes[0]?.code ?? "REGULAR_FIT";
    const defaultHsn = resolveDefaultTaxHsn(
      defaults.taxCategories,
      defaults.defaultGstRate
    );

    const initialVariants = firstColor
      ? buildInitialVariantRows(
          "STYLE",
          firstColor,
          defaults.defaultSizes,
          defaults.defaultLowStockThreshold
        )
      : [];
    const initialSetQty: Record<string, number> = {};
    for (const v of initialVariants) {
      initialSetQty[v.size] = 1;
    }

    return {
      name: "",
      styleCode: "",
      fabricType: defaultFabric,
      fabricDescription: "",
      referenceImageUrl: "",
      status: "ACTIVE",
      category: defaultCategory,
      sleeveType: defaultSleeve,
      fitType: defaultFit,
      hsnCode: defaultHsn,
      gstRate: defaults.defaultGstRate,
      colors: initialColors,
      variants: initialVariants,
      createSetEnabled: true,
      sizeSetDrafts: [
        makeSizeSetDraft({
          name: "Standard Set",
          colors: initialColors,
          qtyBySize: initialSetQty,
          isDefault: true,
        }),
      ],
    };
  }

  const editColors =
    product.colors.length > 0
      ? [...product.colors]
      : defaults.availableColors[0]
        ? [defaults.availableColors[0]]
        : [];
  const editSetQty: Record<string, number> = {};
  for (const v of product.variants) {
    if (v.isActive && editSetQty[v.size] === undefined) {
      editSetQty[v.size] = 1;
    }
  }

  return {
    name: product.name,
    styleCode: product.styleCode,
    fabricType: product.fabricType || defaults.availableFabrics[0] || "",
    fabricDescription: product.fabricDescription || "",
    referenceImageUrl: product.referenceImageUrl || "",
    status: product.status,
    category: product.category || defaults.availableCategories[0] || "",
    sleeveType: product.sleeveType,
    fitType: product.fitType,
    hsnCode: product.hsnCode || resolveDefaultTaxHsn(defaults.taxCategories, product.gstRate ?? defaults.defaultGstRate),
    gstRate: product.gstRate ?? defaults.defaultGstRate,
    colors: editColors,
    variants: product.variants.map((v) => ({
      _id: v._id,
      color: v.color,
      size: v.size,
      sku: v.sku,
      skuCustom: true,
      openingStock: 0,
      currentStock: v.currentStock,
      existingStock: v.currentStock,
      isExistingVariant: true,
      unitCost: paiseToRupees(v.costPricePaise ?? 0),
      wholesalePrice: paiseToRupees(v.wholesaleRatePaise),
      mrp: paiseToRupees(v.mrpPaise),
      minStockLevel: v.minStockLevel,
      isActive: v.isActive,
    })),
    createSetEnabled: false,
    sizeSetDrafts: [
      makeSizeSetDraft({
        name: product.sizeSets.length === 0 ? "Standard Set" : "Custom Set",
        colors: editColors,
        qtyBySize: editSetQty,
        isDefault: product.sizeSets.length === 0,
      }),
    ],
  };
}

async function compressProductImage(file: File): Promise<string> {
  if (!file.type.startsWith("image/")) {
    throw new Error("Please choose a PNG, JPEG, or WebP image file");
  }
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Could not read image file"));
    reader.readAsDataURL(file);
  });

  return new Promise<string>((resolve, reject) => {
    const img = new window.Image();
    img.onload = () => {
      const maxDim = 512;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        reject(new Error("Image processing unavailable"));
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const compressed = canvas.toDataURL("image/jpeg", 0.8);
      if (compressed.length > 180000) {
        resolve(canvas.toDataURL("image/jpeg", 0.65));
      } else {
        resolve(compressed);
      }
    };
    img.onerror = () => reject(new Error("Unsupported image format"));
    img.src = dataUrl;
  });
}

interface ProductFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingProduct: HydratedProductDTO | null;
  defaultSizes: string[];
  sizeCatalog?: SizeCatalogItem[];
  availableColors?: string[];
  availableCategories?: string[];
  availableFabrics?: string[];
  sleeveTypes?: NamedCodeOption[];
  fitTypes?: NamedCodeOption[];
  taxCategories?: TaxCategoryConfig[];
  defaultGstRate?: number;
  defaultLowStockThreshold?: number;
  onSaved: (product: HydratedProductDTO, isEdit: boolean) => void;
}

export function ProductFormDialog({
  open,
  onOpenChange,
  editingProduct,
  defaultSizes,
  sizeCatalog,
  availableColors,
  availableCategories,
  availableFabrics,
  sleeveTypes,
  fitTypes,
  taxCategories,
  defaultGstRate = 5,
  defaultLowStockThreshold = 10,
  onSaved,
}: ProductFormDialogProps) {
  const { toast } = useToast();

  const colorOptions = useMemo(
    () =>
      mergeDistinctStrings(
        availableColors && availableColors.length > 0
          ? availableColors
          : DEFAULT_COLOR_CATALOG,
        editingProduct?.colors
      ),
    [availableColors, editingProduct]
  );

  const categoryOptions = useMemo(
    () =>
      mergeDistinctStrings(
        availableCategories && availableCategories.length > 0
          ? availableCategories
          : DEFAULT_PRODUCT_CATEGORIES,
        editingProduct?.category ? [editingProduct.category] : undefined
      ),
    [availableCategories, editingProduct]
  );

  const fabricOptions = useMemo(
    () =>
      mergeDistinctStrings(
        availableFabrics && availableFabrics.length > 0
          ? availableFabrics
          : DEFAULT_FABRIC_TYPES,
        editingProduct?.fabricType ? [editingProduct.fabricType] : undefined
      ),
    [availableFabrics, editingProduct]
  );

  const sleeveOptions = useMemo(
    () =>
      mergeNamedCodeOptions(
        sleeveTypes && sleeveTypes.length > 0
          ? sleeveTypes
          : DEFAULT_SLEEVE_TYPES,
        editingProduct?.sleeveType ? [editingProduct.sleeveType] : undefined,
        DEFAULT_SLEEVE_TYPES
      ),
    [sleeveTypes, editingProduct]
  );

  const fitOptions = useMemo(
    () =>
      mergeNamedCodeOptions(
        fitTypes && fitTypes.length > 0 ? fitTypes : DEFAULT_FIT_TYPES,
        editingProduct?.fitType ? [editingProduct.fitType] : undefined,
        DEFAULT_FIT_TYPES
      ),
    [fitTypes, editingProduct]
  );

  const formDefaults = useMemo(
    () => ({
      defaultSizes,
      defaultGstRate,
      defaultLowStockThreshold,
      availableColors: colorOptions,
      availableCategories: categoryOptions,
      availableFabrics: fabricOptions,
      sleeveTypes: sleeveOptions,
      fitTypes: fitOptions,
      taxCategories,
    }),
    [
      defaultSizes,
      defaultGstRate,
      defaultLowStockThreshold,
      colorOptions,
      categoryOptions,
      fabricOptions,
      sleeveOptions,
      fitOptions,
      taxCategories,
    ]
  );

  const [form, setForm] = useState<ProductFormState>(() =>
    buildFormStateFromProduct(editingProduct, formDefaults)
  );
  const [activeColor, setActiveColor] = useState<string>(
    () => editingProduct?.colors[0] ?? colorOptions[0] ?? ""
  );
  const [customCategoryMode, setCustomCategoryMode] = useState(false);
  const [customFabricMode, setCustomFabricMode] = useState(false);
  const [customSleeveMode, setCustomSleeveMode] = useState(false);
  const [customFitMode, setCustomFitMode] = useState(false);
  const [newColorInput, setNewColorInput] = useState("");
  const [addSizeChoice, setAddSizeChoice] = useState("");
  const [customSizeInput, setCustomSizeInput] = useState("");
  const [saving, setSaving] = useState(false);
  const sizeSetSectionRef = useRef<HTMLDivElement>(null);

  const isEditing = Boolean(editingProduct);

  function handleOpenChange(nextOpen: boolean) {
    if (nextOpen) {
      const nextForm = buildFormStateFromProduct(editingProduct, formDefaults);
      setForm(nextForm);
      setActiveColor(nextForm.colors[0] ?? "");
      setCustomCategoryMode(false);
      setCustomFabricMode(false);
      setCustomSleeveMode(false);
      setCustomFitMode(false);
      setNewColorInput("");
      setAddSizeChoice("");
      setCustomSizeInput("");
    }
    onOpenChange(nextOpen);
  }

  const taxOptions = useMemo(
    () => buildTaxSelectOptions(taxCategories, form.gstRate),
    [taxCategories, form.gstRate]
  );

  const activeColorVariants = useMemo(
    () =>
      form.variants
        .filter((v) => v.color.toLowerCase() === activeColor.toLowerCase())
        .sort((a, b) => compareShirtSizes(a.size, b.size, defaultSizes)),
    [form.variants, activeColor, defaultSizes]
  );

  const availableSizesToAdd = useMemo(() => {
    const used = new Set(activeColorVariants.map((v) => v.size.toUpperCase()));
    const pool = mergeDistinctStrings(
      defaultSizes,
      (sizeCatalog ?? []).map((s) => s.code)
    );
    return pool
      .map((s) => s.trim().toUpperCase())
      .filter((s) => s && !used.has(s));
  }, [defaultSizes, sizeCatalog, activeColorVariants]);

  function handleStyleCodeChange(nextCodeRaw: string) {
    const nextCode = nextCodeRaw.toUpperCase();
    setForm((prev) => ({
      ...prev,
      styleCode: nextCode,
      variants: prev.variants.map((v) =>
        !v.isExistingVariant && !v.skuCustom
          ? {
              ...v,
              sku: suggestShortVariantSku(nextCode || "STYLE", v.color, v.size),
            }
          : v
      ),
    }));
  }

  function addColor(colorNameRaw: string) {
    const colorName = colorNameRaw.trim();
    if (!colorName) return;
    const existingColor = form.colors.find(
      (c) => c.toLowerCase() === colorName.toLowerCase()
    );
    if (existingColor) {
      setActiveColor(existingColor);
      setNewColorInput("");
      return;
    }

    const template = activeColorVariants.length > 0 ? activeColorVariants : form.variants;
    const newRows = buildInitialVariantRows(
      form.styleCode || "STYLE",
      colorName,
      defaultSizes,
      defaultLowStockThreshold,
      template
    );

    setForm((prev) => {
      const nextColors = [...prev.colors, colorName];
      return {
        ...prev,
        colors: nextColors,
        variants: [...prev.variants, ...newRows],
        sizeSetDrafts: prev.sizeSetDrafts.map((draft) => {
          const nextQty = { ...draft.qtyBySize };
          for (const r of newRows) {
            if (nextQty[r.size] === undefined) {
              nextQty[r.size] = 1;
            }
          }
          return {
            ...draft,
            colors: draft.colorsSynced ? nextColors : draft.colors,
            qtyBySize: nextQty,
          };
        }),
      };
    });
    setActiveColor(colorName);
    setNewColorInput("");
  }

  function removeColor(colorToRemove: string) {
    if (form.colors.length <= 1) {
      toast({
        title: "At least one colour is required",
        variant: "error",
      });
      return;
    }

    const stockedVariant = form.variants.find(
      (v) =>
        v.color.toLowerCase() === colorToRemove.toLowerCase() &&
        v.isExistingVariant &&
        v.existingStock > 0
    );
    if (stockedVariant) {
      toast({
        title: `Cannot remove ${colorToRemove}`,
        description: `${stockedVariant.sku} has ${stockedVariant.existingStock} pcs in stock.`,
        variant: "error",
      });
      return;
    }

    const remainingColors = form.colors.filter((c) => c !== colorToRemove);
    setForm((prev) => ({
      ...prev,
      colors: remainingColors,
      variants: prev.variants.filter(
        (v) => v.color.toLowerCase() !== colorToRemove.toLowerCase()
      ),
      sizeSetDrafts: prev.sizeSetDrafts.map((draft) => {
        const filtered = draft.colors.filter(
          (c) => c.toLowerCase() !== colorToRemove.toLowerCase()
        );
        return {
          ...draft,
          colors: filtered.length > 0 ? filtered : remainingColors,
        };
      }),
    }));
    if (activeColor === colorToRemove && remainingColors.length > 0) {
      setActiveColor(remainingColors[0]);
    }
  }

  function addSizeRowToActiveColor(sizeRaw: string) {
    const size = sizeRaw.trim().toUpperCase();
    if (!size || !activeColor) return;
    const alreadyExists = activeColorVariants.some(
      (v) => v.size.toUpperCase() === size
    );
    if (alreadyExists) {
      toast({
        title: `Size ${size} already exists in ${activeColor}`,
        variant: "error",
      });
      return;
    }

    const lastRow = activeColorVariants[activeColorVariants.length - 1];
    const newRow: VariantFormRow = {
      color: activeColor,
      size,
      sku: suggestShortVariantSku(form.styleCode || "STYLE", activeColor, size),
      skuCustom: false,
      openingStock: 0,
      currentStock: 0,
      existingStock: 0,
      isExistingVariant: false,
      unitCost: lastRow?.unitCost ?? 0,
      wholesalePrice: lastRow?.wholesalePrice ?? 0,
      mrp: lastRow?.mrp ?? 0,
      minStockLevel: lastRow?.minStockLevel ?? defaultLowStockThreshold,
      isActive: true,
    };

    setForm((prev) => ({
      ...prev,
      variants: [...prev.variants, newRow],
      sizeSetDrafts: prev.sizeSetDrafts.map((draft) => ({
        ...draft,
        qtyBySize:
          draft.qtyBySize[size] === undefined
            ? { ...draft.qtyBySize, [size]: 1 }
            : draft.qtyBySize,
      })),
    }));
    setAddSizeChoice("");
    setCustomSizeInput("");
  }

  function removeVariantRow(color: string, size: string) {
    const target = form.variants.find(
      (v) => v.color === color && v.size === size
    );
    if (!target) return;
    if (target.isExistingVariant && target.existingStock > 0) {
      toast({
        title: `Cannot remove ${target.sku}`,
        description:
          target.currentStock === 0
            ? "Save the 0 stock adjustment first, then remove this size."
            : `${target.existingStock} pieces are currently in inventory.`,
        variant: "error",
      });
      return;
    }
    const colorCount = form.variants.filter((v) => v.color === color).length;
    if (colorCount <= 1) {
      toast({
        title: `Keep at least one size row for ${color}`,
        description: "Remove the colour itself if you do not need it.",
        variant: "error",
      });
      return;
    }
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.filter(
        (v) => !(v.color === color && v.size === size)
      ),
    }));
  }

  function updateVariantField<K extends keyof VariantFormRow>(
    color: string,
    size: string,
    field: K,
    value: VariantFormRow[K]
  ) {
    setForm((prev) => ({
      ...prev,
      variants: prev.variants.map((v) => {
        if (v.color === color && v.size === size) {
          const updated = { ...v, [field]: value };
          if (field === "sku") {
            updated.skuCustom = true;
          }
          return updated;
        }
        return v;
      }),
    }));
  }

  function copySizesAndRatesToAllColors() {
    if (isEditing || form.colors.length <= 1 || activeColorVariants.length === 0) {
      return;
    }
    const existingByColorAndSize = new Map<string, VariantFormRow>();
    for (const v of form.variants) {
      existingByColorAndSize.set(`${v.color.toLowerCase()}::${v.size.toUpperCase()}`, v);
    }

    const rebuilt: VariantFormRow[] = [];
    for (const col of form.colors) {
      for (const src of activeColorVariants) {
        const prev = existingByColorAndSize.get(
          `${col.toLowerCase()}::${src.size.toUpperCase()}`
        );
        rebuilt.push({
          color: col,
          size: src.size,
          sku: prev?.skuCustom
            ? prev.sku
            : suggestShortVariantSku(form.styleCode || "STYLE", col, src.size),
          skuCustom: prev?.skuCustom ?? false,
          openingStock: prev?.openingStock ?? 0,
          currentStock: prev?.currentStock ?? 0,
          existingStock: 0,
          isExistingVariant: false,
          unitCost: src.unitCost,
          wholesalePrice: src.wholesalePrice,
          mrp: src.mrp,
          minStockLevel: src.minStockLevel,
          isActive: src.isActive,
        });
      }
    }

    setForm((prev) => ({
      ...prev,
      variants: rebuilt,
    }));
    toast({
      title: `Synced ${activeColor} sizes & rates to all ${form.colors.length} colours`,
      description: "Each colour kept its own unique SKUs and opening stock.",
      variant: "info",
    });
  }

  function copyRatesToAllColors() {
    if (form.colors.length <= 1) return;
    const sourceMap = new Map(
      activeColorVariants.map((v) => [v.size.toUpperCase(), v])
    );

    setForm((prev) => ({
      ...prev,
      variants: prev.variants.map((v) => {
        if (v.color === activeColor) return v;
        const src = sourceMap.get(v.size.toUpperCase());
        if (!src) return v;
        return {
          ...v,
          unitCost: src.unitCost,
          wholesalePrice: src.wholesalePrice,
          mrp: src.mrp,
          minStockLevel: src.minStockLevel,
        };
      }),
    }));
    toast({
      title: `Copied ${activeColor} pricing to all colours`,
      description: "Each colour kept its own unique SKUs and stock.",
      variant: "info",
    });
  }

  async function handleImageUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressProductImage(file);
      setForm((prev) => ({ ...prev, referenceImageUrl: compressed }));
    } catch (err) {
      toast({
        title: "Image upload failed",
        description: err instanceof Error ? err.message : "Invalid image file",
        variant: "error",
      });
    } finally {
      e.target.value = "";
    }
  }

  function resolveDraftDetails(draft: ProductSizeSetDraft) {
    const effectiveColors = (() => {
      const picked = form.colors.filter((c) =>
        draft.colors.some((sc) => sc.toLowerCase() === c.toLowerCase())
      );
      return picked.length > 0 ? picked : form.colors;
    })();

    const colorSet = new Set(effectiveColors.map((c) => c.toLowerCase()));
    const sizesSet = new Set<string>();
    const sizeColorCounts = new Map<string, number>();
    for (const v of form.variants) {
      if (v.isActive && colorSet.has(v.color.toLowerCase())) {
        sizesSet.add(v.size.toUpperCase());
      }
    }
    for (const sz of sizesSet) {
      let count = 0;
      for (const col of effectiveColors) {
        if (
          form.variants.some(
            (v) =>
              v.isActive &&
              v.color.toLowerCase() === col.toLowerCase() &&
              v.size.toUpperCase() === sz
          )
        ) {
          count += 1;
        }
      }
      sizeColorCounts.set(sz, count);
    }

    const activeSizes = Array.from(sizesSet).sort((a, b) =>
      compareShirtSizes(a, b, defaultSizes)
    );
    const items = activeSizes
      .map((size) => ({
        size,
        qty: Math.max(0, Math.trunc(draft.qtyBySize[size] ?? 0)),
      }))
      .filter((entry) => entry.qty > 0);

    const totalShirtsPerSet = items.reduce((sum, entry) => sum + entry.qty, 0);
    const previewColor = effectiveColors[0] ?? activeColor;
    const parsedDisc = Number(draft.discountValue || 0);
    const validDisc = Number.isFinite(parsedDisc) ? Math.max(0, parsedDisc) : 0;

    const rateBySize = new Map<string, number>();
    for (const v of form.variants) {
      if (v.isActive && v.color.toLowerCase() === previewColor.toLowerCase()) {
        rateBySize.set(v.size.toUpperCase(), rupeesToPaise(v.wholesalePrice));
      }
    }

    const pricing = calculateSizeSetPricingPaise({
      items: items.map((it) => ({
        wholesaleRatePaise: rateBySize.get(it.size) ?? 0,
        qty: it.qty,
      })),
      discountType: draft.discountType,
      discountPaise:
        draft.discountType === "FIXED" ? rupeesToPaise(validDisc) : 0,
      discountPercentBps:
        draft.discountType === "PERCENT"
          ? Math.min(10000, Math.round(validDisc * 100))
          : 0,
    });

    return {
      effectiveColors,
      activeSizes,
      sizeColorCounts,
      items,
      totalShirtsPerSet,
      previewColor,
      validDisc,
      pricing,
    };
  }

  function updateSizeSetDraft(
    uid: string,
    updater: (draft: ProductSizeSetDraft) => ProductSizeSetDraft
  ) {
    setForm((prev) => ({
      ...prev,
      sizeSetDrafts: prev.sizeSetDrafts.map((d) =>
        d.uid === uid ? updater(d) : d
      ),
    }));
  }

  function toggleDraftColor(uid: string, targetColor: string) {
    updateSizeSetDraft(uid, (draft) => {
      const exists = draft.colors.some(
        (c) => c.toLowerCase() === targetColor.toLowerCase()
      );
      if (exists && draft.colors.length <= 1) return draft;
      const next = exists
        ? draft.colors.filter(
            (c) => c.toLowerCase() !== targetColor.toLowerCase()
          )
        : [...draft.colors, targetColor];
      return { ...draft, colors: next, colorsSynced: false };
    });
  }

  function applyQuickDraftRatio(
    uid: string,
    activeSizes: string[],
    mode: "ONE_EACH" | "MIDDLE_HEAVY" | "ZERO_ALL"
  ) {
    const next: Record<string, number> = {};
    for (const sz of activeSizes) {
      if (mode === "ZERO_ALL") next[sz] = 0;
      else if (mode === "ONE_EACH") next[sz] = 1;
      else next[sz] = sz === "M" || sz === "L" ? 2 : 1;
    }
    updateSizeSetDraft(uid, (draft) => ({ ...draft, qtyBySize: next }));
  }

  function setDraftSizeQty(uid: string, size: string, nextQty: number) {
    const clean = Math.max(0, Math.min(100, Math.trunc(nextQty) || 0));
    updateSizeSetDraft(uid, (draft) => ({
      ...draft,
      qtyBySize: { ...draft.qtyBySize, [size]: clean },
    }));
  }

  function addAnotherSizeSetDraft() {
    const defaultQty: Record<string, number> = {};
    for (const v of form.variants) {
      if (v.isActive && defaultQty[v.size] === undefined) {
        defaultQty[v.size] = 1;
      }
    }
    const nextIdx = form.sizeSetDrafts.length + 1;
    setForm((prev) => ({
      ...prev,
      createSetEnabled: true,
      sizeSetDrafts: [
        ...prev.sizeSetDrafts,
        makeSizeSetDraft({
          name: `Assortment Set ${nextIdx}`,
          colors: prev.colors,
          qtyBySize: defaultQty,
          isDefault:
            prev.sizeSetDrafts.length === 0 &&
            (!editingProduct || editingProduct.sizeSets.length === 0),
        }),
      ],
    }));
  }

  function openInlineSizeSetBuilder() {
    setForm((prev) => {
      if (prev.createSetEnabled && prev.sizeSetDrafts.length > 0) {
        return prev;
      }
      if (prev.sizeSetDrafts.length === 0) {
        const defaultQty: Record<string, number> = {};
        for (const v of prev.variants) {
          if (v.isActive && defaultQty[v.size] === undefined) {
            defaultQty[v.size] = 1;
          }
        }
        return {
          ...prev,
          createSetEnabled: true,
          sizeSetDrafts: [
            makeSizeSetDraft({
              name:
                !editingProduct || editingProduct.sizeSets.length === 0
                  ? "Standard Set"
                  : "Assortment Set",
              colors: prev.colors,
              qtyBySize: defaultQty,
              isDefault:
                !editingProduct || editingProduct.sizeSets.length === 0,
            }),
          ],
        };
      }
      return { ...prev, createSetEnabled: true };
    });

    window.requestAnimationFrame(() => {
      sizeSetSectionRef.current?.scrollIntoView({
        behavior: "smooth",
        block: "start",
      });
      const firstInput = sizeSetSectionRef.current?.querySelector<HTMLInputElement>(
        'input[id^="pf-set-name-"]'
      );
      firstInput?.focus();
    });
  }

  function removeSizeSetDraft(uid: string) {
    setForm((prev) => {
      const remaining = prev.sizeSetDrafts.filter((d) => d.uid !== uid);
      if (remaining.length === 0) {
        return { ...prev, createSetEnabled: false };
      }
      return { ...prev, sizeSetDrafts: remaining };
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.styleCode.trim() || !form.name.trim()) {
      toast({
        title: "Missing product details",
        description: "Product Name and Style Code are required.",
        variant: "error",
      });
      return;
    }
    if (!form.fabricType.trim()) {
      toast({
        title: "Fabric Type is required",
        description: "Select a fabric type or enter a custom fabric.",
        variant: "error",
      });
      return;
    }
    if (form.colors.length === 0 || form.variants.length === 0) {
      toast({
        title: "At least one colour and size variant is required",
        variant: "error",
      });
      return;
    }

    // Client-side duplicate SKU check for instant feedback (also enforced server-side)
    const skuSet = new Set<string>();
    for (const v of form.variants) {
      const cleanSku = v.sku.trim().toUpperCase();
      if (!cleanSku) {
        toast({
          title: `Missing SKU for ${v.color} / ${v.size}`,
          variant: "error",
        });
        return;
      }
      if (skuSet.has(cleanSku)) {
        toast({
          title: `Duplicate SKU "${cleanSku}"`,
          description: "Every colour and size variant must have a unique SKU.",
          variant: "error",
        });
        return;
      }
      skuSet.add(cleanSku);
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        styleCode: form.styleCode.trim().toUpperCase(),
        fabricType: form.fabricType.trim() || fabricOptions[0] || "Cotton",
        fabricDescription: form.fabricDescription.trim(),
        referenceImageUrl: form.referenceImageUrl.trim(),
        status: form.status,
        category: form.category.trim() || categoryOptions[0] || "Casual",
        sleeveType: form.sleeveType.trim() || sleeveOptions[0]?.code || "FULL_SLEEVE",
        fitType: form.fitType.trim() || fitOptions[0]?.code || "REGULAR_FIT",
        hsnCode:
          form.hsnCode.trim() ||
          resolveDefaultTaxHsn(taxCategories, Number(form.gstRate)),
        gstRate: Number(form.gstRate),
        colors: form.colors,
        variants: form.variants.map((v) => ({
          ...(v._id ? { _id: v._id } : {}),
          color: v.color,
          size: v.size,
          sku: v.sku.trim().toUpperCase(),
          ...(!v.isExistingVariant
            ? {
                openingStock: Math.max(
                  0,
                  Math.trunc(Number(v.openingStock) || 0)
                ),
              }
            : v.currentStock !== v.existingStock
              ? {
                  adjustedStock: Math.max(
                    0,
                    Math.trunc(Number(v.currentStock) || 0)
                  ),
                }
              : {}),
          unitCost: Number(v.unitCost) || 0,
          wholesalePrice: Number(v.wholesalePrice) || 0,
          mrp: Number(v.mrp) || Number(v.wholesalePrice) || 0,
          minStockLevel: Math.max(0, Math.trunc(Number(v.minStockLevel) || 0)),
          isActive: v.isActive,
        })),
      };

      // Validate all inline Size Set drafts if enabled
      const resolvedDrafts = form.createSetEnabled
        ? form.sizeSetDrafts.map((draft) => ({
            draft,
            details: resolveDraftDetails(draft),
          }))
        : [];

      if (form.createSetEnabled) {
        if (resolvedDrafts.length === 0) {
          toast({
            title: "Add at least one Size Set or uncheck Size Set creation",
            variant: "error",
          });
          return;
        }
        const seenNamePerColor = new Set<string>();
        for (const { draft, details } of resolvedDrafts) {
          const cleanName = draft.name.trim();
          if (!cleanName) {
            toast({
              title: "Size Set name is required",
              variant: "error",
            });
            return;
          }
          if (details.effectiveColors.length === 0) {
            toast({
              title: `Select at least one colour for "${cleanName}"`,
              variant: "error",
            });
            return;
          }
          if (details.items.length === 0 || details.totalShirtsPerSet < 1) {
            toast({
              title: `Include at least one size (qty ≥ 1) in "${cleanName}"`,
              variant: "error",
            });
            return;
          }
          for (const col of details.effectiveColors) {
            const nameKey = `${col.toLowerCase()}::${cleanName.toLowerCase()}`;
            if (seenNamePerColor.has(nameKey)) {
              toast({
                title: `Duplicate set name "${cleanName}" for ${col}`,
                description: "Give each set for the same colour a unique name.",
                variant: "error",
              });
              return;
            }
            seenNamePerColor.add(nameKey);

            for (const item of details.items) {
              const match = form.variants.find(
                (v) =>
                  v.color.toLowerCase() === col.toLowerCase() &&
                  v.size.toUpperCase() === item.size.toUpperCase() &&
                  v.isActive
              );
              if (!match) {
                toast({
                  title: `Size ${item.size} missing for ${col} in "${cleanName}"`,
                  description: `Deselect ${col} from "${cleanName}" or set ${item.size} quantity to 0.`,
                  variant: "error",
                });
                return;
              }
            }
          }
          if (draft.discountType === "PERCENT" && details.validDisc > 100) {
            toast({
              title: `Invalid discount in "${cleanName}"`,
              description: "Percentage discount cannot exceed 100%.",
              variant: "error",
            });
            return;
          }
          if (
            draft.discountType === "FIXED" &&
            rupeesToPaise(details.validDisc) >
              details.pricing.calculatedSetPricePaise
          ) {
            toast({
              title: `Invalid discount in "${cleanName}"`,
              description:
                "Flat set discount cannot exceed calculated set price.",
              variant: "error",
            });
            return;
          }
        }
      }

      // Create configured SizeSets atomically on brand-new product;
      // on edit, omit sizeSets from PATCH so existing DB SizeSets are preserved,
      // then create any new SizeSet(s) cleanly via /api/size-sets.
      if (!isEditing && form.createSetEnabled) {
        const cleanStyle =
          form.styleCode.trim().toUpperCase() || "STYLE";
        payload.sizeSets = resolvedDrafts.flatMap(({ draft, details }, dIdx) => {
          const cleanName = draft.name.trim();
          const baseToken =
            cleanName
              .toUpperCase()
              .replace(/[^A-Z0-9]+/g, "")
              .slice(0, 5) || `SET${dIdx + 1}`;
          const setToken =
            resolvedDrafts.length > 1
              ? `${baseToken.slice(0, 4)}${dIdx + 1}`
              : baseToken;
          return details.effectiveColors.map((color) => {
            const colorAbbr = suggestShortColorCode(color);
            const maxStyleLen = Math.max(
              1,
              38 - colorAbbr.length - setToken.length
            );
            const cleanPrefix =
              cleanStyle
                .replace(/[^A-Z0-9-]+/g, "-")
                .replace(/^-+|-+$/g, "")
                .slice(0, maxStyleLen) || "STYLE";
            return {
              name: cleanName,
              code: `${cleanPrefix}-${colorAbbr}-${setToken}`.slice(0, 40),
              color,
              items: details.items,
              discountType: draft.discountType,
              discountValue:
                draft.discountType === "NONE" ? 0 : details.validDisc,
              isDefault: draft.isDefault,
              isActive: true,
            };
          });
        });
      }

      const url = editingProduct
        ? `/api/products/${editingProduct._id}`
        : "/api/products";
      const method = editingProduct ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not save product",
          description: data.error || "Please review the variant details.",
          variant: "error",
        });
        return;
      }

      let finalProduct: HydratedProductDTO = data.product;
      let createdSetsCount =
        !isEditing && form.createSetEnabled
          ? resolvedDrafts.reduce(
              (sum, r) => sum + r.details.effectiveColors.length,
              0
            )
          : 0;

      if (isEditing && form.createSetEnabled && editingProduct) {
        const styleBase =
          form.styleCode
            .trim()
            .toUpperCase()
            .replace(/[^A-Z0-9-]+/g, "") || "STYLE";

        for (let dIdx = 0; dIdx < resolvedDrafts.length; dIdx += 1) {
          const { draft, details } = resolvedDrafts[dIdx];
          const cleanName = draft.name.trim();
          const baseToken =
            cleanName
              .toUpperCase()
              .replace(/[^A-Z0-9]+/g, "")
              .slice(0, 5) || `SET${dIdx + 1}`;
          const setToken =
            resolvedDrafts.length > 1
              ? `${baseToken.slice(0, 4)}${dIdx + 1}`
              : baseToken;
          const singleColorCode = suggestShortVariantSku(
            styleBase,
            details.effectiveColors[0],
            setToken
          ).slice(0, 40);
          const batchBaseCode = `${styleBase}-${setToken}`.slice(0, 34);

          const setRes = await fetch("/api/size-sets", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              productStyleId: editingProduct._id,
              ...(details.effectiveColors.length === 1
                ? { color: details.effectiveColors[0], code: singleColorCode }
                : { colors: details.effectiveColors, code: batchBaseCode }),
              name: cleanName,
              items: details.items,
              discountType: draft.discountType,
              discountValue:
                draft.discountType === "NONE" ? 0 : details.validDisc,
              isDefault: draft.isDefault,
              isActive: true,
            }),
          });
          const setData = await setRes.json();
          if (!setRes.ok) {
            onSaved(finalProduct, true);
            toast({
              title: "Product saved, but Size Set could not be created",
              description:
                setData.error || "Please adjust the set name or colours.",
              variant: "error",
            });
            return;
          }
          createdSetsCount += Array.isArray(setData.sizeSets)
            ? setData.sizeSets.length
            : 1;
        }

        const refreshRes = await fetch(`/api/products/${editingProduct._id}`, {
          cache: "no-store",
        });
        if (refreshRes.ok) {
          const refreshData = await refreshRes.json();
          if (refreshData.product) {
            finalProduct = refreshData.product;
          }
        }
      }

      onSaved(finalProduct, isEditing);
      onOpenChange(false);
      toast({
        title: isEditing ? "Product updated" : "Product created",
        description:
          createdSetsCount > 0
            ? `${finalProduct.styleCode} saved (${finalProduct.variants.length} SKUs) + ${createdSetsCount} Size Set(s) ready for Billing.`
            : `${finalProduct.styleCode} saved (${finalProduct.variants.length} SKUs).`,
        variant: "success",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>
            {isEditing
              ? `Edit Product — ${form.styleCode}`
              : "Add New Shirt Product"}
          </DialogTitle>
          <DialogDescription>
            Configure product details, colours, and size-wise SKUs, opening stock, manufacturing costs, and wholesale rates.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* 1. Basic Product Fields & Image */}
          <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
            {/* Image preview + upload */}
            <div className="md:col-span-4 space-y-2 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
              <Label>Product Image</Label>
              <div className="flex aspect-4/3 w-full items-center justify-center overflow-hidden rounded-lg border border-dashed border-[#69B6E6]/60 bg-white">
                {form.referenceImageUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={form.referenceImageUrl}
                    alt={form.name || "Shirt preview"}
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-[#718096]">
                    <Shirt className="h-9 w-9 text-[#69B6E6]" />
                    <span className="text-xs">No product photo</span>
                  </div>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex min-h-10 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[#E4ECF2] bg-white px-3 text-xs font-medium text-[#243447] hover:bg-[#EAF5FC]">
                  <ImagePlus className="h-4 w-4 text-[#2787C9]" />
                  Upload Photo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    className="sr-only"
                    onChange={handleImageUpload}
                  />
                </label>
                {form.referenceImageUrl && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      setForm((prev) => ({ ...prev, referenceImageUrl: "" }))
                    }
                  >
                    <X className="h-3.5 w-3.5" />
                    Remove
                  </Button>
                )}
              </div>
              <Input
                placeholder="Or paste https:// image URL..."
                value={
                  form.referenceImageUrl.startsWith("data:")
                    ? ""
                    : form.referenceImageUrl
                }
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    referenceImageUrl: e.target.value,
                  }))
                }
                className="h-10 text-xs"
              />
            </div>

            {/* Product Details */}
            <div className="md:col-span-8 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label htmlFor="pf-name">Product Name *</Label>
                <Input
                  id="pf-name"
                  placeholder="e.g. Linen Shirt"
                  value={form.name}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, name: e.target.value }))
                  }
                  required
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pf-code">Style Code *</Label>
                <Input
                  id="pf-code"
                  placeholder="e.g. LN001"
                  className="font-mono uppercase"
                  value={form.styleCode}
                  onChange={(e) => handleStyleCodeChange(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="pf-fabric">Fabric Type *</Label>
                  <button
                    type="button"
                    onClick={() => setCustomFabricMode((v) => !v)}
                    className="cursor-pointer text-[11px] font-medium text-[#2787C9] hover:underline"
                  >
                    {customFabricMode ? "Choose from list" : "+ Custom fabric"}
                  </button>
                </div>
                {customFabricMode ||
                (form.fabricType &&
                  !fabricOptions.some(
                    (f) => f.toLowerCase() === form.fabricType.toLowerCase()
                  )) ? (
                  <Input
                    id="pf-fabric"
                    placeholder="Enter custom fabric type..."
                    value={form.fabricType}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, fabricType: e.target.value }))
                    }
                    required
                  />
                ) : (
                  <NativeSelect
                    id="pf-fabric"
                    value={form.fabricType}
                    onChange={(e) => {
                      if (e.target.value === "__CUSTOM__") {
                        setCustomFabricMode(true);
                        setForm((prev) => ({ ...prev, fabricType: "" }));
                      } else {
                        setForm((prev) => ({ ...prev, fabricType: e.target.value }));
                      }
                    }}
                  >
                    {fabricOptions.map((f) => (
                      <option key={f} value={f}>
                        {f}
                      </option>
                    ))}
                    <option value="__CUSTOM__">+ Add Custom Fabric...</option>
                  </NativeSelect>
                )}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="pf-status">Status *</Label>
                <NativeSelect
                  id="pf-status"
                  value={form.status}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      status: e.target.value as ProductStyleStatus,
                    }))
                  }
                >
                  <option value="ACTIVE">Active</option>
                  <option value="INACTIVE">Inactive</option>
                  <option value="DISCONTINUED">Discontinued</option>
                  <option value="ARCHIVED">Archived</option>
                </NativeSelect>
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="pf-desc">Description</Label>
                <Textarea
                  id="pf-desc"
                  rows={2}
                  placeholder="Stitching notes, collar type, wash care, weave details..."
                  value={form.fabricDescription}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      fabricDescription: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:col-span-2 sm:grid-cols-4">
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <Label htmlFor="pf-cat" className="text-xs">
                      Category
                    </Label>
                    <button
                      type="button"
                      onClick={() => setCustomCategoryMode((v) => !v)}
                      className="cursor-pointer text-[10px] font-medium text-[#2787C9] hover:underline"
                    >
                      {customCategoryMode ? "List" : "+ New"}
                    </button>
                  </div>
                  {customCategoryMode ||
                  (form.category &&
                    !categoryOptions.some(
                      (c) => c.toLowerCase() === form.category.toLowerCase()
                    )) ? (
                    <Input
                      id="pf-cat"
                      className="h-10 text-xs"
                      placeholder="Custom category..."
                      value={form.category}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, category: e.target.value }))
                      }
                      required
                    />
                  ) : (
                    <NativeSelect
                      id="pf-cat"
                      className="h-10 text-xs"
                      value={form.category}
                      onChange={(e) => {
                        if (e.target.value === "__CUSTOM__") {
                          setCustomCategoryMode(true);
                          setForm((prev) => ({ ...prev, category: "" }));
                        } else {
                          setForm((prev) => ({ ...prev, category: e.target.value }));
                        }
                      }}
                    >
                      {categoryOptions.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ Add Custom...</option>
                    </NativeSelect>
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <Label htmlFor="pf-sleeve" className="text-xs">
                      Sleeve
                    </Label>
                    <button
                      type="button"
                      onClick={() => setCustomSleeveMode((v) => !v)}
                      className="cursor-pointer text-[10px] font-medium text-[#2787C9] hover:underline"
                    >
                      {customSleeveMode ? "List" : "+ New"}
                    </button>
                  </div>
                  {customSleeveMode ||
                  (form.sleeveType &&
                    !sleeveOptions.some(
                      (o) => o.code.toLowerCase() === form.sleeveType.toLowerCase()
                    )) ? (
                    <Input
                      id="pf-sleeve"
                      className="h-10 text-xs"
                      placeholder="Custom sleeve..."
                      value={form.sleeveType}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, sleeveType: e.target.value }))
                      }
                      required
                    />
                  ) : (
                    <NativeSelect
                      id="pf-sleeve"
                      className="h-10 text-xs"
                      value={form.sleeveType}
                      onChange={(e) => {
                        if (e.target.value === "__CUSTOM__") {
                          setCustomSleeveMode(true);
                          setForm((prev) => ({ ...prev, sleeveType: "" }));
                        } else {
                          setForm((prev) => ({
                            ...prev,
                            sleeveType: e.target.value,
                          }));
                        }
                      }}
                    >
                      {sleeveOptions.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ Add Custom...</option>
                    </NativeSelect>
                  )}
                </div>
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <Label htmlFor="pf-fit" className="text-xs">
                      Fit
                    </Label>
                    <button
                      type="button"
                      onClick={() => setCustomFitMode((v) => !v)}
                      className="cursor-pointer text-[10px] font-medium text-[#2787C9] hover:underline"
                    >
                      {customFitMode ? "List" : "+ New"}
                    </button>
                  </div>
                  {customFitMode ||
                  (form.fitType &&
                    !fitOptions.some(
                      (o) => o.code.toLowerCase() === form.fitType.toLowerCase()
                    )) ? (
                    <Input
                      id="pf-fit"
                      className="h-10 text-xs"
                      placeholder="Custom fit..."
                      value={form.fitType}
                      onChange={(e) =>
                        setForm((prev) => ({ ...prev, fitType: e.target.value }))
                      }
                      required
                    />
                  ) : (
                    <NativeSelect
                      id="pf-fit"
                      className="h-10 text-xs"
                      value={form.fitType}
                      onChange={(e) => {
                        if (e.target.value === "__CUSTOM__") {
                          setCustomFitMode(true);
                          setForm((prev) => ({ ...prev, fitType: "" }));
                        } else {
                          setForm((prev) => ({
                            ...prev,
                            fitType: e.target.value,
                          }));
                        }
                      }}
                    >
                      {fitOptions.map((opt) => (
                        <option key={opt.code} value={opt.code}>
                          {opt.label}
                        </option>
                      ))}
                      <option value="__CUSTOM__">+ Add Custom...</option>
                    </NativeSelect>
                  )}
                </div>
                <div className="space-y-1">
                  <Label htmlFor="pf-gst" className="text-xs">
                    GST / HSN ({form.hsnCode})
                  </Label>
                  <NativeSelect
                    id="pf-gst"
                    className="h-10 text-xs"
                    value={form.gstRate}
                    onChange={(e) => {
                      const nextRate = Number(e.target.value);
                      const matched = taxOptions.find(
                        (opt) => opt.gstRate === nextRate
                      );
                      setForm((prev) => ({
                        ...prev,
                        gstRate: nextRate,
                        hsnCode: matched?.hsnCode || prev.hsnCode,
                      }));
                    }}
                  >
                    {taxOptions.map((opt) => (
                      <option key={opt.code} value={opt.gstRate}>
                        {opt.label}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>
            </div>
          </div>

          {/* 2. Colour Management */}
          <div className="space-y-3 rounded-xl border border-[#E4ECF2] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <Label className="text-sm font-semibold text-[#243447]">
                  Colour Management ({form.colors.length})
                </Label>
                <p className="text-xs text-[#718096]">
                  Add multiple colours for this design. Each colour receives its own size-wise SKUs.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {form.colors.map((c) => {
                const isSelected =
                  c.toLowerCase() === activeColor.toLowerCase();
                return (
                  <div
                    key={c}
                    className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isSelected
                        ? "border-[#2787C9] bg-[#EAF5FC] text-[#1B679D]"
                        : "border-[#E4ECF2] bg-[#F7FAFC] text-[#243447]"
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setActiveColor(c)}
                      className="cursor-pointer"
                    >
                      {c}
                    </button>
                    <button
                      type="button"
                      onClick={() => removeColor(c)}
                      className="ml-1 rounded p-0.5 text-[#718096] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
                      aria-label={`Remove colour ${c}`}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })}
            </div>

            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                placeholder="Add custom colour (e.g. Olive Green, Charcoal)"
                value={newColorInput}
                onChange={(e) => setNewColorInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    addColor(newColorInput);
                  }
                }}
              />
              <Button
                type="button"
                variant="secondary"
                onClick={() => addColor(newColorInput)}
              >
                <Plus className="h-4 w-4" />
                Add Colour
              </Button>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-[11px] font-medium text-[#718096]">
                Quick add:
              </span>
              {colorOptions
                .filter(
                  (cc) =>
                    !form.colors.some(
                      (fc) => fc.toLowerCase() === cc.toLowerCase()
                    )
                )
                .map((cc) => (
                  <button
                    key={cc}
                    type="button"
                    onClick={() => addColor(cc)}
                    className="cursor-pointer rounded-md border border-[#E4ECF2] bg-[#F7FAFC] px-2.5 py-1 text-xs font-medium text-[#243447] hover:border-[#69B6E6] hover:bg-[#EAF5FC] hover:text-[#1B679D]"
                  >
                    + {cc}
                  </button>
                ))}
            </div>
          </div>

          {/* 3. Size-Wise Variant Table Per Colour */}
          <div className="space-y-3 rounded-xl border border-[#69B6E6]/45 bg-[#EAF5FC]/35 p-4">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="text-sm font-semibold text-[#243447]">
                  Size-Wise Variants — {activeColor}
                </h3>
                <p className="text-xs text-[#718096]">
                  Switch colours to manage each SKU, opening stock, unit cost, wholesale rate, and minimum stock.
                </p>
              </div>
              {form.colors.length > 1 && (
                <div className="flex flex-wrap gap-2">
                  {!isEditing && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={copySizesAndRatesToAllColors}
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Sync {activeColor} Sizes &amp; Rates to All Colours
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={copyRatesToAllColors}
                  >
                    <Copy className="h-3.5 w-3.5" />
                    Apply {activeColor} Rates to All Colours
                  </Button>
                </div>
              )}
            </div>

            {/* Colour Selector Tabs */}
            <div className="flex flex-wrap gap-1.5 border-b border-[#E4ECF2] pb-2.5">
              {form.colors.map((c) => {
                const count = form.variants.filter(
                  (v) => v.color.toLowerCase() === c.toLowerCase()
                ).length;
                const isSelected =
                  c.toLowerCase() === activeColor.toLowerCase();
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setActiveColor(c)}
                    className={`min-h-10 cursor-pointer rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                      isSelected
                        ? "bg-[#2787C9] text-white shadow-xs"
                        : "border border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#EAF5FC]"
                    }`}
                  >
                    {c} ({count})
                  </button>
                );
              })}
            </div>

            {/* Mobile Stacked Variant Cards (< md / iPhone 390px) */}
            <div className="space-y-3 md:hidden">
              {activeColorVariants.map((row) => (
                <div
                  key={`${row.color}-${row.size}`}
                  className="space-y-3 rounded-xl border border-[#E4ECF2] bg-white p-3.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Badge variant="default" className="font-mono text-xs">
                        Size {row.size}
                      </Badge>
                      {row.isExistingVariant && (
                        <Badge variant="secondary" className="text-[11px]">
                          Stock: {row.currentStock}
                          {row.currentStock !== row.existingStock
                            ? ` (${row.currentStock > row.existingStock ? "+" : ""}${row.currentStock - row.existingStock})`
                            : ""}
                        </Badge>
                      )}
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      className="text-[#D9534F] hover:bg-[#FDEEEE]"
                      onClick={() => removeVariantRow(row.color, row.size)}
                      aria-label={`Remove ${row.color} ${row.size}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>

                  <div className="space-y-1">
                    <Label className="text-xs">SKU *</Label>
                    <Input
                      className="font-mono uppercase"
                      value={row.sku}
                      onChange={(e) =>
                        updateVariantField(
                          row.color,
                          row.size,
                          "sku",
                          e.target.value.toUpperCase()
                        )
                      }
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <div className="space-y-1">
                      <Label className="text-xs">
                        {row.isExistingVariant
                          ? "Current Stock"
                          : "Opening Stock"}
                      </Label>
                      <Input
                        type="number"
                        min={0}
                        value={
                          row.isExistingVariant
                            ? row.currentStock
                            : row.openingStock
                        }
                        onChange={(e) =>
                          updateVariantField(
                            row.color,
                            row.size,
                            row.isExistingVariant
                              ? "currentStock"
                              : "openingStock",
                            Math.max(0, parseInt(e.target.value || "0", 10) || 0)
                          )
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Minimum Stock</Label>
                      <Input
                        type="number"
                        min={0}
                        value={row.minStockLevel}
                        onChange={(e) =>
                          updateVariantField(
                            row.color,
                            row.size,
                            "minStockLevel",
                            Math.max(0, parseInt(e.target.value || "0", 10) || 0)
                          )
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Unit Cost (₹)</Label>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={row.unitCost}
                        onChange={(e) =>
                          updateVariantField(
                            row.color,
                            row.size,
                            "unitCost",
                            Math.max(0, Number(e.target.value || 0) || 0)
                          )
                        }
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-xs">Wholesale Price (₹)</Label>
                      <Input
                        type="number"
                        min={0}
                        step="0.01"
                        value={row.wholesalePrice}
                        onChange={(e) =>
                          updateVariantField(
                            row.color,
                            row.size,
                            "wholesalePrice",
                            Math.max(0, Number(e.target.value || 0) || 0)
                          )
                        }
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop Size-Wise Variant Table (>= md) */}
            <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] bg-white md:block">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E4ECF2] bg-[#F7FAFC] text-left font-semibold uppercase tracking-wider text-[#718096]">
                    <th className="px-3 py-2.5">Size</th>
                    <th className="px-3 py-2.5">SKU *</th>
                    <th className="px-3 py-2.5">
                      {isEditing ? "Stock" : "Opening Stock"}
                    </th>
                    <th className="px-3 py-2.5">Unit Cost (₹)</th>
                    <th className="px-3 py-2.5">Wholesale Price (₹)</th>
                    <th className="px-3 py-2.5">Min Stock</th>
                    <th className="px-3 py-2.5 text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E4ECF2]">
                  {activeColorVariants.map((row) => (
                    <tr key={`${row.color}-${row.size}`}>
                      <td className="px-3 py-2">
                        <Badge variant="default" className="font-mono">
                          {row.size}
                        </Badge>
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          className="h-9 min-w-[155px] font-mono text-xs uppercase"
                          value={row.sku}
                          onChange={(e) =>
                            updateVariantField(
                              row.color,
                              row.size,
                              "sku",
                              e.target.value.toUpperCase()
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <Input
                            type="number"
                            min={0}
                            aria-label={
                              row.isExistingVariant
                                ? `Stock for ${row.sku}`
                                : `Opening stock for ${row.sku}`
                            }
                            className="h-9 w-24 text-xs tabular-nums"
                            value={
                              row.isExistingVariant
                                ? row.currentStock
                                : row.openingStock
                            }
                            onChange={(e) =>
                              updateVariantField(
                                row.color,
                                row.size,
                                row.isExistingVariant
                                  ? "currentStock"
                                  : "openingStock",
                                Math.max(0, parseInt(e.target.value || "0", 10) || 0)
                              )
                            }
                          />
                          {row.isExistingVariant &&
                            row.currentStock !== row.existingStock && (
                              <span
                                className={`text-[11px] font-semibold tabular-nums ${
                                  row.currentStock > row.existingStock
                                    ? "text-[#229B70]"
                                    : "text-[#D9534F]"
                                }`}
                              >
                                {row.currentStock > row.existingStock ? "+" : ""}
                                {row.currentStock - row.existingStock}
                              </span>
                            )}
                        </div>
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          className="h-9 w-24 text-xs tabular-nums"
                          value={row.unitCost}
                          onChange={(e) =>
                            updateVariantField(
                              row.color,
                              row.size,
                              "unitCost",
                              Math.max(0, Number(e.target.value || 0) || 0)
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min={0}
                          step="0.01"
                          className="h-9 w-24 text-xs tabular-nums"
                          value={row.wholesalePrice}
                          onChange={(e) =>
                            updateVariantField(
                              row.color,
                              row.size,
                              "wholesalePrice",
                              Math.max(0, Number(e.target.value || 0) || 0)
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2">
                        <Input
                          type="number"
                          min={0}
                          className="h-9 w-20 text-xs tabular-nums"
                          value={row.minStockLevel}
                          onChange={(e) =>
                            updateVariantField(
                              row.color,
                              row.size,
                              "minStockLevel",
                              Math.max(0, parseInt(e.target.value || "0", 10) || 0)
                            )
                          }
                        />
                      </td>
                      <td className="px-3 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => removeVariantRow(row.color, row.size)}
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[#718096] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
                          aria-label={`Remove ${row.color} ${row.size}`}
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Add Size Row Controls */}
            <div className="flex flex-col gap-2 pt-1 sm:flex-row sm:items-center">
              <div className="flex flex-1 gap-2">
                {availableSizesToAdd.length > 0 && (
                  <>
                    <NativeSelect
                      className="h-10 sm:max-w-[200px]"
                      value={addSizeChoice}
                      onChange={(e) => {
                        const chosen = e.target.value;
                        if (chosen) addSizeRowToActiveColor(chosen);
                      }}
                    >
                      <option value="">+ Add configured size...</option>
                      {availableSizesToAdd.map((sz) => (
                        <option key={sz} value={sz}>
                          Size {sz}
                        </option>
                      ))}
                    </NativeSelect>
                  </>
                )}
                <Input
                  className="h-10 sm:max-w-[170px]"
                  placeholder="Custom size (e.g. 4XL)"
                  value={customSizeInput}
                  onChange={(e) => setCustomSizeInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addSizeRowToActiveColor(customSizeInput);
                    }
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  onClick={() => addSizeRowToActiveColor(customSizeInput)}
                >
                  <Plus className="h-4 w-4" />
                  Add Row
                </Button>
              </div>
              <p className="text-xs font-medium text-[#1B679D]">
                {activeColor} Wholesale Sum:{" "}
                {formatPaiseINR(
                  activeColorVariants.reduce(
                    (sum, r) => sum + rupeesToPaise(r.wholesalePrice),
                    0
                  )
                )}
              </p>
            </div>
          </div>

          {/* 4. One-Time Size Set Builder right inside Product Modal */}
          <div
            ref={sizeSetSectionRef}
            className="space-y-3 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5"
          >
            {isEditing && editingProduct && editingProduct.sizeSets.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 border-b border-[#E4ECF2] pb-2.5 text-xs">
                <span className="font-semibold text-[#243447]">
                  Existing Size Sets ({editingProduct.sizeSets.length}):
                </span>
                {editingProduct.sizeSets.map((ss) => (
                  <Badge
                    key={ss._id}
                    variant="secondary"
                    className="bg-white text-[11px]"
                  >
                    {ss.color} • {ss.name} (
                    {ss.items.map((i) => `${i.size}${i.qty}`).join(" ")})
                  </Badge>
                ))}
              </div>
            )}

            <div className="flex flex-wrap items-start justify-between gap-2">
              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[#243447]">
                <input
                  type="checkbox"
                  checked={form.createSetEnabled}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setForm((prev) => {
                      if (checked && prev.sizeSetDrafts.length === 0) {
                        const defaultQty: Record<string, number> = {};
                        for (const v of prev.variants) {
                          if (v.isActive && defaultQty[v.size] === undefined) {
                            defaultQty[v.size] = 1;
                          }
                        }
                        return {
                          ...prev,
                          createSetEnabled: true,
                          sizeSetDrafts: [
                            makeSizeSetDraft({
                              name: "Standard Set",
                              colors: prev.colors,
                              qtyBySize: defaultQty,
                              isDefault: true,
                            }),
                          ],
                        };
                      }
                      return { ...prev, createSetEnabled: checked };
                    });
                  }}
                  className="mt-0.5 h-4 w-4 accent-[#2787C9]"
                />
                <div>
                  <span className="font-semibold text-[#243447]">
                    {isEditing
                      ? "Create / Add New Size Set(s) for this product"
                      : "Create Size Set(s) right now (ready for Billing immediately)"}
                  </span>
                  <p className="text-[11px] text-[#718096]">
                    Configure one or more sets across multiple colours right here — no need to visit the Size Sets page separately.
                  </p>
                </div>
              </label>

              {form.createSetEnabled && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={addAnotherSizeSetDraft}
                  className="h-8 bg-white text-xs"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add Another Size Set
                </Button>
              )}
            </div>

            {form.createSetEnabled && (
              <div className="space-y-3">
                {form.sizeSetDrafts.map((draft, draftIdx) => {
                  const details = resolveDraftDetails(draft);
                  return (
                    <div
                      key={draft.uid}
                      className="space-y-3 rounded-xl border border-[#69B6E6]/45 bg-white p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2 border-b border-[#E4ECF2] pb-2">
                        <span className="flex items-center gap-1.5 text-xs font-bold text-[#1B679D]">
                          <Layers className="h-3.5 w-3.5" />
                          Size Set #{draftIdx + 1}
                        </span>
                        {form.sizeSetDrafts.length > 1 && (
                          <button
                            type="button"
                            onClick={() => removeSizeSetDraft(draft.uid)}
                            className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-[11px] font-medium text-[#D9534F] hover:bg-[#FDEEEE]"
                          >
                            <Trash2 className="h-3 w-3" />
                            Remove Set
                          </button>
                        )}
                      </div>

                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-12">
                        <div className="space-y-1 sm:col-span-5">
                          <Label
                            htmlFor={`pf-set-name-${draft.uid}`}
                            className="text-xs"
                          >
                            Set Name *
                          </Label>
                          <Input
                            id={`pf-set-name-${draft.uid}`}
                            placeholder="e.g. Standard Set"
                            value={draft.name}
                            onChange={(e) =>
                              updateSizeSetDraft(draft.uid, (d) => ({
                                ...d,
                                name: e.target.value,
                              }))
                            }
                            className="h-9 text-xs"
                          />
                        </div>
                        <div className="space-y-1 sm:col-span-4">
                          <Label className="text-xs">Set Discount</Label>
                          <NativeSelect
                            value={draft.discountType}
                            onChange={(e) =>
                              updateSizeSetDraft(draft.uid, (d) => ({
                                ...d,
                                discountType: e.target.value as SizeSetDiscountType,
                                discountValue:
                                  e.target.value === "NONE" ? "0" : d.discountValue,
                              }))
                            }
                            className="h-9 text-xs"
                          >
                            <option value="NONE">No Set Discount</option>
                            <option value="FIXED">Flat ₹ off set</option>
                            <option value="PERCENT">Percent % off set</option>
                          </NativeSelect>
                        </div>
                        <div className="space-y-1 sm:col-span-3">
                          <Label className="text-xs">
                            {draft.discountType === "PERCENT"
                              ? "Discount (%)"
                              : "Discount (₹)"}
                          </Label>
                          <Input
                            type="number"
                            min={0}
                            max={draft.discountType === "PERCENT" ? 100 : undefined}
                            step={draft.discountType === "PERCENT" ? "0.5" : "1"}
                            disabled={draft.discountType === "NONE"}
                            value={
                              draft.discountType === "NONE"
                                ? "0"
                                : draft.discountValue
                            }
                            onChange={(e) =>
                              updateSizeSetDraft(draft.uid, (d) => ({
                                ...d,
                                discountValue: e.target.value,
                              }))
                            }
                            className="h-9 text-xs"
                          />
                        </div>
                      </div>

                      {/* Multi-select colours for this set */}
                      <div className="space-y-1.5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Label className="text-xs">
                            Apply Set to Colours * ({details.effectiveColors.length} of{" "}
                            {form.colors.length} selected)
                          </Label>
                          {form.colors.length > 1 &&
                            details.effectiveColors.length < form.colors.length && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateSizeSetDraft(draft.uid, (d) => ({
                                    ...d,
                                    colors: [...form.colors],
                                    colorsSynced: true,
                                  }))
                                }
                                className="cursor-pointer rounded-md border border-[#BFE0F5] bg-[#EAF5FC] px-2 py-0.5 text-[11px] font-semibold text-[#1B679D] hover:bg-[#D7ECFA]"
                              >
                                Select All ({form.colors.length})
                              </button>
                            )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {form.colors.map((c) => {
                            const isSelected = details.effectiveColors.some(
                              (sc) => sc.toLowerCase() === c.toLowerCase()
                            );
                            return (
                              <button
                                key={c}
                                type="button"
                                onClick={() => toggleDraftColor(draft.uid, c)}
                                className={`inline-flex min-h-8 items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs font-semibold transition ${
                                  isSelected
                                    ? "border-[#2787C9] bg-[#EAF5FC] text-[#1B679D]"
                                    : "border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#F7FAFC]"
                                }`}
                              >
                                <span
                                  className={`inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border ${
                                    isSelected
                                      ? "border-[#2787C9] bg-[#2787C9] text-white"
                                      : "border-[#CBD8E3] bg-white text-transparent"
                                  }`}
                                >
                                  <Check className="h-2.5 w-2.5" />
                                </span>
                                {c}
                              </button>
                            );
                          })}
                        </div>
                      </div>

                      {/* Size Quantities inside set */}
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <Label className="text-xs">
                            Set Size Ratio (0 = exclude size)
                          </Label>
                          <div className="flex flex-wrap gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px]"
                              onClick={() =>
                                applyQuickDraftRatio(
                                  draft.uid,
                                  details.activeSizes,
                                  "ONE_EACH"
                                )
                              }
                            >
                              1 Pc Each
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 px-2 text-[11px]"
                              onClick={() =>
                                applyQuickDraftRatio(
                                  draft.uid,
                                  details.activeSizes,
                                  "MIDDLE_HEAVY"
                                )
                              }
                            >
                              1-2-2-1 Ratio
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 px-2 text-[11px]"
                              onClick={() =>
                                applyQuickDraftRatio(
                                  draft.uid,
                                  details.activeSizes,
                                  "ZERO_ALL"
                                )
                              }
                            >
                              Reset 0
                            </Button>
                          </div>
                        </div>

                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-6">
                          {details.activeSizes.map((sz) => {
                            const qty = Math.max(
                              0,
                              Math.trunc(draft.qtyBySize[sz] ?? 0)
                            );
                            const colorCount =
                              details.sizeColorCounts.get(sz) ?? 0;
                            const missingInSome =
                              colorCount < details.effectiveColors.length;
                            return (
                              <div
                                key={sz}
                                className={`rounded-lg border p-2 text-center text-xs ${
                                  missingInSome && qty > 0
                                    ? "border-[#F1B8B6] bg-[#FDEEEE]"
                                    : qty > 0
                                      ? "border-[#69B6E6] bg-[#EAF5FC]/45"
                                      : "border-[#E4ECF2] bg-[#F7FAFC] opacity-75"
                                }`}
                              >
                                <p className="font-mono font-bold text-[#1B679D]">
                                  {sz}
                                </p>
                                {missingInSome && (
                                  <p className="text-[10px] font-medium text-[#A93532]">
                                    In {colorCount}/{details.effectiveColors.length}
                                  </p>
                                )}
                                <div className="mt-1.5 flex items-center justify-center gap-1">
                                  <button
                                    type="button"
                                    aria-label={`Decrease set qty for ${sz}`}
                                    onClick={() =>
                                      setDraftSizeQty(draft.uid, sz, qty - 1)
                                    }
                                    className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#F7FAFC]"
                                  >
                                    <Minus className="h-3 w-3" />
                                  </button>
                                  <Input
                                    type="number"
                                    min={0}
                                    max={100}
                                    aria-label={`Set qty for ${sz}`}
                                    value={qty}
                                    onChange={(e) =>
                                      setDraftSizeQty(
                                        draft.uid,
                                        sz,
                                        parseInt(e.target.value || "0", 10) || 0
                                      )
                                    }
                                    className="h-7 w-11 px-1 text-center text-xs font-semibold tabular-nums"
                                  />
                                  <button
                                    type="button"
                                    aria-label={`Increase set qty for ${sz}`}
                                    onClick={() =>
                                      setDraftSizeQty(draft.uid, sz, qty + 1)
                                    }
                                    className="inline-flex h-7 w-7 items-center justify-center rounded border border-[#E4ECF2] bg-white text-[#243447] hover:bg-[#F7FAFC]"
                                  >
                                    <Plus className="h-3 w-3" />
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>

                      {/* Live Set Preview & Default flag */}
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#BFE0F5] bg-[#EAF5FC]/55 px-3 py-2 text-xs">
                        <div className="flex flex-wrap items-center gap-2 text-[#1B679D]">
                          <Layers className="h-3.5 w-3.5 shrink-0" />
                          <span className="font-semibold">
                            {details.totalShirtsPerSet} shirt
                            {details.totalShirtsPerSet === 1 ? "" : "s"}/set
                          </span>
                          <span>•</span>
                          <span className="font-bold tabular-nums">
                            {formatPaiseINR(details.pricing.finalSetPricePaise)}
                          </span>
                          <span className="text-[11px] text-[#556477]">
                            ({details.previewColor} rates •{" "}
                            {details.effectiveColors.length} colour
                            {details.effectiveColors.length === 1 ? "" : "s"})
                          </span>
                        </div>

                        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-[#243447]">
                          <input
                            type="checkbox"
                            checked={draft.isDefault}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setForm((prev) => ({
                                ...prev,
                                sizeSetDrafts: prev.sizeSetDrafts.map((d) =>
                                  d.uid === draft.uid
                                    ? { ...d, isDefault: checked }
                                    : checked
                                      ? { ...d, isDefault: false }
                                      : d
                                ),
                              }));
                            }}
                            className="h-3.5 w-3.5 accent-[#2787C9]"
                          />
                          Default Set
                        </label>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:justify-between">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <div className="flex flex-wrap items-center justify-end gap-2">
              {!form.createSetEnabled ? (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={openInlineSizeSetBuilder}
                  disabled={saving}
                >
                  <Layers className="h-4 w-4" />
                  Create Size Set
                </Button>
              ) : (
                <Button
                  type="button"
                  variant="secondary"
                  onClick={addAnotherSizeSetDraft}
                  disabled={saving}
                >
                  <Plus className="h-4 w-4" />
                  Add Another Set
                </Button>
              )}
              <Button type="submit" disabled={saving}>
                {saving
                  ? "Saving..."
                  : isEditing
                    ? form.createSetEnabled
                      ? "Save Product & Size Sets"
                      : "Save Product Changes"
                    : form.createSetEnabled
                      ? "Create Product & Size Set"
                      : "Create Product & Variants"}
              </Button>
            </div>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
