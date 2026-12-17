"use client";

import * as React from "react";

/**
 * Per-browser settings for the counter screen. Kept in memory as well, so a
 * blocked localStorage only means the setting is forgotten on reload.
 */
const memory = new Map<string, boolean>();
const listeners = new Set<() => void>();

function readSetting(key: string): boolean {
  if (memory.has(key)) return memory.get(key)!;
  try {
    return window.localStorage.getItem(key) === "on";
  } catch {
    return false;
  }
}

function writeSetting(key: string, on: boolean) {
  memory.set(key, on);
  try {
    window.localStorage.setItem(key, on ? "on" : "off");
  } catch {
    // Private mode or blocked storage.
  }
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useStoredToggle(key: string): [boolean, (on: boolean) => void] {
  const on = React.useSyncExternalStore(
    subscribe,
    () => readSetting(key),
    () => false,
  );
  const update = React.useCallback((next: boolean) => writeSetting(key, next), [key]);
  return [on, update];
}

/** Kitchen orders: three rising notes, loud enough to hear over a busy counter. */
export const ORDER_CHIME = [880, 1175, 1568] as const;

/** New paid bookings: a "ding-dong" played twice, so staff can tell them apart. */
export const BOOKING_CHIME = [1047, 784, 1047, 784] as const;

/**
 * A chime made with Web Audio, so there's no sound file to ship.
 * Browsers only let a page make sound after the user interacts with it, so
 * the context is created or resumed from a tap (`unlock`). `ready` is false
 * until that has happened since the page loaded.
 *
 * `notes` are the tones in Hz, played one after another; pass a module-level
 * constant so the callback stays stable.
 */
export function useChime(notes: readonly number[] = ORDER_CHIME) {
  const ctxRef = React.useRef<AudioContext | null>(null);
  const [ready, setReady] = React.useState(false);

  const unlock = React.useCallback(async () => {
    try {
      ctxRef.current ??= new AudioContext();
      await ctxRef.current.resume();
      setReady(ctxRef.current.state === "running");
    } catch {
      setReady(false);
    }
  }, []);

  const play = React.useCallback(() => {
    const ctx = ctxRef.current;
    if (!ctx || ctx.state !== "running") return;
    const start = ctx.currentTime;
    notes.forEach((frequency, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.value = frequency;
      const t = start + index * 0.18;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.5, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.4);
    });
  }, [notes]);

  // After a reload the context starts locked; the first tap anywhere unlocks it.
  React.useEffect(() => {
    const onGesture = () => void unlock();
    window.addEventListener("pointerdown", onGesture, { once: true });
    window.addEventListener("keydown", onGesture, { once: true });
    return () => {
      window.removeEventListener("pointerdown", onGesture);
      window.removeEventListener("keydown", onGesture);
    };
  }, [unlock]);

  React.useEffect(() => () => void ctxRef.current?.close(), []);

  return { ready, unlock, play };
}

