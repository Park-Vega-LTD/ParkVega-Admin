"use client";

import * as React from "react";
import { CheckCircle2, Loader2, Trash2, UtensilsCrossed } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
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
import type { Booking } from "@/types/api";

const FOOD_STATUS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  placed: { label: "Placed", variant: "outline" },
  preparing: { label: "Preparing", variant: "secondary" },
  ready: { label: "Ready for pickup", variant: "secondary" },
  collected: { label: "Served", variant: "default" },
  cancelled: { label: "Cancelled", variant: "destructive" },
};

export function FoodStatusBadge({ status }: { status: string }) {
  const meta = FOOD_STATUS[status] ?? { label: status, variant: "outline" as const };
  return <Badge variant={meta.variant}>{meta.label}</Badge>;
}

/**
 * Actions in the booking detail: mark the guests as attended, mark the food
 * add-on as served, and (admins only, temporary) delete the booking.
 */
export function BookingActions({
  booking,
  canDelete,
  onChanged,
  onDeleted,
}: {
  booking: Booking;
  canDelete: boolean;
  onChanged: (booking: Booking) => void;
  onDeleted: (id: string) => void;
}) {
  const [busy, setBusy] = React.useState<"attend" | "food" | "delete" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [confirmOpen, setConfirmOpen] = React.useState(false);
  const [typed, setTyped] = React.useState("");

  const attended = booking.status === "checked_in";
  const canAttend = booking.status === "paid" && (booking.state === undefined || booking.state === "CONFIRMED");
  const food = booking.food_order;
  const foodOpen = food !== null && food.status !== undefined && food.status !== "collected" && food.status !== "cancelled";

  async function run(kind: "attend" | "food" | "delete", action: () => Promise<void>) {
    setBusy(kind);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong. Try again.");
    } finally {
      setBusy(null);
    }
  }

  const markAttended = () =>
    run("attend", async () => {
      await clientFetch(`/api/admin/bookings/${booking.id}/attend`, { method: "POST" });
      onChanged({ ...booking, status: "checked_in", state: "COMPLETED" });
    });

  const markServed = () =>
    run("food", async () => {
      if (!food) return;
      await clientFetch(`/api/food-orders/${food.id}`, {
        method: "PATCH",
        body: JSON.stringify({ status: "collected" }),
      });
      onChanged({ ...booking, food_order: { ...food, status: "collected" } });
    });

  const remove = () =>
    run("delete", async () => {
      await clientFetch(`/api/admin/bookings/${booking.id}`, { method: "DELETE" });
      setConfirmOpen(false);
      onDeleted(booking.id);
    });

  return (
    <section className="mt-4 space-y-3 rounded-lg border border-border p-3">
      <h3 className="text-sm font-semibold">Attendance</h3>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {attended
            ? "Guests have arrived. Their tickets are marked as used."
            : canAttend
              ? "Mark the guests as arrived if they were let in without a ticket scan."
              : booking.status === "paid"
                ? "Tickets are still being issued for this booking."
                : "Only paid bookings can be marked as attended."}
        </p>
        {attended ? (
          <Badge>
            <CheckCircle2 className="mr-1 size-3.5" aria-hidden="true" />
            Attended
          </Badge>
        ) : (
          <Button type="button" size="sm" disabled={!canAttend || busy !== null} onClick={() => void markAttended()}>
            {busy === "attend" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <CheckCircle2 className="size-4" aria-hidden="true" />}
            Mark attended
          </Button>
        )}
      </div>

      {food ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <p className="flex items-center gap-2 text-sm">
            Food order <span className="font-mono">{food.code}</span>
            {food.status ? <FoodStatusBadge status={food.status} /> : null}
          </p>
          {foodOpen ? (
            <Button type="button" size="sm" variant="outline" disabled={busy !== null} onClick={() => void markServed()}>
              {busy === "food" ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : <UtensilsCrossed className="size-4" aria-hidden="true" />}
              Mark served
            </Button>
          ) : null}
        </div>
      ) : null}

      {canDelete ? (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
          <p className="text-xs text-muted-foreground">Temporary: removes this booking for good, for clearing test bookings.</p>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="border-destructive/40 text-destructive hover:bg-destructive/10"
            disabled={busy !== null}
            onClick={() => {
              setTyped("");
              setError(null);
              setConfirmOpen(true);
            }}
          >
            <Trash2 className="size-4" aria-hidden="true" />
            Delete booking
          </Button>
        </div>
      ) : null}

      {error && !confirmOpen ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}

      <AlertDialog open={confirmOpen} onOpenChange={(open) => busy === null && setConfirmOpen(open)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete booking {booking.code}?</AlertDialogTitle>
            <AlertDialogDescription>
              This permanently removes the booking for {booking.full_name || "this guest"}, with its tickets
              {food ? ", food order" : ""} and payment records. It can&apos;t be undone, and any money paid drops out of
              revenue and analytics. No refund is sent.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Label htmlFor="confirm-booking-code">Type the booking code to confirm</Label>
            <Input
              id="confirm-booking-code"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              placeholder={booking.code}
              className="font-mono"
            />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy !== null}>Keep booking</AlertDialogCancel>
            <Button
              type="button"
              className="bg-destructive text-white hover:bg-destructive/90"
              disabled={busy !== null || typed.trim().toUpperCase() !== booking.code.toUpperCase()}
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
