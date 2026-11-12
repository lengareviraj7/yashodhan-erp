"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { ArrowLeft, Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatDate, formatPaiseINR } from "@/lib/format";
import type { CustomerProfileDTO } from "@/services/customer.service";

interface CustomerStatementPrintClientProps {
  company: {
    companyName: string;
    address: string;
    city: string;
    state: string;
    phone: string;
    gstin: string;
  };
  profile: CustomerProfileDTO;
  autoPrint?: boolean;
}

export function CustomerStatementPrintClient({
  company,
  profile,
  autoPrint = false,
}: CustomerStatementPrintClientProps) {
  const { customer, ledgerEntries, statementSummary } = profile;

  useEffect(() => {
    if (!autoPrint) return;
    const t = setTimeout(() => {
      window.print();
    }, 350);
    return () => clearTimeout(t);
  }, [autoPrint]);

  const exportQs = new URLSearchParams();
  if (statementSummary.fromDate) exportQs.set("from", statementSummary.fromDate);
  if (statementSummary.toDate) exportQs.set("to", statementSummary.toDate);
  const queryStr = exportQs.toString();
  const exportHref = `/api/customers/${customer._id}/statement/export${queryStr ? `?${queryStr}` : ""}`;

  const locationStr = [
    customer.village,
    customer.city,
    customer.district,
    customer.state,
  ]
    .filter(Boolean)
    .join(", ");

  return (
    <div className="min-w-0 space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#E4ECF2] bg-white p-3.5 shadow-[0_1px_2px_rgba(36,52,71,0.04)]">
        <Link
          href={`/customers/${customer._id}?tab=ledger`}
          className="inline-flex min-h-9 items-center gap-1.5 text-xs font-semibold text-[#1B679D] hover:underline"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          Back to {customer.shopName}
        </Link>

        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline">
            <a href={exportHref} download>
              <Download className="h-4 w-4" />
              Export CSV
            </a>
          </Button>
          <Button type="button" size="sm" onClick={() => window.print()}>
            <Printer className="h-4 w-4" />
            Print / Save PDF
          </Button>
        </div>
      </div>

      {/* Printable Statement Sheet */}
      <div className="mx-auto max-w-4xl rounded-xl border border-[#E4ECF2] bg-white p-5 shadow-[0_1px_2px_rgba(36,52,71,0.04)] sm:p-8 print:max-w-none print:rounded-none print:border-0 print:p-0 print:shadow-none">
        {/* Letterhead */}
        <div className="flex flex-col justify-between gap-3 border-b border-[#E4ECF2] pb-4 sm:flex-row">
          <div>
            <h1 className="text-xl font-bold text-[#243447]">
              {company.companyName}
            </h1>
            <p className="mt-0.5 text-xs text-[#718096]">
              {[company.address, company.city, company.state]
                .filter(Boolean)
                .join(", ")}
            </p>
            <p className="text-xs text-[#718096]">
              {company.phone ? `Phone: ${company.phone}` : ""}
              {company.phone && company.gstin ? " • " : ""}
              {company.gstin ? `GSTIN: ${company.gstin}` : ""}
            </p>
          </div>
          <div className="sm:text-right">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#2787C9]">
              Customer Account Statement
            </p>
            <p className="mt-1 text-xs text-[#718096]">
              Period:{" "}
              <strong className="text-[#243447]">
                {statementSummary.fromDate || statementSummary.toDate
                  ? `${statementSummary.fromDate || "Beginning"} to ${statementSummary.toDate || "Today"}`
                  : "All Transactions"}
              </strong>
            </p>
            <p className="text-xs text-[#718096]">
              Generated: {formatDate(new Date())}
            </p>
          </div>
        </div>

        {/* Retailer Details */}
        <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-[#E4ECF2] bg-[#F7FAFC] p-3.5 text-xs sm:grid-cols-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
              Retailer Account
            </p>
            <p className="mt-1 text-sm font-bold text-[#243447]">
              {customer.shopName} ({customer.customerCode})
            </p>
            {customer.ownerName && (
              <p className="text-[#243447]">Owner: {customer.ownerName}</p>
            )}
            <p className="text-[#718096]">Mobile: {customer.phone}</p>
          </div>
          <div className="sm:text-right">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#718096]">
              Address &amp; Closing Balance
            </p>
            {locationStr && <p className="mt-1 text-[#243447]">{locationStr}</p>}
            {customer.address && (
              <p className="text-[#718096]">{customer.address}</p>
            )}
            {customer.gstin && (
              <p className="font-mono text-[#243447]">GSTIN: {customer.gstin}</p>
            )}
            <p className="mt-1 text-sm font-bold text-[#1B679D]">
              Closing Balance: {formatPaiseINR(statementSummary.closingBalancePaise)}
            </p>
          </div>
        </div>

        {/* Statement Table */}
        <div className="mt-5 w-full overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-y border-[#E4ECF2] bg-[#F7FAFC] text-[#718096]">
                <th className="px-2.5 py-2 font-semibold">Date</th>
                <th className="px-2.5 py-2 font-semibold">Particulars</th>
                <th className="px-2.5 py-2 text-right font-semibold">Debit</th>
                <th className="px-2.5 py-2 text-right font-semibold">Credit</th>
                <th className="px-2.5 py-2 text-right font-semibold">
                  Running Balance
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4ECF2]">
              {statementSummary.fromDate && (
                <tr className="bg-[#F7FAFC]/50">
                  <td className="whitespace-nowrap px-2.5 py-2 text-[#718096]">
                    {formatDate(statementSummary.fromDate)}
                  </td>
                  <td className="px-2.5 py-2 font-medium text-[#243447]">
                    Balance Brought Forward
                  </td>
                  <td className="px-2.5 py-2 text-right tabular-nums">—</td>
                  <td className="px-2.5 py-2 text-right tabular-nums">—</td>
                  <td className="whitespace-nowrap px-2.5 py-2 text-right font-bold tabular-nums text-[#243447]">
                    {formatPaiseINR(statementSummary.openingBalancePaise)}
                  </td>
                </tr>
              )}
              {ledgerEntries.length === 0 ? (
                <tr>
                  <td
                    colSpan={5}
                    className="px-3 py-6 text-center text-[#718096]"
                  >
                    No transactions recorded for this period.
                  </td>
                </tr>
              ) : (
                ledgerEntries.map((row) => (
                  <tr key={row._id}>
                    <td className="whitespace-nowrap px-2.5 py-2 text-[#718096]">
                      {formatDate(row.entryDate)}
                    </td>
                    <td className="px-2.5 py-2 text-[#243447]">
                      <span className="font-mono text-[11px] font-semibold text-[#1B679D]">
                        {row.referenceNumber}
                      </span>{" "}
                      — {row.particulars}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#243447]">
                      {row.debitPaise > 0
                        ? formatPaiseINR(row.debitPaise)
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-right tabular-nums text-[#229B70]">
                      {row.creditPaise > 0
                        ? formatPaiseINR(row.creditPaise)
                        : "—"}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-2 text-right font-semibold tabular-nums text-[#243447]">
                      {formatPaiseINR(row.runningBalancePaise)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-[#E4ECF2] bg-[#EAF5FC]/60 font-bold text-[#243447]">
                <td className="px-2.5 py-2.5" colSpan={2}>
                  Period Totals &amp; Closing Balance
                </td>
                <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums">
                  {formatPaiseINR(statementSummary.totalDebitPaise)}
                </td>
                <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-[#229B70]">
                  {formatPaiseINR(statementSummary.totalCreditPaise)}
                </td>
                <td className="whitespace-nowrap px-2.5 py-2.5 text-right tabular-nums text-[#1B679D]">
                  {formatPaiseINR(statementSummary.closingBalancePaise)}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
    </div>
  );
}
