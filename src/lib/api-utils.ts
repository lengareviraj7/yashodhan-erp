import { NextResponse } from "next/server";
import { ZodError, type ZodType } from "zod";
import mongoose from "mongoose";
import { ApiError } from "@/lib/errors";

export { ApiError };

export async function parseBody<T>(
  request: Request,
  schema: ZodType<T>
): Promise<T> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new ApiError(400, "Invalid JSON request body");
  }

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiError(400, "Validation failed", parsed.error.flatten());
  }
  return parsed.data;
}

export function handleApiError(error: unknown): NextResponse {
  if (error instanceof ApiError) {
    return NextResponse.json(
      {
        error: error.message,
        ...(error.details ? { details: error.details } : {}),
      },
      { status: error.statusCode }
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        error: "Validation failed",
        details: error.flatten(),
      },
      { status: 400 }
    );
  }

  if (error instanceof mongoose.Error.ValidationError) {
    return NextResponse.json(
      {
        error: error.message || "Database validation error",
      },
      { status: 400 }
    );
  }

  if (
    error instanceof mongoose.Error.CastError ||
    (error instanceof Error && error.name === "CastError")
  ) {
    return NextResponse.json(
      { error: "Invalid identifier format" },
      { status: 400 }
    );
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: number }).code === 11000
  ) {
    return NextResponse.json(
      { error: "A record with this unique identifier already exists" },
      { status: 409 }
    );
  }

  console.error("[ERP API Error]", error);
  const message = error instanceof Error ? error.message : "Internal server error";
  return NextResponse.json(
    {
      error: message,
      ...(process.env.NODE_ENV === "development" && error instanceof Error && error.stack
        ? { stack: error.stack }
        : {}),
    },
    { status: 500 }
  );
}
