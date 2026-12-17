"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Loader2, Search, Trash2 } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { clientFetch } from "@/lib/api.client";
import { todayWat } from "@/lib/admin-types";
import { formatNaira } from "@/lib/utils";

/**
 * TEMPORARY superadmin tool. Set to false to hide it; the backend has a
 * matching switch, BULK_DELETE_ENABLED in admin.controller.ts.
 */
export const BULK_DELETE_ENABLED = true;

interface Row {
  id: string;
  code: string | null;
  full_name: string | null;
  email: string | null;
  status: string;
  visit_date: string;
  created_at: string;
  total: number;
}

interface Preview {
  bookings: Row[];
  total: number;
  limit: number;
}

const CONFIRM_WORD = "DELETE";

function shortDateTime(value: string): string {
  const d = new Date(value);
  return Number.isNaN(d.getTime())
    ? value
    : d.toLocaleString("en-NG", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

/**
 * Finds bookings by the date they were made or their visit date, lets the
 * superadmin untick any to keep, then permanently deletes the rest.
 */
export function BulkDeleteBookings() {
  const router = useRouter();
  const today = todayWat();
  const [from, setFrom] = React.useState(today);
  const [to, setTo] = React.useState(today);
  const [by, setBy] = React.useState<"created" | "visit">("created");
  const [preview, setPreview] = React.useState<Preview | null>(null);
  const [chosen, setChosen] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState<"find" | "delete" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");

  if (!BULK_DELETE_ENABLED) return null;

  async function find() {
    setBusy("find");
    setError(null);
    setResult(null);
    try {
      const data = await clientFetch<Preview>(`/api/admin/bulk-delete/bookings?from=${from}&to=${to}&by=${by}`);
      setPreview(data);
      setChosen(new Set(data.bookings.map((b) => b.id)));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't load bookings.");
    } finally {
      setBusy(null);
    }
  }

  async function remove() {
    setBusy("delete");
    setError(null);
    try {
      const res = await clientFetch<{ deleted: number; failed: { id: string; message: string }[] }>(
        "/api/admin/bulk-delete/bookings",
        { method: "POST", body: JSON.stringify({ ids: [...chosen] }) },
      );
      setConfirmOpen(false);
      setPreview(null);
      setChosen(new Set());
      setResult(
        `Deleted ${res.deleted} booking${res.deleted === 1 ? "" : "s"}.` +
          (res.failed.length > 0 ? ` ${res.failed.length} couldn't be deleted: ${res.failed[0].message}` : ""),
      );
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Delete failed.");
    } finally {
      setBusy(null);
    }
  }

  const rows = preview?.bookings ?? [];
  const allChosen = rows.length > 0 && chosen.size === rows.length;
  const toggle = (id: string) =>
    setChosen((set) => {
      const next = new Set(set);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <section className="space-y-4 rounded-2xl border border-destructive/40 bg-destructive/5 p-5">
      <div>
        <h2 className="flex items-center gap-2 text-lg font-semibold text-destructive">
          <Trash2 className="size-5" aria-hidden="true" />
          Bulk delete bookings
          <span className="rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-semibold">Temporary · superadmin only</span>
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Find bookings by date, untick any to keep, then delete the rest for good, with their tickets, food orders and
          payment records. This can&apos;t be undone and sends no refunds.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1">
          <Label htmlFor="bulk-by">Date to filter on</Label>
          <select
            id="bulk-by"
            value={by}
            onChange={(e) => setBy(e.target.value as "created" | "visit")}
            className="h-10 rounded-lg border border-border bg-card px-3 text-sm"
          >
            <option value="created">Booked on</option>
            <option value="visit">Visit date</option>
          </select>
        </div>
        <div className="space-y-1">
          <Label htmlFor="bulk-from">From</Label>
          <Input id="bulk-from" type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="h-10 w-auto" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="bulk-to">To</Label>
          <Input id="bulk-to" type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="h-10 w-auto" />
        </div>
        <Button type="button" variant="outline" disabled={busy !== null || !from || !to} onClick={() => void find()}>
          {busy === "find" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Search className="size-4" aria-hidden="true" />}
          Find bookings
        </Button>
      </div>

      {error && !confirmOpen ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {result ? <p className="text-sm font-medium text-foreground">{result}</p> : null}

      {preview ? (
        rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">No bookings in these dates.</p>
        ) : (
          <div className="space-y-3">
            {preview.total > rows.length ? (
              <p className="text-sm text-muted-foreground">
                Showing the newest {rows.length} of {preview.total}. Delete these, then search again for the rest.
              </p>
            ) : null}
            <div className="max-h-80 overflow-auto rounded-xl border border-border bg-card">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-card text-left text-xs text-muted-foreground">
                  <tr className="border-b border-border">
                    <th className="p-2">
                      <Checkbox
                        aria-label="Select all"
                        checked={allChosen}
                        onCheckedChange={(v) => setChosen(v === true ? new Set(rows.map((r) => r.id)) : new Set())}
                      />
                    </th>
                    <th className="p-2">Code</th>
                    <th className="p-2">Name</th>
                    <th className="p-2">Booked on</th>
                    <th className="p-2">Visit date</th>
                    <th className="p-2">Status</th>
                    <th className="p-2 text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} className="border-b border-border last:border-0">
                      <td className="p-2">
                        <Checkbox aria-label={`Select ${r.code ?? r.id}`} checked={chosen.has(r.id)} onCheckedChange={() => toggle(r.id)} />
                      </td>
                      <td className="p-2 font-mono">{r.code ?? "—"}</td>
                      <td className="p-2">
                        {r.full_name || "—"}
                        {r.email ? <span className="block text-xs text-muted-foreground">{r.email}</span> : null}
                      </td>
                      <td className="p-2 text-muted-foreground">{shortDateTime(r.created_at)}</td>
                      <td className="p-2">{r.visit_date}</td>
                      <td className="p-2">{r.status.replace(/_/g, " ").toLowerCase()}</td>
                      <td className="p-2 text-right tabular-nums">{formatNaira(r.total)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Button
              type="button"
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={busy !== null || chosen.size === 0}
              onClick={() => {
                setTyped("");
                setError(null);
                setConfirmOpen(true);
              }}
            >
              <Trash2 className="size-4" aria-hidden="true" />
              Delete {chosen.size} selected
            </Button>
          </div>
        )
      ) : null}

      <AlertDialog open={confirmOpen} onOpenChange={(open) => busy === null && setConfirmOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Delete {chosen.size} booking{chosen.size === 1 ? "" : "s"} for good?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Their tickets, food orders and payment records go too. This can&apos;t be undone, the money drops out of
              revenue and analytics, and no refunds are sent.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="bulk-confirm">Type {CONFIRM_WORD} to confirm</Label>
            <Input id="bulk-confirm" value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy !== null}>Keep them</AlertDialogCancel>
            <Button
              type="button"
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={busy !== null || typed.trim().toUpperCase() !== CONFIRM_WORD}
              onClick={() => void remove()}
            >
              {busy === "delete" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <Trash2 className="size-4" aria-hidden="true" />}
              Delete for good
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
