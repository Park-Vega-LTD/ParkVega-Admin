import type { MenuItem } from "@/types/api";

/**
 * Daily stock for dishes (park-vega-services `daily_limit`). Plain functions
 * shared by the menu list and the menu item dialog.
 */

/** Daily limit a new dish starts with, matching the API's default. */
export const DEFAULT_DAILY_LIMIT = 50;
export const MAX_DAILY_LIMIT = 10000;

/** Roles the API lets change `daily_limit`; staff may only toggle availability. */
const STOCK_ROLES = ["pos", "admin", "superadmin"];

export function canEditDailyLimit(role: string | null | undefined): boolean {
  return role != null && STOCK_ROLES.includes(role);
}

/**
 * Whether `role` may delete dishes. The API allows the same roles as for
 * adding and fully editing them; staff may only toggle availability.
 */
export function canDeleteDishes(role: string | null | undefined): boolean {
  return role != null && STOCK_ROLES.includes(role);
}

/**
 * Whether the API serving this item knows about daily stock. Older APIs
 * reject unknown fields, so `daily_limit` is only sent when this is true.
 */
export function hasDailyStock(item: MenuItem): boolean {
  return item.daily_limit !== undefined;
}

/**
 * The "available" switch: on unless staff marked the dish sold out. A dish
 * that is only full for today still shows as switched on.
 */
export function isSwitchedOn(item: MenuItem): boolean {
  return item.manually_sold_out === undefined
    ? item.active
    : !item.manually_sold_out;
}

/**
 * Parses the "Daily limit" field: empty means no limit (null), otherwise a
 * whole number from 0 to {@link MAX_DAILY_LIMIT}.
 */
export function parseDailyLimit(
  input: string,
): { ok: true; value: number | null } | { ok: false; error: string } {
  const text = input.trim();
  if (text === "") return { ok: true, value: null };
  const value = Number(text);
  if (
    !/^\d+$/.test(text) ||
    !Number.isSafeInteger(value) ||
    value > MAX_DAILY_LIMIT
  ) {
    return {
      ok: false,
      error: `Daily limit must be a whole number from 0 to ${MAX_DAILY_LIMIT}, or empty for no limit.`,
    };
  }
  return { ok: true, value };
}

export type StockTone = "ok" | "low" | "out" | "muted";

/**
 * Today's stock line for a dish, e.g. "12 of 50 left today" or
 * "Sold out today". Returns null when the API sends no stock figures.
 */
export function stockLabel(
  item: MenuItem,
): { text: string; tone: StockTone } | null {
  if (!hasDailyStock(item)) return null;
  const limit = item.daily_limit ?? null;
  if (limit === null) return { text: "No daily limit", tone: "muted" };
  const remaining = item.remaining;
  // After an edit the API returns the item without a day's count; the page
  // reload that follows fills it in.
  if (remaining === null || remaining === undefined) {
    return { text: `Limit ${limit} a day`, tone: "muted" };
  }
  if (remaining <= 0) return { text: "Sold out today", tone: "out" };
  return {
    text: `${remaining} of ${limit} left today`,
    tone: remaining <= Math.max(1, Math.ceil(limit * 0.1)) ? "low" : "ok",
  };
}
