"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useToast } from "@/components/ui/toast";
import { paiseToRupees } from "@/lib/format";
import type { SupplierPartyType } from "@/models/Supplier";
import type { SupplierDTO } from "@/services/supplier.service";

interface SupplierFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingSupplier: SupplierDTO | null;
  defaultPartyType?: SupplierPartyType;
  onSaved: (supplier: SupplierDTO, isEdit: boolean) => void;
}

export function SupplierFormDialog({
  open,
  onOpenChange,
  editingSupplier,
  defaultPartyType = "FABRIC_SUPPLIER",
  onSaved,
}: SupplierFormDialogProps) {
  const { toast } = useToast();
  const isEdit = Boolean(editingSupplier);
  const hasTransactions = Boolean(
    editingSupplier &&
      (editingSupplier.totalBilledPaise > 0 ||
        editingSupplier.totalPaidPaise > 0)
  );

  const [name, setName] = useState(editingSupplier?.name ?? "");
  const [partyType, setPartyType] = useState<SupplierPartyType>(
    editingSupplier?.partyType ?? defaultPartyType
  );
  const [contactPerson, setContactPerson] = useState(
    editingSupplier?.contactPerson ?? ""
  );
  const [phone, setPhone] = useState(editingSupplier?.phone ?? "");
  const [email, setEmail] = useState(editingSupplier?.email ?? "");
  const [city, setCity] = useState(editingSupplier?.city ?? "");
  const [address, setAddress] = useState(editingSupplier?.address ?? "");
  const [gstin, setGstin] = useState(editingSupplier?.gstin ?? "");
  const [stateCode, setStateCode] = useState(
    editingSupplier?.stateCode ?? "27"
  );
  const [defaultStitchingRate, setDefaultStitchingRate] = useState(
    editingSupplier
      ? String(paiseToRupees(editingSupplier.defaultStitchingRatePaise))
      : "0"
  );
  const [openingBalance, setOpeningBalance] = useState(
    editingSupplier
      ? String(paiseToRupees(editingSupplier.openingBalancePaise))
      : "0"
  );
  const [notes, setNotes] = useState(editingSupplier?.notes ?? "");
  const [isActive, setIsActive] = useState(editingSupplier?.isActive ?? true);
  const [saving, setSaving] = useState(false);

  function handleGstinChange(val: string) {
    const clean = val.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15);
    setGstin(clean);
    if (/^\d{2}/.test(clean)) {
      setStateCode(clean.slice(0, 2));
    }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!name.trim() || name.trim().length < 2) {
      toast({
        title: "Supplier name required",
        description: "Enter at least 2 characters for the business name.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        name: name.trim(),
        partyType,
        contactPerson: contactPerson.trim(),
        phone: phone.trim(),
        email: email.trim(),
        city: city.trim(),
        address: address.trim(),
        gstin: gstin.trim().toUpperCase(),
        stateCode: stateCode.trim() || "27",
        defaultStitchingRate: Math.max(0, Number(defaultStitchingRate || 0)),
        notes: notes.trim(),
        isActive,
      };
      if (!isEdit || !hasTransactions) {
        payload.openingBalance = Number(openingBalance || 0);
      }

      const url = editingSupplier
        ? `/api/suppliers/${editingSupplier._id}`
        : "/api/suppliers";
      const method = editingSupplier ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        toast({
          title: "Save failed",
          description: data.error || "Check supplier details.",
          variant: "error",
        });
        return;
      }

      onSaved(data.supplier as SupplierDTO, isEdit);
      onOpenChange(false);
      toast({
        title: isEdit ? "Supplier updated" : "Supplier added",
        description: data.supplier.name,
        variant: "success",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl">
        <DialogHeader>
          <DialogTitle>
            {isEdit
              ? `Edit Party — ${editingSupplier?.name}`
              : "Add Supplier / Job-Worker"}
          </DialogTitle>
          <DialogDescription>
            Store fabric mill and external stitching unit details, GSTIN, city, opening payable, and status.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label>Supplier / Business Name *</Label>
            <Input
              placeholder="e.g. Surat Textile Mills Pvt Ltd"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Party Role *</Label>
              <NativeSelect
                value={partyType}
                onChange={(e) =>
                  setPartyType(e.target.value as SupplierPartyType)
                }
              >
                <option value="FABRIC_SUPPLIER">Fabric Supplier</option>
                <option value="JOB_WORKER">Garment Job-Worker</option>
                <option value="BOTH">Both (Fabric & Job-Work)</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label>Contact Person</Label>
              <Input
                placeholder="e.g. Rajesh Patel"
                value={contactPerson}
                onChange={(e) => setContactPerson(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Mobile Number</Label>
              <Input
                type="tel"
                inputMode="tel"
                placeholder="9876543210"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>City / Village</Label>
              <Input
                placeholder="Bhiwandi / Surat / Ichalkaranji"
                value={city}
                onChange={(e) => setCity(e.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Address</Label>
            <Input
              placeholder="Market / Gala / Street address"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label>GSTIN (Optional)</Label>
              <Input
                placeholder="27AABCU9603R1ZM"
                value={gstin}
                onChange={(e) => handleGstinChange(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>GST State Code</Label>
              <Input
                placeholder="27"
                maxLength={5}
                value={stateCode}
                onChange={(e) => setStateCode(e.target.value)}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Opening Balance Payable (₹)</Label>
              <Input
                type="number"
                step="0.01"
                value={openingBalance}
                disabled={hasTransactions}
                onChange={(e) => setOpeningBalance(e.target.value)}
              />
              {hasTransactions && (
                <p className="text-[11px] text-[#718096]">
                  Locked after purchases/payments exist.
                </p>
              )}
            </div>

            {partyType !== "FABRIC_SUPPLIER" ? (
              <div className="space-y-1.5">
                <Label>Default Stitching Rate (₹/pc)</Label>
                <Input
                  type="number"
                  min={0}
                  step="0.01"
                  value={defaultStitchingRate}
                  onChange={(e) => setDefaultStitchingRate(e.target.value)}
                />
              </div>
            ) : (
              <div className="space-y-1.5">
                <Label>Email (Optional)</Label>
                <Input
                  type="email"
                  placeholder="accounts@supplier.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Status</Label>
              <NativeSelect
                value={isActive ? "ACTIVE" : "INACTIVE"}
                onChange={(e) => setIsActive(e.target.value === "ACTIVE")}
              >
                <option value="ACTIVE">Active</option>
                <option value="INACTIVE">Inactive</option>
              </NativeSelect>
            </div>
            <div className="space-y-1.5">
              <Label>Notes (Optional)</Label>
              <Textarea
                rows={1}
                placeholder="Credit terms / transport notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving
                ? "Saving..."
                : isEdit
                  ? "Save Changes"
                  : "Add Supplier"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
