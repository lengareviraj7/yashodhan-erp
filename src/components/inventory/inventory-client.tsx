"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Boxes,
  CheckCircle2,
  History,
  IndianRupee,
  Layers,
  PackageX,
  RefreshCw,
  Ruler,
  Search,
  Shirt,
  SlidersHorizontal,
  ShieldAlert,
} from "lucide-react";
import { formatDateTime, formatPaiseINR } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { StockAdjustmentDialog } from "@/components/inventory/stock-adjustment-dialog";
import { MinStockDialog } from "@/components/inventory/min-stock-dialog";
import { useToast } from "@/components/ui/toast";
import type {
  FinishedAdjustmentAction,
  FinishedMovementDTO,
  FinishedMovementSummaryDTO,
  InventoryOverviewResponseDTO,
  InventoryProductDTO,
  InventoryVariantDTO,
} from "@/services/inventory.service";

interface InventoryClientProps {
  initialData: InventoryOverviewResponseDTO;
  initialMovements: FinishedMovementDTO[];
  initialMovementSummary: FinishedMovementSummaryDTO;
  canAdjust: boolean;
  canViewCost: boolean;
  initialTab?: string;
}

export function InventoryClient({
  initialData,
  initialMovements,
  initialMovementSummary,
  canAdjust,
  canViewCost,
  initialTab = "products",
}: InventoryClientProps) {
  const router = useRouter();
  const { toast } = useToast();
  const validTabs = ["products", "low-stock", "defective", "movements"];
  const [activeTab, setActiveTab] = useState(
    validTabs.includes(initialTab) ? initialTab : "products"
  );

  const [data, setData] = useState<InventoryOverviewResponseDTO>(initialData);
  const [catalogProducts, setCatalogProducts] = useState<InventoryProductDTO[]>(
    initialData.products
  );
  const [movements, setMovements] =
    useState<FinishedMovementDTO[]>(initialMovements);
  const [movementSummary, setMovementSummary] =
    useState<FinishedMovementSummaryDTO>(initialMovementSummary);

  // Stock overview filters
  const [search, setSearch] = useState("");
  const [styleFilter, setStyleFilter] = useState("ALL");
  const [colorFilter, setColorFilter] = useState("ALL");
  const [sizeFilter, setSizeFilter] = useState("ALL");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [loadingStock, setLoadingStock] = useState(false);

  // Movement filters
  const [mvTypeFilter, setMvTypeFilter] = useState("ALL");
  const [mvBucketFilter, setMvBucketFilter] = useState("ALL");
  const [mvStyleFilter, setMvStyleFilter] = useState("ALL");
  const [mvSizeFilter, setMvSizeFilter] = useState("ALL");
  const [mvSearch, setMvSearch] = useState("");
  const [mvFrom, setMvFrom] = useState("");
  const [mvTo, setMvTo] = useState("");
  const [loadingMv, setLoadingMv] = useState(false);

  // Dialog states
  const [adjustOpen, setAdjustOpen] = useState(false);
  const [adjustVariant, setAdjustVariant] =
    useState<InventoryVariantDTO | null>(null);
  const [adjustAction, setAdjustAction] =
    useState<FinishedAdjustmentAction>("INCREASE_SELLABLE");

  const [minDialogOpen, setMinDialogOpen] = useState(false);
  const [minVariant, setMinVariant] = useState<InventoryVariantDTO | null>(null);

  const fetchCatalogProducts = useCallback(
    async (fromAdjustment = false) => {
      try {
        const res = await fetch("/api/inventory", { cache: "no-store" });
        if (!res.ok) {
          toast({
            variant: "error",
            title: fromAdjustment
              ? "Stock saved, but the list failed to refresh. Please reload."
              : "Failed to load product catalog for stock adjustments",
            description: "Please try reloading the page.",
          });
          return;
        }
        const json = (await res.json()) as InventoryOverviewResponseDTO;
        setCatalogProducts(json.products);
      } catch {
        toast({
          variant: "error",
          title: fromAdjustment
            ? "Stock saved, but the list failed to refresh. Please reload."
            : "Network error while loading product catalog",
          description: "Please try reloading the page.",
        });
      }
    },
    [toast]
  );

  const fetchInventory = useCallback(
    async (fromAdjustment = false) => {
      setLoadingStock(true);
      try {
        const sp = new URLSearchParams();
        if (search.trim()) sp.set("search", search.trim());
        if (styleFilter !== "ALL") sp.set("productStyleId", styleFilter);
        if (colorFilter !== "ALL") sp.set("color", colorFilter);
        if (sizeFilter !== "ALL") sp.set("size", sizeFilter);
        if (statusFilter !== "ALL") sp.set("stockStatus", statusFilter);

        const res = await fetch(`/api/inventory?${sp.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          toast({
            variant: "error",
            title: fromAdjustment
              ? "Stock saved, but the list failed to refresh. Please reload."
              : "Failed to load inventory list",
            description: "Please reload the page to see updated stock.",
          });
          return;
        }
        const json = (await res.json()) as InventoryOverviewResponseDTO;
        setData(json);
      } catch {
        toast({
          variant: "error",
          title: fromAdjustment
            ? "Stock saved, but the list failed to refresh. Please reload."
            : "Network error while loading inventory",
          description: "Please reload the page to see updated stock.",
        });
      } finally {
        setLoadingStock(false);
      }
    },
    [search, styleFilter, colorFilter, sizeFilter, statusFilter, toast]
  );

  const fetchMovements = useCallback(
    async (fromAdjustment = false) => {
      setLoadingMv(true);
      try {
        const sp = new URLSearchParams();
        if (mvTypeFilter !== "ALL") sp.set("movementType", mvTypeFilter);
        if (mvBucketFilter !== "ALL") sp.set("stockBucket", mvBucketFilter);
        if (mvStyleFilter !== "ALL") sp.set("productStyleId", mvStyleFilter);
        if (mvSizeFilter !== "ALL") sp.set("size", mvSizeFilter);
        if (mvSearch.trim()) sp.set("search", mvSearch.trim());
        if (mvFrom) sp.set("from", mvFrom);
        if (mvTo) sp.set("to", mvTo);
        sp.set("limit", "150");

        const res = await fetch(`/api/inventory/movements?${sp.toString()}`, {
          cache: "no-store",
        });
        if (!res.ok) {
          toast({
            variant: "error",
            title: fromAdjustment
              ? "Stock saved, but the list failed to refresh. Please reload."
              : "Failed to load stock movements",
            description: "Please reload the page to see recent movements.",
          });
          return;
        }
        const json = (await res.json()) as {
          movements: FinishedMovementDTO[];
          summary: FinishedMovementSummaryDTO;
        };
        setMovements(json.movements);
        setMovementSummary(json.summary);
      } catch {
        toast({
          variant: "error",
          title: fromAdjustment
            ? "Stock saved, but the list failed to refresh. Please reload."
            : "Network error while loading stock movements",
          description: "Please reload the page to see recent movements.",
        });
      } finally {
        setLoadingMv(false);
      }
    },
    [
      mvTypeFilter,
      mvBucketFilter,
      mvStyleFilter,
      mvSizeFilter,
      mvSearch,
      mvFrom,
      mvTo,
      toast,
    ]
  );

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchCatalogProducts();
    }, 0);
    return () => clearTimeout(t);
  }, [fetchCatalogProducts]);

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchInventory();
    }, 220);
    return () => clearTimeout(t);
  }, [fetchInventory]);

  useEffect(() => {
    const t = setTimeout(() => {
      void fetchMovements();
    }, 220);
    return () => clearTimeout(t);
  }, [fetchMovements]);

  function openAdjustment(
    variant: InventoryVariantDTO | null,
    action: FinishedAdjustmentAction = "INCREASE_SELLABLE"
  ) {
    setAdjustVariant(variant);
    setAdjustAction(action);
    setAdjustOpen(true);
  }

  function openMinStock(variant: InventoryVariantDTO) {
    setMinVariant(variant);
    setMinDialogOpen(true);
  }

  function handleMutationSuccess() {
    router.refresh();
    void fetchInventory(true);
    void fetchMovements(true);
    void fetchCatalogProducts(true);
  }

  function clearStockFilters() {
    setSearch("");
    setStyleFilter("ALL");
    setColorFilter("ALL");
    setSizeFilter("ALL");
    setStatusFilter("ALL");
  }

  function clearMovementFilters() {
    setMvTypeFilter("ALL");
    setMvBucketFilter("ALL");
    setMvStyleFilter("ALL");
    setMvSizeFilter("ALL");
    setMvSearch("");
    setMvFrom("");
    setMvTo("");
  }

  const { summary, products, lowStockAlerts, defectiveVariants, filterOptions } =
    data;

  return (
    <div className="min-w-0 space-y-5">
      <PageHeader
        title="Finished Goods Inventory"
        description="Ready shirt inventory by product, colour & size with live complete-set breakdown, defective isolation & movement audit."
        actions={
          <>
            {canAdjust && (
              <Button
                size="sm"
                onClick={() => openAdjustment(null, "INCREASE_SELLABLE")}
                disabled={catalogProducts.length === 0}
              >
                <SlidersHorizontal className="h-4 w-4" />
                Adjust Stock
              </Button>
            )}
            <Button asChild variant="secondary" size="sm">
              <Link href="/size-sets">
                <Ruler className="h-4 w-4" />
                Size Sets
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/products">
                <Shirt className="h-4 w-4 text-[#718096]" />
                Catalog
              </Link>
            </Button>
          </>
        }
      />

      {/* Inventory Overview KPI Strip */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
        <StatCard
          title="Total Shirt Pieces"
          value={summary.totalShirtPieces.toLocaleString("en-IN")}
          subtitle={`${summary.totalLoosePieces.toLocaleString("en-IN")} loose pieces`}
          icon={Boxes}
          tone="sky"
        />
        <StatCard
          title="Styles & Colours"
          value={`${summary.totalStyles} / ${summary.totalStyleColors}`}
          subtitle={`${summary.distinctColorsCount} unique colours`}
          icon={Shirt}
          tone="sky"
        />
        <StatCard
          title="Complete Sets"
          value={summary.totalCompleteSets.toLocaleString("en-IN")}
          subtitle="Full sets ready to bill"
          icon={Layers}
          tone="success"
        />
        {canViewCost && summary.totalCostValuationPaise !== undefined ? (
          <StatCard
            title="Inventory Valuation"
            value={formatPaiseINR(summary.totalCostValuationPaise)}
            subtitle={`Wholesale: ${formatPaiseINR(summary.totalWholesaleValuationPaise)}`}
            icon={IndianRupee}
            tone="neutral"
          />
        ) : (
          <StatCard
            title="Wholesale Valuation"
            value={formatPaiseINR(summary.totalWholesaleValuationPaise)}
            subtitle="Sellable stock value"
            icon={IndianRupee}
            tone="neutral"
          />
        )}
        <StatCard
          title="Low-Stock Variants"
          value={summary.lowOrOutVariantsCount}
          subtitle={`${summary.outOfStockVariantsCount} out of stock`}
          icon={AlertTriangle}
          tone={summary.lowOrOutVariantsCount > 0 ? "warning" : "success"}
        />
        <StatCard
          title="Defective Stock"
          value={`${summary.totalDefectivePieces.toLocaleString("en-IN")} pcs`}
          subtitle={`${summary.defectiveVariantsCount} SKUs isolated`}
          icon={PackageX}
          tone={summary.totalDefectivePieces > 0 ? "danger" : "neutral"}
        />
      </div>

      {/* Main Navigation Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="min-w-0 space-y-4">
        <TabsList className="grid h-auto w-full grid-cols-2 gap-1 rounded-xl border border-[#E4ECF2] bg-white p-1 sm:inline-flex sm:w-auto sm:flex-wrap">
          <TabsTrigger value="products" className="min-h-10 gap-1.5 px-2.5 text-xs sm:px-3 sm:text-sm">
            <Shirt className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="truncate">By Product & Colour</span>
            <Badge variant="secondary" className="ml-0.5 text-[11px]">
              {products.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="low-stock" className="min-h-10 gap-1.5 px-2.5 text-xs sm:px-3 sm:text-sm">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="truncate">Low-Stock Alerts</span>
            <Badge
              variant={lowStockAlerts.length > 0 ? "warning" : "secondary"}
              className="ml-0.5 text-[11px]"
            >
              {lowStockAlerts.length}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="defective" className="min-h-10 gap-1.5 px-2.5 text-xs sm:px-3 sm:text-sm">
            <PackageX className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="truncate">Defective Stock</span>
            <Badge
              variant={summary.totalDefectivePieces > 0 ? "danger" : "secondary"}
              className="ml-0.5 text-[11px]"
            >
              {summary.totalDefectivePieces}
            </Badge>
          </TabsTrigger>
          <TabsTrigger value="movements" className="min-h-10 gap-1.5 px-2.5 text-xs sm:px-3 sm:text-sm">
            <History className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" />
            <span className="truncate">Stock Movements</span>
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: PRODUCT-WISE & COLOUR-WISE INVENTORY */}
        <TabsContent value="products" className="space-y-4">
          <div className="rounded-xl border border-[#E4ECF2] bg-white p-3.5 shadow-[0_1px_2px_rgba(36,52,71,0.04)]">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
              <div className="relative lg:col-span-4">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search style, SKU, fabric, colour..."
                  className="pl-9"
                  aria-label="Search inventory"
                />
              </div>

              <div className="lg:col-span-2">
                <NativeSelect
                  value={styleFilter}
                  onChange={(e) => setStyleFilter(e.target.value)}
                  aria-label="Filter by product style"
                >
                  <option value="ALL">All Styles</option>
                  {filterOptions.styles.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.styleCode} — {s.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="lg:col-span-2">
                <NativeSelect
                  value={colorFilter}
                  onChange={(e) => setColorFilter(e.target.value)}
                  aria-label="Filter by colour"
                >
                  <option value="ALL">All Colours</option>
                  {filterOptions.colors.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="lg:col-span-2">
                <NativeSelect
                  value={sizeFilter}
                  onChange={(e) => setSizeFilter(e.target.value)}
                  aria-label="Filter by size"
                >
                  <option value="ALL">All Sizes</option>
                  {filterOptions.sizes.map((sz) => (
                    <option key={sz} value={sz}>
                      Size {sz}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="flex gap-2 lg:col-span-2">
                <NativeSelect
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  aria-label="Filter by stock status"
                >
                  <option value="ALL">All Statuses</option>
                  <option value="IN_STOCK">In Stock</option>
                  <option value="LOW_STOCK">Low / Out</option>
                  <option value="OUT_OF_STOCK">Out of Stock</option>
                  <option value="HAS_DEFECTIVE">Has Defective</option>
                </NativeSelect>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  onClick={() => void fetchInventory()}
                  title="Refresh inventory"
                  aria-label="Refresh inventory"
                >
                  <RefreshCw
                    className={`h-4 w-4 ${loadingStock ? "animate-spin" : ""}`}
                  />
                </Button>
              </div>
            </div>

            {(search ||
              styleFilter !== "ALL" ||
              colorFilter !== "ALL" ||
              sizeFilter !== "ALL" ||
              statusFilter !== "ALL") && (
              <div className="mt-2.5 flex items-center justify-between text-xs text-[#718096]">
                <span>
                  Showing {products.length} style(s) matching current filters
                </span>
                <button
                  type="button"
                  onClick={clearStockFilters}
                  className="font-semibold text-[#1B679D] hover:underline"
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>

          {products.length === 0 ? (
            <EmptyState
              icon={<Shirt className="h-6 w-6" />}
              title="No matching finished inventory"
              description="Add shirt styles and sizes in the Product Catalog or adjust your active filters."
              action={
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="outline" size="sm" onClick={clearStockFilters}>
                    Reset Filters
                  </Button>
                  <Button asChild size="sm">
                    <Link href="/products">Go to Catalog</Link>
                  </Button>
                </div>
              }
            />
          ) : (
            <div className="space-y-4">
              {products.map((product) => (
                <div
                  key={product._id}
                  className="rounded-xl border border-[#E4ECF2] bg-white shadow-[0_1px_2px_rgba(36,52,71,0.04)]"
                >
                  {/* Product Summary Header */}
                  <div className="flex flex-col gap-3 border-b border-[#E4ECF2] bg-[#F7FAFC]/70 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <Badge variant="outline" className="font-mono text-xs">
                          {product.styleCode}
                        </Badge>
                        <Link
                          href={`/inventory/${product._id}`}
                          className="text-base font-semibold text-[#243447] hover:text-[#1B679D] hover:underline"
                        >
                          {product.name}
                        </Link>
                        <StatusBadge status={product.status} />
                        {product.lowStockCount + product.outOfStockCount > 0 && (
                          <Badge variant="warning">
                            {product.lowStockCount + product.outOfStockCount} alert(s)
                          </Badge>
                        )}
                      </div>
                      <p className="text-xs text-[#718096]">
                        {product.fabricType} • {product.category} •{" "}
                        {product.colorsCount} colour(s)
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-3">
                      <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs sm:flex sm:items-center sm:gap-5">
                        <div>
                          <span className="text-[#718096]">Sellable: </span>
                          <strong className="tabular-nums text-[#243447]">
                            {product.totalSellablePieces} pcs
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#718096]">Sets: </span>
                          <strong className="tabular-nums text-[#229B70]">
                            {product.totalCompleteSets} sets
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#718096]">Loose: </span>
                          <strong className="tabular-nums text-[#243447]">
                            {product.totalLoosePieces} pcs
                          </strong>
                        </div>
                        {canViewCost && product.costValuationPaise !== undefined && (
                          <div>
                            <span className="text-[#718096]">Cost Value: </span>
                            <strong className="tabular-nums text-[#243447]">
                              {formatPaiseINR(product.costValuationPaise)}
                            </strong>
                          </div>
                        )}
                        <div>
                          <span className="text-[#718096]">Wholesale: </span>
                          <strong className="tabular-nums text-[#1B679D]">
                            {formatPaiseINR(product.wholesaleValuationPaise)}
                          </strong>
                        </div>
                        {product.totalDefectivePieces > 0 && (
                          <div>
                            <span className="text-[#D9534F]">Defective: </span>
                            <strong className="tabular-nums text-[#D9534F]">
                              {product.totalDefectivePieces} pcs
                            </strong>
                          </div>
                        )}
                      </div>

                      <Button asChild variant="outline" size="sm">
                        <Link href={`/inventory/${product._id}`}>
                          Details <ArrowRight className="h-3.5 w-3.5" />
                        </Link>
                      </Button>
                    </div>
                  </div>

                  {/* Colour Groups inside Product */}
                  <div className="divide-y divide-[#E4ECF2] p-4">
                    {product.colorGroups.map((group) => (
                      <div
                        key={group.color}
                        className="py-4 first:pt-0 last:pb-0 space-y-3"
                      >
                        {/* Colour Title & Set Summary */}
                        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-[#243447]">
                              {product.name} — {group.color}
                            </h3>
                            <Badge variant="default" className="tabular-nums">
                              {group.totalSellablePieces} total pcs
                            </Badge>
                            {group.primarySetName ? (
                              <Badge variant="success" className="max-w-full whitespace-normal text-left tabular-nums">
                                {group.completeSetsAvailable} complete sets •{" "}
                                {group.loosePieces} loose
                              </Badge>
                            ) : (
                              <Badge variant="secondary">
                                No size set • {group.loosePieces} loose
                              </Badge>
                            )}
                            {group.totalDefectivePieces > 0 && (
                              <Badge variant="danger" className="tabular-nums">
                                {group.totalDefectivePieces} defective
                              </Badge>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-3 text-xs text-[#718096]">
                            {canViewCost && group.costValuationPaise !== undefined && (
                              <span>
                                Cost:{" "}
                                <strong className="tabular-nums text-[#243447]">
                                  {formatPaiseINR(group.costValuationPaise)}
                                </strong>
                              </span>
                            )}
                            <span>
                              Wholesale:{" "}
                              <strong className="tabular-nums text-[#1B679D]">
                                {formatPaiseINR(group.wholesaleValuationPaise)}
                              </strong>
                            </span>
                            {group.limitingSize && (
                              <span>
                                Limiting size:{" "}
                                <strong className="text-[#243447]">
                                  {group.limitingSize}
                                </strong>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Mobile Size Cards (< md) */}
                        <div className="grid grid-cols-1 gap-2 md:hidden">
                          {group.variants.map((v) => (
                            <div
                              key={v._id}
                              className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div className="min-w-0">
                                  <div className="flex items-center gap-2">
                                    <span className="inline-flex h-6 min-w-8 items-center justify-center rounded bg-[#EAF5FC] px-2 text-xs font-bold text-[#1B679D]">
                                      {v.size}
                                    </span>
                                    <span className="truncate font-mono text-xs text-[#718096]">
                                      {v.sku}
                                    </span>
                                  </div>
                                </div>
                                <StatusBadge status={v.stockStatus} />
                              </div>

                              <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs">
                                <div>
                                  <p className="text-[#718096]">Sellable</p>
                                  <p className="font-bold tabular-nums text-[#243447]">
                                    {v.currentStock} pcs
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[#718096]">Loose / Min</p>
                                  <p className="font-medium tabular-nums text-[#243447]">
                                    {v.looseQty} / {v.minStockLevel}
                                  </p>
                                </div>
                                <div>
                                  <p className="text-[#718096]">Defective</p>
                                  <p
                                    className={`font-semibold tabular-nums ${
                                      v.defectiveStock > 0
                                        ? "text-[#D9534F]"
                                        : "text-[#718096]"
                                    }`}
                                  >
                                    {v.defectiveStock} pcs
                                  </p>
                                </div>
                              </div>

                              {canAdjust && (
                                <div className="mt-2.5 flex gap-2 border-t border-[#E4ECF2] pt-2.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="flex-1"
                                    onClick={() => openAdjustment(v, "INCREASE_SELLABLE")}
                                  >
                                    <SlidersHorizontal className="h-3.5 w-3.5" />
                                    Adjust
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="flex-1"
                                    onClick={() => openMinStock(v)}
                                  >
                                    <BellRing className="h-3.5 w-3.5" />
                                    Min ({v.minStockLevel})
                                  </Button>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>

                        {/* Desktop Size Matrix Table (>= md) */}
                        <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] md:block">
                          <table className="w-full text-left text-xs">
                            <thead className="bg-[#F7FAFC] text-[#718096]">
                              <tr className="border-b border-[#E4ECF2]">
                                <th className="px-3 py-2 font-medium">Size</th>
                                <th className="px-3 py-2 font-medium">SKU</th>
                                <th className="px-3 py-2 font-medium text-right">
                                  Sellable Stock
                                </th>
                                <th className="px-3 py-2 font-medium text-right">
                                  Loose Pcs
                                </th>
                                <th className="px-3 py-2 font-medium text-right">
                                  Min Level
                                </th>
                                <th className="px-3 py-2 font-medium text-right">
                                  Defective
                                </th>
                                {canViewCost && (
                                  <th className="px-3 py-2 font-medium text-right">
                                    Cost Value
                                  </th>
                                )}
                                <th className="px-3 py-2 font-medium text-right">
                                  Wholesale Value
                                </th>
                                <th className="px-3 py-2 font-medium">Status</th>
                                {canAdjust && (
                                  <th className="px-3 py-2 font-medium text-right">
                                    Actions
                                  </th>
                                )}
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#E4ECF2]">
                              {group.variants.map((v) => (
                                <tr key={v._id} className="hover:bg-[#F7FAFC]/60">
                                  <td className="px-3 py-2">
                                    <span className="inline-flex min-w-8 items-center justify-center rounded bg-[#EAF5FC] px-2 py-0.5 font-bold text-[#1B679D]">
                                      {v.size}
                                    </span>
                                  </td>
                                  <td className="px-3 py-2 font-mono text-[#718096]">
                                    {v.sku}
                                  </td>
                                  <td className="px-3 py-2 text-right font-bold tabular-nums text-[#243447]">
                                    {v.currentStock} pcs
                                  </td>
                                  <td className="px-3 py-2 text-right tabular-nums text-[#718096]">
                                    {v.looseQty} pcs
                                  </td>
                                  <td className="px-3 py-2 text-right tabular-nums text-[#718096]">
                                    {v.minStockLevel}
                                  </td>
                                  <td
                                    className={`px-3 py-2 text-right font-semibold tabular-nums ${
                                      v.defectiveStock > 0
                                        ? "text-[#D9534F]"
                                        : "text-[#718096]"
                                    }`}
                                  >
                                    {v.defectiveStock}
                                  </td>
                                  {canViewCost && (
                                    <td className="px-3 py-2 text-right tabular-nums text-[#243447]">
                                      {formatPaiseINR(v.costValuationPaise ?? 0)}
                                    </td>
                                  )}
                                  <td className="px-3 py-2 text-right tabular-nums font-medium text-[#1B679D]">
                                    {formatPaiseINR(v.wholesaleValuationPaise)}
                                  </td>
                                  <td className="px-3 py-2">
                                    <StatusBadge status={v.stockStatus} />
                                  </td>
                                  {canAdjust && (
                                    <td className="px-3 py-2 text-right">
                                      <div className="inline-flex items-center gap-1.5">
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          className="h-7 px-2 text-xs"
                                          onClick={() => openMinStock(v)}
                                        >
                                          Min
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="secondary"
                                          className="h-7 px-2.5 text-xs"
                                          onClick={() =>
                                            openAdjustment(v, "INCREASE_SELLABLE")
                                          }
                                        >
                                          Adjust
                                        </Button>
                                      </div>
                                    </td>
                                  )}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        {/* Size-Set Availability Formulas */}
                        {group.sizeSets.length > 0 && (
                          <div className="flex flex-wrap gap-2">
                            {group.sizeSets.map((setInfo) => (
                              <div
                                key={setInfo._id}
                                className="rounded-lg border border-[#D6E6F2] bg-[#EAF5FC]/55 px-3 py-1.5 text-xs text-[#243447]"
                              >
                                <span className="font-semibold">
                                  {setInfo.setName}
                                </span>
                                {setInfo.setCode ? ` (${setInfo.setCode})` : ""}:{" "}
                                <strong className="text-[#229B70] tabular-nums">
                                  {setInfo.availableCompleteSets} sets
                                </strong>{" "}
                                <span className="text-[#718096]">
                                  ({setInfo.totalShirtsPerSet} pcs/set •{" "}
                                  {setInfo.loosePieces} loose
                                  {setInfo.limitingSize
                                    ? ` • min at ${setInfo.limitingSize}`
                                    : ""}
                                  )
                                </span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </TabsContent>

        {/* TAB 2: LOW-STOCK WATCHLIST */}
        <TabsContent value="low-stock" className="space-y-4">
          <SectionCard
            title="Low-Stock & Out-of-Stock Variants"
            description="Finished size variants currently at or below their configured minimum stock level."
            icon={AlertTriangle}
          >
            {lowStockAlerts.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] py-10 text-center">
                <CheckCircle2 className="h-8 w-8 text-[#229B70]" />
                <p className="mt-2 text-sm font-semibold text-[#243447]">
                  All shirt sizes exceed minimum stock levels
                </p>
                <p className="mt-1 text-xs text-[#718096]">
                  No low-stock or out-of-stock alerts in the current view.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2.5 md:hidden">
                  {lowStockAlerts.map((v) => {
                    const deficit = Math.max(0, v.minStockLevel - v.currentStock);
                    return (
                      <div
                        key={v._id}
                        className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <Link
                              href={`/inventory/${v.productStyleId}`}
                              className="text-sm font-semibold text-[#1B679D] hover:underline"
                            >
                              {v.productName} ({v.styleCode})
                            </Link>
                            <p className="mt-0.5 font-mono text-xs text-[#718096]">
                              {v.sku} • {v.color} • Size {v.size}
                            </p>
                          </div>
                          <StatusBadge status={v.stockStatus} />
                        </div>
                        <div className="mt-2.5 grid grid-cols-3 gap-2 text-xs">
                          <div>
                            <p className="text-[#718096]">Current</p>
                            <p className="font-bold tabular-nums text-[#243447]">
                              {v.currentStock} pcs
                            </p>
                          </div>
                          <div>
                            <p className="text-[#718096]">Min Level</p>
                            <p className="font-semibold tabular-nums text-[#243447]">
                              {v.minStockLevel} pcs
                            </p>
                          </div>
                          <div>
                            <p className="text-[#718096]">Shortfall</p>
                            <p className="font-semibold tabular-nums text-[#D9534F]">
                              {deficit} pcs
                            </p>
                          </div>
                        </div>
                        {canAdjust && (
                          <div className="mt-3 flex gap-2">
                            <Button
                              size="sm"
                              variant="outline"
                              className="flex-1"
                              onClick={() => openMinStock(v)}
                            >
                              Set Min
                            </Button>
                            <Button
                              size="sm"
                              className="flex-1"
                              onClick={() =>
                                openAdjustment(v, "INCREASE_SELLABLE")
                              }
                            >
                              Adjust Stock
                            </Button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F7FAFC] text-[#718096]">
                      <tr className="border-b border-[#E4ECF2]">
                        <th className="px-3 py-2.5 font-medium">Product</th>
                        <th className="px-3 py-2.5 font-medium">Colour & Size</th>
                        <th className="px-3 py-2.5 font-medium">SKU</th>
                        <th className="px-3 py-2.5 font-medium text-right">
                          Current Stock
                        </th>
                        <th className="px-3 py-2.5 font-medium text-right">
                          Minimum Level
                        </th>
                        <th className="px-3 py-2.5 font-medium text-right">
                          Shortfall
                        </th>
                        <th className="px-3 py-2.5 font-medium">Status</th>
                        {canAdjust && (
                          <th className="px-3 py-2.5 font-medium text-right">
                            Actions
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {lowStockAlerts.map((v) => (
                        <tr key={v._id} className="hover:bg-[#F7FAFC]/60">
                          <td className="px-3 py-2.5">
                            <Link
                              href={`/inventory/${v.productStyleId}`}
                              className="font-semibold text-[#1B679D] hover:underline"
                            >
                              {v.styleCode} — {v.productName}
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-[#243447]">
                            {v.color} • Size <strong>{v.size}</strong>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[#718096]">
                            {v.sku}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#243447]">
                            {v.currentStock} pcs
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#718096]">
                            {v.minStockLevel} pcs
                          </td>
                          <td className="px-3 py-2.5 text-right font-semibold tabular-nums text-[#D9534F]">
                            {Math.max(0, v.minStockLevel - v.currentStock)} pcs
                          </td>
                          <td className="px-3 py-2.5">
                            <StatusBadge status={v.stockStatus} />
                          </td>
                          {canAdjust && (
                            <td className="px-3 py-2.5 text-right">
                              <div className="inline-flex gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2 text-xs"
                                  onClick={() => openMinStock(v)}
                                >
                                  Set Min
                                </Button>
                                <Button
                                  size="sm"
                                  className="h-7 px-2.5 text-xs"
                                  onClick={() =>
                                    openAdjustment(v, "INCREASE_SELLABLE")
                                  }
                                >
                                  Adjust
                                </Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </SectionCard>
        </TabsContent>

        {/* TAB 3: DEFECTIVE / DAMAGED STOCK (ISOLATED BUCKET) */}
        <TabsContent value="defective" className="space-y-4">
          <SectionCard
            title="Defective & Damaged Stock (Isolated Bucket)"
            description="Defective garments from production quality checks or manual damage adjustments are tracked strictly outside sellable inventory and size-set counts."
            icon={ShieldAlert}
          >
            {defectiveVariants.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] py-10 text-center">
                <CheckCircle2 className="h-8 w-8 text-[#229B70]" />
                <p className="mt-2 text-sm font-semibold text-[#243447]">
                  Zero defective stock recorded
                </p>
                <p className="mt-1 text-xs text-[#718096]">
                  Defective pieces logged during Job Work Receipts or manual damage adjustments appear here.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-2.5 md:hidden">
                  {defectiveVariants.map((v) => (
                    <div
                      key={v._id}
                      className="rounded-xl border border-[#F3C6C5] bg-[#FDF2F2]/60 p-3.5"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <Link
                            href={`/inventory/${v.productStyleId}`}
                            className="text-sm font-semibold text-[#243447] hover:underline"
                          >
                            {v.productName} ({v.styleCode})
                          </Link>
                          <p className="mt-0.5 font-mono text-xs text-[#718096]">
                            {v.sku} • {v.color} • Size {v.size}
                          </p>
                        </div>
                        <Badge variant="danger" className="tabular-nums">
                          {v.defectiveStock} defective
                        </Badge>
                      </div>
                      <p className="mt-2 text-xs text-[#718096]">
                        Sellable Stock:{" "}
                        <strong className="text-[#243447]">
                          {v.currentStock} pcs
                        </strong>
                      </p>
                      {canAdjust && (
                        <div className="mt-3 flex gap-2">
                          <Button
                            size="sm"
                            variant="outline"
                            className="flex-1"
                            onClick={() =>
                              openAdjustment(v, "RESTORE_DEFECTIVE")
                            }
                          >
                            Restore Good
                          </Button>
                          <Button
                            size="sm"
                            variant="destructive"
                            className="flex-1"
                            onClick={() =>
                              openAdjustment(v, "WRITE_OFF_DEFECTIVE")
                            }
                          >
                            Write Off
                          </Button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F7FAFC] text-[#718096]">
                      <tr className="border-b border-[#E4ECF2]">
                        <th className="px-3 py-2.5 font-medium">Product</th>
                        <th className="px-3 py-2.5 font-medium">Colour & Size</th>
                        <th className="px-3 py-2.5 font-medium">SKU</th>
                        <th className="px-3 py-2.5 font-medium text-right">
                          Defective Qty
                        </th>
                        <th className="px-3 py-2.5 font-medium text-right">
                          Sellable Qty
                        </th>
                        {canAdjust && (
                          <th className="px-3 py-2.5 font-medium text-right">
                            Actions
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {defectiveVariants.map((v) => (
                        <tr key={v._id} className="hover:bg-[#FDF2F2]/40">
                          <td className="px-3 py-2.5 font-semibold text-[#243447]">
                            <Link
                              href={`/inventory/${v.productStyleId}`}
                              className="text-[#1B679D] hover:underline"
                            >
                              {v.styleCode} — {v.productName}
                            </Link>
                          </td>
                          <td className="px-3 py-2.5 text-[#243447]">
                            {v.color} • Size <strong>{v.size}</strong>
                          </td>
                          <td className="px-3 py-2.5 font-mono text-[#718096]">
                            {v.sku}
                          </td>
                          <td className="px-3 py-2.5 text-right font-bold tabular-nums text-[#D9534F]">
                            {v.defectiveStock} pcs
                          </td>
                          <td className="px-3 py-2.5 text-right tabular-nums text-[#243447]">
                            {v.currentStock} pcs
                          </td>
                          {canAdjust && (
                            <td className="px-3 py-2.5 text-right">
                              <div className="inline-flex gap-1.5">
                                <Button
                                  size="sm"
                                  variant="outline"
                                  className="h-7 px-2.5 text-xs"
                                  onClick={() =>
                                    openAdjustment(v, "RESTORE_DEFECTIVE")
                                  }
                                >
                                  Restore to Sellable
                                </Button>
                                <Button
                                  size="sm"
                                  variant="destructive"
                                  className="h-7 px-2.5 text-xs"
                                  onClick={() =>
                                    openAdjustment(v, "WRITE_OFF_DEFECTIVE")
                                  }
                                >
                                  Write Off
                                </Button>
                              </div>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </SectionCard>
        </TabsContent>

        {/* TAB 4: STOCK MOVEMENTS & RECONCILIATION */}
        <TabsContent value="movements" className="space-y-4">
          {/* Bucket Reconciliation Strip */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 xl:grid-cols-8">
            <div className="rounded-xl border border-[#E4ECF2] bg-white p-3">
              <p className="text-[11px] font-medium text-[#718096]">
                Opening Stock
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-[#243447]">
                +{movementSummary.openingStockQty}
              </p>
            </div>
            <div className="rounded-xl border border-[#E4ECF2] bg-white p-3">
              <p className="text-[11px] font-medium text-[#718096]">
                Production In
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-[#229B70]">
                +{movementSummary.productionReceiptsQty}
              </p>
            </div>
            <div className="rounded-xl border border-[#E4ECF2] bg-white p-3">
              <p className="text-[11px] font-medium text-[#718096]">Sales Out</p>
              <p className="mt-1 text-base font-bold tabular-nums text-[#D9534F]">
                -{movementSummary.salesOutQty}
              </p>
            </div>
            <div className="rounded-xl border border-[#E4ECF2] bg-white p-3">
              <p className="text-[11px] font-medium text-[#718096]">
                Sales Returns
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-[#2787C9]">
                +{movementSummary.salesReturnsQty}
              </p>
            </div>
            <div className="rounded-xl border border-[#E4ECF2] bg-white p-3">
              <p className="text-[11px] font-medium text-[#718096]">
                Damaged / Defect
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-[#D99B32]">
                {movementSummary.damagedDefectiveQty}
              </p>
            </div>
            <div className="rounded-xl border border-[#E4ECF2] bg-white p-3">
              <p className="text-[11px] font-medium text-[#718096]">
                Manual Adj Net
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-[#243447]">
                {movementSummary.manualAdjustmentsNetQty >= 0 ? "+" : ""}
                {movementSummary.manualAdjustmentsNetQty}
              </p>
            </div>
            <div className="rounded-xl border border-[#D6E6F2] bg-[#EAF5FC]/70 p-3">
              <p className="text-[11px] font-medium text-[#1B679D]">
                Sellable Balance
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-[#1B679D]">
                {movementSummary.currentSellableBalance} pcs
              </p>
            </div>
            <div className="rounded-xl border border-[#F3C6C5] bg-[#FDF2F2]/70 p-3">
              <p className="text-[11px] font-medium text-[#D9534F]">
                Defective Bal
              </p>
              <p className="mt-1 text-base font-bold tabular-nums text-[#D9534F]">
                {movementSummary.currentDefectiveBalance} pcs
              </p>
            </div>
          </div>

          {/* Movement Filters */}
          <div className="rounded-xl border border-[#E4ECF2] bg-white p-3.5 shadow-[0_1px_2px_rgba(36,52,71,0.04)]">
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-12">
              <div className="relative lg:col-span-3">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#718096]" />
                <Input
                  value={mvSearch}
                  onChange={(e) => setMvSearch(e.target.value)}
                  placeholder="Search SKU, ref #, notes, user..."
                  className="pl-9"
                  aria-label="Search stock movements"
                />
              </div>

              <div className="lg:col-span-2">
                <NativeSelect
                  value={mvTypeFilter}
                  onChange={(e) => setMvTypeFilter(e.target.value)}
                  aria-label="Filter movement type"
                >
                  <option value="ALL">All Types</option>
                  <option value="OPENING_STOCK">Opening Stock</option>
                  <option value="JOB_RECEIVE">Production Receipts</option>
                  <option value="SALE_OUT">Wholesale Sales</option>
                  <option value="SALES_RETURN">Sales Returns</option>
                  <option value="DAMAGED">Damaged / Defective</option>
                  <option value="MANUAL_ADJUSTMENTS">Manual Adjustments</option>
                </NativeSelect>
              </div>

              <div className="lg:col-span-2">
                <NativeSelect
                  value={mvBucketFilter}
                  onChange={(e) => setMvBucketFilter(e.target.value)}
                  aria-label="Filter stock bucket"
                >
                  <option value="ALL">All Buckets</option>
                  <option value="SELLABLE">Sellable Only</option>
                  <option value="DEFECTIVE">Defective Only</option>
                </NativeSelect>
              </div>

              <div className="lg:col-span-2">
                <NativeSelect
                  value={mvStyleFilter}
                  onChange={(e) => setMvStyleFilter(e.target.value)}
                  aria-label="Filter movement by product"
                >
                  <option value="ALL">All Products</option>
                  {filterOptions.styles.map((s) => (
                    <option key={s._id} value={s._id}>
                      {s.styleCode} — {s.name}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="lg:col-span-1">
                <NativeSelect
                  value={mvSizeFilter}
                  onChange={(e) => setMvSizeFilter(e.target.value)}
                  aria-label="Filter movement by size"
                >
                  <option value="ALL">Size</option>
                  {filterOptions.sizes.map((sz) => (
                    <option key={sz} value={sz}>
                      {sz}
                    </option>
                  ))}
                </NativeSelect>
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:col-span-2">
                <Input
                  type="date"
                  value={mvFrom}
                  onChange={(e) => setMvFrom(e.target.value)}
                  aria-label="From date"
                />
                <Input
                  type="date"
                  value={mvTo}
                  onChange={(e) => setMvTo(e.target.value)}
                  aria-label="To date"
                />
              </div>
            </div>

            {(mvTypeFilter !== "ALL" ||
              mvBucketFilter !== "ALL" ||
              mvStyleFilter !== "ALL" ||
              mvSizeFilter !== "ALL" ||
              mvSearch ||
              mvFrom ||
              mvTo) && (
              <div className="mt-2.5 flex items-center justify-between text-xs text-[#718096]">
                <span>{movements.length} movement(s) shown</span>
                <button
                  type="button"
                  onClick={clearMovementFilters}
                  className="font-semibold text-[#1B679D] hover:underline"
                >
                  Clear movement filters
                </button>
              </div>
            )}
          </div>

          <SectionCard
            title="Finished Goods Stock Movements"
            description="Chronological audit trail of opening stock, stitching receipts, sales, returns, damaged stock & manual adjustments."
            icon={History}
            action={
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void fetchMovements()}
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingMv ? "animate-spin" : ""}`}
                />
                Refresh
              </Button>
            }
          >
            {movements.length === 0 ? (
              <EmptyState
                icon={<History className="h-6 w-6" />}
                title="No finished-goods stock movements found"
                description="Opening stocks, production receipts, wholesale bills, and stock adjustments will appear here."
              />
            ) : (
              <>
                {/* Mobile Movement Cards (< md) */}
                <div className="space-y-2.5 md:hidden">
                  {movements.map((mv) => (
                    <div
                      key={mv._id}
                      className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5 text-xs"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <p className="font-semibold text-[#243447]">
                            {mv.productName}{" "}
                            {mv.styleCode ? `(${mv.styleCode})` : ""}
                          </p>
                          <p className="mt-0.5 font-mono text-[11px] text-[#718096]">
                            {mv.skuLabel} • {mv.color} • Size {mv.size}
                          </p>
                        </div>
                        <span
                          className={`shrink-0 font-bold tabular-nums text-sm ${
                            mv.quantityDelta > 0
                              ? "text-[#229B70]"
                              : "text-[#D9534F]"
                          }`}
                        >
                          {mv.quantityDelta > 0 ? "+" : ""}
                          {mv.quantityDelta} pcs
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-1.5">
                        <Badge variant="outline">{mv.movementLabel}</Badge>
                        <Badge
                          variant={
                            mv.stockBucket === "DEFECTIVE"
                              ? "danger"
                              : "secondary"
                          }
                        >
                          {mv.stockBucket}
                        </Badge>
                        <span className="text-[#718096]">
                          Bal:{" "}
                          <strong className="text-[#243447] tabular-nums">
                            {mv.balanceAfter} pcs
                          </strong>
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#718096]">
                        <span>
                          {mv.referenceHref ? (
                            <Link
                              href={mv.referenceHref}
                              className="font-semibold text-[#1B679D] hover:underline"
                            >
                              {mv.referenceNumber || mv.referenceType}
                            </Link>
                          ) : (
                            mv.referenceNumber || mv.referenceType
                          )}{" "}
                          • {mv.createdByName}
                        </span>
                        <span>{formatDateTime(mv.createdAt)}</span>
                      </div>
                      {mv.notes && (
                        <p className="mt-1.5 text-[11px] text-[#718096]">
                          {mv.notes}
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Desktop Movements Table (>= md) */}
                <div className="hidden overflow-x-auto rounded-lg border border-[#E4ECF2] md:block">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#F7FAFC] text-[#718096]">
                      <tr className="border-b border-[#E4ECF2]">
                        <th className="px-3 py-2.5 font-medium">Date & Time</th>
                        <th className="px-3 py-2.5 font-medium">Product</th>
                        <th className="px-3 py-2.5 font-medium">Colour & Size</th>
                        <th className="px-3 py-2.5 font-medium">Movement Type</th>
                        <th className="px-3 py-2.5 font-medium text-right">
                          Qty Change
                        </th>
                        <th className="px-3 py-2.5 font-medium text-right">
                          Balance After
                        </th>
                        <th className="px-3 py-2.5 font-medium">
                          Source Transaction
                        </th>
                        <th className="px-3 py-2.5 font-medium">User</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#E4ECF2]">
                      {movements.map((mv) => (
                        <tr key={mv._id} className="hover:bg-[#F7FAFC]/60">
                          <td className="whitespace-nowrap px-3 py-2.5 text-[#718096]">
                            {formatDateTime(mv.createdAt)}
                          </td>
                          <td className="px-3 py-2.5">
                            {mv.productStyleId ? (
                              <Link
                                href={`/inventory/${mv.productStyleId}`}
                                className="font-semibold text-[#1B679D] hover:underline"
                              >
                                {mv.styleCode ? `${mv.styleCode} — ` : ""}
                                {mv.productName}
                              </Link>
                            ) : (
                              <span className="font-semibold text-[#243447]">
                                {mv.productName}
                              </span>
                            )}
                          </td>
                          <td className="px-3 py-2.5">
                            <span className="text-[#243447]">
                              {mv.color} • <strong>{mv.size}</strong>
                            </span>
                            <p className="font-mono text-[11px] text-[#718096]">
                              {mv.skuLabel}
                            </p>
                          </td>
                          <td className="px-3 py-2.5">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge variant="outline">
                                {mv.movementLabel}
                              </Badge>
                              {mv.stockBucket === "DEFECTIVE" && (
                                <Badge variant="danger">DEFECTIVE</Badge>
                              )}
                            </div>
                          </td>
                          <td
                            className={`whitespace-nowrap px-3 py-2.5 text-right font-bold tabular-nums ${
                              mv.quantityDelta > 0
                                ? "text-[#229B70]"
                                : "text-[#D9534F]"
                            }`}
                          >
                            {mv.quantityDelta > 0 ? "+" : ""}
                            {mv.quantityDelta} pcs
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-right font-semibold tabular-nums text-[#243447]">
                            {mv.balanceAfter} pcs
                          </td>
                          <td className="px-3 py-2.5">
                            <div>
                              {mv.referenceHref ? (
                                <Link
                                  href={mv.referenceHref}
                                  className="font-semibold text-[#1B679D] hover:underline"
                                >
                                  {mv.referenceNumber || mv.referenceType}
                                </Link>
                              ) : (
                                <span className="font-medium text-[#243447]">
                                  {mv.referenceNumber || mv.referenceType}
                                </span>
                              )}
                              {mv.notes && (
                                <p className="max-w-xs truncate text-[11px] text-[#718096]">
                                  {mv.notes}
                                </p>
                              )}
                            </div>
                          </td>
                          <td className="whitespace-nowrap px-3 py-2.5 text-[#718096]">
                            {mv.createdByName}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </SectionCard>
        </TabsContent>
      </Tabs>

      {/* Modals */}
      <StockAdjustmentDialog
        open={adjustOpen}
        onOpenChange={setAdjustOpen}
        products={catalogProducts}
        preselectedVariant={adjustVariant}
        preselectedAction={adjustAction}
        onSuccess={handleMutationSuccess}
      />

      <MinStockDialog
        open={minDialogOpen}
        onOpenChange={setMinDialogOpen}
        variant={minVariant}
        onSuccess={handleMutationSuccess}
      />
    </div>
  );
}
