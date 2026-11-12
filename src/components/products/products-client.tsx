"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Archive,
  ArchiveRestore,
  Edit3,
  Eye,
  Layers,
  PackageCheck,
  Plus,
  Ruler,
  Shirt,
  SlidersHorizontal,
  Tag,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { useToast } from "@/components/ui/toast";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { FilterToolbar } from "@/components/shared/filter-toolbar";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { ProductFormDialog } from "@/components/products/product-form-dialog";
import { ProductDetailsDialog } from "@/components/products/product-details-dialog";
import { SizeSettingsDialog } from "@/components/products/size-settings-dialog";
import {
  CatalogOptionsDialog,
  type CatalogMasterOptionsState,
} from "@/components/products/catalog-options-dialog";
import { formatNumber, formatPaiseINR } from "@/lib/format";
import { hasPermission } from "@/lib/auth/permissions";
import {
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
import type { UserRole } from "@/types/next-auth";
import type { HydratedProductDTO } from "@/services/product.service";

export type ProductDTO = HydratedProductDTO;

interface ProductsClientProps {
  userRole: UserRole;
  defaultSizes: string[];
  sizeCatalog?: SizeCatalogItem[];
  productCategories?: string[];
  fabricTypes?: string[];
  colorCatalog?: string[];
  sleeveTypes?: NamedCodeOption[];
  fitTypes?: NamedCodeOption[];
  taxCategories?: TaxCategoryConfig[];
  defaultGstRate?: number;
  defaultLowStockThreshold?: number;
  initialProducts: ProductDTO[];
}

export function ProductsClient({
  userRole,
  defaultSizes,
  sizeCatalog,
  productCategories,
  fabricTypes,
  colorCatalog,
  sleeveTypes,
  fitTypes,
  taxCategories,
  defaultGstRate,
  defaultLowStockThreshold,
  initialProducts,
}: ProductsClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const canManage = hasPermission(userRole, "products:manage");
  const canViewCost = hasPermission(userRole, "products:cost");
  const canEditSizes = hasPermission(userRole, "settings:edit");

  const [products, setProducts] = useState<ProductDTO[]>(initialProducts);
  const [configuredSizes, setConfiguredSizes] = useState<string[]>(defaultSizes);
  const [configuredSizeCatalog, setConfiguredSizeCatalog] = useState<
    SizeCatalogItem[]
  >(sizeCatalog ?? []);
  const [catalogOptions, setCatalogOptions] = useState<CatalogMasterOptionsState>(
    () => ({
      productCategories:
        productCategories && productCategories.length > 0
          ? productCategories
          : [...DEFAULT_PRODUCT_CATEGORIES],
      fabricTypes:
        fabricTypes && fabricTypes.length > 0
          ? fabricTypes
          : [...DEFAULT_FABRIC_TYPES],
      colorCatalog:
        colorCatalog && colorCatalog.length > 0
          ? colorCatalog
          : [...DEFAULT_COLOR_CATALOG],
      sleeveTypes:
        sleeveTypes && sleeveTypes.length > 0
          ? sleeveTypes
          : DEFAULT_SLEEVE_TYPES.map((o) => ({ ...o })),
      fitTypes:
        fitTypes && fitTypes.length > 0
          ? fitTypes
          : DEFAULT_FIT_TYPES.map((o) => ({ ...o })),
    })
  );

  // Filters
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("ALL");
  const [fabricFilter, setFabricFilter] = useState("ALL");
  const [colorFilter, setColorFilter] = useState("ALL");
  const [sizeFilter, setSizeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("NON_ARCHIVED");

  // Selected colour preview per product card
  const [cardSelectedColor, setCardSelectedColor] = useState<
    Record<string, string>
  >({});

  // Modals
  const [formOpen, setFormOpen] = useState(false);
  const [formKey, setFormKey] = useState(0);
  const [editingProduct, setEditingProduct] = useState<ProductDTO | null>(null);
  const [detailsProduct, setDetailsProduct] = useState<ProductDTO | null>(null);
  const [sizeSettingsOpen, setSizeSettingsOpen] = useState(false);
  const [catalogOptionsOpen, setCatalogOptionsOpen] = useState(false);

  // Archive Confirmation
  const [archiveTarget, setArchiveTarget] = useState<{
    product: ProductDTO;
    action: "ARCHIVE" | "RESTORE";
  } | null>(null);
  const [archiving, setArchiving] = useState(false);

  const allCategoryOptions = useMemo(
    () =>
      mergeDistinctStrings(
        catalogOptions.productCategories,
        products.map((p) => p.category)
      ),
    [catalogOptions.productCategories, products]
  );

  const allFabricOptions = useMemo(
    () =>
      mergeDistinctStrings(
        catalogOptions.fabricTypes,
        products.map((p) => p.fabricType)
      ),
    [catalogOptions.fabricTypes, products]
  );

  const allFormColorOptions = useMemo(
    () =>
      mergeDistinctStrings(
        catalogOptions.colorCatalog,
        products.flatMap((p) => p.colors)
      ),
    [catalogOptions.colorCatalog, products]
  );

  const allSleeveOptions = useMemo(
    () =>
      mergeNamedCodeOptions(
        catalogOptions.sleeveTypes,
        products.map((p) => p.sleeveType),
        DEFAULT_SLEEVE_TYPES
      ),
    [catalogOptions.sleeveTypes, products]
  );

  const allFitOptions = useMemo(
    () =>
      mergeNamedCodeOptions(
        catalogOptions.fitTypes,
        products.map((p) => p.fitType),
        DEFAULT_FIT_TYPES
      ),
    [catalogOptions.fitTypes, products]
  );

  const allColorOptions = useMemo(() => {
    const map = new Map<string, string>();
    for (const p of products) {
      for (const c of p.colors) {
        const key = c.trim().toLowerCase();
        if (key && !map.has(key)) {
          map.set(key, c.trim());
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }, [products]);

  const observedProductSizes = useMemo(
    () =>
      mergeDistinctStrings(
        products.flatMap((p) => p.variants.map((v) => v.size.toUpperCase()))
      ),
    [products]
  );

  const allSizeOptions = useMemo(() => {
    const ordered: string[] = [];
    const seen = new Set<string>();
    for (const sz of configuredSizes) {
      const upper = sz.trim().toUpperCase();
      if (upper && !seen.has(upper)) {
        seen.add(upper);
        ordered.push(upper);
      }
    }
    for (const p of products) {
      for (const v of p.variants) {
        const upper = v.size.trim().toUpperCase();
        if (upper && !seen.has(upper)) {
          seen.add(upper);
          ordered.push(upper);
        }
      }
    }
    return ordered;
  }, [configuredSizes, products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((p) => {
      if (statusFilter === "NON_ARCHIVED" && p.status === "ARCHIVED") {
        return false;
      }
      if (
        statusFilter !== "ALL" &&
        statusFilter !== "NON_ARCHIVED" &&
        p.status !== statusFilter
      ) {
        return false;
      }
      if (
        categoryFilter !== "ALL" &&
        p.category.trim().toLowerCase() !== categoryFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        fabricFilter !== "ALL" &&
        p.fabricType.trim().toLowerCase() !== fabricFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        colorFilter !== "ALL" &&
        !p.colors.some((c) => c.toLowerCase() === colorFilter.toLowerCase())
      ) {
        return false;
      }
      if (
        sizeFilter !== "ALL" &&
        !p.variants.some(
          (v) => v.size.toUpperCase() === sizeFilter.toUpperCase() && v.isActive
        )
      ) {
        return false;
      }
      if (!q) return true;
      return (
        p.styleCode.toLowerCase().includes(q) ||
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.fabricType.toLowerCase().includes(q) ||
        p.colors.some((c) => c.toLowerCase().includes(q)) ||
        p.variants.some((v) => v.sku.toLowerCase().includes(q))
      );
    });
  }, [
    products,
    search,
    categoryFilter,
    fabricFilter,
    colorFilter,
    sizeFilter,
    statusFilter,
  ]);

  const metrics = useMemo(() => {
    const activeStyles = products.filter((p) => p.status === "ACTIVE");
    const totalSkus = activeStyles.reduce((s, p) => s + p.variants.length, 0);
    const totalPieces = activeStyles.reduce(
      (s, p) => s + p.totalStockPieces,
      0
    );
    const completeSetsReady = activeStyles.reduce(
      (s, p) => s + p.availableCompleteSets,
      0
    );
    return {
      activeCount: activeStyles.length,
      totalSkus,
      totalPieces,
      completeSetsReady,
    };
  }, [products]);

  function openCreateModal() {
    setEditingProduct(null);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function openEditModal(product: ProductDTO) {
    setEditingProduct(product);
    setFormKey((k) => k + 1);
    setFormOpen(true);
  }

  function handleProductSaved(saved: ProductDTO, isEdit: boolean) {
    if (isEdit) {
      setProducts((prev) => prev.map((p) => (p._id === saved._id ? saved : p)));
    } else {
      setProducts((prev) => [saved, ...prev]);
    }
  }

  async function handleConfirmArchive() {
    if (!archiveTarget) return;
    setArchiving(true);
    try {
      const res = await fetch(
        `/api/products/${archiveTarget.product._id}/archive`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ action: archiveTarget.action }),
        }
      );
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Action failed",
          description: data.error || "Could not update product status.",
          variant: "error",
        });
        return;
      }
      setProducts((prev) =>
        prev.map((p) => (p._id === data.product._id ? data.product : p))
      );
      toast({
        title:
          archiveTarget.action === "ARCHIVE"
            ? "Product archived"
            : "Product restored",
        description: `${data.product.styleCode} is now ${data.product.status}.`,
        variant: "success",
      });
      setArchiveTarget(null);
    } finally {
      setArchiving(false);
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Product Catalog"
        description="Manage shirt styles, colour variants, configurable sizes, manufacturing cost, wholesale rates, and complete set stock."
        badge={
          <Badge variant="outline" className="max-w-full whitespace-normal font-mono text-xs">
            Sizes: {configuredSizes.join(" · ")}
          </Badge>
        }
        actions={
          <>
            {canEditSizes && (
              <>
                <Button
                  variant="outline"
                  onClick={() => setCatalogOptionsOpen(true)}
                >
                  <SlidersHorizontal className="h-4 w-4" />
                  Catalog Options
                </Button>
                <Button
                  variant="outline"
                  onClick={() => setSizeSettingsOpen(true)}
                >
                  <Ruler className="h-4 w-4" />
                  Configure Sizes
                </Button>
              </>
            )}
            <Button asChild variant="outline">
              <Link href="/size-sets">
                <Layers className="h-4 w-4" />
                Size Sets
              </Link>
            </Button>
            {canManage && (
              <Button onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Add New Product
              </Button>
            )}
          </>
        }
      />

      {/* Live Metrics */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard
          title="Active Styles"
          value={formatNumber(metrics.activeCount)}
          subtitle={`${products.length} total catalog items`}
          icon={Shirt}
          tone="sky"
        />
        <StatCard
          title="Tracked SKUs"
          value={formatNumber(metrics.totalSkus)}
          subtitle="Unique colour × size variants"
          icon={Tag}
          tone="neutral"
        />
        <StatCard
          title="Finished Stock"
          value={`${formatNumber(metrics.totalPieces)} pcs`}
          subtitle="Across active shirt styles"
          icon={PackageCheck}
          tone="success"
        />
        <StatCard
          title="Complete Sets Ready"
          value={formatNumber(metrics.completeSetsReady)}
          subtitle="Based on configured Size Sets"
          icon={Layers}
          tone="sky"
        />
      </div>

      {/* Filters */}
      <FilterToolbar
        searchValue={search}
        onSearchChange={setSearch}
        searchPlaceholder="Search by product name, style code, fabric, colour, or SKU..."
      >
        <NativeSelect
          aria-label="Filter by category"
          className="sm:w-36"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
        >
          <option value="ALL">All Categories</option>
          {allCategoryOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by fabric"
          className="sm:w-36"
          value={fabricFilter}
          onChange={(e) => setFabricFilter(e.target.value)}
        >
          <option value="ALL">All Fabrics</option>
          {allFabricOptions.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by colour"
          className="sm:w-36"
          value={colorFilter}
          onChange={(e) => setColorFilter(e.target.value)}
        >
          <option value="ALL">All Colours</option>
          {allColorOptions.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by size"
          className="sm:w-36"
          value={sizeFilter}
          onChange={(e) => setSizeFilter(e.target.value)}
        >
          <option value="ALL">All Sizes</option>
          {allSizeOptions.map((s) => (
            <option key={s} value={s}>
              Size {s}
            </option>
          ))}
        </NativeSelect>
        <NativeSelect
          aria-label="Filter by product status"
          className="sm:w-44"
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
        >
          <option value="NON_ARCHIVED">Active Catalog</option>
          <option value="ALL">All Statuses</option>
          <option value="ACTIVE">Active Only</option>
          <option value="INACTIVE">Inactive Only</option>
          <option value="DISCONTINUED">Discontinued</option>
          <option value="ARCHIVED">Archived Only</option>
        </NativeSelect>
      </FilterToolbar>

      {/* Catalog Grid */}
      {filteredProducts.length === 0 ? (
        <EmptyState
          icon={<Shirt className="h-6 w-6" />}
          title="No matching shirt products"
          description={
            products.length === 0
              ? "Add your first shirt design with colours, sizes, SKUs, opening stock, and pricing."
              : "Adjust your search or colour/size/status filters to view matching shirt styles."
          }
          action={
            canManage && products.length === 0 ? (
              <Button onClick={openCreateModal}>
                <Plus className="h-4 w-4" />
                Add First Product
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {filteredProducts.map((p) => {
            const activeTabColor =
              cardSelectedColor[p._id] &&
              p.colors.includes(cardSelectedColor[p._id])
                ? cardSelectedColor[p._id]
                : colorFilter !== "ALL" &&
                    p.colors.some(
                      (c) => c.toLowerCase() === colorFilter.toLowerCase()
                    )
                  ? p.colors.find(
                      (c) => c.toLowerCase() === colorFilter.toLowerCase()
                    )!
                  : p.colors[0] ?? "";

            const visibleVariants = p.variants.filter((v) =>
              activeTabColor ? v.color === activeTabColor : true
            );

            return (
              <Card
                key={p._id}
                className={p.status === "ARCHIVED" ? "opacity-75" : ""}
              >
                <CardHeader className="pb-3">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
                    {/* Product Thumbnail */}
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E4ECF2] bg-[#F7FAFC]">
                      {p.referenceImageUrl ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={p.referenceImageUrl}
                          alt={p.name}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Shirt className="h-8 w-8 text-[#69B6E6]" />
                      )}
                    </div>

                    {/* Title, Code, Fabric, Status */}
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Badge variant="default" className="font-mono">
                          {p.styleCode}
                        </Badge>
                        <StatusBadge status={p.status} />
                        <Badge variant="outline">{p.fabricType}</Badge>
                        <Badge variant="secondary">
                          {formatNumber(p.totalStockPieces)} pcs
                        </Badge>
                      </div>
                      <h2 className="truncate text-base font-bold text-[#243447]">
                        {p.name}
                      </h2>
                      <p className="line-clamp-2 text-xs text-[#718096]">
                        {p.fabricDescription ||
                          `${p.category} • ${p.variants.length} tracked SKU${p.variants.length === 1 ? "" : "s"}`}
                      </p>
                    </div>
                  </div>
                </CardHeader>

                <CardContent className="space-y-3.5">
                  {/* Colours Selector */}
                  <div className="space-y-1.5">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
                      Colours ({p.colors.length})
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {p.colors.map((c) => {
                        const selected = c === activeTabColor;
                        return (
                          <button
                            key={c}
                            type="button"
                            onClick={() =>
                              setCardSelectedColor((prev) => ({
                                ...prev,
                                [p._id]: c,
                              }))
                            }
                            className={`min-h-8 cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                              selected
                                ? "border border-[#2787C9] bg-[#EAF5FC] text-[#1B679D]"
                                : "border border-[#E4ECF2] bg-[#F7FAFC] text-[#243447] hover:bg-[#EAF5FC]"
                            }`}
                          >
                            {c}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Size-wise Stock, Cost (RBAC) & Wholesale Price */}
                  <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
                        Size-Wise Stock & Pricing{" "}
                        {activeTabColor ? `— ${activeTabColor}` : ""}
                      </p>
                      <span className="text-[11px] font-medium text-[#718096]">
                        {p.sizes.length} sizes
                      </span>
                    </div>

                    <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                      {visibleVariants.map((v) => {
                        const isOut = v.currentStock === 0;
                        const isLow =
                          v.currentStock > 0 &&
                          v.currentStock <= v.minStockLevel;
                        return (
                          <div
                            key={v._id}
                            className="rounded-lg border border-[#E4ECF2] bg-white p-2 text-xs"
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-mono font-bold text-[#1B679D]">
                                {v.size}
                              </span>
                              <span
                                className={`font-semibold tabular-nums ${
                                  isOut
                                    ? "text-[#A93532]"
                                    : isLow
                                      ? "text-[#8C6014]"
                                      : "text-[#166E4F]"
                                }`}
                              >
                                {v.currentStock} pcs
                              </span>
                            </div>
                            <p className="mt-1 font-semibold tabular-nums text-[#243447]">
                              WS: {formatPaiseINR(v.wholesaleRatePaise, false)}
                            </p>
                            {canViewCost && (
                              <p className="text-[11px] tabular-nums text-[#718096]">
                                Cost:{" "}
                                {formatPaiseINR(v.costPricePaise ?? 0, false)}
                              </p>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Available Complete Sets Summary */}
                  <div className="rounded-xl border border-[#69B6E6]/40 bg-[#EAF5FC]/45 p-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-[#1B679D]">
                        <Layers className="h-3.5 w-3.5" />
                        Available Complete Sets
                      </span>
                      <Badge variant="default" className="font-mono">
                        {formatNumber(p.availableCompleteSets)} complete set
                        {p.availableCompleteSets === 1 ? "" : "s"}
                      </Badge>
                    </div>
                    {p.sizeSets.length === 0 ? (
                      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#718096]">
                        <span>
                          Loose-size stock only — create a Size Set to track pack availability.
                        </span>
                        {hasPermission(userRole, "sizeSets:manage") && (
                          <Link
                            href={`/size-sets?productId=${p._id}`}
                            className="font-semibold text-[#2787C9] hover:underline"
                          >
                            + Create Size Set
                          </Link>
                        )}
                      </div>
                    ) : (
                      <div className="mt-2 space-y-1.5">
                        {p.sizeSets.slice(0, 3).map((ss) => (
                          <div
                            key={ss._id}
                            className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[#E4ECF2] bg-white px-2.5 py-1.5 text-xs"
                          >
                            <div className="min-w-0">
                              <span className="font-semibold text-[#243447]">
                                {ss.name}
                              </span>{" "}
                              <span className="text-[#718096]">
                                ({ss.color} · {ss.totalShirtsPerSet} pcs)
                              </span>
                            </div>
                            <div className="flex items-center gap-2.5">
                              <span className="font-semibold tabular-nums text-[#166E4F]">
                                {ss.availableCompleteSets} ready
                              </span>
                              <span className="font-bold tabular-nums text-[#2787C9]">
                                {formatPaiseINR(ss.finalSetPricePaise)}
                              </span>
                            </div>
                          </div>
                        ))}
                        {p.sizeSets.length > 3 && (
                          <Link
                            href={`/size-sets?productId=${p._id}`}
                            className="inline-block text-xs font-medium text-[#2787C9] hover:underline"
                          >
                            +{p.sizeSets.length - 3} more Size Sets →
                          </Link>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Card Actions */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E4ECF2] pt-3">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setDetailsProduct(p)}
                    >
                      <Eye className="h-3.5 w-3.5" />
                      Details
                    </Button>

                    {canManage && (
                      <div className="flex flex-wrap gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => openEditModal(p)}
                        >
                          <Edit3 className="h-3.5 w-3.5" />
                          Edit
                        </Button>
                        {p.status === "ARCHIVED" ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setArchiveTarget({
                                product: p,
                                action: "RESTORE",
                              })
                            }
                          >
                            <ArchiveRestore className="h-3.5 w-3.5" />
                            Restore
                          </Button>
                        ) : (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() =>
                              setArchiveTarget({
                                product: p,
                                action: "ARCHIVE",
                              })
                            }
                          >
                            <Archive className="h-3.5 w-3.5" />
                            Archive
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* Create / Edit Product Modal */}
      {canManage && (
        <ProductFormDialog
          key={`${editingProduct?._id ?? "new"}-${formKey}`}
          open={formOpen}
          onOpenChange={setFormOpen}
          editingProduct={editingProduct}
          defaultSizes={configuredSizes}
          sizeCatalog={configuredSizeCatalog}
          availableColors={allFormColorOptions}
          availableCategories={allCategoryOptions}
          availableFabrics={allFabricOptions}
          sleeveTypes={allSleeveOptions}
          fitTypes={allFitOptions}
          taxCategories={taxCategories}
          defaultGstRate={defaultGstRate}
          defaultLowStockThreshold={defaultLowStockThreshold}
          onSaved={handleProductSaved}
        />
      )}

      {/* Product Details Modal */}
      <ProductDetailsDialog
        open={Boolean(detailsProduct)}
        onOpenChange={(next) => {
          if (!next) setDetailsProduct(null);
        }}
        product={detailsProduct}
        userRole={userRole}
        sleeveTypes={allSleeveOptions}
        fitTypes={allFitOptions}
        onEdit={canManage ? openEditModal : undefined}
      />

      {/* Configurable Size Settings Modal (Admin only) */}
      {canEditSizes && (
        <>
          <SizeSettingsDialog
            open={sizeSettingsOpen}
            onOpenChange={setSizeSettingsOpen}
            currentSizes={configuredSizes}
            sizeCatalog={configuredSizeCatalog}
            observedSizes={observedProductSizes}
            onSaved={(updated) => {
              setConfiguredSizes(updated.defaultSizes);
              if (updated.sizeCatalog.length > 0) {
                setConfiguredSizeCatalog(updated.sizeCatalog);
              }
              router.refresh();
            }}
          />
          <CatalogOptionsDialog
            open={catalogOptionsOpen}
            onOpenChange={setCatalogOptionsOpen}
            currentOptions={catalogOptions}
            onSaved={(updated) => {
              setCatalogOptions(updated);
              router.refresh();
            }}
          />
        </>
      )}

      {/* Archive / Restore Confirmation */}
      <ConfirmDialog
        open={Boolean(archiveTarget)}
        onOpenChange={(next) => {
          if (!next) setArchiveTarget(null);
        }}
        title={
          archiveTarget?.action === "ARCHIVE"
            ? `Archive ${archiveTarget.product.styleCode}?`
            : `Restore ${archiveTarget?.product.styleCode}?`
        }
        description={
          archiveTarget?.action === "ARCHIVE"
            ? `"${archiveTarget.product.name}" will be moved to Archived status. Historical invoices, stock movements, and cost ledgers remain preserved.`
            : `"${archiveTarget?.product.name}" will return to Active status in the wholesale catalog.`
        }
        confirmLabel={
          archiveTarget?.action === "ARCHIVE"
            ? "Archive Product"
            : "Restore to Active"
        }
        destructive={archiveTarget?.action === "ARCHIVE"}
        loading={archiving}
        onConfirm={handleConfirmArchive}
      />
    </div>
  );
}
