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
import type { CustomerDTO } from "@/services/customer.service";

interface CustomerFormDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingCustomer: CustomerDTO | null;
  onSaved: (customer: CustomerDTO, isEdit: boolean) => void;
}

function CustomerFormContent({
  onOpenChange,
  editingCustomer,
  onSaved,
}: {
  onOpenChange: (open: boolean) => void;
  editingCustomer: CustomerDTO | null;
  onSaved: (customer: CustomerDTO, isEdit: boolean) => void;
}) {
  const { toast } = useToast();
  const isEdit = Boolean(editingCustomer);

  const [shopName, setShopName] = useState(editingCustomer?.shopName ?? "");
  const [ownerName, setOwnerName] = useState(editingCustomer?.ownerName ?? "");
  const [phone, setPhone] = useState(editingCustomer?.phone ?? "");
  const [village, setVillage] = useState(editingCustomer?.village ?? "");
  const [city, setCity] = useState(editingCustomer?.city ?? "");
  const [district, setDistrict] = useState(editingCustomer?.district ?? "");
  const [address, setAddress] = useState(editingCustomer?.address ?? "");
  const [gstin, setGstin] = useState(editingCustomer?.gstin ?? "");
  const [stateCode, setStateCode] = useState(
    editingCustomer?.stateCode ?? "27"
  );
  const [openingBalance, setOpeningBalance] = useState(
    editingCustomer
      ? String(paiseToRupees(editingCustomer.openingBalancePaise))
      : "0"
  );
  const [paymentTermsDays, setPaymentTermsDays] = useState(
    String(editingCustomer?.paymentTermsDays ?? 15)
  );
  const [creditLimit, setCreditLimit] = useState(
    editingCustomer
      ? String(paiseToRupees(editingCustomer.creditLimitPaise))
      : "0"
  );
  const [notes, setNotes] = useState(editingCustomer?.notes ?? "");
  const [isActive, setIsActive] = useState(editingCustomer?.isActive ?? true);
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

    if (!shopName.trim() || shopName.trim().length < 2) {
      toast({
        title: "Retail shop name required",
        description: "Enter at least 2 characters for the retail shop name.",
        variant: "error",
      });
      return;
    }

    if (!phone.trim() || phone.replace(/\D/g, "").length < 6) {
      toast({
        title: "Valid mobile number required",
        description: "Enter the retailer's mobile or phone number.",
        variant: "error",
      });
      return;
    }

    const parsedOpening = Number(openingBalance || 0);
    if (!Number.isFinite(parsedOpening)) {
      toast({
        title: "Invalid opening balance",
        description: "Enter a valid numeric amount in ₹.",
        variant: "error",
      });
      return;
    }

    setSaving(true);
    try {
      const payload = {
        shopName: shopName.trim(),
        ownerName: ownerName.trim(),
        phone: phone.trim(),
        village: village.trim(),
        city: city.trim(),
        district: district.trim(),
        address: address.trim(),
        gstin: gstin.trim().toUpperCase(),
        stateCode: stateCode.trim() || "27",
        openingBalance: parsedOpening,
        paymentTermsDays: Math.max(0, Math.round(Number(paymentTermsDays || 15))),
        creditLimit: Math.max(0, Number(creditLimit || 0)),
        notes: notes.trim(),
        isActive,
      };

      const url = editingCustomer
        ? `/api/customers/${editingCustomer._id}`
        : "/api/customers";
      const method = editingCustomer ? "PATCH" : "POST";

      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();

      if (!res.ok) {
        toast({
          title: "Save failed",
          description: data.error || "Check customer details and try again.",
          variant: "error",
        });
        return;
      }

      onSaved(data.customer as CustomerDTO, isEdit);
      onOpenChange(false);
      toast({
        title: isEdit ? "Retailer updated" : "Retailer added",
        description: `${data.customer.shopName} (${data.customer.customerCode})`,
        variant: "success",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="cust-shopName">Retail Shop Name *</Label>
          <Input
            id="cust-shopName"
            placeholder="e.g. Sai Collection"
            value={shopName}
            onChange={(e) => setShopName(e.target.value)}
            required
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cust-ownerName">Owner / Contact Person</Label>
          <Input
            id="cust-ownerName"
            placeholder="e.g. Rahul Patil"
            value={ownerName}
            onChange={(e) => setOwnerName(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cust-phone">Mobile Number *</Label>
          <Input
            id="cust-phone"
            type="tel"
            inputMode="tel"
            placeholder="e.g. 9876543210"
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="cust-village">Village</Label>
          <Input
            id="cust-village"
            placeholder="e.g. Vita"
            value={village}
            onChange={(e) => setVillage(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cust-city">City / Taluka</Label>
          <Input
            id="cust-city"
            placeholder="e.g. Khanapur"
            value={city}
            onChange={(e) => setCity(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cust-district">District</Label>
          <Input
            id="cust-district"
            placeholder="e.g. Sangli"
            value={district}
            onChange={(e) => setDistrict(e.target.value)}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="cust-address">Full Address</Label>
        <Textarea
          id="cust-address"
          rows={2}
          placeholder="Shop number, market road, landmark, pincode"
          value={address}
          onChange={(e) => setAddress(e.target.value)}
        />
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="cust-gstin">GSTIN (Optional)</Label>
          <Input
            id="cust-gstin"
            placeholder="27ABCDE1234F1Z5"
            value={gstin}
            onChange={(e) => handleGstinChange(e.target.value)}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="cust-stateCode">GST State Code</Label>
          <Input
            id="cust-stateCode"
            maxLength={5}
            placeholder="27"
            value={stateCode}
            onChange={(e) => setStateCode(e.target.value)}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="cust-openingBalance">
            Opening Outstanding Balance (₹)
          </Label>
          <Input
            id="cust-openingBalance"
            type="number"
            step="0.01"
            value={openingBalance}
            onChange={(e) => setOpeningBalance(e.target.value)}
          />
          {isEdit && (
            <p className="text-[11px] text-[#718096]">
              Ledger &amp; running balance recalculate without altering past bills.
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cust-creditLimit">Credit Limit (₹, Optional)</Label>
          <Input
            id="cust-creditLimit"
            type="number"
            min={0}
            step="0.01"
            value={creditLimit}
            onChange={(e) => setCreditLimit(e.target.value)}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="cust-status">Account Status</Label>
          <NativeSelect
            id="cust-status"
            value={isActive ? "ACTIVE" : "INACTIVE"}
            onChange={(e) => setIsActive(e.target.value === "ACTIVE")}
          >
            <option value="ACTIVE">Active</option>
            <option value="INACTIVE">Inactive</option>
          </NativeSelect>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="cust-terms">Credit Days</Label>
          <Input
            id="cust-terms"
            type="number"
            min={0}
            max={365}
            value={paymentTermsDays}
            onChange={(e) => setPaymentTermsDays(e.target.value)}
          />
        </div>
        <div className="space-y-1.5 sm:col-span-2">
          <Label htmlFor="cust-notes">Notes</Label>
          <Textarea
            id="cust-notes"
            rows={1}
            placeholder="Preferred transport, delivery day, payment remarks..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
          />
        </div>
      </div>

      <DialogFooter className="pt-2">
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
              : "Add Retail Shop"}
        </Button>
      </DialogFooter>
    </form>
  );
}

export function CustomerFormDialog({
  open,
  onOpenChange,
  editingCustomer,
  onSaved,
}: CustomerFormDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {editingCustomer
              ? `Edit Retailer — ${editingCustomer.shopName}`
              : "Add Wholesale Retailer (Customer)"}
          </DialogTitle>
          <DialogDescription>
            Store retail clothing shop contact details, village/city/district, optional GSTIN, and opening balance.
          </DialogDescription>
        </DialogHeader>

        {open && (
          <CustomerFormContent
            key={editingCustomer?._id ?? "new-customer"}
            onOpenChange={onOpenChange}
            editingCustomer={editingCustomer}
            onSaved={onSaved}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
