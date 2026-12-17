"use client";

import * as React from "react";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";

import { clientFetch } from "@/lib/api.client";
import { cn, formatNaira } from "@/lib/utils";
import type { Booking } from "@/types/api";

import { BOOKING_CHIME, useChime, useStoredToggle } from "./alert-sound";

/** How often the console checks for new bookings, also while the tab is hidden. */
export const BOOKING_POLL_MS = 30_000;

/** Statuses that mean the guest has paid: the moment staff should hear about. */
const PAID_STATUSES: ReadonlySet<Booking["status"]> = new Set(["paid", "checked_in"]);

/**
 * Calls `onNew` with bookings that become paid after the first load, so
 * opening the console doesn't alert for bookings that were already paid.
 */
function useNewPaidBookings(bookings: Booking[] | undefined, onNew: (fresh: Booking[]) => void) {
  const seen = React.useRef<Set<string> | null>(null);
  const onNewRef = React.useRef(onNew);
  React.useEffect(() => {
    onNewRef.current = onNew;
  });

  React.useEffect(() => {
    if (!bookings) return;
    const paid = bookings.filter((booking) => PAID_STATUSES.has(booking.status));
    if (!seen.current) {
      seen.current = new Set(paid.map((booking) => booking.id));
      return;
    }
    const ids = seen.current;
    const fresh = paid.filter((booking) => !ids.has(booking.id));
    fresh.forEach((booking) => ids.add(booking.id));
    if (fresh.length > 0) onNewRef.current(fresh);
  }, [bookings]);
}

/** Shows "(2) New bookings" in the tab title until the console is looked at. */
function useTitleCount(count: number, clear: () => void) {
  React.useEffect(() => {
    if (count === 0) return;
    const original = document.title;
    document.title = `(${count}) New booking${count === 1 ? "" : "s"} · ${original}`;
    return () => {
      document.title = original;
    };
  }, [count]);

  React.useEffect(() => {
    const onSeen = () => {
      if (document.visibilityState === "visible" && document.hasFocus()) clear();
    };
    window.addEventListener("focus", onSeen);
    document.addEventListener("visibilitychange", onSeen);
    return () => {
      window.removeEventListener("focus", onSeen);
      document.removeEventListener("visibilitychange", onSeen);
    };
  }, [clear]);
}

/**
 * New-booking alerts for the admin console: checks for newly paid bookings
 * every {@link BOOKING_POLL_MS}, shows a toast, and plays a chime when the
 * bell is on. The bell is a per-browser setting (off by default), and its tap
 * is the gesture browsers need before a page may play sound. Rendered in the
 * top bar for roles that can open the bookings section.
 */
export function BookingAlerts() {
  const router = useRouter();
  const pathname = usePathname();

  const bookings = useQuery({
    queryKey: ["admin-booking-alerts"],
    queryFn: () => clientFetch<Booking[]>("/api/bookings"),
    refetchInterval: BOOKING_POLL_MS,
    // The front desk is often on another tab or window; keep checking.
    refetchIntervalInBackground: true,
  });

  const [soundOn, setSoundOn] = useStoredToggle("booking-sound");
  const chime = useChime(BOOKING_CHIME);
  const [unseen, setUnseen] = React.useState(0);
  const clearUnseen = React.useCallback(() => setUnseen(0), []);
  useTitleCount(unseen, clearUnseen);

  useNewPaidBookings(bookings.data, (fresh) => {
    if (soundOn) chime.play();
    if (document.visibilityState !== "visible" || !document.hasFocus()) {
      setUnseen((count) => count + fresh.length);
    }
    // The bookings table is rendered on the server; show the new rows.
    if (pathname === "/admin/bookings") router.refresh();
    const message =
      fresh.length === 1
        ? `New booking ${fresh[0].code} · ${fresh[0].full_name} · ${formatNaira(fresh[0].total)}`
        : `${fresh.length} new bookings: ${fresh.map((booking) => booking.code).join(", ")}`;
    toast.success(message, {
      duration: 15_000,
      action:
        pathname === "/admin/bookings"
          ? undefined
          : { label: "View", onClick: () => router.push("/admin/bookings") },
    });
  });

  const blocked = soundOn && !chime.ready;
  const label = !soundOn
    ? "Turn on sound for new bookings"
    : blocked
      ? "Sound for new bookings is on. Tap anywhere on the page to allow it"
      : "Sound for new bookings is on. Click to turn it off";

  return (
    <button
      type="button"
      onClick={() => {
        const on = !soundOn;
        setSoundOn(on);
        // This click is the gesture browsers need before playing sound.
        if (on) void chime.unlock().then(chime.play);
      }}
      aria-pressed={soundOn}
      aria-label={label}
      title={label}
      className={cn(
        "relative grid size-10 shrink-0 place-items-center rounded-xl border bg-card",
        soundOn
          ? "border-primary text-primary-ink"
          : "border-border text-muted-foreground hover:text-foreground",
      )}
    >
      {soundOn ? <Bell className="size-4" aria-hidden="true" /> : <BellOff className="size-4" aria-hidden="true" />}
      {blocked ? (
        <span className="absolute -right-0.5 -top-0.5 size-2.5 rounded-full bg-destructive" aria-hidden="true" />
      ) : null}
    </button>
  );
}
