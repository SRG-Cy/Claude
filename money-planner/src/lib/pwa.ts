"use client";
import { useSyncExternalStore } from "react";

/** Chrome and Edge offer "install" through this event, once, and only if it is caught early: so it is kept here. */
interface InstallEvent extends Event { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> }
let deferred: InstallEvent | null = null;
let started = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function startPwa(): void {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("beforeinstallprompt", (e) => { e.preventDefault(); deferred = e as InstallEvent; emit(); });
  window.addEventListener("appinstalled", () => { deferred = null; emit(); });
  // The worker is only for a built app: in development it would serve stale files and hide edits.
  if (process.env.NODE_ENV === "production" && "serviceWorker" in navigator) {
    navigator.serviceWorker.register(`/sw.js?v=${process.env.NEXT_PUBLIC_BUILD_ID ?? "dev"}`).catch(() => { /* private mode or blocked: the app works online as before */ });
  }
}

const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
/** True when the browser has offered to install the app and has not been asked yet. */
export const useCanInstall = () => useSyncExternalStore(subscribe, () => deferred !== null, () => false);
export const promptInstall = async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
  const d = deferred;
  if (!d) return "unavailable";
  deferred = null; emit();
  await d.prompt();
  return (await d.userChoice).outcome;
};
export const isStandalone = () => typeof window !== "undefined" && (window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true);
