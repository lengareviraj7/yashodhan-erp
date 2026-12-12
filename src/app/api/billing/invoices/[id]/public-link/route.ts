import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleApiError, parseBody } from "@/lib/api-utils";
import { requireAnyPermission } from "@/lib/auth-guards";
import { objectIdSchema } from "@/lib/validation/common";
import { manageInvoicePublicLink } from "@/services/public-invoice.service";

const publicLinkRequestSchema = z.object({
  action: z.enum(["generate", "revoke"]).default("generate"),
  forceRegenerate: z.boolean().optional().default(false),
});

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  try {
    const { id } = await context.params;
    if (!objectIdSchema.safeParse(id).success) {
      throw new ApiError(400, "Invalid invoice ID");
    }

    const input = await parseBody(request, publicLinkRequestSchema);
    const actor =
      input.action === "revoke"
        ? await requireAnyPermission(["billing:create", "financial:modify"])
        : await requireAnyPermission(["billing:view", "billing:create"]);

    const result = await manageInvoicePublicLink({
      invoiceId: id,
      action: input.action,
      forceRegenerate: input.forceRegenerate,
      actor,
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiError(error);
  }
}
