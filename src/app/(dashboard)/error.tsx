"use client";

import React, { useEffect } from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

export default function DashboardError({
  error,
  retry,
  reset,
}: {
  error: unknown;
  retry?: () => void;
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[VastraFlow Dashboard Error]", error);
  }, [error]);

  return (
    <Card className="mx-auto mt-8 max-w-lg border-[#D9534F]/35">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-[#A93532]">
          <AlertTriangle className="h-5 w-5 text-[#D9534F]" />
          Unable to load module
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-sm text-[#718096]">
          There was an error fetching data for this ERP view. Please check
          database connectivity and retry.
        </p>
        <Button onClick={() => (retry ? retry() : reset())}>
          <RotateCcw className="h-4 w-4" />
          Retry
        </Button>
      </CardContent>
    </Card>
  );
}
