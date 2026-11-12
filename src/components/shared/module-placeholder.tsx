import React from "react";
import Link from "next/link";
import { Layers, ArrowLeft, ShieldCheck } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/shared/page-header";

interface ModulePlaceholderProps {
  title: string;
  description: string;
  phaseLabel?: string;
  capabilities: string[];
}

export function ModulePlaceholder({
  title,
  description,
  phaseLabel = "Protected Module",
  capabilities,
}: ModulePlaceholderProps) {
  return (
    <div className="space-y-5">
      <PageHeader
        title={title}
        description={description}
        badge={<Badge variant="default">{phaseLabel}</Badge>}
        actions={
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard">
              <ArrowLeft className="h-4 w-4" />
              Back to Dashboard
            </Link>
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#69B6E6]/40 bg-[#EAF5FC] text-[#2787C9]">
              <Layers className="h-4 w-4" />
            </span>
            Module Workspace Ready
          </CardTitle>
          <CardDescription>
            This route is authenticated on the server, role-verified, and backed by finalized MongoDB schemas.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ul className="space-y-2.5 text-sm text-[#243447]">
            {capabilities.map((cap) => (
              <li key={cap} className="flex items-start gap-2.5">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#2787C9]" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </CardContent>
        <CardFooter className="gap-2 text-xs text-[#718096]">
          <ShieldCheck className="h-4 w-4 text-[#229B70]" />
          <span>No mock or placeholder metrics are displayed here; live operational records render upon rollout.</span>
        </CardFooter>
      </Card>
    </div>
  );
}
