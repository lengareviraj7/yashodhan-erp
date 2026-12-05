"use client";

import React, { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Download,
  Factory,
  FileSpreadsheet,
  History,
  Layers,
  PackagePlus,
  Plus,
  RefreshCw,
  Ruler,
  ShieldCheck,
  Shirt,
  Sparkles,
  Store,
  Trash2,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { PageHeader } from "@/components/shared/page-header";
import { useToast } from "@/components/ui/toast";
import {
  formatDateTime,
  formatNumber,
  formatPaiseINR,
} from "@/lib/format";
import {
  buildTaxSelectOptions,
  type TaxCategoryConfig,
} from "@/lib/domain/settings-defaults";
import { setupBusinessProfileSchema } from "@/lib/validation/setup-import";
import type { ImportEntityType } from "@/lib/import/templates";
import type {
  SetupCustomerRowInput,
  SetupProductRowInput,
  SetupRawMaterialRowInput,
  SetupSizeSetInput,
  SetupSupplierRowInput,
} from "@/lib/validation/setup-import";
import type {
  SetupValidationResult,
  ValidatedImportRow,
  NormalizedProductRow,
  NormalizedRawMaterialRow,
  NormalizedCustomerRow,
  NormalizedSupplierRow,
} from "@/services/setup-import.service";
import { cn } from "@/lib/utils";

export interface InitialSetupStatusDTO {
  onboardingCompleted: boolean;
  onboardingCompletedAt: string | null;
  onboardingDismissedAt: string | null;
  isFreshWorkspace: boolean;
  profile: {
    companyName: string;
    businessCategory: string;
    tagline: string;
    logoUrl: string;
    ownerName: string;
    phone: string;
    email: string;
    address: string;
    village: string;
    city: string;
    state: string;
    stateCode: string;
    pincode: string;
    gstEnabled: boolean;
    gstin: string;
    defaultGstRate: number;
    taxCategories?: TaxCategoryConfig[];
    taxMode: "EXCLUSIVE" | "INCLUSIVE";
    roundOffEnabled: boolean;
    defaultPrintFormat: "CLASSIC" | "A5" | "A4" | "THERMAL_80";
    invoicePrefix: string;
    invoiceShowSizeBreakdown: boolean;
    invoiceShowBankDetails: boolean;
    upiId: string;
    upiName: string;
    bankName: string;
    bankAccountNo: string;
    bankIfsc: string;
    termsAndConditions: string;
    returnPolicy: string;
    defaultSizes: string[];
    productCategories?: string[];
    fabricTypes?: string[];
    colorCatalog?: string[];
    lowStockThreshold?: number;
  };
  counts: {
    products: number;
    variants: number;
    sizeSets: number;
    rawMaterials: number;
    customers: number;
    suppliers: number;
  };
  existingStylesSummary: Array<{
    styleCode: string;
    styleName: string;
    colors: Array<{ color: string; sizes: string[] }>;
  }>;
  recentBatches: Array<{
    _id: string;
    batchNumber: string;
    importScope: string;
    sourceMode: string;
    status: string;
    fileNames: {
      products?: string;
      rawMaterials?: string;
      customers?: string;
      suppliers?: string;
    };
    summary: {
      stylesCreated: number;
      variantsCreated: number;
      sizeSetsCreated: number;
      rawMaterialsCreated: number;
      customersCreated: number;
      suppliersCreated: number;
      totalOpeningPieces: number;
      totalOpeningMetres: number;
      totalCustomerOpeningBalancePaise: number;
      totalSupplierOpeningPayablePaise: number;
      totalStockMovements: number;
    };
    importedByName: string;
    completedAt: string;
  }>;
}

interface CommitCompletionDTO {
  batch: {
    _id: string;
    batchNumber: string;
    importScope: string;
    sourceMode: string;
    status: string;
    completedAt: string;
    summary: InitialSetupStatusDTO["recentBatches"][number]["summary"];
  };
  onboardingCompleted: boolean;
  defaultSizes: string[];
}

const WIZARD_STEPS = [
  { id: 1, title: "Business Profile", shortLabel: "1. Profile", icon: Building2 },
  { id: 2, title: "Product Setup", shortLabel: "2. Products", icon: Shirt },
  { id: 3, title: "Size Sets", shortLabel: "3. Size Sets", icon: Ruler },
  { id: 4, title: "Raw Material", shortLabel: "4. Fabrics", icon: Layers },
  { id: 5, title: "Retailers", shortLabel: "5. Retailers", icon: Store },
  { id: 6, title: "Suppliers", shortLabel: "6. Suppliers", icon: Factory },
  { id: 7, title: "Review & Confirm", shortLabel: "7. Review", icon: ShieldCheck },
] as const;

export function SetupWizardClient(props: {
  actorName: string;
  initialStatus: InitialSetupStatusDTO;
  onboardingTriggered: boolean;
}) {
  const router = useRouter();
  const { toast } = useToast();

  const [statusData, setStatusData] = useState<InitialSetupStatusDTO>(
    props.initialStatus
  );
  const [activeTab, setActiveTab] = useState<"wizard" | "history">("wizard");
  const [currentStep, setCurrentStep] = useState<number>(1);
  const [completionResult, setCompletionResult] =
    useState<CommitCompletionDTO | null>(null);

  // Step 1 Profile State
  const [profile, setProfile] = useState(props.initialStatus.profile);
  const [newSizeChip, setNewSizeChip] = useState("");
  const [autoRegisterMissingSizes, setAutoRegisterMissingSizes] =
    useState(false);

  // Import Rows State (editable raw inputs + validation cache)
  const [products, setProducts] = useState<SetupProductRowInput[]>([]);
  const [sizeSets, setSizeSets] = useState<SetupSizeSetInput[]>([]);
  const [rawMaterials, setRawMaterials] = useState<SetupRawMaterialRowInput[]>(
    []
  );
  const [customers, setCustomers] = useState<SetupCustomerRowInput[]>([]);
  const [suppliers, setSuppliers] = useState<SetupSupplierRowInput[]>([]);
  const [fileNames, setFileNames] = useState<{
    products?: string;
    rawMaterials?: string;
    customers?: string;
    suppliers?: string;
  }>({});

  const [validation, setValidation] = useState<SetupValidationResult | null>(
    null
  );
  const [uploadingEntity, setUploadingEntity] =
    useState<ImportEntityType | null>(null);
  const [validating, setValidating] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [deferring, setDeferring] = useState(false);
  const [commitNotes, setCommitNotes] = useState("");
  const [commitMode, setCommitMode] = useState<
    "ONBOARDING_WIZARD" | "STANDALONE_IMPORT"
  >(
    props.initialStatus.onboardingCompleted
      ? "STANDALONE_IMPORT"
      : "ONBOARDING_WIZARD"
  );

  // Hidden file input refs
  const productFileRef = useRef<HTMLInputElement | null>(null);
  const rawMaterialFileRef = useRef<HTMLInputElement | null>(null);
  const customerFileRef = useRef<HTMLInputElement | null>(null);
  const supplierFileRef = useRef<HTMLInputElement | null>(null);

  // Profile Validation Errors (for Step 1 & Step 7 Review)
  const profileCheck = useMemo(() => {
    const res = setupBusinessProfileSchema.safeParse(profile);
    if (res.success) {
      return { valid: true as const, errors: [] as string[], fieldErrors: {} as Record<string, string[]> };
    }
    const flat = res.error.flatten();
    const list: string[] = [];
    for (const [k, msgs] of Object.entries(flat.fieldErrors)) {
      if (Array.isArray(msgs) && msgs.length > 0) {
        list.push(`${k}: ${msgs[0]}`);
      }
    }
    return {
      valid: false as const,
      errors: list,
      fieldErrors: flat.fieldErrors as Record<string, string[]>,
    };
  }, [profile]);

  const shouldRequireProfile =
    commitMode === "ONBOARDING_WIZARD" || !statusData.onboardingCompleted;

  // Map validated rows by rowId for fast error rendering
  const productValMap = useMemo(() => {
    const m = new Map<
      string,
      ValidatedImportRow<SetupProductRowInput, NormalizedProductRow>
    >();
    for (const r of validation?.products ?? []) m.set(r.rowId, r);
    return m;
  }, [validation?.products]);

  const rawMaterialValMap = useMemo(() => {
    const m = new Map<
      string,
      ValidatedImportRow<SetupRawMaterialRowInput, NormalizedRawMaterialRow>
    >();
    for (const r of validation?.rawMaterials ?? []) m.set(r.rowId, r);
    return m;
  }, [validation?.rawMaterials]);

  const customerValMap = useMemo(() => {
    const m = new Map<
      string,
      ValidatedImportRow<SetupCustomerRowInput, NormalizedCustomerRow>
    >();
    for (const r of validation?.customers ?? []) m.set(r.rowId, r);
    return m;
  }, [validation?.customers]);

  const supplierValMap = useMemo(() => {
    const m = new Map<
      string,
      ValidatedImportRow<SetupSupplierRowInput, NormalizedSupplierRow>
    >();
    for (const r of validation?.suppliers ?? []) m.set(r.rowId, r);
    return m;
  }, [validation?.suppliers]);

  const sizeSetValMap = useMemo(() => {
    const m = new Map<string, SetupValidationResult["sizeSets"][number]>();
    for (const s of validation?.sizeSets ?? []) m.set(s.id, s);
    return m;
  }, [validation?.sizeSets]);

  // Discover all available (Style Code, Colour, Sizes[]) from valid/current Step 2 rows + existing DB styles
  const discoveredStyleColors = useMemo(() => {
    const map = new Map<
      string,
      {
        styleCode: string;
        styleName: string;
        color: string;
        sizes: Set<string>;
      }
    >();

    for (const st of statusData.existingStylesSummary) {
      for (const col of st.colors) {
        const key = `${st.styleCode.toUpperCase()}::${col.color.trim().toUpperCase()}`;
        if (!map.has(key)) {
          map.set(key, {
            styleCode: st.styleCode.toUpperCase(),
            styleName: st.styleName,
            color: col.color.trim(),
            sizes: new Set(col.sizes),
          });
        } else {
          for (const sz of col.sizes) map.get(key)!.sizes.add(sz);
        }
      }
    }

    for (const p of products) {
      const sc = p.styleCode.trim().toUpperCase();
      const col = p.color.trim();
      const sz = p.size.trim().toUpperCase();
      if (!sc || !col || !sz) continue;
      const key = `${sc}::${col.toUpperCase()}`;
      if (!map.has(key)) {
        map.set(key, {
          styleCode: sc,
          styleName: p.styleName.trim() || sc,
          color: col,
          sizes: new Set([sz]),
        });
      } else {
        map.get(key)!.sizes.add(sz);
      }
    }

    return Array.from(map.values()).map((entry) => ({
      styleCode: entry.styleCode,
      styleName: entry.styleName,
      color: entry.color,
      sizes: Array.from(entry.sizes).sort((a, b) => {
        const ia = profile.defaultSizes.indexOf(a);
        const ib = profile.defaultSizes.indexOf(b);
        if (ia !== -1 && ib !== -1) return ia - ib;
        if (ia !== -1) return -1;
        if (ib !== -1) return 1;
        return a.localeCompare(b);
      }),
    }));
  }, [products, profile.defaultSizes, statusData.existingStylesSummary]);

  async function runServerValidation(overrides?: {
    products?: SetupProductRowInput[];
    sizeSets?: SetupSizeSetInput[];
    rawMaterials?: SetupRawMaterialRowInput[];
    customers?: SetupCustomerRowInput[];
    suppliers?: SetupSupplierRowInput[];
    configuredSizes?: string[];
    autoRegisterMissingSizes?: boolean;
  }): Promise<SetupValidationResult | null> {
    setValidating(true);
    try {
      const res = await fetch("/api/setup/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          products: overrides?.products ?? products,
          sizeSets: overrides?.sizeSets ?? sizeSets,
          rawMaterials: overrides?.rawMaterials ?? rawMaterials,
          customers: overrides?.customers ?? customers,
          suppliers: overrides?.suppliers ?? suppliers,
          configuredSizes: overrides?.configuredSizes ?? profile.defaultSizes,
          autoRegisterMissingSizes:
            overrides?.autoRegisterMissingSizes ?? autoRegisterMissingSizes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          title: "Validation check failed",
          description: json.error || "Could not validate batch",
          variant: "error",
        });
        return null;
      }
      const nextVal = json.validation as SetupValidationResult;
      setValidation(nextVal);
      return nextVal;
    } catch {
      toast({
        title: "Network error",
        description: "Could not reach validation service",
        variant: "error",
      });
      return null;
    } finally {
      setValidating(false);
    }
  }

  async function handleFileUpload(
    entityType: ImportEntityType,
    file: File | undefined
  ) {
    if (!file) return;
    setUploadingEntity(entityType);
    try {
      const fd = new FormData();
      fd.append("entityType", entityType);
      fd.append("file", file);
      fd.append("configuredSizes", JSON.stringify(profile.defaultSizes));
      fd.append(
        "autoRegisterMissingSizes",
        autoRegisterMissingSizes ? "true" : "false"
      );

      const res = await fetch("/api/setup/parse", {
        method: "POST",
        body: fd,
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          title: "Spreadsheet import failed",
          description: json.error || "Could not parse uploaded file",
          variant: "error",
        });
        return;
      }

      const parsedVal = json.validation as SetupValidationResult;
      const nextProducts =
        entityType === "products"
          ? parsedVal.products.map((r) => r.input)
          : products;
      const nextRawMaterials =
        entityType === "raw_materials"
          ? parsedVal.rawMaterials.map((r) => r.input)
          : rawMaterials;
      const nextCustomers =
        entityType === "customers"
          ? parsedVal.customers.map((r) => r.input)
          : customers;
      const nextSuppliers =
        entityType === "suppliers"
          ? parsedVal.suppliers.map((r) => r.input)
          : suppliers;

      if (entityType === "products") {
        setProducts(nextProducts);
        setFileNames((prev) => ({ ...prev, products: file.name }));
      } else if (entityType === "raw_materials") {
        setRawMaterials(nextRawMaterials);
        setFileNames((prev) => ({ ...prev, rawMaterials: file.name }));
      } else if (entityType === "customers") {
        setCustomers(nextCustomers);
        setFileNames((prev) => ({ ...prev, customers: file.name }));
      } else if (entityType === "suppliers") {
        setSuppliers(nextSuppliers);
        setFileNames((prev) => ({ ...prev, suppliers: file.name }));
      }

      const combined = await runServerValidation({
        products: nextProducts,
        rawMaterials: nextRawMaterials,
        customers: nextCustomers,
        suppliers: nextSuppliers,
      });

      const uploadedSummary =
        entityType === "products"
          ? parsedVal.products
          : entityType === "raw_materials"
            ? parsedVal.rawMaterials
            : entityType === "customers"
              ? parsedVal.customers
              : parsedVal.suppliers;
      const invalidCount = uploadedSummary.filter((r) => !r.isValid).length;

      toast({
        title: `Loaded ${uploadedSummary.length} row(s) from ${file.name}`,
        description:
          invalidCount > 0
            ? `${invalidCount} row(s) flagged with validation issues. Fix them inline before committing.`
            : "All imported rows passed validation checks.",
        variant: invalidCount > 0 ? "error" : "success",
      });
      void combined;
    } finally {
      setUploadingEntity(null);
    }
  }

  function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 200 * 1024) {
      toast({
        title: "Logo file too large",
        description: "Please upload an image under 200 KB (PNG, JPG, WEBP, SVG).",
        variant: "error",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const dataUri = typeof reader.result === "string" ? reader.result : "";
      if (dataUri) {
        setProfile((prev) => ({ ...prev, logoUrl: dataUri }));
      }
    };
    reader.readAsDataURL(file);
  }

  function handleAddSizeChip() {
    const clean = newSizeChip.trim().toUpperCase();
    if (!clean) return;
    if (profile.defaultSizes.includes(clean)) {
      setNewSizeChip("");
      return;
    }
    const nextSizes = [...profile.defaultSizes, clean];
    setProfile((prev) => ({ ...prev, defaultSizes: nextSizes }));
    setNewSizeChip("");
    if (products.length > 0) {
      void runServerValidation({ configuredSizes: nextSizes });
    }
  }

  function handleRemoveSizeChip(code: string) {
    if (profile.defaultSizes.length <= 1) {
      toast({
        title: "At least one size required",
        description: "Keep at least one active size in Size Settings.",
        variant: "error",
      });
      return;
    }
    const nextSizes = profile.defaultSizes.filter((s) => s !== code);
    setProfile((prev) => ({ ...prev, defaultSizes: nextSizes }));
    if (products.length > 0) {
      void runServerValidation({ configuredSizes: nextSizes });
    }
  }

  function handleAutoGenerateSizeSets() {
    if (discoveredStyleColors.length === 0) {
      toast({
        title: "No product colours found yet",
        description:
          "Import or add valid product variants in Step 2 first (or ensure products exist in catalog).",
        variant: "info",
      });
      return;
    }

    const existingKeys = new Set(
      sizeSets.map(
        (s) => `${s.styleCode.toUpperCase()}::${s.color.toUpperCase()}`
      )
    );
    const additions: SetupSizeSetInput[] = [];
    for (const sc of discoveredStyleColors) {
      const key = `${sc.styleCode.toUpperCase()}::${sc.color.toUpperCase()}`;
      if (existingKeys.has(key) || sc.sizes.length === 0) continue;
      const quantities: Record<string, number> = {};
      for (const sz of sc.sizes) {
        quantities[sz] = 1;
      }
      additions.push({
        id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        styleCode: sc.styleCode,
        color: sc.color,
        setName: `Assorted ${sc.sizes.join("/")}`,
        setCode: `${sc.styleCode}-${sc.color.slice(0, 3).toUpperCase()}-SET`,
        quantities,
        isDefault: true,
      });
    }

    if (additions.length === 0) {
      toast({
        title: "All style/colour groups already have sets",
        variant: "info",
      });
      return;
    }

    const nextSets = [...sizeSets, ...additions];
    setSizeSets(nextSets);
    void runServerValidation({ sizeSets: nextSets });
    toast({
      title: `Created ${additions.length} size set configuration(s)`,
      description: "Adjust per-size ratios below as needed.",
      variant: "success",
    });
  }

  function handleAddBlankSizeSet() {
    const first = discoveredStyleColors[0];
    const quantities: Record<string, number> = {};
    if (first) {
      for (const sz of first.sizes) quantities[sz] = 1;
    }
    const nextSets: SetupSizeSetInput[] = [
      ...sizeSets,
      {
        id: `set-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        styleCode: first?.styleCode ?? "",
        color: first?.color ?? "",
        setName: first ? `Standard Set (${first.color})` : "Standard Set",
        setCode: "",
        quantities,
        isDefault: true,
      },
    ];
    setSizeSets(nextSets);
  }

  async function goToStep(nextStep: number) {
    setCurrentStep(nextStep);
    if (nextStep === 7) {
      await runServerValidation();
    }
  }

  async function handleDeferOnboarding() {
    setDeferring(true);
    try {
      const res = await fetch("/api/setup/skip", { method: "POST" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({
          title: "Could not defer setup",
          description: err.error || "Please try again",
          variant: "error",
        });
        return;
      }
      toast({
        title: "Setup saved for later",
        description: "You can resume onboarding anytime from the Dashboard banner.",
        variant: "info",
      });
      router.push("/dashboard");
      router.refresh();
    } finally {
      setDeferring(false);
    }
  }

  async function handleCommitAll() {
    const latestVal = await runServerValidation();
    if (!latestVal || !latestVal.canCommit) {
      toast({
        title: "Cannot commit unvalidated rows",
        description:
          latestVal?.blockingErrors[0] ??
          "Fix all highlighted validation errors before saving.",
        variant: "error",
      });
      return;
    }

    if (shouldRequireProfile && !profileCheck.valid) {
      toast({
        title: "Complete Business Profile (Step 1)",
        description: profileCheck.errors[0] || "Check mandatory shop details.",
        variant: "error",
      });
      setCurrentStep(1);
      return;
    }

    if (
      commitMode === "STANDALONE_IMPORT" &&
      products.length === 0 &&
      sizeSets.length === 0 &&
      rawMaterials.length === 0 &&
      customers.length === 0 &&
      suppliers.length === 0
    ) {
      toast({
        title: "Nothing queued for import",
        description: "Upload CSV/Excel files or add rows in Steps 2-6 first.",
        variant: "info",
      });
      return;
    }

    setCommitting(true);
    try {
      const res = await fetch("/api/setup/commit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          mode: commitMode,
          profile: shouldRequireProfile ? profile : undefined,
          configuredSizes: profile.defaultSizes,
          autoRegisterMissingSizes,
          products,
          sizeSets,
          rawMaterials,
          customers,
          suppliers,
          fileNames,
          notes: commitNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        toast({
          title: "Commit rejected",
          description: json.error || "Validation or transaction error",
          variant: "error",
        });
        return;
      }

      const done = json as CommitCompletionDTO;
      setCompletionResult(done);

      // Refresh status overview so Import History & counts update immediately
      const statusRes = await fetch("/api/setup/status", { cache: "no-store" });
      if (statusRes.ok) {
        const refreshed = (await statusRes.json()) as InitialSetupStatusDTO;
        setStatusData(refreshed);
      }

      toast({
        title: `Committed batch ${done.batch.batchNumber}`,
        description: "Business profile and opening records persisted atomically.",
        variant: "success",
      });
      router.refresh();
    } finally {
      setCommitting(false);
    }
  }

  function handleResetForNewBatch() {
    setCompletionResult(null);
    setProducts([]);
    setSizeSets([]);
    setRawMaterials([]);
    setCustomers([]);
    setSuppliers([]);
    setFileNames({});
    setValidation(null);
    setCommitNotes("");
    setCommitMode("STANDALONE_IMPORT");
    setCurrentStep(2);
  }

  // Step-level error counters for stepper indicator badges
  const stepErrors = useMemo(() => {
    const prodErr =
      validation?.products.filter((r) => !r.isValid).length ?? 0;
    const setErr = validation?.sizeSets.filter((s) => !s.isValid).length ?? 0;
    const rmErr =
      validation?.rawMaterials.filter((r) => !r.isValid).length ?? 0;
    const custErr =
      validation?.customers.filter((r) => !r.isValid).length ?? 0;
    const supErr =
      validation?.suppliers.filter((r) => !r.isValid).length ?? 0;
    return {
      1: shouldRequireProfile && !profileCheck.valid ? 1 : 0,
      2: prodErr,
      3: setErr,
      4: rmErr,
      5: custErr,
      6: supErr,
      7:
        (shouldRequireProfile && !profileCheck.valid ? 1 : 0) +
        (validation?.summary.invalidRows ?? 0),
    } as Record<number, number>;
  }, [validation, shouldRequireProfile, profileCheck.valid]);

  const totalStagedRows =
    products.length +
    sizeSets.length +
    rawMaterials.length +
    customers.length +
    suppliers.length;

  const isReviewReady =
    (!shouldRequireProfile || profileCheck.valid) &&
    (validation ? validation.canCommit : totalStagedRows === 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Initial Business Setup & Data Import"
        description="Guided onboarding wizard, downloadable CSV/Excel templates, strict pre-commit validation, and import audit history."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {statusData.onboardingCompleted ? (
              <Badge variant="success">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Onboarding Completed
              </Badge>
            ) : (
              <Badge variant="warning">Onboarding Pending</Badge>
            )}
            {!statusData.onboardingCompleted && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={deferring}
                onClick={handleDeferOnboarding}
              >
                {deferring ? "Saving..." : "Finish Later"}
              </Button>
            )}
            <Button asChild variant="outline" size="sm">
              <Link href="/dashboard">
                <ArrowLeft className="h-4 w-4" />
                Dashboard
              </Link>
            </Button>
          </div>
        }
      />

      {props.onboardingTriggered && !statusData.onboardingCompleted && !completionResult && (
        <div className="flex items-start gap-3 rounded-xl border border-[#69B6E6] bg-[#EAF5FC] p-4">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-[#2787C9]" />
          <div className="text-xs leading-relaxed text-[#243447]">
            <p className="font-semibold text-sm">
              Welcome to VastraFlow ERP, {props.actorName}!
            </p>
            <p className="mt-0.5 text-[#4A5568]">
              Complete your shop profile, GST details, and bulk import existing
              products, size sets, fabrics, retailers, and supplier balances below.
              You can also click <strong>Finish Later</strong> at any time to explore the dashboard first.
            </p>
          </div>
        </div>
      )}

      <Tabs
        value={activeTab}
        onValueChange={(v) => setActiveTab(v as "wizard" | "history")}
        className="w-full"
      >
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="wizard" className="gap-1.5">
            <UploadCloud className="h-4 w-4" />
            7-Step Setup &amp; Import Wizard
          </TabsTrigger>
          <TabsTrigger value="history" className="gap-1.5">
            <History className="h-4 w-4" />
            Import History ({statusData.recentBatches.length})
          </TabsTrigger>
        </TabsList>

        {/* ================================================================= */}
        {/* TAB 1: 7-STEP SETUP & DATA IMPORT WIZARD                          */}
        {/* ================================================================= */}
        <TabsContent value="wizard" className="space-y-5">
          {completionResult ? (
            <Card className="border-[#229B70]/40 bg-white">
              <CardHeader>
                <div className="flex items-center gap-3">
                  <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-[#EAF8F2] text-[#229B70]">
                    <CheckCircle2 className="h-6 w-6" />
                  </div>
                  <div>
                    <CardTitle className="text-lg text-[#243447]">
                      Setup &amp; Data Import Completed ({completionResult.batch.batchNumber})
                    </CardTitle>
                    <CardDescription>
                      Committed atomically at{" "}
                      {formatDateTime(completionResult.batch.completedAt)}. Every
                      stock balance and opening ledger entry is live.
                    </CardDescription>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                  {[
                    [
                      "Product Styles",
                      completionResult.batch.summary.stylesCreated,
                    ],
                    [
                      "SKU Variants",
                      completionResult.batch.summary.variantsCreated,
                    ],
                    [
                      "Size Sets",
                      completionResult.batch.summary.sizeSetsCreated,
                    ],
                    [
                      "Raw Fabrics",
                      completionResult.batch.summary.rawMaterialsCreated,
                    ],
                    [
                      "Retailers",
                      completionResult.batch.summary.customersCreated,
                    ],
                    [
                      "Suppliers",
                      completionResult.batch.summary.suppliersCreated,
                    ],
                  ].map(([label, val]) => (
                    <div
                      key={String(label)}
                      className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3"
                    >
                      <p className="text-[11px] font-medium text-[#718096]">
                        {label}
                      </p>
                      <p className="mt-1 text-xl font-bold tabular-nums text-[#243447]">
                        {formatNumber(Number(val))}
                      </p>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-xl border border-[#E4ECF2] p-3">
                    <p className="text-xs text-[#718096]">Opening Shirt Pieces</p>
                    <p className="mt-1 text-base font-bold tabular-nums text-[#243447]">
                      {formatNumber(
                        completionResult.batch.summary.totalOpeningPieces
                      )}{" "}
                      pcs
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E4ECF2] p-3">
                    <p className="text-xs text-[#718096]">Opening Fabric Stock</p>
                    <p className="mt-1 text-base font-bold tabular-nums text-[#243447]">
                      {completionResult.batch.summary.totalOpeningMetres} m
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E4ECF2] p-3">
                    <p className="text-xs text-[#718096]">
                      Retailer Opening Balance
                    </p>
                    <p className="mt-1 text-base font-bold tabular-nums text-[#243447]">
                      {formatPaiseINR(
                        completionResult.batch.summary
                          .totalCustomerOpeningBalancePaise
                      )}
                    </p>
                  </div>
                  <div className="rounded-xl border border-[#E4ECF2] p-3">
                    <p className="text-xs text-[#718096]">
                      Supplier Opening Payable
                    </p>
                    <p className="mt-1 text-base font-bold tabular-nums text-[#243447]">
                      {formatPaiseINR(
                        completionResult.batch.summary
                          .totalSupplierOpeningPayablePaise
                      )}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap gap-2 pt-2">
                  <Button asChild>
                    <Link href="/dashboard">Go to Operations Dashboard</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/products">View Product Catalog</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/inventory">View Finished Inventory</Link>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/billing">Open Wholesale Billing</Link>
                  </Button>
                  <Button
                    type="button"
                    variant="secondary"
                    onClick={handleResetForNewBatch}
                  >
                    Start Another Import Batch
                  </Button>
                </div>
              </CardContent>
            </Card>
          ) : (
            <>
              {/* 7-Step Progress Navigation */}
              <div
                aria-label="Onboarding steps"
                className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7"
              >
                {WIZARD_STEPS.map((step) => {
                  const Icon = step.icon;
                  const isActive = currentStep === step.id;
                  const errCount = stepErrors[step.id] ?? 0;
                  const countBadge =
                    step.id === 2
                      ? products.length
                      : step.id === 3
                        ? sizeSets.length
                        : step.id === 4
                          ? rawMaterials.length
                          : step.id === 5
                            ? customers.length
                            : step.id === 6
                              ? suppliers.length
                              : null;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => void goToStep(step.id)}
                      className={cn(
                        "flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left transition-colors",
                        isActive
                          ? "border-[#2787C9] bg-[#EAF5FC] text-[#1B679D]"
                          : errCount > 0
                            ? "border-[#D9534F]/50 bg-[#FFF5F5] text-[#243447]"
                            : "border-[#E4ECF2] bg-white text-[#243447] hover:border-[#69B6E6]"
                      )}
                    >
                      <div className="flex w-full items-center justify-between gap-1">
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0",
                            isActive ? "text-[#2787C9]" : "text-[#718096]"
                          )}
                        />
                        {errCount > 0 ? (
                          <span className="rounded-full bg-[#D9534F] px-1.5 py-0.5 text-[10px] font-bold text-white">
                            {errCount}
                          </span>
                        ) : countBadge !== null && countBadge > 0 ? (
                          <span className="rounded-full bg-[#2787C9]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[#1B679D]">
                            {countBadge}
                          </span>
                        ) : null}
                      </div>
                      <span className="text-xs font-semibold leading-tight">
                        {step.shortLabel}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* =========================================================== */}
              {/* STEP 1: BUSINESS PROFILE                                    */}
              {/* =========================================================== */}
              {currentStep === 1 && (
                <Card>
                  <CardHeader>
                    <CardTitle>Step 1: Business Profile, GST &amp; Invoice Setup</CardTitle>
                    <CardDescription>
                      Configure your wholesale shop identity, logo, GST rate settings,
                      and default invoice preferences.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    {!profileCheck.valid && (
                      <div className="rounded-xl border border-[#D9534F]/40 bg-[#FFF5F5] p-3 text-xs text-[#B91C1C]">
                        <p className="font-semibold">
                          Required business profile fields missing or invalid:
                        </p>
                        <ul className="mt-1 list-disc pl-4 space-y-0.5">
                          {profileCheck.errors.map((err, i) => (
                            <li key={i}>{err}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Logo Upload */}
                    <div className="flex flex-col gap-4 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-4 sm:flex-row sm:items-center">
                      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E4ECF2] bg-white">
                        {profile.logoUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={profile.logoUrl}
                            alt={profile.companyName}
                            className="h-full w-full object-contain p-1"
                          />
                        ) : (
                          <Building2 className="h-7 w-7 text-[#2787C9]" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-2">
                        <Label htmlFor="wiz-logo">Business Logo (Optional)</Label>
                        <div className="flex flex-wrap items-center gap-2">
                          <Input
                            id="wiz-logo"
                            value={
                              profile.logoUrl.startsWith("data:")
                                ? "Custom uploaded logo image"
                                : profile.logoUrl
                            }
                            onChange={(e) =>
                              setProfile({ ...profile, logoUrl: e.target.value })
                            }
                            placeholder="https://... or upload PNG/JPG/SVG"
                            className="min-w-[200px] flex-1 bg-white"
                          />
                          <label className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-[#E4ECF2] bg-white px-3 text-xs font-medium text-[#243447] hover:bg-[#EAF5FC]">
                            Upload Logo
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/svg+xml"
                              className="sr-only"
                              onChange={handleLogoUpload}
                            />
                          </label>
                          {profile.logoUrl && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setProfile({ ...profile, logoUrl: "" })
                              }
                            >
                              Reset
                            </Button>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Core Identity */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-company">Shop / Business Name *</Label>
                        <Input
                          id="wiz-company"
                          value={profile.companyName}
                          onChange={(e) =>
                            setProfile({ ...profile, companyName: e.target.value })
                          }
                          placeholder="e.g. Yashodhan Garments"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-owner">Owner Name *</Label>
                        <Input
                          id="wiz-owner"
                          value={profile.ownerName}
                          onChange={(e) =>
                            setProfile({ ...profile, ownerName: e.target.value })
                          }
                          placeholder="e.g. Rajesh Deshmukh"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-phone">Mobile Number (10-digit) *</Label>
                        <Input
                          id="wiz-phone"
                          value={profile.phone}
                          onChange={(e) =>
                            setProfile({ ...profile, phone: e.target.value })
                          }
                          placeholder="9876543210"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-email">Business Email</Label>
                        <Input
                          id="wiz-email"
                          type="email"
                          value={profile.email}
                          onChange={(e) =>
                            setProfile({ ...profile, email: e.target.value })
                          }
                          placeholder="billing@shop.in"
                        />
                      </div>
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label htmlFor="wiz-address">Shop / Factory Address *</Label>
                        <Input
                          id="wiz-address"
                          value={profile.address}
                          onChange={(e) =>
                            setProfile({ ...profile, address: e.target.value })
                          }
                          placeholder="Plot 12, Textile Market Road"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-village">Village / Market Area</Label>
                        <Input
                          id="wiz-village"
                          value={profile.village}
                          onChange={(e) =>
                            setProfile({ ...profile, village: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-city">City / Taluka</Label>
                        <Input
                          id="wiz-city"
                          value={profile.city}
                          onChange={(e) =>
                            setProfile({ ...profile, city: e.target.value })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-pincode">PIN Code</Label>
                        <Input
                          id="wiz-pincode"
                          value={profile.pincode}
                          onChange={(e) =>
                            setProfile({ ...profile, pincode: e.target.value })
                          }
                          placeholder="416115"
                        />
                      </div>
                    </div>

                    {/* GST & Invoice Preferences */}
                    <div className="grid grid-cols-1 gap-4 border-t border-[#E4ECF2] pt-4 sm:grid-cols-2 lg:grid-cols-4">
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-gst-enabled">GST Billing</Label>
                        <NativeSelect
                          id="wiz-gst-enabled"
                          value={profile.gstEnabled ? "YES" : "NO"}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              gstEnabled: e.target.value === "YES",
                            })
                          }
                        >
                          <option value="YES">Enabled (GST Registered)</option>
                          <option value="NO">Disabled (Non-GST)</option>
                        </NativeSelect>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-gstin">GSTIN (15-char)</Label>
                        <Input
                          id="wiz-gstin"
                          value={profile.gstin}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              gstin: e.target.value.toUpperCase(),
                            })
                          }
                          placeholder="27AABCY1234F1Z5"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-gst-rate">Default GST Rate (%)</Label>
                        <NativeSelect
                          id="wiz-gst-rate"
                          value={String(profile.defaultGstRate)}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              defaultGstRate: Number(e.target.value),
                            })
                          }
                        >
                          {buildTaxSelectOptions(
                            profile.taxCategories,
                            profile.defaultGstRate
                          ).map((opt) => (
                            <option key={opt.code} value={String(opt.gstRate)}>
                              {opt.label}
                            </option>
                          ))}
                        </NativeSelect>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-tax-mode">Tax Mode</Label>
                        <NativeSelect
                          id="wiz-tax-mode"
                          value={profile.taxMode}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              taxMode: e.target.value as "EXCLUSIVE" | "INCLUSIVE",
                            })
                          }
                        >
                          <option value="EXCLUSIVE">Tax Exclusive</option>
                          <option value="INCLUSIVE">Tax Inclusive</option>
                        </NativeSelect>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-print">Default Invoice Paper</Label>
                        <NativeSelect
                          id="wiz-print"
                          value={profile.defaultPrintFormat}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              defaultPrintFormat: e.target.value as
                                | "CLASSIC"
                                | "A5"
                                | "A4"
                                | "THERMAL_80",
                            })
                          }
                        >
                          <option value="CLASSIC">Classic Wholesale Bill (Default)</option>
                          <option value="A5">A5 Portrait</option>
                          <option value="A4">A4 Commercial</option>
                          <option value="THERMAL_80">80mm Thermal</option>
                        </NativeSelect>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-prefix">Invoice Prefix *</Label>
                        <Input
                          id="wiz-prefix"
                          value={profile.invoicePrefix}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              invoicePrefix: e.target.value.toUpperCase(),
                            })
                          }
                          placeholder="VFL"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-upi">UPI ID (Invoice QR)</Label>
                        <Input
                          id="wiz-upi"
                          value={profile.upiId}
                          onChange={(e) =>
                            setProfile({ ...profile, upiId: e.target.value })
                          }
                          placeholder="shop@okaxis"
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-bank">Bank Name</Label>
                        <Input
                          id="wiz-bank"
                          value={profile.bankName}
                          onChange={(e) =>
                            setProfile({ ...profile, bankName: e.target.value })
                          }
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 gap-4 border-t border-[#E4ECF2] pt-4 sm:grid-cols-2">
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-terms">Invoice Terms &amp; Conditions</Label>
                        <Textarea
                          id="wiz-terms"
                          rows={2}
                          value={profile.termsAndConditions}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              termsAndConditions: e.target.value,
                            })
                          }
                        />
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="wiz-return">Return / Exchange Policy</Label>
                        <Textarea
                          id="wiz-return"
                          rows={2}
                          value={profile.returnPolicy}
                          onChange={(e) =>
                            setProfile({
                              ...profile,
                              returnPolicy: e.target.value,
                            })
                          }
                        />
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* =========================================================== */}
              {/* STEP 2: PRODUCT SETUP (CSV / EXCEL + INLINE CORRECTION)     */}
              {/* =========================================================== */}
              {currentStep === 2 && (
                <Card>
                  <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle>Step 2: Product Setup (CSV / Excel Import)</CardTitle>
                      <CardDescription>
                        Upload existing styles, colours, sizes, SKUs, unit costs,
                        wholesale rates, and opening stock counts.
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href="/api/setup/templates?type=products"
                        download="vastraflow-products-template.csv"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4ECF2] bg-white px-3 text-xs font-medium text-[#243447] hover:border-[#69B6E6] hover:bg-[#EAF5FC]/40"
                      >
                        <Download className="h-3.5 w-3.5 text-[#2787C9]" />
                        CSV Template
                      </a>
                      <input
                        ref={productFileRef}
                        type="file"
                        accept=".csv,.xlsx"
                        className="sr-only"
                        onChange={(e) => {
                          void handleFileUpload("products", e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={uploadingEntity === "products"}
                        onClick={() => productFileRef.current?.click()}
                      >
                        <FileSpreadsheet className="h-4 w-4" />
                        {uploadingEntity === "products"
                          ? "Parsing..."
                          : fileNames.products
                            ? "Re-upload CSV / Excel"
                            : "Upload CSV / Excel"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setProducts((prev) => [
                            ...prev,
                            {
                              rowId: `prod-manual-${Date.now()}`,
                              rowNumber: prev.length + 2,
                              styleName: "",
                              styleCode: "",
                              fabric: profile.fabricTypes?.[0] ?? "Cotton",
                              color: profile.colorCatalog?.[0] ?? "",
                              size: profile.defaultSizes[0] ?? "M",
                              sku: "",
                              unitCost: "",
                              wholesaleRate: "",
                              openingStock: "0",
                              minStock: String(profile.lowStockThreshold ?? 10),
                              category: profile.productCategories?.[0] ?? "Casual",
                              hsnCode:
                                profile.taxCategories?.find((c) => c.isDefault)
                                  ?.hsnCode || "6205",
                              gstRate: String(profile.defaultGstRate),
                            },
                          ])
                        }
                      >
                        <Plus className="h-4 w-4" />
                        Add Row
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {/* Options & Counters */}
                    <div className="flex flex-col gap-3 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3 sm:flex-row sm:items-center sm:justify-between">
                      <label className="flex items-center gap-2 text-xs text-[#243447]">
                        <input
                          type="checkbox"
                          checked={autoRegisterMissingSizes}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setAutoRegisterMissingSizes(checked);
                            if (products.length > 0) {
                              void runServerValidation({
                                autoRegisterMissingSizes: checked,
                              });
                            }
                          }}
                          className="h-4 w-4 rounded border-[#CBD5E0] accent-[#2787C9]"
                        />
                        Auto-register new sizes found in CSV/Excel into Size Settings
                      </label>
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        {fileNames.products && (
                          <Badge variant="outline">{fileNames.products}</Badge>
                        )}
                        <Badge variant="secondary">
                          {products.length} Row(s)
                        </Badge>
                        {products.length > 0 && (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={validating}
                            onClick={() => void runServerValidation()}
                          >
                            <RefreshCw
                              className={`h-3.5 w-3.5 ${validating ? "animate-spin" : ""}`}
                            />
                            Validate Rows
                          </Button>
                        )}
                      </div>
                    </div>

                    {products.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#CBD5E0] p-8 text-center">
                        <Shirt className="mx-auto h-8 w-8 text-[#718096]" />
                        <p className="mt-2 text-sm font-semibold text-[#243447]">
                          No product rows staged yet
                        </p>
                        <p className="mt-1 text-xs text-[#718096]">
                          Download the CSV template or upload a `.csv` / `.xlsx` sheet
                          containing Style Name, Style Code, Fabric, Colour, Size, SKU, Unit Cost,
                          Wholesale Rate, Opening Stock, and Minimum Stock.
                        </p>
                      </div>
                    ) : (
                      <>
                        {/* Desktop Editable Table */}
                        <div className="hidden md:block overflow-x-auto rounded-xl border border-[#E4ECF2]">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead className="w-12">#</TableHead>
                                <TableHead>Style Name *</TableHead>
                                <TableHead>Code *</TableHead>
                                <TableHead>Fabric *</TableHead>
                                <TableHead>Colour *</TableHead>
                                <TableHead>Size *</TableHead>
                                <TableHead>SKU *</TableHead>
                                <TableHead className="w-24">Cost *</TableHead>
                                <TableHead className="w-24">Rate *</TableHead>
                                <TableHead className="w-20">Stock</TableHead>
                                <TableHead className="w-20">Min</TableHead>
                                <TableHead className="w-20 text-right">Action</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {products.map((row, idx) => {
                                const v = productValMap.get(row.rowId);
                                const hasError = v ? !v.isValid : false;
                                const updateField = (
                                  field: keyof SetupProductRowInput,
                                  value: string
                                ) => {
                                  setProducts((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, [field]: value } : item
                                    )
                                  );
                                };
                                return (
                                  <React.Fragment key={row.rowId}>
                                    <TableRow
                                      className={
                                        hasError ? "bg-[#FFF5F5]/80" : undefined
                                      }
                                    >
                                      <TableCell className="text-xs text-[#718096]">
                                        {row.rowNumber}
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.styleName}
                                          onChange={(e) =>
                                            updateField("styleName", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.styleCode}
                                          onChange={(e) =>
                                            updateField(
                                              "styleCode",
                                              e.target.value.toUpperCase()
                                            )
                                          }
                                          className="h-8 w-24 font-mono text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.fabric}
                                          onChange={(e) =>
                                            updateField("fabric", e.target.value)
                                          }
                                          className="h-8 w-24 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.color}
                                          onChange={(e) =>
                                            updateField("color", e.target.value)
                                          }
                                          className="h-8 w-24 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.size}
                                          onChange={(e) =>
                                            updateField(
                                              "size",
                                              e.target.value.toUpperCase()
                                            )
                                          }
                                          className="h-8 w-16 font-mono text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.sku}
                                          onChange={(e) =>
                                            updateField(
                                              "sku",
                                              e.target.value.toUpperCase()
                                            )
                                          }
                                          className="h-8 w-36 font-mono text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={String(row.unitCost)}
                                          onChange={(e) =>
                                            updateField("unitCost", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={String(row.wholesaleRate)}
                                          onChange={(e) =>
                                            updateField(
                                              "wholesaleRate",
                                              e.target.value
                                            )
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={String(row.openingStock)}
                                          onChange={(e) =>
                                            updateField(
                                              "openingStock",
                                              e.target.value
                                            )
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={String(row.minStock)}
                                          onChange={(e) =>
                                            updateField("minStock", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell className="text-right">
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => {
                                            const next = products.filter(
                                              (_, i) => i !== idx
                                            );
                                            setProducts(next);
                                            void runServerValidation({
                                              products: next,
                                            });
                                          }}
                                        >
                                          <Trash2 className="h-3.5 w-3.5 text-[#D9534F]" />
                                        </Button>
                                      </TableCell>
                                    </TableRow>
                                    {v && (!v.isValid || v.warnings.length > 0) && (
                                      <TableRow
                                        className={
                                          hasError
                                            ? "bg-[#FFF5F5]"
                                            : "bg-[#FFFBEB]"
                                        }
                                      >
                                        <TableCell colSpan={12} className="py-1.5 text-xs">
                                          {v.errors.length > 0 && (
                                            <span className="font-medium text-[#B91C1C]">
                                              Row {row.rowNumber} Error:{" "}
                                              {v.errors.join(" • ")}
                                            </span>
                                          )}
                                          {v.warnings.length > 0 && (
                                            <span className="ml-2 text-[#B45309]">
                                              Warning: {v.warnings.join(" • ")}
                                            </span>
                                          )}
                                        </TableCell>
                                      </TableRow>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </div>

                        {/* Mobile Card Stack (< md) */}
                        <div className="space-y-3 md:hidden">
                          {products.map((row, idx) => {
                            const v = productValMap.get(row.rowId);
                            const hasError = v ? !v.isValid : false;
                            const updateField = (
                              field: keyof SetupProductRowInput,
                              value: string
                            ) => {
                              setProducts((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, [field]: value } : item
                                )
                              );
                            };
                            return (
                              <div
                                key={row.rowId}
                                className={cn(
                                  "space-y-2 rounded-xl border p-3",
                                  hasError
                                    ? "border-[#D9534F]/50 bg-[#FFF5F5]"
                                    : "border-[#E4ECF2] bg-white"
                                )}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-semibold text-[#243447]">
                                    Row #{row.rowNumber} • {row.sku || "New SKU"}
                                  </span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      const next = products.filter(
                                        (_, i) => i !== idx
                                      );
                                      setProducts(next);
                                      void runServerValidation({ products: next });
                                    }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-[#D9534F]" />
                                  </Button>
                                </div>
                                {v && v.errors.length > 0 && (
                                  <p className="text-xs font-medium text-[#B91C1C]">
                                    {v.errors.join(" • ")}
                                  </p>
                                )}
                                <div className="grid grid-cols-2 gap-2">
                                  <Input
                                    placeholder="Style Name"
                                    value={row.styleName}
                                    onChange={(e) =>
                                      updateField("styleName", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Style Code"
                                    value={row.styleCode}
                                    onChange={(e) =>
                                      updateField(
                                        "styleCode",
                                        e.target.value.toUpperCase()
                                      )
                                    }
                                  />
                                  <Input
                                    placeholder="Fabric"
                                    value={row.fabric}
                                    onChange={(e) =>
                                      updateField("fabric", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Colour"
                                    value={row.color}
                                    onChange={(e) =>
                                      updateField("color", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Size"
                                    value={row.size}
                                    onChange={(e) =>
                                      updateField(
                                        "size",
                                        e.target.value.toUpperCase()
                                      )
                                    }
                                  />
                                  <Input
                                    placeholder="SKU"
                                    value={row.sku}
                                    onChange={(e) =>
                                      updateField(
                                        "sku",
                                        e.target.value.toUpperCase()
                                      )
                                    }
                                  />
                                  <Input
                                    placeholder="Cost"
                                    value={String(row.unitCost)}
                                    onChange={(e) =>
                                      updateField("unitCost", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Rate"
                                    value={String(row.wholesaleRate)}
                                    onChange={(e) =>
                                      updateField("wholesaleRate", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Opening Stock"
                                    value={String(row.openingStock)}
                                    onChange={(e) =>
                                      updateField("openingStock", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Min Stock"
                                    value={String(row.minStock)}
                                    onChange={(e) =>
                                      updateField("minStock", e.target.value)
                                    }
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* =========================================================== */}
              {/* STEP 3: SIZE SET CONFIGURATION                              */}
              {/* =========================================================== */}
              {currentStep === 3 && (
                <Card>
                  <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle>
                        Step 3: Size Settings &amp; Size Set Combinations
                      </CardTitle>
                      <CardDescription>
                        Confirm available shop sizes and configure size sets for
                        imported or existing product colours.
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={handleAutoGenerateSizeSets}
                      >
                        <Sparkles className="h-4 w-4" />
                        Auto-Generate Sets ({discoveredStyleColors.length})
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={handleAddBlankSizeSet}
                      >
                        <Plus className="h-4 w-4" />
                        Add Size Set
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    {/* Active Size Chips */}
                    <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-4 space-y-3">
                      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                        <div>
                          <p className="text-xs font-semibold text-[#243447]">
                            Configured Available Sizes
                          </p>
                          <p className="text-[11px] text-[#718096]">
                            Used dynamically across product creation, job work,
                            billing, and size set validation.
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <Input
                            value={newSizeChip}
                            onChange={(e) =>
                              setNewSizeChip(e.target.value.toUpperCase())
                            }
                            placeholder="Add size (e.g. XS, 4XL)"
                            className="h-8 w-40 bg-white text-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={handleAddSizeChip}
                          >
                            Add Size
                          </Button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {profile.defaultSizes.map((sz) => (
                          <span
                            key={sz}
                            className="inline-flex items-center gap-1 rounded-full border border-[#69B6E6] bg-white px-2.5 py-1 text-xs font-semibold text-[#1B679D]"
                          >
                            {sz}
                            <button
                              type="button"
                              aria-label={`Remove size ${sz}`}
                              onClick={() => handleRemoveSizeChip(sz)}
                              className="text-[#718096] hover:text-[#D9534F]"
                            >
                              <X className="h-3 w-3" />
                            </button>
                          </span>
                        ))}
                      </div>
                    </div>

                    {/* Size Set Builder Cards */}
                    {sizeSets.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#CBD5E0] p-8 text-center">
                        <Ruler className="mx-auto h-8 w-8 text-[#718096]" />
                        <p className="mt-2 text-sm font-semibold text-[#243447]">
                          No size sets configured in this batch yet
                        </p>
                        <p className="mt-1 text-xs text-[#718096]">
                          Click <strong>Auto-Generate Sets</strong> above to build
                          1-piece-per-size packs for all discovered product colours,
                          or add sets manually.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {sizeSets.map((ss, idx) => {
                          const v = sizeSetValMap.get(ss.id);
                          const matchedGroup = discoveredStyleColors.find(
                            (g) =>
                              g.styleCode === ss.styleCode.toUpperCase() &&
                              g.color.toLowerCase() === ss.color.toLowerCase()
                          );
                          const sizesToShow = matchedGroup
                            ? matchedGroup.sizes
                            : profile.defaultSizes;
                          const totalPcs = Object.values(ss.quantities).reduce(
                            (acc, q) => acc + (Number(q) || 0),
                            0
                          );
                          return (
                            <div
                              key={ss.id}
                              className={cn(
                                "space-y-3 rounded-xl border p-4",
                                v && !v.isValid
                                  ? "border-[#D9534F]/50 bg-[#FFF5F5]"
                                  : "border-[#E4ECF2] bg-white"
                              )}
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div className="flex items-center gap-2">
                                  <Badge variant="default">
                                    {totalPcs} pcs / set
                                  </Badge>
                                  {ss.styleCode && ss.color && (
                                    <span className="text-xs font-semibold text-[#243447]">
                                      {ss.styleCode} • {ss.color}
                                    </span>
                                  )}
                                </div>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="ghost"
                                  onClick={() => {
                                    const next = sizeSets.filter(
                                      (_, i) => i !== idx
                                    );
                                    setSizeSets(next);
                                    void runServerValidation({ sizeSets: next });
                                  }}
                                >
                                  <Trash2 className="h-4 w-4 text-[#D9534F]" />
                                </Button>
                              </div>

                              {v && !v.isValid && (
                                <p className="text-xs font-medium text-[#B91C1C]">
                                  {v.errors.join(" • ")}
                                </p>
                              )}

                              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                                <div className="space-y-1">
                                  <Label>Product &amp; Colour</Label>
                                  <NativeSelect
                                    value={`${ss.styleCode}::${ss.color}`}
                                    onChange={(e) => {
                                      const [sc, col] = e.target.value.split("::");
                                      const grp = discoveredStyleColors.find(
                                        (g) =>
                                          g.styleCode === sc && g.color === col
                                      );
                                      const nextQty: Record<string, number> = {};
                                      if (grp) {
                                        for (const sz of grp.sizes) {
                                          nextQty[sz] = ss.quantities[sz] ?? 1;
                                        }
                                      }
                                      setSizeSets((prev) =>
                                        prev.map((item, i) =>
                                          i === idx
                                            ? {
                                                ...item,
                                                styleCode: sc || "",
                                                color: col || "",
                                                quantities:
                                                  Object.keys(nextQty).length > 0
                                                    ? nextQty
                                                    : item.quantities,
                                              }
                                            : item
                                        )
                                      );
                                    }}
                                  >
                                    <option value="::">Select style &amp; colour</option>
                                    {discoveredStyleColors.map((g) => (
                                      <option
                                        key={`${g.styleCode}::${g.color}`}
                                        value={`${g.styleCode}::${g.color}`}
                                      >
                                        {g.styleCode} ({g.styleName}) — {g.color}
                                      </option>
                                    ))}
                                  </NativeSelect>
                                </div>
                                <div className="space-y-1">
                                  <Label>Set Name *</Label>
                                  <Input
                                    value={ss.setName}
                                    onChange={(e) =>
                                      setSizeSets((prev) =>
                                        prev.map((item, i) =>
                                          i === idx
                                            ? { ...item, setName: e.target.value }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="e.g. Standard 5-Size Pack"
                                  />
                                </div>
                                <div className="space-y-1">
                                  <Label>Set Code (Optional)</Label>
                                  <Input
                                    value={ss.setCode ?? ""}
                                    onChange={(e) =>
                                      setSizeSets((prev) =>
                                        prev.map((item, i) =>
                                          i === idx
                                            ? {
                                                ...item,
                                                setCode:
                                                  e.target.value.toUpperCase(),
                                              }
                                            : item
                                        )
                                      )
                                    }
                                    placeholder="LN001-BLK-SET"
                                  />
                                </div>
                              </div>

                              <div className="flex flex-wrap gap-3 pt-1">
                                {sizesToShow.map((sz) => (
                                  <div
                                    key={sz}
                                    className="flex flex-col gap-1 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-2.5 py-2"
                                  >
                                    <span className="text-[11px] font-bold text-[#243447]">
                                      {sz}
                                    </span>
                                    <Input
                                      type="number"
                                      min={0}
                                      max={50}
                                      value={ss.quantities[sz] ?? 0}
                                      onChange={(e) => {
                                        const qty = Math.max(
                                          0,
                                          Number(e.target.value) || 0
                                        );
                                        setSizeSets((prev) =>
                                          prev.map((item, i) =>
                                            i === idx
                                              ? {
                                                  ...item,
                                                  quantities: {
                                                    ...item.quantities,
                                                    [sz]: qty,
                                                  },
                                                }
                                              : item
                                          )
                                        );
                                      }}
                                      className="h-7 w-16 bg-white text-center text-xs"
                                    />
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* =========================================================== */}
              {/* STEP 4: RAW MATERIAL OPENING STOCK                          */}
              {/* =========================================================== */}
              {currentStep === 4 && (
                <Card>
                  <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle>Step 4: Raw Material Opening Stock</CardTitle>
                      <CardDescription>
                        Import existing fabric rolls with colour, available metres,
                        and average cost per metre.
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href="/api/setup/templates?type=raw_materials"
                        download="vastraflow-raw-materials-template.csv"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4ECF2] bg-white px-3 text-xs font-medium text-[#243447] hover:border-[#69B6E6] hover:bg-[#EAF5FC]/40"
                      >
                        <Download className="h-3.5 w-3.5 text-[#2787C9]" />
                        CSV Template
                      </a>
                      <input
                        ref={rawMaterialFileRef}
                        type="file"
                        accept=".csv,.xlsx"
                        className="sr-only"
                        onChange={(e) => {
                          void handleFileUpload(
                            "raw_materials",
                            e.target.files?.[0]
                          );
                          e.target.value = "";
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={uploadingEntity === "raw_materials"}
                        onClick={() => rawMaterialFileRef.current?.click()}
                      >
                        <FileSpreadsheet className="h-4 w-4" />
                        {uploadingEntity === "raw_materials"
                          ? "Parsing..."
                          : "Upload CSV / Excel"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setRawMaterials((prev) => [
                            ...prev,
                            {
                              rowId: `rm-manual-${Date.now()}`,
                              rowNumber: prev.length + 2,
                              fabricName: "",
                              color: "",
                              availableMetres: "0",
                              averageCost: "0",
                              fabricType: "Cotton",
                              fabricCode: "",
                              minStock: "50",
                              gstRate: String(profile.defaultGstRate),
                            },
                          ])
                        }
                      >
                        <Plus className="h-4 w-4" />
                        Add Row
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {rawMaterials.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#CBD5E0] p-8 text-center">
                        <Layers className="mx-auto h-8 w-8 text-[#718096]" />
                        <p className="mt-2 text-sm font-semibold text-[#243447]">
                          No raw fabric opening stock staged yet
                        </p>
                        <p className="mt-1 text-xs text-[#718096]">
                          Download the template or upload Fabric Name, Colour,
                          Available Metres, and Average Cost.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="hidden md:block overflow-x-auto rounded-xl border border-[#E4ECF2]">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead className="w-12">#</TableHead>
                                <TableHead>Fabric Name *</TableHead>
                                <TableHead>Colour *</TableHead>
                                <TableHead>Fabric Type</TableHead>
                                <TableHead>Code</TableHead>
                                <TableHead className="w-28">Metres *</TableHead>
                                <TableHead className="w-28">Avg Cost *</TableHead>
                                <TableHead className="w-24">Min Stock</TableHead>
                                <TableHead className="w-16 text-right">Del</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {rawMaterials.map((row, idx) => {
                                const v = rawMaterialValMap.get(row.rowId);
                                const hasError = v ? !v.isValid : false;
                                const updateField = (
                                  field: keyof SetupRawMaterialRowInput,
                                  value: string
                                ) => {
                                  setRawMaterials((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, [field]: value } : item
                                    )
                                  );
                                };
                                return (
                                  <React.Fragment key={row.rowId}>
                                    <TableRow
                                      className={
                                        hasError ? "bg-[#FFF5F5]/80" : undefined
                                      }
                                    >
                                      <TableCell className="text-xs text-[#718096]">
                                        {row.rowNumber}
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.fabricName}
                                          onChange={(e) =>
                                            updateField("fabricName", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.color}
                                          onChange={(e) =>
                                            updateField("color", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.fabricType ?? "Cotton"}
                                          onChange={(e) =>
                                            updateField("fabricType", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.fabricCode ?? ""}
                                          onChange={(e) =>
                                            updateField(
                                              "fabricCode",
                                              e.target.value.toUpperCase()
                                            )
                                          }
                                          className="h-8 font-mono text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={String(row.availableMetres)}
                                          onChange={(e) =>
                                            updateField(
                                              "availableMetres",
                                              e.target.value
                                            )
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={String(row.averageCost)}
                                          onChange={(e) =>
                                            updateField("averageCost", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={String(row.minStock ?? "50")}
                                          onChange={(e) =>
                                            updateField("minStock", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell className="text-right">
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => {
                                            const next = rawMaterials.filter(
                                              (_, i) => i !== idx
                                            );
                                            setRawMaterials(next);
                                            void runServerValidation({
                                              rawMaterials: next,
                                            });
                                          }}
                                        >
                                          <Trash2 className="h-3.5 w-3.5 text-[#D9534F]" />
                                        </Button>
                                      </TableCell>
                                    </TableRow>
                                    {v && !v.isValid && (
                                      <TableRow className="bg-[#FFF5F5]">
                                        <TableCell colSpan={9} className="py-1.5 text-xs font-medium text-[#B91C1C]">
                                          Row {row.rowNumber}: {v.errors.join(" • ")}
                                        </TableCell>
                                      </TableRow>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </div>

                        <div className="space-y-3 md:hidden">
                          {rawMaterials.map((row, idx) => {
                            const v = rawMaterialValMap.get(row.rowId);
                            const updateField = (
                              field: keyof SetupRawMaterialRowInput,
                              value: string
                            ) => {
                              setRawMaterials((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, [field]: value } : item
                                )
                              );
                            };
                            return (
                              <div
                                key={row.rowId}
                                className={cn(
                                  "space-y-2 rounded-xl border p-3",
                                  v && !v.isValid
                                    ? "border-[#D9534F]/50 bg-[#FFF5F5]"
                                    : "border-[#E4ECF2] bg-white"
                                )}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-semibold">
                                    Row #{row.rowNumber} • {row.fabricName || "Fabric"}
                                  </span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      const next = rawMaterials.filter(
                                        (_, i) => i !== idx
                                      );
                                      setRawMaterials(next);
                                      void runServerValidation({
                                        rawMaterials: next,
                                      });
                                    }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-[#D9534F]" />
                                  </Button>
                                </div>
                                {v && !v.isValid && (
                                  <p className="text-xs font-medium text-[#B91C1C]">
                                    {v.errors.join(" • ")}
                                  </p>
                                )}
                                <div className="grid grid-cols-2 gap-2">
                                  <Input
                                    placeholder="Fabric Name"
                                    value={row.fabricName}
                                    onChange={(e) =>
                                      updateField("fabricName", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Colour"
                                    value={row.color}
                                    onChange={(e) =>
                                      updateField("color", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Available Metres"
                                    value={String(row.availableMetres)}
                                    onChange={(e) =>
                                      updateField("availableMetres", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Average Cost"
                                    value={String(row.averageCost)}
                                    onChange={(e) =>
                                      updateField("averageCost", e.target.value)
                                    }
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* =========================================================== */}
              {/* STEP 5: RETAILER / CUSTOMER IMPORT                          */}
              {/* =========================================================== */}
              {currentStep === 5 && (
                <Card>
                  <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle>Step 5: Retailer Import (Wholesale Customers)</CardTitle>
                      <CardDescription>
                        Import retail clothing shops with owner name, 10-digit Indian
                        mobile number, village, and opening outstanding balance.
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href="/api/setup/templates?type=customers"
                        download="vastraflow-customers-template.csv"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4ECF2] bg-white px-3 text-xs font-medium text-[#243447] hover:border-[#69B6E6] hover:bg-[#EAF5FC]/40"
                      >
                        <Download className="h-3.5 w-3.5 text-[#2787C9]" />
                        CSV Template
                      </a>
                      <input
                        ref={customerFileRef}
                        type="file"
                        accept=".csv,.xlsx"
                        className="sr-only"
                        onChange={(e) => {
                          void handleFileUpload("customers", e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={uploadingEntity === "customers"}
                        onClick={() => customerFileRef.current?.click()}
                      >
                        <FileSpreadsheet className="h-4 w-4" />
                        {uploadingEntity === "customers"
                          ? "Parsing..."
                          : "Upload CSV / Excel"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setCustomers((prev) => [
                            ...prev,
                            {
                              rowId: `cust-manual-${Date.now()}`,
                              rowNumber: prev.length + 2,
                              shopName: "",
                              ownerName: "",
                              mobile: "",
                              village: "",
                              openingOutstanding: "0",
                              city: "",
                              district: "",
                              address: "",
                              gstin: "",
                              notes: "",
                            },
                          ])
                        }
                      >
                        <Plus className="h-4 w-4" />
                        Add Row
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {customers.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#CBD5E0] p-8 text-center">
                        <Users className="mx-auto h-8 w-8 text-[#718096]" />
                        <p className="mt-2 text-sm font-semibold text-[#243447]">
                          No retailers staged yet
                        </p>
                        <p className="mt-1 text-xs text-[#718096]">
                          Download the template or upload Shop Name, Owner, Mobile,
                          Village, and Opening Outstanding.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="hidden md:block overflow-x-auto rounded-xl border border-[#E4ECF2]">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead className="w-12">#</TableHead>
                                <TableHead>Shop Name *</TableHead>
                                <TableHead>Owner *</TableHead>
                                <TableHead>Mobile *</TableHead>
                                <TableHead>Village *</TableHead>
                                <TableHead className="w-32">Opening Due (₹)</TableHead>
                                <TableHead>GSTIN</TableHead>
                                <TableHead className="w-16 text-right">Del</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {customers.map((row, idx) => {
                                const v = customerValMap.get(row.rowId);
                                const hasError = v ? !v.isValid : false;
                                const updateField = (
                                  field: keyof SetupCustomerRowInput,
                                  value: string
                                ) => {
                                  setCustomers((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, [field]: value } : item
                                    )
                                  );
                                };
                                return (
                                  <React.Fragment key={row.rowId}>
                                    <TableRow
                                      className={
                                        hasError ? "bg-[#FFF5F5]/80" : undefined
                                      }
                                    >
                                      <TableCell className="text-xs text-[#718096]">
                                        {row.rowNumber}
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.shopName}
                                          onChange={(e) =>
                                            updateField("shopName", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.ownerName}
                                          onChange={(e) =>
                                            updateField("ownerName", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.mobile}
                                          onChange={(e) =>
                                            updateField("mobile", e.target.value)
                                          }
                                          className="h-8 w-32 font-mono text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.village}
                                          onChange={(e) =>
                                            updateField("village", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={String(row.openingOutstanding)}
                                          onChange={(e) =>
                                            updateField(
                                              "openingOutstanding",
                                              e.target.value
                                            )
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.gstin ?? ""}
                                          onChange={(e) =>
                                            updateField(
                                              "gstin",
                                              e.target.value.toUpperCase()
                                            )
                                          }
                                          className="h-8 font-mono text-xs"
                                        />
                                      </TableCell>
                                      <TableCell className="text-right">
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => {
                                            const next = customers.filter(
                                              (_, i) => i !== idx
                                            );
                                            setCustomers(next);
                                            void runServerValidation({
                                              customers: next,
                                            });
                                          }}
                                        >
                                          <Trash2 className="h-3.5 w-3.5 text-[#D9534F]" />
                                        </Button>
                                      </TableCell>
                                    </TableRow>
                                    {v && !v.isValid && (
                                      <TableRow className="bg-[#FFF5F5]">
                                        <TableCell colSpan={8} className="py-1.5 text-xs font-medium text-[#B91C1C]">
                                          Row {row.rowNumber}: {v.errors.join(" • ")}
                                        </TableCell>
                                      </TableRow>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </div>

                        <div className="space-y-3 md:hidden">
                          {customers.map((row, idx) => {
                            const v = customerValMap.get(row.rowId);
                            const updateField = (
                              field: keyof SetupCustomerRowInput,
                              value: string
                            ) => {
                              setCustomers((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, [field]: value } : item
                                )
                              );
                            };
                            return (
                              <div
                                key={row.rowId}
                                className={cn(
                                  "space-y-2 rounded-xl border p-3",
                                  v && !v.isValid
                                    ? "border-[#D9534F]/50 bg-[#FFF5F5]"
                                    : "border-[#E4ECF2] bg-white"
                                )}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-semibold">
                                    Row #{row.rowNumber} • {row.shopName || "Retailer"}
                                  </span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      const next = customers.filter(
                                        (_, i) => i !== idx
                                      );
                                      setCustomers(next);
                                      void runServerValidation({ customers: next });
                                    }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-[#D9534F]" />
                                  </Button>
                                </div>
                                {v && !v.isValid && (
                                  <p className="text-xs font-medium text-[#B91C1C]">
                                    {v.errors.join(" • ")}
                                  </p>
                                )}
                                <div className="grid grid-cols-2 gap-2">
                                  <Input
                                    placeholder="Shop Name"
                                    value={row.shopName}
                                    onChange={(e) =>
                                      updateField("shopName", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Owner"
                                    value={row.ownerName}
                                    onChange={(e) =>
                                      updateField("ownerName", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Mobile (10 digits)"
                                    value={row.mobile}
                                    onChange={(e) =>
                                      updateField("mobile", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Village"
                                    value={row.village}
                                    onChange={(e) =>
                                      updateField("village", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Opening Due ₹"
                                    value={String(row.openingOutstanding)}
                                    onChange={(e) =>
                                      updateField(
                                        "openingOutstanding",
                                        e.target.value
                                      )
                                    }
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* =========================================================== */}
              {/* STEP 6: SUPPLIER & JOB WORKER IMPORT                        */}
              {/* =========================================================== */}
              {currentStep === 6 && (
                <Card>
                  <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle>Step 6: Supplier &amp; Job Worker Import</CardTitle>
                      <CardDescription>
                        Import fabric mills, job-work stitching units, mobile numbers,
                        and opening payable balances.
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <a
                        href="/api/setup/templates?type=suppliers"
                        download="vastraflow-suppliers-template.csv"
                        className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#E4ECF2] bg-white px-3 text-xs font-medium text-[#243447] hover:border-[#69B6E6] hover:bg-[#EAF5FC]/40"
                      >
                        <Download className="h-3.5 w-3.5 text-[#2787C9]" />
                        CSV Template
                      </a>
                      <input
                        ref={supplierFileRef}
                        type="file"
                        accept=".csv,.xlsx"
                        className="sr-only"
                        onChange={(e) => {
                          void handleFileUpload("suppliers", e.target.files?.[0]);
                          e.target.value = "";
                        }}
                      />
                      <Button
                        type="button"
                        size="sm"
                        disabled={uploadingEntity === "suppliers"}
                        onClick={() => supplierFileRef.current?.click()}
                      >
                        <FileSpreadsheet className="h-4 w-4" />
                        {uploadingEntity === "suppliers"
                          ? "Parsing..."
                          : "Upload CSV / Excel"}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setSuppliers((prev) => [
                            ...prev,
                            {
                              rowId: `sup-manual-${Date.now()}`,
                              rowNumber: prev.length + 2,
                              supplierName: "",
                              partyType: "FABRIC_SUPPLIER",
                              contactPerson: "",
                              mobile: "",
                              city: "",
                              address: "",
                              gstin: "",
                              stitchingRate: "0",
                              openingPayable: "0",
                              notes: "",
                            },
                          ])
                        }
                      >
                        <Plus className="h-4 w-4" />
                        Add Row
                      </Button>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {suppliers.length === 0 ? (
                      <div className="rounded-xl border border-dashed border-[#CBD5E0] p-8 text-center">
                        <Factory className="mx-auto h-8 w-8 text-[#718096]" />
                        <p className="mt-2 text-sm font-semibold text-[#243447]">
                          No suppliers staged yet
                        </p>
                        <p className="mt-1 text-xs text-[#718096]">
                          Download the template or upload Supplier Name, Party Type,
                          Contact Person, Mobile, City, and Opening Payable.
                        </p>
                      </div>
                    ) : (
                      <>
                        <div className="hidden md:block overflow-x-auto rounded-xl border border-[#E4ECF2]">
                          <Table>
                            <TableHeader>
                              <TableRow>
                                <TableHead className="w-12">#</TableHead>
                                <TableHead>Supplier Name *</TableHead>
                                <TableHead>Party Type</TableHead>
                                <TableHead>Contact Person *</TableHead>
                                <TableHead>Mobile *</TableHead>
                                <TableHead>City *</TableHead>
                                <TableHead className="w-28">Opening Payable</TableHead>
                                <TableHead className="w-16 text-right">Del</TableHead>
                              </TableRow>
                            </TableHeader>
                            <TableBody>
                              {suppliers.map((row, idx) => {
                                const v = supplierValMap.get(row.rowId);
                                const hasError = v ? !v.isValid : false;
                                const updateField = (
                                  field: keyof SetupSupplierRowInput,
                                  value: string
                                ) => {
                                  setSuppliers((prev) =>
                                    prev.map((item, i) =>
                                      i === idx ? { ...item, [field]: value } : item
                                    )
                                  );
                                };
                                return (
                                  <React.Fragment key={row.rowId}>
                                    <TableRow
                                      className={
                                        hasError ? "bg-[#FFF5F5]/80" : undefined
                                      }
                                    >
                                      <TableCell className="text-xs text-[#718096]">
                                        {row.rowNumber}
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.supplierName}
                                          onChange={(e) =>
                                            updateField(
                                              "supplierName",
                                              e.target.value
                                            )
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <NativeSelect
                                          value={row.partyType ?? "FABRIC_SUPPLIER"}
                                          onChange={(e) =>
                                            updateField("partyType", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        >
                                          <option value="FABRIC_SUPPLIER">
                                            FABRIC_SUPPLIER
                                          </option>
                                          <option value="JOB_WORKER">
                                            JOB_WORKER
                                          </option>
                                          <option value="BOTH">BOTH</option>
                                        </NativeSelect>
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.contactPerson}
                                          onChange={(e) =>
                                            updateField(
                                              "contactPerson",
                                              e.target.value
                                            )
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.mobile}
                                          onChange={(e) =>
                                            updateField("mobile", e.target.value)
                                          }
                                          className="h-8 w-32 font-mono text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={row.city}
                                          onChange={(e) =>
                                            updateField("city", e.target.value)
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell>
                                        <Input
                                          value={String(row.openingPayable)}
                                          onChange={(e) =>
                                            updateField(
                                              "openingPayable",
                                              e.target.value
                                            )
                                          }
                                          className="h-8 text-xs"
                                        />
                                      </TableCell>
                                      <TableCell className="text-right">
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="ghost"
                                          onClick={() => {
                                            const next = suppliers.filter(
                                              (_, i) => i !== idx
                                            );
                                            setSuppliers(next);
                                            void runServerValidation({
                                              suppliers: next,
                                            });
                                          }}
                                        >
                                          <Trash2 className="h-3.5 w-3.5 text-[#D9534F]" />
                                        </Button>
                                      </TableCell>
                                    </TableRow>
                                    {v && !v.isValid && (
                                      <TableRow className="bg-[#FFF5F5]">
                                        <TableCell colSpan={8} className="py-1.5 text-xs font-medium text-[#B91C1C]">
                                          Row {row.rowNumber}: {v.errors.join(" • ")}
                                        </TableCell>
                                      </TableRow>
                                    )}
                                  </React.Fragment>
                                );
                              })}
                            </TableBody>
                          </Table>
                        </div>

                        <div className="space-y-3 md:hidden">
                          {suppliers.map((row, idx) => {
                            const v = supplierValMap.get(row.rowId);
                            const updateField = (
                              field: keyof SetupSupplierRowInput,
                              value: string
                            ) => {
                              setSuppliers((prev) =>
                                prev.map((item, i) =>
                                  i === idx ? { ...item, [field]: value } : item
                                )
                              );
                            };
                            return (
                              <div
                                key={row.rowId}
                                className={cn(
                                  "space-y-2 rounded-xl border p-3",
                                  v && !v.isValid
                                    ? "border-[#D9534F]/50 bg-[#FFF5F5]"
                                    : "border-[#E4ECF2] bg-white"
                                )}
                              >
                                <div className="flex items-center justify-between">
                                  <span className="text-xs font-semibold">
                                    Row #{row.rowNumber} • {row.supplierName || "Supplier"}
                                  </span>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    onClick={() => {
                                      const next = suppliers.filter(
                                        (_, i) => i !== idx
                                      );
                                      setSuppliers(next);
                                      void runServerValidation({ suppliers: next });
                                    }}
                                  >
                                    <Trash2 className="h-3.5 w-3.5 text-[#D9534F]" />
                                  </Button>
                                </div>
                                {v && !v.isValid && (
                                  <p className="text-xs font-medium text-[#B91C1C]">
                                    {v.errors.join(" • ")}
                                  </p>
                                )}
                                <div className="grid grid-cols-2 gap-2">
                                  <Input
                                    placeholder="Supplier Name"
                                    value={row.supplierName}
                                    onChange={(e) =>
                                      updateField("supplierName", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Contact Person"
                                    value={row.contactPerson}
                                    onChange={(e) =>
                                      updateField("contactPerson", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Mobile (10 digits)"
                                    value={row.mobile}
                                    onChange={(e) =>
                                      updateField("mobile", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="City"
                                    value={row.city}
                                    onChange={(e) =>
                                      updateField("city", e.target.value)
                                    }
                                  />
                                  <Input
                                    placeholder="Opening Payable ₹"
                                    value={String(row.openingPayable)}
                                    onChange={(e) =>
                                      updateField("openingPayable", e.target.value)
                                    }
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>
              )}

              {/* =========================================================== */}
              {/* STEP 7: REVIEW & CONFIRM (PRE-COMMIT VALIDATION GATE)       */}
              {/* =========================================================== */}
              {currentStep === 7 && (
                <Card>
                  <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <CardTitle>
                        Step 7: Pre-Commit Review, Validation &amp; Confirm
                      </CardTitle>
                      <CardDescription>
                        Review import preview counters, duplicate SKU checks, mobile
                        validation, and missing mandatory fields before atomic commit.
                      </CardDescription>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={validating}
                      onClick={() => void runServerValidation()}
                    >
                      <RefreshCw
                        className={`h-4 w-4 ${validating ? "animate-spin" : ""}`}
                      />
                      Re-run Validation
                    </Button>
                  </CardHeader>
                  <CardContent className="space-y-5">
                    {/* Preview Summary Counters */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                      {[
                        ["Product Rows", products.length, 2],
                        ["Size Sets", sizeSets.length, 3],
                        ["Raw Fabrics", rawMaterials.length, 4],
                        ["Retailers", customers.length, 5],
                        ["Suppliers", suppliers.length, 6],
                        [
                          "Invalid Rows",
                          validation?.summary.invalidRows ?? 0,
                          null,
                        ],
                      ].map(([label, count, stepJump]) => (
                        <div
                          key={String(label)}
                          className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3"
                        >
                          <p className="text-[11px] font-medium text-[#718096]">
                            {label}
                          </p>
                          <div className="mt-1 flex items-center justify-between">
                            <p
                              className={cn(
                                "text-lg font-bold tabular-nums",
                                label === "Invalid Rows" && Number(count) > 0
                                  ? "text-[#D9534F]"
                                  : "text-[#243447]"
                              )}
                            >
                              {Number(count)}
                            </p>
                            {stepJump !== null && (
                              <button
                                type="button"
                                onClick={() => void goToStep(Number(stepJump))}
                                className="text-[11px] font-semibold text-[#2787C9] hover:underline"
                              >
                                Edit
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Diagnostic Flags Breakdown */}
                    {validation && (
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="rounded-xl border border-[#E4ECF2] p-3 text-xs">
                          <span className="text-[#718096]">Duplicate SKUs</span>
                          <p
                            className={cn(
                              "mt-1 text-base font-bold",
                              validation.summary.duplicateSkuCount > 0
                                ? "text-[#D9534F]"
                                : "text-[#229B70]"
                            )}
                          >
                            {validation.summary.duplicateSkuCount}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[#E4ECF2] p-3 text-xs">
                          <span className="text-[#718096]">Invalid Mobiles</span>
                          <p
                            className={cn(
                              "mt-1 text-base font-bold",
                              validation.summary.invalidMobileCount > 0
                                ? "text-[#D9534F]"
                                : "text-[#229B70]"
                            )}
                          >
                            {validation.summary.invalidMobileCount}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[#E4ECF2] p-3 text-xs">
                          <span className="text-[#718096]">Missing Fields</span>
                          <p
                            className={cn(
                              "mt-1 text-base font-bold",
                              validation.summary.missingFieldCount > 0
                                ? "text-[#D9534F]"
                                : "text-[#229B70]"
                            )}
                          >
                            {validation.summary.missingFieldCount}
                          </p>
                        </div>
                        <div className="rounded-xl border border-[#E4ECF2] p-3 text-xs">
                          <span className="text-[#718096]">Unconfigured Sizes</span>
                          <p
                            className={cn(
                              "mt-1 text-base font-bold",
                              validation.summary.unconfiguredSizeCount > 0
                                ? "text-[#D9534F]"
                                : "text-[#229B70]"
                            )}
                          >
                            {validation.summary.unconfiguredSizeCount}
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Blocking Errors or Green Go Banner */}
                    {(!profileCheck.valid && shouldRequireProfile) ||
                    (validation && !validation.canCommit) ? (
                      <div className="rounded-xl border border-[#D9534F]/50 bg-[#FFF5F5] p-4 space-y-2">
                        <div className="flex items-center gap-2 text-sm font-semibold text-[#B91C1C]">
                          <AlertTriangle className="h-4.5 w-4.5" />
                          Unvalidated or invalid rows cannot be committed
                        </div>
                        <ul className="list-disc pl-5 text-xs text-[#991B1B] space-y-1">
                          {shouldRequireProfile &&
                            !profileCheck.valid &&
                            profileCheck.errors.map((e, i) => (
                              <li key={`prof-${i}`}>
                                Business Profile (Step 1): {e}{" "}
                                <button
                                  type="button"
                                  onClick={() => void goToStep(1)}
                                  className="underline font-semibold"
                                >
                                  Fix in Step 1
                                </button>
                              </li>
                            ))}
                          {validation?.blockingErrors.map((e, i) => (
                            <li key={`blk-${i}`}>{e}</li>
                          ))}
                        </ul>
                      </div>
                    ) : (
                      <div className="rounded-xl border border-[#229B70]/40 bg-[#EAF8F2] p-4 flex items-center gap-3">
                        <CheckCircle2 className="h-5 w-5 shrink-0 text-[#229B70]" />
                        <div className="text-xs text-[#243447]">
                          <p className="text-sm font-semibold">
                            All Validation Checks Passed
                          </p>
                          <p className="text-[#4A5568]">
                            Ready to atomically save Business Profile &amp;{" "}
                            {totalStagedRows} staged record(s) with opening stock
                            movements and ledger entries.
                          </p>
                        </div>
                      </div>
                    )}

                    {/* Commit Mode & Notes */}
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                      {statusData.onboardingCompleted && (
                        <div className="space-y-1.5">
                          <Label htmlFor="commit-mode">Commit Scope</Label>
                          <NativeSelect
                            id="commit-mode"
                            value={commitMode}
                            onChange={(e) =>
                              setCommitMode(
                                e.target.value as
                                  | "ONBOARDING_WIZARD"
                                  | "STANDALONE_IMPORT"
                              )
                            }
                          >
                            <option value="STANDALONE_IMPORT">
                              Bulk Data Import Batch Only
                            </option>
                            <option value="ONBOARDING_WIZARD">
                              Update Business Profile &amp; Import Batch
                            </option>
                          </NativeSelect>
                        </div>
                      )}
                      <div className="space-y-1.5">
                        <Label htmlFor="commit-notes">Batch Notes (Optional)</Label>
                        <Input
                          id="commit-notes"
                          value={commitNotes}
                          onChange={(e) => setCommitNotes(e.target.value)}
                          placeholder="e.g. FY 2026-27 opening inventory & party balances"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#E4ECF2] pt-4">
                      <Button
                        type="button"
                        size="lg"
                        disabled={!isReviewReady || committing || validating}
                        onClick={handleCommitAll}
                      >
                        <PackagePlus className="h-4 w-4" />
                        {committing
                          ? "Committing Batch Atomically..."
                          : statusData.onboardingCompleted
                            ? "Confirm & Commit Import Batch"
                            : "Complete Business Setup & Commit"}
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              )}

              {/* Bottom Step Footer Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4ECF2] bg-white px-4 py-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={currentStep <= 1}
                  onClick={() => void goToStep(Math.max(1, currentStep - 1))}
                >
                  <ArrowLeft className="h-4 w-4" />
                  Previous Step
                </Button>
                <span className="text-xs font-medium text-[#718096]">
                  Step {currentStep} of 7 •{" "}
                  {WIZARD_STEPS[currentStep - 1]?.title}
                </span>
                {currentStep < 7 ? (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void goToStep(Math.min(7, currentStep + 1))}
                  >
                    Next: {WIZARD_STEPS[currentStep]?.title}
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                ) : (
                  <Button
                    type="button"
                    size="sm"
                    disabled={!isReviewReady || committing || validating}
                    onClick={handleCommitAll}
                  >
                    <CheckCircle2 className="h-4 w-4" />
                    {committing ? "Committing..." : "Confirm & Commit"}
                  </Button>
                )}
              </div>
            </>
          )}
        </TabsContent>

        {/* ================================================================= */}
        {/* TAB 2: IMPORT AUDIT HISTORY                                       */}
        {/* ================================================================= */}
        <TabsContent value="history">
          <Card>
            <CardHeader>
              <CardTitle>Bulk Import &amp; Onboarding History</CardTitle>
              <CardDescription>
                Every committed onboarding setup and CSV/Excel import batch with
                atomic summary totals.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {statusData.recentBatches.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#CBD5E0] p-8 text-center text-xs text-[#718096]">
                  No data import batches committed yet.
                </div>
              ) : (
                <div className="space-y-3">
                  {statusData.recentBatches.map((batch) => (
                    <div
                      key={batch._id}
                      className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-4"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-[#243447]">
                            {batch.batchNumber}
                          </span>
                          <Badge variant="success">{batch.status}</Badge>
                          <Badge variant="outline">{batch.importScope}</Badge>
                        </div>
                        <span className="text-xs text-[#718096]">
                          {batch.importedByName} •{" "}
                          {formatDateTime(batch.completedAt)}
                        </span>
                      </div>
                      <div className="mt-3 grid grid-cols-2 gap-2 text-xs sm:grid-cols-4 lg:grid-cols-6">
                        <div>
                          <span className="text-[#718096]">Variants:</span>{" "}
                          <strong className="text-[#243447]">
                            {batch.summary.variantsCreated}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#718096]">Size Sets:</span>{" "}
                          <strong className="text-[#243447]">
                            {batch.summary.sizeSetsCreated}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#718096]">Fabrics:</span>{" "}
                          <strong className="text-[#243447]">
                            {batch.summary.rawMaterialsCreated}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#718096]">Retailers:</span>{" "}
                          <strong className="text-[#243447]">
                            {batch.summary.customersCreated}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#718096]">Suppliers:</span>{" "}
                          <strong className="text-[#243447]">
                            {batch.summary.suppliersCreated}
                          </strong>
                        </div>
                        <div>
                          <span className="text-[#718096]">Opening Stock:</span>{" "}
                          <strong className="text-[#243447]">
                            {batch.summary.totalOpeningPieces} pcs /{" "}
                            {batch.summary.totalOpeningMetres} m
                          </strong>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
