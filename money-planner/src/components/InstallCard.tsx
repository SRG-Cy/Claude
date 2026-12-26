"use client";
import { useState } from "react";
import { isStandalone, promptInstall, useCanInstall } from "../lib/pwa";
import { Btn, Card } from "./ui";

export default function InstallCard() {
  const can = useCanInstall();
  const [result, setResult] = useState<string | null>(null);
  const installed = isStandalone();
  return (
    <Card title="Install on this device">
      {installed ? (
        <p className="text-sm">Spendable is installed and running as an app on this device.</p>
      ) : (
        <>
          <p className="mb-3 text-sm text-zinc-600 dark:text-zinc-400">Install Spendable to open it from your home screen or desktop, full screen, and use it with no connection. Your data stays on this device.</p>
          {can ? (
            <Btn onClick={async () => { const r = await promptInstall(); setResult(r === "accepted" ? "Installing…" : r === "dismissed" ? "No problem. You can install it later from here." : null); }}>Install Spendable</Btn>
          ) : (
            <ul className="list-disc space-y-1 pl-5 text-sm text-zinc-600 dark:text-zinc-400">
              <li>iPhone or iPad (Safari): tap Share, then Add to Home Screen.</li>
              <li>Android or desktop Chrome and Edge: open the browser menu and choose Install app (or Add to Home screen).</li>
            </ul>
          )}
          {result && <p role="status" className="mt-2 text-sm">{result}</p>}
        </>
      )}
    </Card>
  );
}
