"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

const I = ({ children }: { children: ReactNode }) => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>
);

export const TABS = [
  { href: "/", label: "Overview", icon: <I><path d="M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z" /></I> },
  { href: "/spending", label: "Spending", icon: <I><rect x="3" y="6" width="18" height="13" rx="2.5" /><path d="M3 10.5h18" /></I> },
  { href: "/budgets", label: "Budgets", icon: <I><circle cx="12" cy="12" r="9" /><path d="M12 3v9h9" /></I> },
  { href: "/bills", label: "Bills", icon: <I><rect x="3.5" y="5" width="17" height="15" rx="2.5" /><path d="M3.5 10h17M8 3v4M16 3v4" /></I> },
  { href: "/goals", label: "Goals", icon: <I><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" /></I> },
  { href: "/debts", label: "Debts", icon: <I><path d="M3 7l6 6 4-4 8 8" /><path d="M15 17h6v-6" /></I> },
  { href: "/reports", label: "Reports", icon: <I><path d="M5 20V11M12 20V5M19 20v-7" /></I> },
];

/** On a phone only the first four tabs fit comfortably; the rest sit behind "More". From the md width up all seven show. */
const PRIMARY = 4;

export default function Nav() {
  const path = usePathname();
  const [openAt, setOpenAt] = useState<string | null>(null); // the page the menu was opened on: moving to another page closes it
  const open = openAt === path;
  const setOpen = (v: boolean | ((o: boolean) => boolean)) => setOpenAt((cur) => ((typeof v === "function" ? v(cur === path) : v) ? path : null));
  const wrap = useRef<HTMLDivElement>(null);
  const isActive = (href: string) => (href === "/" ? path === "/" : path.startsWith(href));
  const moreActive = TABS.slice(PRIMARY).some((t) => isActive(t.href));

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpenAt(null); };
    const click = (e: MouseEvent) => { if (wrap.current && !wrap.current.contains(e.target as Node)) setOpenAt(null); };
    document.addEventListener("keydown", key); document.addEventListener("mousedown", click);
    return () => { document.removeEventListener("keydown", key); document.removeEventListener("mousedown", click); };
  }, [open]);

  return (
    <div ref={wrap}>
      {open && (
        <ul id="more-tabs" className="dock-more md:hidden" aria-label="More pages">
          {TABS.slice(PRIMARY).map((t) => (
            <li key={t.href}>
              <Link href={t.href} aria-current={isActive(t.href) ? "page" : undefined}
                className="flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold aria-[current=page]:bg-zinc-200/60 dark:aria-[current=page]:bg-white/10">{t.icon}{t.label}</Link>
            </li>
          ))}
        </ul>
      )}
      <nav aria-label="Main" className="dock flex gap-1">
        {TABS.map((t, i) => (
          <Link key={t.href} href={t.href} aria-current={isActive(t.href) ? "page" : undefined} className={`dock-item ${i >= PRIMARY ? "hidden md:flex" : ""}`}>
            {t.icon}{t.label}
          </Link>
        ))}
        <button type="button" className="dock-item md:hidden" data-active={moreActive && !open ? "true" : undefined} aria-expanded={open} aria-controls="more-tabs" onClick={() => setOpen((o) => !o)}>
          <I><circle cx="5" cy="12" r="1.2" /><circle cx="12" cy="12" r="1.2" /><circle cx="19" cy="12" r="1.2" /></I>More
        </button>
      </nav>
    </div>
  );
}
