"use client";

import React, { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

function extractErrorDigest(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "digest" in error) {
    const digest = (error as { digest?: unknown }).digest;
    return typeof digest === "string" ? digest : undefined;
  }
  return undefined;
}

export default function GlobalSegmentError({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[VastraFlow Segment Error]", error);
  }, [error]);

  const digest = extractErrorDigest(error);

  return (
    <div className="flex min-h-[60dvh] items-center justify-center p-4">
      <Card className="w-full max-w-md border-[#D9534F]/35">
        <CardHeader>
          <div className="flex items-center gap-2 text-[#A93532]">
            <AlertTriangle className="h-5 w-5 text-[#D9534F]" />
            <CardTitle>Something went wrong</CardTitle>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm text-[#718096]">
            An unexpected application error occurred while rendering this view.
            No sensitive details are exposed here.
          </p>
          {digest && (
            <p className="font-mono text-xs text-[#718096]">
              Reference ID: {digest}
            </p>
          )}
          <Button
            onClick={() => (retry ? retry() : reset())}
            className="w-full"
          >
            <RotateCcw className="h-4 w-4" />
            Try Again
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
