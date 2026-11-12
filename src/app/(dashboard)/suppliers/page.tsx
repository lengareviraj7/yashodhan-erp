import { dbConnect } from "@/lib/db";
import { requirePagePermission } from "@/lib/auth-guards";
import { Supplier, type ISupplier } from "@/models/Supplier";
import { serializeSupplier, type SupplierDTO } from "@/services/supplier.service";
import { SuppliersClient } from "@/components/suppliers/suppliers-client";

export const dynamic = "force-dynamic";

export default async function SuppliersPage() {
  const actor = await requirePagePermission("suppliers:view");
  await dbConnect();

  const docs = await Supplier.find({ isDeleted: false })
    .sort({ isActive: -1, name: 1 })
    .lean();

  const initialSuppliers: SupplierDTO[] = docs.map((s) =>
    serializeSupplier(s as ISupplier)
  );

  return (
    <SuppliersClient
      userRole={actor.role}
      initialSuppliers={initialSuppliers}
    />
  );
}
