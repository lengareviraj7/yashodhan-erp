"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { signOut } from "next-auth/react";
import {
  ArrowDown,
  ArrowUp,
  Building2,
  Check,
  Database,
  Download,
  FileSpreadsheet,
  KeyRound,
  LogOut,
  Plus,
  ReceiptIndianRupee,
  RefreshCw,
  Ruler,
  Settings2,
  ShieldCheck,
  SlidersHorizontal,
  UploadCloud,
  Users,
  X,
} from "lucide-react";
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
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { NativeSelect } from "@/components/ui/native-select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { getRoleLabel, hasPermission } from "@/lib/auth/permissions";
import { formatDate, formatDateTime } from "@/lib/format";
import {
  DEFAULT_COLOR_CATALOG,
  DEFAULT_FABRIC_TYPES,
  DEFAULT_FIT_TYPES,
  DEFAULT_PRODUCT_CATEGORIES,
  DEFAULT_SLEEVE_TYPES,
  normalizeSizeConfiguration,
  normalizeTaxCategories,
  type NamedCodeOption,
  type ShopCurrencyCode,
  type ShopDateFormat,
  type ShopDefaultPaymentMethod,
  type SizeCatalogItem,
  type TaxCategoryConfig,
} from "@/lib/domain/settings-defaults";
import {
  DEFAULT_WHATSAPP_INVOICE_TEMPLATE,
  DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
  WHATSAPP_TEMPLATE_PLACEHOLDERS,
} from "@/lib/whatsapp/messages";
import { DEFAULT_PUBLIC_LINK_EXPIRY_DAYS } from "@/lib/whatsapp/tokens";
import { strongPasswordSchema } from "@/lib/validation/auth";
import type { UserRole } from "@/types/next-auth";

export interface SettingsDTO {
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
  gstin: string;
  gstEnabled: boolean;
  defaultGstRate: number;
  taxCategories: TaxCategoryConfig[];
  taxMode: "EXCLUSIVE" | "INCLUSIVE";
  roundOffEnabled: boolean;
  defaultPrintFormat: "CLASSIC" | "A5" | "A4" | "THERMAL_80";
  invoiceShowSizeBreakdown: boolean;
  invoiceShowBankDetails: boolean;
  upiId: string;
  upiName: string;
  bankName: string;
  bankAccountNo: string;
  bankIfsc: string;
  invoicePrefix: string;
  jobChallanPrefix: string;
  purchasePrefix: string;
  productionReceiptPrefix?: string;
  returnPrefix: string;
  receiptPrefix: string;
  paymentPrefix: string;
  expensePrefix: string;
  defaultSizes: string[];
  sizeCatalog: SizeCatalogItem[];
  productCategories?: string[];
  fabricTypes?: string[];
  colorCatalog?: string[];
  sleeveTypes?: NamedCodeOption[];
  fitTypes?: NamedCodeOption[];
  lowStockThreshold: number;
  rawMaterialLowStockThreshold: number;
  defaultCreditDays?: number;
  currency: ShopCurrencyCode;
  dateFormat: ShopDateFormat;
  timeZone: string;
  defaultPaymentMethod: ShopDefaultPaymentMethod;
  termsAndConditions: string;
  returnPolicy: string;
  whatsappSettings?: {
    invoiceTemplate: string;
    reminderTemplate: string;
    publicLinkExpiryDays: number;
  };
}

export interface UserDTO {
  _id: string;
  username: string;
  name: string;
  email?: string;
  phone?: string;
  role: UserRole;
  isActive: boolean;
  lastLoginAt?: string | null;
}

export interface SettingsDataSummaryDTO {
  counts: {
    products: number;
    variants: number;
    sizeSets: number;
    rawMaterials: number;
    suppliers: number;
    customers: number;
    fabricPurchases: number;
    jobWorkOrders: number;
    productionReceipts: number;
    salesInvoices: number;
    salesReturns: number;
    paymentReceipts: number;
    supplierPayments: number;
    expenses: number;
    stockMovements: number;
    auditLogs: number;
  };
  recentBackups: Array<{
    _id: string;
    actorName: string;
    actorUsername: string;
    summary: string;
    createdAt: string;
  }>;
}

interface SettingsClientProps {
  currentUserRole: UserRole;
  currentUserId: string;
  initialSettings: SettingsDTO | null;
  initialUsers: UserDTO[];
  initialDataSummary: SettingsDataSummaryDTO | null;
}

const ROLE_SUMMARIES: Array<{
  role: UserRole;
  scope: string;
  permissionsSummary: string;
}> = [
  {
    role: "ADMIN",
    scope: "Full Ownership & System Admin",
    permissionsSummary:
      "Full access to all modules, gross/net profit, cost prices, financial corrections, shop settings, staff users, and JSON database backups.",
  },
  {
    role: "MANAGER",
    scope: "Production & Wholesale Operations",
    permissionsSummary:
      "Products, size sets, raw materials, purchases, job work, inventory adjustments, customers, billing, expenses view, audit logs, and settings view.",
  },
  {
    role: "ACCOUNTANT",
    scope: "Accounts, GST, P&L & Ledgers",
    permissionsSummary:
      "Cost prices, P&L profit reports, expenses management, supplier/customer ledgers, purchases, billing view, and payment collections.",
  },
  {
    role: "BILLING",
    scope: "Wholesale Counter & Receipts",
    permissionsSummary:
      "Wholesale POS billing, customer balance lookup, payment receipt collection, and stock availability (profit, expenses & supplier costs hidden).",
  },
  {
    role: "STAFF",
    scope: "Floor Dispatch & Counter Support",
    permissionsSummary:
      "Product catalog, finished goods stock view, customer lookup, wholesale billing & receipts (profit, expenses & supplier costs hidden).",
  },
];

export function SettingsClient({
  currentUserRole,
  currentUserId,
  initialSettings,
  initialUsers,
  initialDataSummary,
}: SettingsClientProps) {
  const { toast } = useToast();
  const canViewSettings =
    hasPermission(currentUserRole, "settings:view") &&
    initialSettings !== null;
  const canEditCompany = hasPermission(currentUserRole, "settings:edit");
  const isAdmin = hasPermission(currentUserRole, "users:manage");
  const canExportReports = hasPermission(currentUserRole, "reports:view");
  const canExportExpenses = hasPermission(currentUserRole, "expenses:view");

  const [settings, setSettings] = useState<SettingsDTO | null>(initialSettings);
  const [savingSettings, setSavingSettings] = useState(false);

  // Tax category composer state
  const [newTaxCategory, setNewTaxCategory] = useState({
    code: "",
    name: "",
    hsnCode: "6205",
    gstRate: "5",
    description: "",
  });

  // Size & Catalog master options state
  const [newSizeCode, setNewSizeCode] = useState("");
  const [newSizeLabel, setNewSizeLabel] = useState("");
  const [savingSizes, setSavingSizes] = useState(false);
  const [catalogInputs, setCatalogInputs] = useState({
    category: "",
    fabric: "",
    color: "",
    sleeve: "",
    fit: "",
  });
  const [savingCatalogOptions, setSavingCatalogOptions] = useState(false);

  // Users state
  const [users, setUsers] = useState<UserDTO[]>(initialUsers);
  const [newUserOpen, setNewUserOpen] = useState(false);
  const [newUser, setNewUser] = useState({
    username: "",
    name: "",
    phone: "",
    email: "",
    role: "STAFF" as UserRole,
    password: "",
  });
  const [creatingUser, setCreatingUser] = useState(false);

  // Admin password reset dialog state
  const [resetTargetUser, setResetTargetUser] = useState<UserDTO | null>(null);
  const [resetPasswordInput, setResetPasswordInput] = useState("");
  const [resettingUserPwd, setResettingUserPwd] = useState(false);

  // Personal password change state
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [changingPwd, setChangingPwd] = useState(false);

  // Data management & backups state
  const [dataSummary, setDataSummary] = useState<SettingsDataSummaryDTO | null>(
    initialDataSummary
  );
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [refreshingSummary, setRefreshingSummary] = useState(false);

  const activeSizePreview = useMemo(() => {
    if (!settings) return [];
    const sorted = [...settings.sizeCatalog]
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .filter((s) => s.isActive);
    return sorted.length > 0 ? sorted.map((s) => s.code) : settings.defaultSizes;
  }, [settings]);

  const activeTaxSlabs = useMemo(() => {
    if (!settings) return [];
    return settings.taxCategories.filter((t) => t.isActive);
  }, [settings]);

  async function handleLogoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !settings) return;
    if (!/^image\/(png|jpeg|jpg|webp|svg\+xml)$/i.test(file.type)) {
      toast({
        title: "Unsupported image",
        description: "Upload a PNG, JPG, WEBP, or SVG business logo.",
        variant: "error",
      });
      return;
    }
    if (file.size > 220 * 1024) {
      toast({
        title: "Image too large",
        description: "Please choose a compact logo file under 200 KB.",
        variant: "error",
      });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        setSettings((prev) =>
          prev ? { ...prev, logoUrl: reader.result as string } : prev
        );
      }
    };
    reader.readAsDataURL(file);
  }

  async function persistAllSettings(nextSettings: SettingsDTO, successTitle: string) {
    if (!canEditCompany) return;
    setSavingSettings(true);
    try {
      const normalizedSizes = normalizeSizeConfiguration({
        incomingCatalog: nextSettings.sizeCatalog,
        existingCatalog: nextSettings.sizeCatalog,
      });
      const normalizedTaxes = normalizeTaxCategories(
        nextSettings.taxCategories,
        nextSettings.defaultGstRate
      );

      const payload: SettingsDTO = {
        ...nextSettings,
        defaultSizes: normalizedSizes.defaultSizes,
        sizeCatalog: normalizedSizes.sizeCatalog,
        taxCategories: normalizedTaxes.taxCategories,
        lowStockThreshold: Number(nextSettings.lowStockThreshold || 0),
        rawMaterialLowStockThreshold: Number(
          nextSettings.rawMaterialLowStockThreshold || 0
        ),
        defaultCreditDays: Number(nextSettings.defaultCreditDays ?? 15),
        defaultGstRate: Number(nextSettings.defaultGstRate),
        whatsappSettings: {
          invoiceTemplate:
            nextSettings.whatsappSettings?.invoiceTemplate?.trim() ||
            DEFAULT_WHATSAPP_INVOICE_TEMPLATE,
          reminderTemplate:
            nextSettings.whatsappSettings?.reminderTemplate?.trim() ||
            DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
          publicLinkExpiryDays: Math.min(
            365,
            Math.max(
              1,
              Math.round(
                Number(
                  nextSettings.whatsappSettings?.publicLinkExpiryDays ??
                    DEFAULT_PUBLIC_LINK_EXPIRY_DAYS
                )
              )
            )
          ),
        },
      };

      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Failed to save settings",
          description: data.error || "Please review the fields.",
          variant: "error",
        });
        return;
      }

      setSettings(data.settings);
      toast({
        title: successTitle,
        description: "Settings updated across billing, catalog, and reports.",
        variant: "success",
      });
    } finally {
      setSavingSettings(false);
    }
  }

  async function handleSaveSettingsForm(e: React.FormEvent, title: string) {
    e.preventDefault();
    if (!settings) return;
    await persistAllSettings(settings, title);
  }

  function handleAddTaxCategory() {
    if (!settings || !canEditCompany) return;
    const rawName = newTaxCategory.name.trim();
    const rawCode = (
      newTaxCategory.code.trim() ||
      rawName.replace(/[^a-zA-Z0-9]+/g, "_").replace(/^_+|_+$/g, "")
    ).toUpperCase();
    const gstNum = Number(newTaxCategory.gstRate);

    if (!rawCode || !rawName) {
      toast({
        title: "Tax category details required",
        description: "Enter both a tax category code and display name.",
        variant: "error",
      });
      return;
    }
    if (!Number.isFinite(gstNum) || gstNum < 0 || gstNum > 40) {
      toast({
        title: "Invalid GST rate",
        description: "Enter a GST percentage between 0 and 40.",
        variant: "error",
      });
      return;
    }
    if (settings.taxCategories.some((t) => t.code === rawCode)) {
      toast({
        title: "Duplicate category code",
        description: `Tax category code "${rawCode}" already exists.`,
        variant: "error",
      });
      return;
    }

    const updatedCategories: TaxCategoryConfig[] = [
      ...settings.taxCategories,
      {
        code: rawCode,
        name: rawName,
        hsnCode: newTaxCategory.hsnCode.trim() || "6205",
        gstRate: gstNum,
        description: newTaxCategory.description.trim(),
        isDefault: false,
        isActive: true,
      },
    ];

    setSettings({ ...settings, taxCategories: updatedCategories });
    setNewTaxCategory({
      code: "",
      name: "",
      hsnCode: "6205",
      gstRate: "5",
      description: "",
    });
    toast({
      title: "Tax category added",
      description: 'Click "Save Tax Settings" to apply across the ERP.',
      variant: "info",
    });
  }

  function handleToggleTaxActive(code: string) {
    if (!settings || !canEditCompany) return;
    const activeCount = settings.taxCategories.filter((t) => t.isActive).length;
    const target = settings.taxCategories.find((t) => t.code === code);
    if (!target) return;

    if (target.isActive && activeCount <= 1) {
      toast({
        title: "Cannot deactivate last tax category",
        description: "At least one tax category must remain active.",
        variant: "error",
      });
      return;
    }

    const updated = settings.taxCategories.map((t) =>
      t.code === code
        ? {
            ...t,
            isActive: !t.isActive,
            isDefault: !t.isActive ? t.isDefault : false,
          }
        : t
    );

    const { taxCategories } = normalizeTaxCategories(
      updated,
      settings.defaultGstRate
    );
    const defaultCat = taxCategories.find((t) => t.isDefault);
    setSettings({
      ...settings,
      taxCategories,
      defaultGstRate: defaultCat ? defaultCat.gstRate : settings.defaultGstRate,
    });
  }

  function handleSetDefaultTaxCategory(code: string) {
    if (!settings || !canEditCompany) return;
    const target = settings.taxCategories.find((t) => t.code === code);
    if (!target) return;

    const updated = settings.taxCategories.map((t) => ({
      ...t,
      isActive: t.code === code ? true : t.isActive,
      isDefault: t.code === code,
    }));
    setSettings({
      ...settings,
      taxCategories: updated,
      defaultGstRate: target.gstRate,
    });
  }

  function handleAddSize() {
    if (!settings || !canEditCompany) return;
    const code = newSizeCode.trim().toUpperCase().replace(/\s+/g, "");
    const label = newSizeLabel.trim() || code;
    if (!code) {
      toast({
        title: "Enter size code",
        description: "For example: 4XL, 5XL, XS, or FREE.",
        variant: "error",
      });
      return;
    }
    if (settings.sizeCatalog.some((s) => s.code === code)) {
      toast({
        title: "Size already exists",
        description: `Size ${code} is already in your catalog. Activate or reorder it below.`,
        variant: "error",
      });
      return;
    }

    const nextCatalog: SizeCatalogItem[] = [
      ...settings.sizeCatalog,
      {
        code,
        label,
        isActive: true,
        sortOrder: settings.sizeCatalog.length,
      },
    ];
    const normalized = normalizeSizeConfiguration({ incomingCatalog: nextCatalog });
    setSettings({
      ...settings,
      sizeCatalog: normalized.sizeCatalog,
      defaultSizes: normalized.defaultSizes,
    });
    setNewSizeCode("");
    setNewSizeLabel("");
  }

  function handleMoveSize(index: number, direction: -1 | 1) {
    if (!settings || !canEditCompany) return;
    const sorted = [...settings.sizeCatalog].sort(
      (a, b) => a.sortOrder - b.sortOrder
    );
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= sorted.length) return;
    const [item] = sorted.splice(index, 1);
    sorted.splice(targetIndex, 0, item);

    const normalized = normalizeSizeConfiguration({
      incomingCatalog: sorted.map((s, idx) => ({ ...s, sortOrder: idx })),
    });
    setSettings({
      ...settings,
      sizeCatalog: normalized.sizeCatalog,
      defaultSizes: normalized.defaultSizes,
    });
  }

  function handleToggleSizeActive(code: string) {
    if (!settings || !canEditCompany) return;
    const activeCount = settings.sizeCatalog.filter((s) => s.isActive).length;
    const target = settings.sizeCatalog.find((s) => s.code === code);
    if (!target) return;
    if (target.isActive && activeCount <= 1) {
      toast({
        title: "At least one size required",
        description: "Keep at least one active shirt size in the catalog.",
        variant: "error",
      });
      return;
    }

    const updated = settings.sizeCatalog.map((s) =>
      s.code === code ? { ...s, isActive: !s.isActive } : s
    );
    const normalized = normalizeSizeConfiguration({ incomingCatalog: updated });
    setSettings({
      ...settings,
      sizeCatalog: normalized.sizeCatalog,
      defaultSizes: normalized.defaultSizes,
    });
  }

  async function handleSaveSizes() {
    if (!settings || !canEditCompany) return;
    setSavingSizes(true);
    try {
      const res = await fetch("/api/settings/sizes", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sizeCatalog: settings.sizeCatalog,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not update sizes",
          description: data.error || "Please review the size list.",
          variant: "error",
        });
        return;
      }
      setSettings((prev) =>
        prev
          ? {
              ...prev,
              defaultSizes: data.defaultSizes,
              sizeCatalog: data.sizeCatalog,
            }
          : prev
      );
      toast({
        title: "Size catalog saved",
        description: `Active sizes (${data.defaultSizes.join(", ")}) synced across Product Catalog & Size Sets.`,
        variant: "success",
      });
    } finally {
      setSavingSizes(false);
    }
  }

  function addCatalogStringOption(
    field: "productCategories" | "fabricTypes" | "colorCatalog",
    raw: string
  ) {
    if (!settings || !canEditCompany) return;
    const clean = raw.trim();
    if (!clean) return;
    const current = settings[field] ?? [];
    if (current.some((v) => v.toLowerCase() === clean.toLowerCase())) return;
    setSettings({
      ...settings,
      [field]: [...current, clean],
    });
  }

  function removeCatalogStringOption(
    field: "productCategories" | "fabricTypes" | "colorCatalog",
    val: string
  ) {
    if (!settings || !canEditCompany) return;
    const current = settings[field] ?? [];
    if (current.length <= 1) {
      toast({
        title: "Keep at least one option",
        variant: "error",
      });
      return;
    }
    setSettings({
      ...settings,
      [field]: current.filter((x) => x !== val),
    });
  }

  function addCatalogNamedOption(
    field: "sleeveTypes" | "fitTypes",
    rawLabel: string
  ) {
    if (!settings || !canEditCompany) return;
    const label = rawLabel.trim();
    if (!label) return;
    const code = label
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 40);
    if (!code) return;
    const current = settings[field] ?? [];
    if (
      current.some(
        (o) =>
          o.code.toLowerCase() === code.toLowerCase() ||
          o.label.toLowerCase() === label.toLowerCase()
      )
    ) {
      return;
    }
    setSettings({
      ...settings,
      [field]: [...current, { code, label }],
    });
  }

  function removeCatalogNamedOption(
    field: "sleeveTypes" | "fitTypes",
    code: string
  ) {
    if (!settings || !canEditCompany) return;
    const current = settings[field] ?? [];
    if (current.length <= 1) {
      toast({
        title: "Keep at least one option",
        variant: "error",
      });
      return;
    }
    setSettings({
      ...settings,
      [field]: current.filter((o) => o.code !== code),
    });
  }

  async function handleSaveCatalogOptions() {
    if (!settings || !canEditCompany) return;
    setSavingCatalogOptions(true);
    try {
      const res = await fetch("/api/settings/catalog", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productCategories:
            settings.productCategories ?? [...DEFAULT_PRODUCT_CATEGORIES],
          fabricTypes: settings.fabricTypes ?? [...DEFAULT_FABRIC_TYPES],
          colorCatalog: settings.colorCatalog ?? [...DEFAULT_COLOR_CATALOG],
          sleeveTypes:
            settings.sleeveTypes ?? DEFAULT_SLEEVE_TYPES.map((o) => ({ ...o })),
          fitTypes:
            settings.fitTypes ?? DEFAULT_FIT_TYPES.map((o) => ({ ...o })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not save catalog options",
          description: data.error || "Please review master option lists.",
          variant: "error",
        });
        return;
      }
      setSettings((prev) =>
        prev
          ? {
              ...prev,
              productCategories: data.productCategories,
              fabricTypes: data.fabricTypes,
              colorCatalog: data.colorCatalog,
              sleeveTypes: data.sleeveTypes,
              fitTypes: data.fitTypes,
            }
          : prev
      );
      toast({
        title: "Catalog master options saved",
        description:
          "Categories, fabrics, colours, sleeves, and fits synced across the ERP.",
        variant: "success",
      });
    } finally {
      setSavingCatalogOptions(false);
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    const pwdCheck = strongPasswordSchema.safeParse(newUser.password);
    if (!pwdCheck.success) {
      toast({
        title: "Weak password",
        description:
          pwdCheck.error.issues[0]?.message ??
          "Password must be at least 8 characters with letters and numbers.",
        variant: "error",
      });
      return;
    }

    setCreatingUser(true);
    try {
      const res = await fetch("/api/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(newUser),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Could not create user",
          description: data.error || "Check input values.",
          variant: "error",
        });
        return;
      }
      setUsers((prev) => [data.user, ...prev]);
      setNewUserOpen(false);
      setNewUser({
        username: "",
        name: "",
        phone: "",
        email: "",
        role: "STAFF",
        password: "",
      });
      toast({
        title: "User created",
        description: `@${data.user.username} added as ${data.user.role}.`,
        variant: "success",
      });
    } finally {
      setCreatingUser(false);
    }
  }

  async function toggleUserActive(u: UserDTO) {
    const res = await fetch(`/api/users/${u._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isActive: !u.isActive }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({
        title: "Update failed",
        description: data.error || "Cannot update user.",
        variant: "error",
      });
      return;
    }
    setUsers((prev) => prev.map((x) => (x._id === u._id ? data.user : x)));
    toast({
      title: data.user.isActive ? "User activated" : "User deactivated",
      description: data.user.isActive
        ? "Account enabled."
        : "Account deactivated and active sessions invalidated.",
      variant: "success",
    });
  }

  async function handleRoleChange(u: UserDTO, role: UserRole) {
    const res = await fetch(`/api/users/${u._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ role }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({
        title: "Role change failed",
        description: data.error || "Cannot update role.",
        variant: "error",
      });
      return;
    }
    setUsers((prev) => prev.map((x) => (x._id === u._id ? data.user : x)));
    toast({
      title: "Role updated",
      description: `${u.name} is now ${role}. Existing sessions revoked.`,
      variant: "success",
    });
  }

  async function handleRevokeSessions(u: UserDTO) {
    const res = await fetch(`/api/users/${u._id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ revokeSessions: true }),
    });
    const data = await res.json();
    if (!res.ok) {
      toast({
        title: "Revocation failed",
        description: data.error || "Cannot revoke sessions.",
        variant: "error",
      });
      return;
    }
    toast({
      title: "Sessions invalidated",
      description: `@${u.username} will be required to sign in again.`,
      variant: "success",
    });
  }

  async function handleResetUserPassword(e: React.FormEvent) {
    e.preventDefault();
    if (!resetTargetUser) return;
    const pwdCheck = strongPasswordSchema.safeParse(resetPasswordInput);
    if (!pwdCheck.success) {
      toast({
        title: "Weak password",
        description:
          pwdCheck.error.issues[0]?.message ??
          "Password must be at least 8 characters with letters and numbers.",
        variant: "error",
      });
      return;
    }

    setResettingUserPwd(true);
    try {
      const res = await fetch(`/api/users/${resetTargetUser._id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ newPassword: resetPasswordInput }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Password reset failed",
          description: data.error || "Unable to reset staff password.",
          variant: "error",
        });
        return;
      }
      toast({
        title: "Staff password reset",
        description: `Password updated and active sessions revoked for @${resetTargetUser.username}.`,
        variant: "success",
      });
      setResetTargetUser(null);
      setResetPasswordInput("");
    } finally {
      setResettingUserPwd(false);
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    const pwdCheck = strongPasswordSchema.safeParse(newPassword);
    if (!pwdCheck.success) {
      toast({
        title: "Weak new password",
        description:
          pwdCheck.error.issues[0]?.message ??
          "Password must be at least 8 characters with letters and numbers.",
        variant: "error",
      });
      return;
    }

    setChangingPwd(true);
    try {
      const res = await fetch("/api/users/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Password change failed",
          description: data.error || "Please verify your current password.",
          variant: "error",
        });
        return;
      }
      setCurrentPassword("");
      setNewPassword("");
      toast({
        title: "Password updated",
        description: "Signing you out to re-authenticate with your new password.",
        variant: "success",
      });

      await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
      await signOut({ callbackUrl: "/login?reason=password_changed" });
    } finally {
      setChangingPwd(false);
    }
  }

  async function refreshBackupSummary() {
    if (!canEditCompany) return;
    setRefreshingSummary(true);
    try {
      const res = await fetch("/api/settings/backup?mode=summary", {
        cache: "no-store",
      });
      if (res.ok) {
        const data = (await res.json()) as SettingsDataSummaryDTO;
        setDataSummary(data);
      }
    } finally {
      setRefreshingSummary(false);
    }
  }

  async function handleDownloadBackup() {
    if (!canEditCompany) return;
    setDownloadingBackup(true);
    try {
      const res = await fetch("/api/settings/backup", { cache: "no-store" });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast({
          title: "Backup download failed",
          description: err.error || "Only authorized administrators can export backups.",
          variant: "error",
        });
        return;
      }
      const blob = await res.blob();
      const cd = res.headers.get("content-disposition") || "";
      const match = cd.match(/filename="([^"]+)"/);
      const filename =
        match?.[1] ||
        `vastraflow-backup-${new Date().toISOString().slice(0, 10)}.json`;

      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);

      toast({
        title: "Authorized backup exported",
        description: `Downloaded ${filename} (secrets & password hashes stripped).`,
        variant: "success",
      });
      await refreshBackupSummary();
    } finally {
      setDownloadingBackup(false);
    }
  }

  const defaultTab = canViewSettings
    ? "company"
    : isAdmin
      ? "users"
      : "security";

  const sortedSizes = useMemo(() => {
    if (!settings) return [];
    return [...settings.sizeCatalog].sort((a, b) => a.sortOrder - b.sortOrder);
  }, [settings]);

  return (
    <Tabs defaultValue={defaultTab} className="w-full">
      <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
        {canViewSettings && (
          <>
            <TabsTrigger value="company" className="gap-1.5">
              <Building2 className="h-4 w-4" />
              Business Profile
            </TabsTrigger>
            <TabsTrigger value="tax" className="gap-1.5">
              <ReceiptIndianRupee className="h-4 w-4" />
              Tax Settings
            </TabsTrigger>
            <TabsTrigger value="sizes" className="gap-1.5">
              <Ruler className="h-4 w-4" />
              Sizes &amp; Catalog
            </TabsTrigger>
            <TabsTrigger value="system" className="gap-1.5">
              <SlidersHorizontal className="h-4 w-4" />
              System Settings
            </TabsTrigger>
          </>
        )}
        {isAdmin && (
          <TabsTrigger value="users" className="gap-1.5">
            <Users className="h-4 w-4" />
            Users & Roles ({users.length})
          </TabsTrigger>
        )}
        {canEditCompany && (
          <TabsTrigger value="data" className="gap-1.5">
            <Database className="h-4 w-4" />
            Data Management
          </TabsTrigger>
        )}
        <TabsTrigger value="security" className="gap-1.5">
          <KeyRound className="h-4 w-4" />
          My Password
        </TabsTrigger>
      </TabsList>

      {/* ===================================================================== */}
      {/* TAB 1: BUSINESS PROFILE                                               */}
      {/* ===================================================================== */}
      {canViewSettings && settings && (
        <TabsContent value="company">
          <Card>
            <CardHeader>
              <CardTitle>Business Profile & Commercial Identity</CardTitle>
              <CardDescription>
                Printed on wholesale commercial invoices, job-work challans, and
                payment QR receipts.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) =>
                  handleSaveSettingsForm(e, "Business profile saved")
                }
                className="space-y-5"
              >
                {/* Logo preview + upload */}
                <div className="flex flex-col gap-4 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-4 sm:flex-row sm:items-center">
                  <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E4ECF2] bg-white">
                    {settings.logoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={settings.logoUrl}
                        alt={settings.companyName}
                        className="h-full w-full object-contain p-1"
                      />
                    ) : (
                      <Building2 className="h-7 w-7 text-[#2787C9]" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-2">
                    <Label htmlFor="s-logo-url">
                      Business Logo (Image URL or Compact PNG/JPG/SVG)
                    </Label>
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        id="s-logo-url"
                        disabled={!canEditCompany}
                        value={
                          settings.logoUrl.startsWith("data:")
                            ? "Uploaded custom business logo image"
                            : settings.logoUrl
                        }
                        onChange={(e) =>
                          setSettings({ ...settings, logoUrl: e.target.value })
                        }
                        placeholder="https://... or upload logo"
                        className="min-w-[200px] flex-1 bg-white"
                      />
                      {canEditCompany && (
                        <>
                          <label className="inline-flex h-9 cursor-pointer items-center rounded-lg border border-[#E4ECF2] bg-white px-3 text-xs font-medium text-[#243447] hover:bg-[#EAF5FC]">
                            Upload Logo
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp,image/svg+xml"
                              className="sr-only"
                              onChange={handleLogoUpload}
                            />
                          </label>
                          {settings.logoUrl && (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setSettings({ ...settings, logoUrl: "" })
                              }
                            >
                              Reset
                            </Button>
                          )}
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Identity */}
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="s-company">Business Name *</Label>
                    <Input
                      id="s-company"
                      disabled={!canEditCompany}
                      value={settings.companyName}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          companyName: e.target.value,
                        })
                      }
                      required
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-category">Business Category</Label>
                    <Input
                      id="s-category"
                      disabled={!canEditCompany}
                      value={settings.businessCategory}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          businessCategory: e.target.value,
                        })
                      }
                      placeholder="Shirt Manufacturer & Wholesaler"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-tagline">Tagline / Sub-heading</Label>
                    <Input
                      id="s-tagline"
                      disabled={!canEditCompany}
                      value={settings.tagline}
                      onChange={(e) =>
                        setSettings({ ...settings, tagline: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-owner">Owner / Partner Name</Label>
                    <Input
                      id="s-owner"
                      disabled={!canEditCompany}
                      value={settings.ownerName}
                      onChange={(e) =>
                        setSettings({ ...settings, ownerName: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-phone">Mobile Number</Label>
                    <Input
                      id="s-phone"
                      disabled={!canEditCompany}
                      value={settings.phone}
                      onChange={(e) =>
                        setSettings({ ...settings, phone: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-email">Email</Label>
                    <Input
                      id="s-email"
                      type="email"
                      disabled={!canEditCompany}
                      value={settings.email}
                      onChange={(e) =>
                        setSettings({ ...settings, email: e.target.value })
                      }
                    />
                  </div>
                </div>

                {/* Location & GSTIN */}
                <div className="grid grid-cols-1 gap-4 border-t border-[#E4ECF2] pt-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5 sm:col-span-2">
                    <Label htmlFor="s-address">Factory / Shop Address</Label>
                    <Input
                      id="s-address"
                      disabled={!canEditCompany}
                      value={settings.address}
                      onChange={(e) =>
                        setSettings({ ...settings, address: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-village">Village / Market Area</Label>
                    <Input
                      id="s-village"
                      disabled={!canEditCompany}
                      value={settings.village}
                      onChange={(e) =>
                        setSettings({ ...settings, village: e.target.value })
                      }
                      placeholder="e.g. Ichalkaranji Market"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-city">City / Taluka</Label>
                    <Input
                      id="s-city"
                      disabled={!canEditCompany}
                      value={settings.city}
                      onChange={(e) =>
                        setSettings({ ...settings, city: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-state">State</Label>
                    <Input
                      id="s-state"
                      disabled={!canEditCompany}
                      value={settings.state}
                      onChange={(e) =>
                        setSettings({ ...settings, state: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-statecode">GST State Code</Label>
                    <Input
                      id="s-statecode"
                      disabled={!canEditCompany}
                      value={settings.stateCode}
                      onChange={(e) =>
                        setSettings({ ...settings, stateCode: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-pincode">PIN Code</Label>
                    <Input
                      id="s-pincode"
                      disabled={!canEditCompany}
                      value={settings.pincode}
                      onChange={(e) =>
                        setSettings({ ...settings, pincode: e.target.value })
                      }
                      placeholder="e.g. 416115"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-gstin">GSTIN</Label>
                    <Input
                      id="s-gstin"
                      disabled={!canEditCompany}
                      value={settings.gstin}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          gstin: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder="e.g. 27ABCDE1234F1Z5"
                    />
                  </div>
                </div>

                {/* Banking, UPI & Print Paper Size */}
                <div className="grid grid-cols-1 gap-4 border-t border-[#E4ECF2] pt-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="s-printformat">
                      Default Invoice Paper Size
                    </Label>
                    <NativeSelect
                      id="s-printformat"
                      disabled={!canEditCompany}
                      value={settings.defaultPrintFormat}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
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
                      <option value="A4">A4 Portrait</option>
                      <option value="THERMAL_80">80mm Thermal</option>
                    </NativeSelect>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-upi">Business UPI ID (Invoice QR)</Label>
                    <Input
                      id="s-upi"
                      disabled={!canEditCompany}
                      value={settings.upiId}
                      onChange={(e) =>
                        setSettings({ ...settings, upiId: e.target.value })
                      }
                      placeholder="e.g. yashodhan@upi"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-upiname">UPI Account Name</Label>
                    <Input
                      id="s-upiname"
                      disabled={!canEditCompany}
                      value={settings.upiName}
                      onChange={(e) =>
                        setSettings({ ...settings, upiName: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-bank">Bank Name & Branch</Label>
                    <Input
                      id="s-bank"
                      disabled={!canEditCompany}
                      value={settings.bankName}
                      onChange={(e) =>
                        setSettings({ ...settings, bankName: e.target.value })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-acc">Account Number</Label>
                    <Input
                      id="s-acc"
                      disabled={!canEditCompany}
                      value={settings.bankAccountNo}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          bankAccountNo: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-ifsc">IFSC Code</Label>
                    <Input
                      id="s-ifsc"
                      disabled={!canEditCompany}
                      value={settings.bankIfsc}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          bankIfsc: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </div>
                </div>

                {/* Numbering Prefixes */}
                <div className="grid grid-cols-2 gap-3 border-t border-[#E4ECF2] pt-4 sm:grid-cols-4 lg:grid-cols-8">
                  <div className="space-y-1.5">
                    <Label htmlFor="p-inv">Invoice Prefix</Label>
                    <Input
                      id="p-inv"
                      disabled={!canEditCompany}
                      value={settings.invoicePrefix}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          invoicePrefix: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-job">Job-Work</Label>
                    <Input
                      id="p-job"
                      disabled={!canEditCompany}
                      value={settings.jobChallanPrefix}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          jobChallanPrefix: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-prd">Production</Label>
                    <Input
                      id="p-prd"
                      disabled={!canEditCompany}
                      value={settings.productionReceiptPrefix ?? "PRD"}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          productionReceiptPrefix: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-pur">Purchase</Label>
                    <Input
                      id="p-pur"
                      disabled={!canEditCompany}
                      value={settings.purchasePrefix}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          purchasePrefix: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-rcp">Receipt</Label>
                    <Input
                      id="p-rcp"
                      disabled={!canEditCompany}
                      value={settings.receiptPrefix}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          receiptPrefix: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-pay">Payment</Label>
                    <Input
                      id="p-pay"
                      disabled={!canEditCompany}
                      value={settings.paymentPrefix}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          paymentPrefix: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-ret">Return</Label>
                    <Input
                      id="p-ret"
                      disabled={!canEditCompany}
                      value={settings.returnPrefix}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          returnPrefix: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="p-exp">Expense</Label>
                    <Input
                      id="p-exp"
                      disabled={!canEditCompany}
                      value={settings.expensePrefix}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          expensePrefix: e.target.value.toUpperCase(),
                        })
                      }
                    />
                  </div>
                </div>

                {/* Policies */}
                <div className="grid grid-cols-1 gap-4 border-t border-[#E4ECF2] pt-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="s-terms">Invoice Terms & Conditions</Label>
                    <Textarea
                      id="s-terms"
                      rows={3}
                      disabled={!canEditCompany}
                      value={settings.termsAndConditions}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          termsAndConditions: e.target.value,
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="s-return-policy">
                      Wholesale Return & Exchange Policy
                    </Label>
                    <Textarea
                      id="s-return-policy"
                      rows={3}
                      disabled={!canEditCompany}
                      value={settings.returnPolicy}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          returnPolicy: e.target.value,
                        })
                      }
                    />
                  </div>
                </div>

                {canEditCompany && (
                  <div className="flex justify-end">
                    <Button type="submit" disabled={savingSettings}>
                      {savingSettings ? "Saving..." : "Save Business Profile"}
                    </Button>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      )}

      {/* ===================================================================== */}
      {/* TAB 2: TAX SETTINGS & CONFIGURABLE TAX CATEGORIES                     */}
      {/* ===================================================================== */}
      {canViewSettings && settings && (
        <TabsContent value="tax">
          <div className="space-y-4">
            <Card>
              <CardHeader>
                <CardTitle>GST Billing & Tax Categories</CardTitle>
                <CardDescription>
                  Control whether GST is applied across wholesale bills, pick the
                  default pricing mode, and maintain configurable tax categories
                  consumed by Products, Purchases, and POS Billing.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form
                  onSubmit={(e) =>
                    handleSaveSettingsForm(e, "Tax settings saved")
                  }
                  className="space-y-5"
                >
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="s-gstenabled">GST Billing</Label>
                      <NativeSelect
                        id="s-gstenabled"
                        disabled={!canEditCompany}
                        value={settings.gstEnabled ? "ENABLED" : "DISABLED"}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            gstEnabled: e.target.value === "ENABLED",
                          })
                        }
                      >
                        <option value="ENABLED">
                          Enabled (Tax Invoice Mode)
                        </option>
                        <option value="DISABLED">
                          Disabled (Non-GST Bill Mode)
                        </option>
                      </NativeSelect>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="s-defaultgst">Default Tax Rate</Label>
                      <NativeSelect
                        id="s-defaultgst"
                        disabled={!canEditCompany || !settings.gstEnabled}
                        value={String(settings.defaultGstRate)}
                        onChange={(e) => {
                          const rate = Number(e.target.value);
                          setSettings({
                            ...settings,
                            defaultGstRate: rate,
                            taxCategories: settings.taxCategories.map((t) => ({
                              ...t,
                              isDefault:
                                t.gstRate === rate && t.isActive
                                  ? true
                                  : t.gstRate === rate
                                    ? t.isDefault
                                    : false,
                            })),
                          });
                        }}
                      >
                        {Array.from(
                          new Map(
                            activeTaxSlabs.map((t) => [t.gstRate, t])
                          ).values()
                        )
                          .sort((a, b) => a.gstRate - b.gstRate)
                          .map((t) => (
                            <option key={t.code} value={String(t.gstRate)}>
                              {t.gstRate}% GST ({t.name})
                            </option>
                          ))}
                      </NativeSelect>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="s-taxmode">Tax Calculation Mode</Label>
                      <NativeSelect
                        id="s-taxmode"
                        disabled={!canEditCompany || !settings.gstEnabled}
                        value={settings.taxMode}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            taxMode: e.target.value as "EXCLUSIVE" | "INCLUSIVE",
                          })
                        }
                      >
                        <option value="EXCLUSIVE">
                          GST Exclusive (+ Tax Added)
                        </option>
                        <option value="INCLUSIVE">
                          GST Inclusive (Tax Included)
                        </option>
                      </NativeSelect>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="s-roundoff">Invoice Round-off</Label>
                      <NativeSelect
                        id="s-roundoff"
                        disabled={!canEditCompany}
                        value={settings.roundOffEnabled ? "YES" : "NO"}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            roundOffEnabled: e.target.value === "YES",
                          })
                        }
                      >
                        <option value="YES">Auto Round to Nearest ₹1</option>
                        <option value="NO">Exact Paise (No Round-off)</option>
                      </NativeSelect>
                    </div>
                  </div>

                  {/* Configurable Tax Categories List */}
                  <div className="space-y-3 border-t border-[#E4ECF2] pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-semibold text-[#243447]">
                          Configured Tax Categories ({settings.taxCategories.length})
                        </h3>
                        <p className="text-xs text-[#718096]">
                          Active categories appear dynamically in Product
                          Catalog, Raw Materials, Purchases, and POS Billing.
                        </p>
                      </div>
                    </div>

                    <div className="space-y-2">
                      {settings.taxCategories.map((cat) => (
                        <div
                          key={cat.code}
                          className="flex flex-col gap-3 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs font-bold text-[#1B679D]">
                                {cat.code}
                              </span>
                              <span className="text-sm font-semibold text-[#243447]">
                                {cat.name}
                              </span>
                              <Badge variant="default" className="text-[11px]">
                                {cat.gstRate}% GST
                              </Badge>
                              <span className="font-mono text-[11px] text-[#718096]">
                                HSN {cat.hsnCode}
                              </span>
                              {cat.isDefault && (
                                <Badge variant="success" className="text-[11px]">
                                  Default
                                </Badge>
                              )}
                              {!cat.isActive && (
                                <Badge variant="secondary" className="text-[11px]">
                                  Inactive
                                </Badge>
                              )}
                            </div>
                            {cat.description && (
                              <p className="text-xs text-[#718096]">
                                {cat.description}
                              </p>
                            )}
                          </div>

                          {canEditCompany && (
                            <div className="flex flex-wrap items-center gap-2">
                              {!cat.isDefault && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() =>
                                    handleSetDefaultTaxCategory(cat.code)
                                  }
                                >
                                  Set Default
                                </Button>
                              )}
                              <Button
                                type="button"
                                size="sm"
                                variant={cat.isActive ? "ghost" : "secondary"}
                                onClick={() => handleToggleTaxActive(cat.code)}
                              >
                                {cat.isActive ? "Deactivate" : "Activate"}
                              </Button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>

                    {canEditCompany && (
                      <div className="rounded-xl border border-dashed border-[#B9DCF2] bg-[#EAF5FC]/40 p-3.5">
                        <p className="mb-2.5 text-xs font-semibold text-[#1B679D]">
                          Add Custom Tax Category
                        </p>
                        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-5">
                          <Input
                            aria-label="Tax category code"
                            placeholder="Code (e.g. APPAREL_12)"
                            value={newTaxCategory.code}
                            onChange={(e) =>
                              setNewTaxCategory({
                                ...newTaxCategory,
                                code: e.target.value.toUpperCase(),
                              })
                            }
                            className="bg-white"
                          />
                          <Input
                            aria-label="Tax category name"
                            placeholder="Name (e.g. Premium Shirts 12%)"
                            value={newTaxCategory.name}
                            onChange={(e) =>
                              setNewTaxCategory({
                                ...newTaxCategory,
                                name: e.target.value,
                              })
                            }
                            className="bg-white"
                          />
                          <Input
                            aria-label="HSN code"
                            placeholder="HSN (e.g. 6205)"
                            value={newTaxCategory.hsnCode}
                            onChange={(e) =>
                              setNewTaxCategory({
                                ...newTaxCategory,
                                hsnCode: e.target.value,
                              })
                            }
                            className="bg-white"
                          />
                          <Input
                            aria-label="GST percentage"
                            type="number"
                            min={0}
                            max={40}
                            step="0.5"
                            placeholder="GST %"
                            value={newTaxCategory.gstRate}
                            onChange={(e) =>
                              setNewTaxCategory({
                                ...newTaxCategory,
                                gstRate: e.target.value,
                              })
                            }
                            className="bg-white"
                          />
                          <Button
                            type="button"
                            variant="outline"
                            onClick={handleAddTaxCategory}
                            className="bg-white"
                          >
                            <Plus className="h-4 w-4" />
                            Add Category
                          </Button>
                        </div>
                        <Input
                          aria-label="Tax category description"
                          placeholder="Optional description (e.g. Garments priced above ₹1,000 per piece)"
                          value={newTaxCategory.description}
                          onChange={(e) =>
                            setNewTaxCategory({
                              ...newTaxCategory,
                              description: e.target.value,
                            })
                          }
                          className="mt-2 bg-white"
                        />
                      </div>
                    )}
                  </div>

                  {canEditCompany && (
                    <div className="flex justify-end">
                      <Button type="submit" disabled={savingSettings}>
                        {savingSettings ? "Saving..." : "Save Tax Settings"}
                      </Button>
                    </div>
                  )}
                </form>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      )}

      {/* ===================================================================== */}
      {/* TAB 3: SIZE SETTINGS                                                  */}
      {/* ===================================================================== */}
      {canViewSettings && settings && (
        <TabsContent value="sizes">
          <Card>
            <CardHeader>
              <CardTitle>Shirt Size Settings</CardTitle>
              <CardDescription>
                Create, reorder, or deactivate shirt sizes. Active sizes in this
                order automatically drive Product Catalog variants, Size Sets,
                Inventory matrices, and Sales charts without any hardcoded lists.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Live active order preview */}
              <div className="rounded-xl border border-[#B9DCF2] bg-[#EAF5FC]/60 p-3.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-[#1B679D]">
                  Active Size Sequence Used Across ERP ({activeSizePreview.length})
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {activeSizePreview.map((sz, idx) => (
                    <Badge key={sz} variant="default" className="font-mono text-xs">
                      {idx + 1}. {sz}
                    </Badge>
                  ))}
                </div>
              </div>

              {/* Add Size Row */}
              {canEditCompany && (
                <div className="grid grid-cols-1 gap-2.5 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5 sm:grid-cols-[1fr_1.5fr_auto]">
                  <Input
                    aria-label="New size code"
                    placeholder="Size Code (e.g. 4XL or XS)"
                    value={newSizeCode}
                    onChange={(e) =>
                      setNewSizeCode(e.target.value.toUpperCase())
                    }
                    className="bg-white font-mono"
                  />
                  <Input
                    aria-label="New size label"
                    placeholder="Display Label (e.g. Quadruple XL)"
                    value={newSizeLabel}
                    onChange={(e) => setNewSizeLabel(e.target.value)}
                    className="bg-white"
                  />
                  <Button type="button" variant="outline" onClick={handleAddSize}>
                    <Plus className="h-4 w-4" />
                    Create Size
                  </Button>
                </div>
              )}

              {/* Catalog list */}
              <div className="space-y-2">
                {sortedSizes.map((sizeItem, index) => (
                  <div
                    key={sizeItem.code}
                    className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#E4ECF2] bg-white px-3.5 py-2.5"
                  >
                    <div className="flex items-center gap-3">
                      <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#F7FAFC] font-mono text-xs font-semibold text-[#718096]">
                        {index + 1}
                      </span>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-sm font-bold text-[#243447]">
                            {sizeItem.code}
                          </span>
                          {sizeItem.isActive ? (
                            <Badge variant="success" className="text-[11px]">
                              Active
                            </Badge>
                          ) : (
                            <Badge variant="secondary" className="text-[11px]">
                              Inactive
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-[#718096]">
                          {sizeItem.label}
                        </p>
                      </div>
                    </div>

                    {canEditCompany && (
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Move ${sizeItem.code} up`}
                          disabled={index === 0}
                          onClick={() => handleMoveSize(index, -1)}
                        >
                          <ArrowUp className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          aria-label={`Move ${sizeItem.code} down`}
                          disabled={index === sortedSizes.length - 1}
                          onClick={() => handleMoveSize(index, 1)}
                        >
                          <ArrowDown className="h-4 w-4" />
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant={sizeItem.isActive ? "outline" : "secondary"}
                          onClick={() => handleToggleSizeActive(sizeItem.code)}
                        >
                          {sizeItem.isActive ? "Deactivate" : "Reactivate"}
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>

              {canEditCompany && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={savingSizes}
                    onClick={handleSaveSizes}
                  >
                    {savingSizes ? "Saving Sizes..." : "Save Size Settings"}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="mt-5">
            <CardHeader>
              <CardTitle>Catalog Master Options</CardTitle>
              <CardDescription>
                Manage dynamic product categories, fabric types, colours, sleeve
                styles, and fits used across Product Catalog, Raw Materials, and
                Setup.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5">
              {/* Categories */}
              <div className="space-y-2">
                <Label>
                  Product Categories (
                  {(settings.productCategories ?? DEFAULT_PRODUCT_CATEGORIES).length})
                </Label>
                <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                  {(settings.productCategories ?? DEFAULT_PRODUCT_CATEGORIES).map(
                    (cat) => (
                      <span
                        key={cat}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#69B6E6]/45 bg-white px-2.5 py-1 text-xs font-semibold text-[#243447]"
                      >
                        {cat}
                        {canEditCompany && (
                          <button
                            type="button"
                            onClick={() =>
                              removeCatalogStringOption("productCategories", cat)
                            }
                            className="rounded p-0.5 text-[#718096] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
                            aria-label={`Remove category ${cat}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    )
                  )}
                </div>
                {canEditCompany && (
                  <div className="flex gap-2">
                    <Input
                      placeholder="Add category (e.g. Kurta Shirt, Linen Casual)"
                      value={catalogInputs.category}
                      onChange={(e) =>
                        setCatalogInputs((prev) => ({
                          ...prev,
                          category: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCatalogStringOption(
                            "productCategories",
                            catalogInputs.category
                          );
                          setCatalogInputs((prev) => ({ ...prev, category: "" }));
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        addCatalogStringOption(
                          "productCategories",
                          catalogInputs.category
                        );
                        setCatalogInputs((prev) => ({ ...prev, category: "" }));
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      Add
                    </Button>
                  </div>
                )}
              </div>

              {/* Fabrics */}
              <div className="space-y-2">
                <Label>
                  Fabric Types (
                  {(settings.fabricTypes ?? DEFAULT_FABRIC_TYPES).length})
                </Label>
                <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                  {(settings.fabricTypes ?? DEFAULT_FABRIC_TYPES).map((fab) => (
                    <span
                      key={fab}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#69B6E6]/45 bg-white px-2.5 py-1 text-xs font-semibold text-[#243447]"
                    >
                      {fab}
                      {canEditCompany && (
                        <button
                          type="button"
                          onClick={() =>
                            removeCatalogStringOption("fabricTypes", fab)
                          }
                          className="rounded p-0.5 text-[#718096] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
                          aria-label={`Remove fabric ${fab}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {canEditCompany && (
                  <div className="flex gap-2">
                    <Input
                      placeholder="Add fabric type (e.g. Giza Cotton, Khadi)"
                      value={catalogInputs.fabric}
                      onChange={(e) =>
                        setCatalogInputs((prev) => ({
                          ...prev,
                          fabric: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCatalogStringOption(
                            "fabricTypes",
                            catalogInputs.fabric
                          );
                          setCatalogInputs((prev) => ({ ...prev, fabric: "" }));
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        addCatalogStringOption(
                          "fabricTypes",
                          catalogInputs.fabric
                        );
                        setCatalogInputs((prev) => ({ ...prev, fabric: "" }));
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      Add
                    </Button>
                  </div>
                )}
              </div>

              {/* Colors */}
              <div className="space-y-2">
                <Label>
                  Colour Catalog (
                  {(settings.colorCatalog ?? DEFAULT_COLOR_CATALOG).length})
                </Label>
                <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                  {(settings.colorCatalog ?? DEFAULT_COLOR_CATALOG).map((clr) => (
                    <span
                      key={clr}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#69B6E6]/45 bg-white px-2.5 py-1 text-xs font-semibold text-[#243447]"
                    >
                      {clr}
                      {canEditCompany && (
                        <button
                          type="button"
                          onClick={() =>
                            removeCatalogStringOption("colorCatalog", clr)
                          }
                          className="rounded p-0.5 text-[#718096] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
                          aria-label={`Remove colour ${clr}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      )}
                    </span>
                  ))}
                </div>
                {canEditCompany && (
                  <div className="flex gap-2">
                    <Input
                      placeholder="Add colour (e.g. Charcoal, Mint Green)"
                      value={catalogInputs.color}
                      onChange={(e) =>
                        setCatalogInputs((prev) => ({
                          ...prev,
                          color: e.target.value,
                        }))
                      }
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          addCatalogStringOption(
                            "colorCatalog",
                            catalogInputs.color
                          );
                          setCatalogInputs((prev) => ({ ...prev, color: "" }));
                        }
                      }}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => {
                        addCatalogStringOption(
                          "colorCatalog",
                          catalogInputs.color
                        );
                        setCatalogInputs((prev) => ({ ...prev, color: "" }));
                      }}
                    >
                      <Plus className="h-4 w-4" />
                      Add
                    </Button>
                  </div>
                )}
              </div>

              {/* Sleeve & Fit Types */}
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                <div className="space-y-2">
                  <Label>
                    Sleeve Types (
                    {(settings.sleeveTypes ?? DEFAULT_SLEEVE_TYPES).length})
                  </Label>
                  <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                    {(settings.sleeveTypes ?? DEFAULT_SLEEVE_TYPES).map((s) => (
                      <span
                        key={s.code}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#69B6E6]/45 bg-white px-2.5 py-1 text-xs font-semibold text-[#243447]"
                      >
                        {s.label}
                        {canEditCompany && (
                          <button
                            type="button"
                            onClick={() =>
                              removeCatalogNamedOption("sleeveTypes", s.code)
                            }
                            className="rounded p-0.5 text-[#718096] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
                            aria-label={`Remove sleeve ${s.label}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  {canEditCompany && (
                    <div className="flex gap-2">
                      <Input
                        placeholder="Add sleeve (e.g. 3/4 Sleeve)"
                        value={catalogInputs.sleeve}
                        onChange={(e) =>
                          setCatalogInputs((prev) => ({
                            ...prev,
                            sleeve: e.target.value,
                          }))
                        }
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          addCatalogNamedOption(
                            "sleeveTypes",
                            catalogInputs.sleeve
                          );
                          setCatalogInputs((prev) => ({ ...prev, sleeve: "" }));
                        }}
                      >
                        <Plus className="h-4 w-4" />
                        Add
                      </Button>
                    </div>
                  )}
                </div>

                <div className="space-y-2">
                  <Label>
                    Fit Types (
                    {(settings.fitTypes ?? DEFAULT_FIT_TYPES).length})
                  </Label>
                  <div className="flex flex-wrap gap-1.5 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3">
                    {(settings.fitTypes ?? DEFAULT_FIT_TYPES).map((f) => (
                      <span
                        key={f.code}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#69B6E6]/45 bg-white px-2.5 py-1 text-xs font-semibold text-[#243447]"
                      >
                        {f.label}
                        {canEditCompany && (
                          <button
                            type="button"
                            onClick={() =>
                              removeCatalogNamedOption("fitTypes", f.code)
                            }
                            className="rounded p-0.5 text-[#718096] hover:bg-[#FDEEEE] hover:text-[#D9534F]"
                            aria-label={`Remove fit ${f.label}`}
                          >
                            <X className="h-3 w-3" />
                          </button>
                        )}
                      </span>
                    ))}
                  </div>
                  {canEditCompany && (
                    <div className="flex gap-2">
                      <Input
                        placeholder="Add fit (e.g. Relaxed Fit)"
                        value={catalogInputs.fit}
                        onChange={(e) =>
                          setCatalogInputs((prev) => ({
                            ...prev,
                            fit: e.target.value,
                          }))
                        }
                      />
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => {
                          addCatalogNamedOption("fitTypes", catalogInputs.fit);
                          setCatalogInputs((prev) => ({ ...prev, fit: "" }));
                        }}
                      >
                        <Plus className="h-4 w-4" />
                        Add
                      </Button>
                    </div>
                  )}
                </div>
              </div>

              {canEditCompany && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    disabled={savingCatalogOptions}
                    onClick={handleSaveCatalogOptions}
                  >
                    {savingCatalogOptions
                      ? "Saving Options..."
                      : "Save Catalog Options"}
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      )}

      {/* ===================================================================== */}
      {/* TAB 4: SYSTEM SETTINGS                                                */}
      {/* ===================================================================== */}
      {canViewSettings && settings && (
        <TabsContent value="system">
          <Card>
            <CardHeader>
              <CardTitle>System, Localization & Threshold Preferences</CardTitle>
              <CardDescription>
                Configure currency display, date format, business time zone,
                default POS payment mode, invoice display options, and low-stock
                thresholds.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form
                onSubmit={(e) =>
                  handleSaveSettingsForm(e, "System preferences saved")
                }
                className="space-y-5"
              >
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="sys-currency">Currency</Label>
                    <NativeSelect
                      id="sys-currency"
                      disabled={!canEditCompany}
                      value={settings.currency}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          currency: e.target.value as ShopCurrencyCode,
                        })
                      }
                    >
                      <option value="INR">INR — Indian Rupee (₹)</option>
                    </NativeSelect>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="sys-datefmt">Date Format</Label>
                    <NativeSelect
                      id="sys-datefmt"
                      disabled={!canEditCompany}
                      value={settings.dateFormat}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          dateFormat: e.target.value as ShopDateFormat,
                        })
                      }
                    >
                      <option value="DD/MM/YYYY">DD/MM/YYYY (12/11/2026)</option>
                      <option value="DD MMM YYYY">
                        DD MMM YYYY (12 Nov 2026)
                      </option>
                      <option value="YYYY-MM-DD">YYYY-MM-DD (2026-11-12)</option>
                    </NativeSelect>
                    <p className="text-[11px] text-[#718096]">
                      Preview: {formatDate(new Date(), settings.dateFormat)}
                    </p>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="sys-tz">Time Zone</Label>
                    <Input
                      id="sys-tz"
                      list="sys-tz-options"
                      disabled={!canEditCompany}
                      value={settings.timeZone}
                      onChange={(e) =>
                        setSettings({ ...settings, timeZone: e.target.value })
                      }
                      placeholder="Asia/Kolkata"
                    />
                    <datalist id="sys-tz-options">
                      <option value="Asia/Kolkata" />
                      <option value="Asia/Dubai" />
                      <option value="Asia/Singapore" />
                      <option value="Europe/London" />
                      <option value="America/New_York" />
                      <option value="UTC" />
                    </datalist>
                  </div>

                  <div className="space-y-1.5">
                    <Label htmlFor="sys-paymode">Default Payment Method</Label>
                    <NativeSelect
                      id="sys-paymode"
                      disabled={!canEditCompany}
                      value={settings.defaultPaymentMethod}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          defaultPaymentMethod: e.target
                            .value as ShopDefaultPaymentMethod,
                        })
                      }
                    >
                      <option value="CASH">Cash</option>
                      <option value="UPI">UPI</option>
                      <option value="BANK_TRANSFER">Bank Transfer</option>
                      <option value="CHEQUE">Cheque</option>
                      <option value="CREDIT">Credit Sale (Pay Later)</option>
                    </NativeSelect>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 border-t border-[#E4ECF2] pt-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="sys-credit">
                      Default Credit Terms (Days)
                    </Label>
                    <Input
                      id="sys-credit"
                      type="number"
                      min={0}
                      max={365}
                      disabled={!canEditCompany}
                      value={settings.defaultCreditDays ?? 15}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          defaultCreditDays: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sys-low-fg">
                      Finished Shirts Low-Stock Threshold (Pcs)
                    </Label>
                    <Input
                      id="sys-low-fg"
                      type="number"
                      min={0}
                      disabled={!canEditCompany}
                      value={settings.lowStockThreshold}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          lowStockThreshold: Number(e.target.value || 0),
                        })
                      }
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sys-low-rm">
                      Raw Fabric Low-Stock Threshold (Metres)
                    </Label>
                    <Input
                      id="sys-low-rm"
                      type="number"
                      min={0}
                      disabled={!canEditCompany}
                      value={settings.rawMaterialLowStockThreshold}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          rawMaterialLowStockThreshold: Number(
                            e.target.value || 0
                          ),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-4 border-t border-[#E4ECF2] pt-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="sys-show-sizes">
                      Invoice Size Breakdown Display
                    </Label>
                    <NativeSelect
                      id="sys-show-sizes"
                      disabled={!canEditCompany}
                      value={
                        settings.invoiceShowSizeBreakdown ? "SHOW" : "HIDE"
                      }
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          invoiceShowSizeBreakdown: e.target.value === "SHOW",
                        })
                      }
                    >
                      <option value="SHOW">
                        Show full size ratio breakdown on printed bills
                      </option>
                      <option value="HIDE">Compact summary only</option>
                    </NativeSelect>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="sys-show-bank">
                      Bank & UPI Details on Printed Invoice
                    </Label>
                    <NativeSelect
                      id="sys-show-bank"
                      disabled={!canEditCompany}
                      value={settings.invoiceShowBankDetails ? "SHOW" : "HIDE"}
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          invoiceShowBankDetails: e.target.value === "SHOW",
                        })
                      }
                    >
                      <option value="SHOW">
                        Show Bank & UPI payment instructions
                      </option>
                      <option value="HIDE">
                        Hide Bank & UPI payment instructions
                      </option>
                    </NativeSelect>
                  </div>
                </div>

                <div className="space-y-4 border-t border-[#E4ECF2] pt-4">
                  <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h4 className="text-sm font-semibold text-[#243447]">
                        WhatsApp Message Templates &amp; Public Bill Link
                      </h4>
                      <p className="text-xs text-[#718096]">
                        Pre-filled messages for &ldquo;Send on WhatsApp&rdquo; buttons. Supported placeholders:{" "}
                        <span className="font-mono text-[11px] text-[#1B679D]">
                          {WHATSAPP_TEMPLATE_PLACEHOLDERS.join(", ")}
                        </span>
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="wa-invoice-template">
                        Invoice WhatsApp Template
                      </Label>
                      <Textarea
                        id="wa-invoice-template"
                        rows={5}
                        disabled={!canEditCompany}
                        value={
                          settings.whatsappSettings?.invoiceTemplate ??
                          DEFAULT_WHATSAPP_INVOICE_TEMPLATE
                        }
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            whatsappSettings: {
                              invoiceTemplate: e.target.value,
                              reminderTemplate:
                                settings.whatsappSettings?.reminderTemplate ??
                                DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
                              publicLinkExpiryDays:
                                settings.whatsappSettings?.publicLinkExpiryDays ??
                                DEFAULT_PUBLIC_LINK_EXPIRY_DAYS,
                            },
                          })
                        }
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="wa-reminder-template">
                        Payment Reminder WhatsApp Template
                      </Label>
                      <Textarea
                        id="wa-reminder-template"
                        rows={5}
                        disabled={!canEditCompany}
                        value={
                          settings.whatsappSettings?.reminderTemplate ??
                          DEFAULT_WHATSAPP_REMINDER_TEMPLATE
                        }
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            whatsappSettings: {
                              invoiceTemplate:
                                settings.whatsappSettings?.invoiceTemplate ??
                                DEFAULT_WHATSAPP_INVOICE_TEMPLATE,
                              reminderTemplate: e.target.value,
                              publicLinkExpiryDays:
                                settings.whatsappSettings?.publicLinkExpiryDays ??
                                DEFAULT_PUBLIC_LINK_EXPIRY_DAYS,
                            },
                          })
                        }
                      />
                    </div>
                  </div>

                  <div className="max-w-xs space-y-1.5">
                    <Label htmlFor="wa-link-expiry-days">
                      Public Bill Link Expiry (Days)
                    </Label>
                    <Input
                      id="wa-link-expiry-days"
                      type="number"
                      min={1}
                      max={365}
                      disabled={!canEditCompany}
                      value={
                        settings.whatsappSettings?.publicLinkExpiryDays ??
                        DEFAULT_PUBLIC_LINK_EXPIRY_DAYS
                      }
                      onChange={(e) =>
                        setSettings({
                          ...settings,
                          whatsappSettings: {
                            invoiceTemplate:
                              settings.whatsappSettings?.invoiceTemplate ??
                              DEFAULT_WHATSAPP_INVOICE_TEMPLATE,
                            reminderTemplate:
                              settings.whatsappSettings?.reminderTemplate ??
                              DEFAULT_WHATSAPP_REMINDER_TEMPLATE,
                            publicLinkExpiryDays: Math.min(
                              365,
                              Math.max(1, Number(e.target.value || 90))
                            ),
                          },
                        })
                      }
                    />
                  </div>
                </div>

                {canEditCompany && (
                  <div className="flex justify-end">
                    <Button type="submit" disabled={savingSettings}>
                      {savingSettings ? "Saving..." : "Save System Settings"}
                    </Button>
                  </div>
                )}
              </form>
            </CardContent>
          </Card>
        </TabsContent>
      )}

      {/* ===================================================================== */}
      {/* TAB 5: USERS & ROLE ACCESS                                            */}
      {/* ===================================================================== */}
      {isAdmin && (
        <TabsContent value="users">
          <div className="space-y-4">
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Staff Accounts & Access Control</CardTitle>
                  <CardDescription>
                    Create staff users, assign ERP roles, reset forgotten
                    passwords, or revoke active login sessions.
                  </CardDescription>
                </div>
                <Dialog open={newUserOpen} onOpenChange={setNewUserOpen}>
                  <DialogTrigger asChild>
                    <Button size="sm">
                      <Plus className="h-4 w-4" />
                      Add Staff User
                    </Button>
                  </DialogTrigger>
                  <DialogContent>
                    <DialogHeader>
                      <DialogTitle>Create Employee Account</DialogTitle>
                      <DialogDescription>
                        Passwords require at least 8 characters with letters and
                        numbers and are salted & hashed with bcrypt.
                      </DialogDescription>
                    </DialogHeader>
                    <form onSubmit={handleCreateUser} className="space-y-3.5">
                      <div className="space-y-1.5">
                        <Label htmlFor="nu-name">Full Name *</Label>
                        <Input
                          id="nu-name"
                          value={newUser.name}
                          onChange={(e) =>
                            setNewUser({ ...newUser, name: e.target.value })
                          }
                          required
                        />
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="nu-username">Username *</Label>
                          <Input
                            id="nu-username"
                            value={newUser.username}
                            onChange={(e) =>
                              setNewUser({
                                ...newUser,
                                username: e.target.value.toLowerCase(),
                              })
                            }
                            required
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="nu-role">Role *</Label>
                          <NativeSelect
                            id="nu-role"
                            value={newUser.role}
                            onChange={(e) =>
                              setNewUser({
                                ...newUser,
                                role: e.target.value as UserRole,
                              })
                            }
                          >
                            <option value="STAFF">
                              STAFF (Counter / Billing)
                            </option>
                            <option value="BILLING">
                              BILLING (Billing & Receipts)
                            </option>
                            <option value="MANAGER">
                              MANAGER (Operations & Stock)
                            </option>
                            <option value="ACCOUNTANT">
                              ACCOUNTANT (P&amp;L &amp; Expenses)
                            </option>
                            <option value="ADMIN">ADMIN (Full Access)</option>
                          </NativeSelect>
                        </div>
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="space-y-1.5">
                          <Label htmlFor="nu-phone">Phone</Label>
                          <Input
                            id="nu-phone"
                            value={newUser.phone}
                            onChange={(e) =>
                              setNewUser({ ...newUser, phone: e.target.value })
                            }
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label htmlFor="nu-email">Email</Label>
                          <Input
                            id="nu-email"
                            type="email"
                            value={newUser.email}
                            onChange={(e) =>
                              setNewUser({ ...newUser, email: e.target.value })
                            }
                          />
                        </div>
                      </div>
                      <div className="space-y-1.5">
                        <Label htmlFor="nu-pwd">
                          Initial Password (min 8 chars, letters + numbers) *
                        </Label>
                        <Input
                          id="nu-pwd"
                          type="password"
                          minLength={8}
                          value={newUser.password}
                          onChange={(e) =>
                            setNewUser({ ...newUser, password: e.target.value })
                          }
                          required
                        />
                      </div>
                      <div className="flex justify-end gap-2 pt-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setNewUserOpen(false)}
                        >
                          Cancel
                        </Button>
                        <Button type="submit" disabled={creatingUser}>
                          {creatingUser ? "Creating..." : "Create Account"}
                        </Button>
                      </div>
                    </form>
                  </DialogContent>
                </Dialog>
              </CardHeader>
              <CardContent>
                {/* Mobile User Cards (< md) */}
                <div className="space-y-3 md:hidden">
                  {users.map((u) => {
                    const isSelf = u._id === currentUserId;
                    return (
                      <div
                        key={u._id}
                        className="space-y-3 rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-[#243447]">
                              {u.name}
                            </p>
                            <p className="font-mono text-xs text-[#718096]">
                              @{u.username}
                              {u.phone ? ` • ${u.phone}` : ""}
                            </p>
                          </div>
                          {u.isActive ? (
                            <Badge variant="success">
                              <Check className="h-3 w-3" /> Active
                            </Badge>
                          ) : (
                            <Badge variant="danger">
                              <X className="h-3 w-3" /> Inactive
                            </Badge>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs">Assigned Role</Label>
                          <NativeSelect
                            disabled={isSelf}
                            value={u.role}
                            onChange={(e) =>
                              handleRoleChange(u, e.target.value as UserRole)
                            }
                          >
                            <option value="ADMIN">ADMIN</option>
                            <option value="STAFF">STAFF</option>
                            <option value="MANAGER">MANAGER</option>
                            <option value="ACCOUNTANT">ACCOUNTANT</option>
                            <option value="BILLING">BILLING</option>
                          </NativeSelect>
                        </div>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setResetTargetUser(u);
                              setResetPasswordInput("");
                            }}
                          >
                            <KeyRound className="h-3.5 w-3.5" />
                            Reset Password
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => handleRevokeSessions(u)}
                          >
                            <LogOut className="h-3.5 w-3.5" />
                            Revoke Sessions
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={isSelf}
                            onClick={() => toggleUserActive(u)}
                          >
                            {u.isActive ? "Deactivate" : "Activate"}
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop / Tablet User Table (>= md) */}
                <div className="hidden md:block">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Staff Member</TableHead>
                        <TableHead>Username</TableHead>
                        <TableHead>Role</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead className="text-right">Actions</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {users.map((u) => {
                        const isSelf = u._id === currentUserId;
                        return (
                          <TableRow key={u._id}>
                            <TableCell>
                              <p className="font-medium text-[#243447]">
                                {u.name}
                              </p>
                              {u.phone && (
                                <p className="text-xs text-[#718096]">
                                  {u.phone}
                                </p>
                              )}
                            </TableCell>
                            <TableCell className="font-mono text-xs">
                              @{u.username}
                            </TableCell>
                            <TableCell>
                              <NativeSelect
                                className="h-9 w-40 text-xs"
                                disabled={isSelf}
                                value={u.role}
                                onChange={(e) =>
                                  handleRoleChange(
                                    u,
                                    e.target.value as UserRole
                                  )
                                }
                              >
                                <option value="ADMIN">ADMIN</option>
                                <option value="STAFF">STAFF</option>
                                <option value="MANAGER">MANAGER</option>
                                <option value="ACCOUNTANT">ACCOUNTANT</option>
                                <option value="BILLING">BILLING</option>
                              </NativeSelect>
                            </TableCell>
                            <TableCell>
                              {u.isActive ? (
                                <Badge variant="success">
                                  <Check className="h-3 w-3" /> Active
                                </Badge>
                              ) : (
                                <Badge variant="danger">
                                  <X className="h-3 w-3" /> Inactive
                                </Badge>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              <div className="flex items-center justify-end gap-1.5">
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Reset password"
                                  onClick={() => {
                                    setResetTargetUser(u);
                                    setResetPasswordInput("");
                                  }}
                                >
                                  <KeyRound className="h-3.5 w-3.5" />
                                  Password
                                </Button>
                                <Button
                                  size="sm"
                                  variant="ghost"
                                  title="Force log out all active sessions for this user"
                                  onClick={() => handleRevokeSessions(u)}
                                >
                                  <LogOut className="h-3.5 w-3.5" />
                                  Revoke
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  disabled={isSelf}
                                  onClick={() => toggleUserActive(u)}
                                >
                                  {u.isActive ? "Deactivate" : "Activate"}
                                </Button>
                              </div>
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </CardContent>
            </Card>

            {/* Role Permission Overview */}
            <Card>
              <CardHeader>
                <CardTitle>Role Permissions Matrix</CardTitle>
                <CardDescription>
                  Server-enforced authorization scopes across all 5 ERP roles.
                </CardDescription>
              </CardHeader>
              <CardContent className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                {ROLE_SUMMARIES.map((item) => (
                  <div
                    key={item.role}
                    className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-3.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <Badge variant="default" className="font-mono text-xs">
                        {item.role}
                      </Badge>
                      <span className="text-[11px] font-medium text-[#718096]">
                        {getRoleLabel(item.role)}
                      </span>
                    </div>
                    <p className="mt-2 text-xs font-semibold text-[#243447]">
                      {item.scope}
                    </p>
                    <p className="mt-1 text-xs leading-relaxed text-[#718096]">
                      {item.permissionsSummary}
                    </p>
                  </div>
                ))}
              </CardContent>
            </Card>

            {/* Admin Password Reset Dialog */}
            <Dialog
              open={resetTargetUser !== null}
              onOpenChange={(open) => {
                if (!open) {
                  setResetTargetUser(null);
                  setResetPasswordInput("");
                }
              }}
            >
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>
                    Reset Password for @{resetTargetUser?.username}
                  </DialogTitle>
                  <DialogDescription>
                    Setting a new password immediately invalidates all active
                    sessions for {resetTargetUser?.name}.
                  </DialogDescription>
                </DialogHeader>
                <form onSubmit={handleResetUserPassword} className="space-y-4">
                  <div className="space-y-1.5">
                    <Label htmlFor="admin-reset-pwd">
                      New Password (min 8 chars, letters + numbers) *
                    </Label>
                    <Input
                      id="admin-reset-pwd"
                      type="password"
                      minLength={8}
                      value={resetPasswordInput}
                      onChange={(e) => setResetPasswordInput(e.target.value)}
                      required
                    />
                  </div>
                  <div className="flex justify-end gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      onClick={() => setResetTargetUser(null)}
                    >
                      Cancel
                    </Button>
                    <Button type="submit" disabled={resettingUserPwd}>
                      {resettingUserPwd ? "Resetting..." : "Reset Password"}
                    </Button>
                  </div>
                </form>
              </DialogContent>
            </Dialog>
          </div>
        </TabsContent>
      )}

      {/* ===================================================================== */}
      {/* TAB 6: DATA MANAGEMENT & AUTHORIZED BACKUP                            */}
      {/* ===================================================================== */}
      {canEditCompany && (
        <TabsContent value="data">
          <div className="space-y-4">
            {isAdmin && (
              <Card className="border-[#69B6E6]/60 bg-[#EAF5FC]/40">
                <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <UploadCloud className="h-4.5 w-4.5 text-[#2787C9]" />
                      Initial Business Setup &amp; Bulk CSV/Excel Import
                    </CardTitle>
                    <CardDescription>
                      Guided 7-step onboarding wizard &amp; bulk importer for products,
                      size sets, raw fabric opening stock, retailers, and suppliers.
                    </CardDescription>
                  </div>
                  <Button asChild size="sm">
                    <Link href="/setup">
                      <UploadCloud className="h-4 w-4" />
                      Open Setup &amp; Import Wizard
                    </Link>
                  </Button>
                </CardHeader>
              </Card>
            )}
            <Card>
              <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle>Authorized Data Backup & Record Summary</CardTitle>
                  <CardDescription>
                    Export an authenticated JSON snapshot of VastraFlow ERP
                    collections (user credentials and secrets are automatically
                    excluded and logged in the audit trail).
                  </CardDescription>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={refreshingSummary}
                    onClick={refreshBackupSummary}
                  >
                    <RefreshCw
                      className={`h-4 w-4 ${refreshingSummary ? "animate-spin" : ""}`}
                    />
                    Refresh Counts
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    disabled={downloadingBackup}
                    onClick={handleDownloadBackup}
                  >
                    <Download className="h-4 w-4" />
                    {downloadingBackup
                      ? "Preparing Backup..."
                      : "Download Full JSON Backup"}
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="space-y-5">
                {dataSummary && (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4 lg:grid-cols-8">
                    {[
                      ["Styles", dataSummary.counts.products],
                      ["Variants", dataSummary.counts.variants],
                      ["Size Sets", dataSummary.counts.sizeSets],
                      ["Fabrics", dataSummary.counts.rawMaterials],
                      ["Suppliers", dataSummary.counts.suppliers],
                      ["Customers", dataSummary.counts.customers],
                      ["Purchases", dataSummary.counts.fabricPurchases],
                      ["Job Orders", dataSummary.counts.jobWorkOrders],
                      ["Receipts", dataSummary.counts.productionReceipts],
                      ["Invoices", dataSummary.counts.salesInvoices],
                      ["Returns", dataSummary.counts.salesReturns],
                      ["Collections", dataSummary.counts.paymentReceipts],
                      ["Sup. Pays", dataSummary.counts.supplierPayments],
                      ["Expenses", dataSummary.counts.expenses],
                      ["Movements", dataSummary.counts.stockMovements],
                      ["Audit Logs", dataSummary.counts.auditLogs],
                    ].map(([label, count]) => (
                      <div
                        key={String(label)}
                        className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-2.5"
                      >
                        <p className="text-[11px] font-medium text-[#718096]">
                          {label}
                        </p>
                        <p className="mt-0.5 text-base font-bold tabular-nums text-[#243447]">
                          {Number(count).toLocaleString("en-IN")}
                        </p>
                      </div>
                    ))}
                  </div>
                )}

                {/* Quick Authorized CSV Exports */}
                <div className="space-y-2 border-t border-[#E4ECF2] pt-4">
                  <p className="text-xs font-semibold uppercase tracking-wide text-[#718096]">
                    Accounting & Compliance CSV Exports
                  </p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                    {canExportReports && (
                      <>
                        <a
                          href="/api/reports/export?type=pnl&preset=THIS_MONTH"
                          download="vastraflow-pnl-this-month.csv"
                          className="inline-flex items-center gap-2 rounded-lg border border-[#E4ECF2] bg-white px-3 py-2 text-xs font-medium text-[#243447] hover:border-[#69B6E6] hover:bg-[#EAF5FC]/40"
                        >
                          <FileSpreadsheet className="h-4 w-4 text-[#2787C9]" />
                          Monthly P&amp;L Statement (CSV)
                        </a>
                        <a
                          href="/api/reports/export?type=customer_receivables&preset=ALL_TIME"
                          download="vastraflow-customer-receivables.csv"
                          className="inline-flex items-center gap-2 rounded-lg border border-[#E4ECF2] bg-white px-3 py-2 text-xs font-medium text-[#243447] hover:border-[#69B6E6] hover:bg-[#EAF5FC]/40"
                        >
                          <FileSpreadsheet className="h-4 w-4 text-[#2787C9]" />
                          Customer Receivables (CSV)
                        </a>
                        <a
                          href="/api/reports/export?type=inventory_valuation&preset=ALL_TIME"
                          download="vastraflow-inventory-valuation.csv"
                          className="inline-flex items-center gap-2 rounded-lg border border-[#E4ECF2] bg-white px-3 py-2 text-xs font-medium text-[#243447] hover:border-[#69B6E6] hover:bg-[#EAF5FC]/40"
                        >
                          <FileSpreadsheet className="h-4 w-4 text-[#2787C9]" />
                          Inventory Valuation (CSV)
                        </a>
                      </>
                    )}
                    {canExportExpenses && (
                      <a
                        href="/api/expenses/export?preset=THIS_MONTH"
                        download="vastraflow-expenses-this-month.csv"
                        className="inline-flex items-center gap-2 rounded-lg border border-[#E4ECF2] bg-white px-3 py-2 text-xs font-medium text-[#243447] hover:border-[#69B6E6] hover:bg-[#EAF5FC]/40"
                      >
                        <FileSpreadsheet className="h-4 w-4 text-[#229B70]" />
                        This Month Expenses (CSV)
                      </a>
                    )}
                  </div>
                </div>

                {/* Recent Backup Audit History */}
                <div className="grid grid-cols-1 gap-4 border-t border-[#E4ECF2] pt-4 lg:grid-cols-2">
                  <div>
                    <h3 className="text-sm font-semibold text-[#243447]">
                      Recent Authorized Backup Exports
                    </h3>
                    <div className="mt-2 space-y-2">
                      {!dataSummary ||
                      dataSummary.recentBackups.length === 0 ? (
                        <p className="rounded-lg border border-dashed border-[#E4ECF2] p-3 text-xs text-[#718096]">
                          No manual JSON backup exports recorded yet.
                        </p>
                      ) : (
                        dataSummary.recentBackups.map((b) => (
                          <div
                            key={b._id}
                            className="rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] px-3 py-2 text-xs"
                          >
                            <p className="font-medium text-[#243447]">
                              {b.summary}
                            </p>
                            <p className="mt-0.5 text-[11px] text-[#718096]">
                              @{b.actorUsername} •{" "}
                              {formatDateTime(b.createdAt)}
                            </p>
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  <div className="rounded-xl border border-[#E4ECF2] bg-[#F7FAFC] p-4">
                    <div className="flex items-center gap-2">
                      <Settings2 className="h-4 w-4 text-[#2787C9]" />
                      <h3 className="text-sm font-semibold text-[#243447]">
                        MongoDB Backup &amp; Restore Guidance
                      </h3>
                    </div>
                    <ul className="mt-2 space-y-1.5 text-xs leading-relaxed text-[#718096]">
                      <li>
                        • Download the JSON snapshot above weekly before major
                        price or tax slab revisions.
                      </li>
                      <li>
                        • Keep automated daily snapshots enabled on your MongoDB
                        Atlas cluster (or run <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px] text-[#243447]">mongodump</code> for binary restore).
                      </li>
                      <li>
                        • Every JSON export strips user password hashes and
                        logs an immutable <code className="rounded bg-white px-1 py-0.5 font-mono text-[11px] text-[#243447]">DATA_BACKUP_EXPORTED</code> audit entry.
                      </li>
                    </ul>
                  </div>
                </div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>
      )}

      {/* ===================================================================== */}
      {/* TAB 7: MY PASSWORD & PERSONAL SECURITY                                */}
      {/* ===================================================================== */}
      <TabsContent value="security">
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <Card>
            <CardHeader>
              <CardTitle>Change My Password</CardTitle>
              <CardDescription>
                Updating your password invalidates all existing active sessions.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleChangePassword} className="space-y-4">
                <div className="space-y-1.5">
                  <Label htmlFor="cp-old">Current Password</Label>
                  <Input
                    id="cp-old"
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cp-new">
                    New Password (min 8 chars, letters + numbers)
                  </Label>
                  <Input
                    id="cp-new"
                    type="password"
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    required
                  />
                </div>
                <Button type="submit" disabled={changingPwd}>
                  {changingPwd ? "Updating..." : "Update Password"}
                </Button>
              </form>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-[#2787C9]" />
                <CardTitle>Session & Role Security</CardTitle>
              </div>
              <CardDescription>
                Active role:{" "}
                <span className="font-semibold text-[#243447]">
                  {getRoleLabel(currentUserRole)} ({currentUserRole})
                </span>
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs text-[#718096]">
              <p>
                • Permissions are enforced independently on the server for every
                page and API endpoint.
              </p>
              <p>
                • Sessions use HTTP-only encrypted cookies with server-side
                session version revocation checks.
              </p>
              {!isAdmin && (
                <p>
                  • Profit reports, purchase costs, supplier ledgers, user
                  management, backups, and shop settings changes are restricted
                  to authorized administrators.
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </TabsContent>
    </Tabs>
  );
}
