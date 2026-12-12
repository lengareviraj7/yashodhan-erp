import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { dbConnect } from "@/lib/db";
import { handleApiError, parseBody } from "@/lib/api-utils";
import { requireAnyPermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { recordAuditLog } from "@/models/AuditLog";
import { normalizeIndianWhatsAppPhone } from "@/lib/whatsapp/phone";

const whatsappLogOpenSchema = z.object({
  messageType: z.enum(["INVOICE", "REMINDER"]),
  customerId: objectIdSchema,
  customerName: z.string().trim().min(1).max(160),
  phone: z.string().trim().min(6).max(30),
  invoiceId: objectIdSchema.optional(),
  invoiceNumber: z.string().trim().max(40).optional(),
  source: z.string().trim().max(40).optional(),
});

export async function POST(request: NextRequest) {
  try {
    const actor = await requireAnyPermission([
      "billing:view",
      "customers:view",
      "outstanding:view",
    ]);
    const input = await parseBody(request, whatsappLogOpenSchema);

    await dbConnect();
    const normalized = normalizeIndianWhatsAppPhone(input.phone);

    await recordAuditLog({
      actor,
      action: "WHATSAPP_OPENED",
      entityType: "WHATSAPP",
      entityId: input.invoiceId ?? input.customerId,
      entityLabel: input.invoiceNumber || input.customerName,
      summary: `${actor.name} opened WhatsApp (${input.messageType}) for ${input.customerName}${
        input.invoiceNumber ? ` — ${input.invoiceNumber}` : ""
      }`,
      metadata: {
        channel: "WA_LINK",
        messageType: input.messageType,
        customerId: input.customerId,
        invoiceId: input.invoiceId,
        invoiceNumber: input.invoiceNumber,
        phoneE164: normalized.e164 ?? input.phone,
        source: input.source || "UI",
      },
    });

    return NextResponse.json(
      { ok: true },
      { status: 201, headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiError(error);
  }
}
