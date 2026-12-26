"use client";
import { useEffect } from "react";
import { startPwa } from "../lib/pwa";

/** Starts the install-prompt listener and registers the offline service worker. Renders nothing. */
export default function PwaBoot() {
  useEffect(() => { startPwa(); }, []);
  return null;
}
