import { useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ChevronDown, Download, FileText } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { LoadState } from "@/components/LoadState";
import { invoicesApi } from "@/api/seller.api";
import { errorMessage } from "@/lib/errors";
import { formatPaise } from "@/lib/money";

export const INVOICES_KEY = ["invoices"];

const dateTime = (value) =>
  new Date(value).toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  });

/**
 * Invoices: a tax invoice for everything the business bought from Yulo — plans, SMS credits and
 * anything Yulo billed it for — newest first, each with its PDF. The owner's alone (routes/access.js).
 */
export default function InvoicesPage() {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: [...INVOICES_KEY, page],
    queryFn: () => invoicesApi.list({ page, limit: 20 }),
    placeholderData: keepPreviousData,
    // A purchase made a moment ago must show: always ask again when the page opens.
    staleTime: 0,
    refetchOnMount: "always",
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold">Invoices</h1>
        <p className="text-sm text-muted-foreground">
          Tax invoices for everything you bought from Yulo. Download any of
          them as a PDF.
        </p>
      </div>
      <LoadState query={query} errorText="Could not load your invoices.">
        {(data) =>
          data.invoices.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-2 p-10 text-center">
                <FileText className="h-8 w-8 text-muted-foreground" aria-hidden="true" />
                <p className="font-semibold">No invoices yet</p>
                <p className="text-sm text-muted-foreground">
                  When you buy a plan or SMS credits, its invoice appears here.
                </p>
              </CardContent>
            </Card>
          ) : (
            <>
              <ul className="space-y-3" aria-label="Invoices">
                {data.invoices.map((inv) => (
                  <InvoiceRow key={inv._id} invoice={inv} />
                ))}
              </ul>
              {data.pages > 1 ? (
                <div className="flex items-center justify-between text-sm">
                  <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
                    Newer
                  </Button>
                  <span className="text-muted-foreground">
                    Page {data.page} of {data.pages}
                  </span>
                  <Button variant="outline" size="sm" disabled={page >= data.pages} onClick={() => setPage((p) => p + 1)}>
                    Older
                  </Button>
                </div>
              ) : null}
            </>
          )
        }
      </LoadState>
    </div>
  );
}

function InvoiceRow({ invoice: i }) {
  const [open, setOpen] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [error, setError] = useState("");

  async function download() {
    setDownloading(true);
    setError("");
    try {
      const blob = await invoicesApi.pdf(i._id);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `invoice-${i.invoiceNumber.replace(/\//g, "-")}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (err) {
      setError(errorMessage(err, "Could not download the invoice."));
    } finally {
      setDownloading(false);
    }
  }

  const cancelled = i.status === "cancelled";
  return (
    <li>
      <Card>
        <CardContent className="p-4">
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setOpen((o) => !o)}
              aria-expanded={open}
              className="flex min-w-0 flex-1 items-center gap-3 text-left"
            >
              <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
              <div className="min-w-0">
                <p className="font-mono text-sm font-semibold">{i.invoiceNumber}</p>
                <p className="truncate text-sm text-muted-foreground">
                  {i.lines.map((l) => l.name).join(", ")} · {dateTime(i.issuedAt)}
                </p>
              </div>
            </button>
            <div className="flex items-center gap-3">
              {cancelled ? <Badge variant="danger">Cancelled</Badge> : i.payment?.status === "unpaid" ? <Badge variant="warn">Unpaid</Badge> : <Badge variant="ok">Paid</Badge>}
              <span className="text-base font-bold tabular-nums">{formatPaise(i.totalPaise)}</span>
              <Button size="sm" variant="outline" onClick={download} disabled={downloading} aria-label={`Download invoice ${i.invoiceNumber}`}>
                <Download aria-hidden="true" /> {downloading ? "…" : "PDF"}
              </Button>
            </div>
          </div>
          {error ? (
            <p role="alert" className="mt-2 text-sm text-brand-maroon">
              {error}
            </p>
          ) : null}
          {open ? (
            <div className="mt-4 space-y-3 border-t pt-4 text-sm">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[480px]">
                  <thead>
                    <tr className="text-left text-xs text-muted-foreground">
                      <th className="pb-1 font-medium">Item</th>
                      <th className="pb-1 font-medium">HSN/SAC</th>
                      <th className="pb-1 text-right font-medium">Qty</th>
                      <th className="pb-1 text-right font-medium">Taxable</th>
                      <th className="pb-1 text-right font-medium">GST</th>
                      <th className="pb-1 text-right font-medium">Amount</th>
                    </tr>
                  </thead>
                  <tbody>
                    {i.lines.map((l, idx) => (
                      <tr key={idx} className="border-t align-top">
                        <td className="py-1.5">
                          {l.name}
                          {l.description ? <div className="text-xs text-muted-foreground">{l.description}</div> : null}
                        </td>
                        <td className="py-1.5">{l.hsnSac || "—"}</td>
                        <td className="py-1.5 text-right tabular-nums">
                          {l.quantity} {l.unit}
                        </td>
                        <td className="py-1.5 text-right tabular-nums">{formatPaise(l.taxablePaise)}</td>
                        <td className="py-1.5 text-right tabular-nums">{l.gstPercent}%</td>
                        <td className="py-1.5 text-right tabular-nums">{formatPaise(l.totalPaise)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <dl className="ml-auto grid max-w-xs grid-cols-2 gap-y-0.5">
                <dt className="text-muted-foreground">Taxable amount</dt>
                <dd className="text-right tabular-nums">{formatPaise(i.taxablePaise)}</dd>
                {i.intraState ? (
                  <>
                    <dt className="text-muted-foreground">CGST</dt>
                    <dd className="text-right tabular-nums">{formatPaise(i.cgstPaise)}</dd>
                    <dt className="text-muted-foreground">SGST</dt>
                    <dd className="text-right tabular-nums">{formatPaise(i.sgstPaise)}</dd>
                  </>
                ) : (
                  <>
                    <dt className="text-muted-foreground">IGST</dt>
                    <dd className="text-right tabular-nums">{formatPaise(i.igstPaise)}</dd>
                  </>
                )}
                <dt className="font-semibold">Total</dt>
                <dd className="text-right font-semibold tabular-nums">{formatPaise(i.totalPaise)}</dd>
              </dl>
              <p className="text-xs text-muted-foreground">
                Sold by {i.supplier.legalName}
                {i.supplier.gstin ? ` · GSTIN ${i.supplier.gstin}` : ""}
                {i.buyer.gstin ? ` · Your GSTIN ${i.buyer.gstin}` : ""}
                {i.payment?.reference ? ` · Payment ref. ${i.payment.reference}` : ""}
              </p>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </li>
  );
}
