"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";

/** The six admin areas; the hubs group the pages beneath them. */
const AREAS = [
  { href: "/admin", label: "ראשי", match: (p: string) => p === "/admin" },
  { href: "/admin/catalog", label: "קטלוג", match: (p: string) => p.startsWith("/admin/catalog") },
  { href: "/admin/leads", label: "פניות", match: (p: string) => p.startsWith("/admin/leads") },
  {
    href: "/admin/content",
    label: "תוכן ומדיה",
    match: (p: string) => ["/admin/content", "/admin/media", "/admin/quotes", "/admin/guides", "/admin/projects"].some((x) => p.startsWith(x)),
  },
  {
    href: "/admin/assistant",
    label: "עוזר ומזכיר",
    match: (p: string) => ["/admin/assistant", "/admin/ai", "/admin/telegram"].some((x) => p.startsWith(x)),
  },
  { href: "/admin/settings", label: "הגדרות", match: (p: string) => p.startsWith("/admin/settings") },
] as const;

/**
 * Admin navigation: inline from lg, a drawer behind the menu button on
 * phones. The drawer belongs to the page it was opened on, so any
 * navigation closes it.
 */
export function AdminNav({ logout }: { logout: React.ReactNode }) {
  const pathname = usePathname();
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === pathname;
  const link = (a: (typeof AREAS)[number], drawer: boolean) => {
    const active = a.match(pathname);
    return (
      <Link
        key={a.href}
        href={a.href}
        aria-current={active ? "page" : undefined}
        className={
          drawer
            ? `flex min-h-12 items-center rounded-xl px-4 text-base ${active ? "bg-white/10 font-bold text-gold-bright" : "text-ink-cream-soft hover:bg-white/5"}`
            : `whitespace-nowrap border-b-2 pb-1 pt-1.5 ${active ? "border-gold-bright font-bold text-gold-bright" : "border-transparent text-ink-cream-soft hover:text-ink-cream"}`
        }
      >
        {a.label}
      </Link>
    );
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpenOn(pathname)}
        aria-label="תפריט ניהול"
        aria-expanded={open}
        className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/10 lg:hidden"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M4 7h16M4 12h16M4 17h16" />
        </svg>
      </button>
      <nav aria-label="ניהול" className="hidden items-center gap-5 text-sm lg:flex">
        {AREAS.map((a) => link(a, false))}
      </nav>
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button aria-label="סגירת התפריט" onClick={() => setOpenOn(null)} className="absolute inset-0 bg-black/55" />
          <div className="grainy absolute inset-y-0 start-0 flex w-72 max-w-[85vw] flex-col bg-soil text-ink-cream shadow-2xl">
            <div className="flex items-center justify-between px-4 py-3">
              <span className="font-display text-lg">ניהול המשתלה</span>
              <button onClick={() => setOpenOn(null)} aria-label="סגירת התפריט" className="grid size-11 place-items-center rounded-full hover:bg-white/10">
                ✕
              </button>
            </div>
            <nav aria-label="ניהול" className="flex flex-col gap-1 px-3">
              {AREAS.map((a) => link(a, true))}
            </nav>
            <div className="mt-auto px-7 pb-8">{logout}</div>
          </div>
        </div>
      )}
    </>
  );
}
