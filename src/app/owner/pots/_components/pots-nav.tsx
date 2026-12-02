"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronDown, Hourglass } from "lucide-react";

/** Everyday tabs, always visible. */
const PRIMARY = [
  ["Overview", "/owner/pots"], ["Allocation", "/owner/pots/allocation"], ["Salary", "/owner/pots/salary"],
  ["Suppliers", "/owner/pots/suppliers"], ["Approvals", "/owner/pots/approvals"],
] as const;
/** Less frequent tabs, tucked under "More". Opens as a second row so nothing is clipped on mobile. */
const MORE = [
  ["GST", "/owner/pots/gst"], ["Profit", "/owner/pots/profit"], ["Transactions", "/owner/pots/transactions"],
  ["Reports", "/owner/pots/reports"], ["Loyalty", "/owner/pots/loyalty"], ["Team", "/owner/pots/team"],
] as const;

/**
 * `pending` maps a tab href to how many items are waiting there, e.g.
 * { "/owner/pots/approvals": 3, "/owner/pots/suppliers": 1 }.
 * A tab with a count shows a pulsing hourglass and the number.
 */
export function PotsNav({ pending = {} }: { pending?: Record<string, number> }) {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const isActive = (href: string) => (href === "/owner/pots" ? path === href : path === href || path.startsWith(`${href}/`));
  const moreActive = MORE.some(([, href]) => isActive(href));
  const morePending = MORE.reduce((n, [, href]) => n + (pending[href] ?? 0), 0);
  const showMore = open || moreActive;

  const pill = (label: string, href: string) => {
    const active = isActive(href);
    const waiting = pending[href] ?? 0;
    return (
      <Link key={href} href={href} aria-current={active ? "page" : undefined}
        className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-medium transition-all ${active ? "border-transparent text-black shadow-[0_0_18px_rgba(212,175,55,0.35)]" : "border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-100"}`}
        style={active ? { background: "var(--color-gold-500)" } : undefined}>
        {label}
        {waiting > 0 ? (
          <span className="inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={active ? { background: "rgba(0,0,0,0.15)" } : { color: "var(--color-gold-500)", background: "rgba(212,175,55,0.12)" }} title={`${waiting} waiting`}>
            <Hourglass className="h-3 w-3 animate-pulse" aria-hidden />{waiting}
          </span>
        ) : null}
      </Link>
    );
  };

  return (
    <nav aria-label="Financial Pots" className="space-y-1.5 text-xs">
      <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
        {PRIMARY.map(([label, href]) => pill(label, href))}
        <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={showMore} aria-controls="pots-more-tabs"
          className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-medium transition-all ${moreActive ? "border-[rgba(212,175,55,0.5)] text-zinc-100" : "border-zinc-800 text-zinc-400 hover:border-zinc-600 hover:text-zinc-100"}`}>
          More
          {!showMore && morePending > 0 ? <span className="rounded-full px-1.5 py-0.5 text-[10px] font-bold" style={{ color: "var(--color-gold-500)", background: "rgba(212,175,55,0.12)" }}>{morePending}</span> : null}
          <ChevronDown className={`h-3.5 w-3.5 transition-transform ${showMore ? "rotate-180" : ""}`} aria-hidden />
        </button>
      </div>
      {showMore ? (
        <div id="pots-more-tabs" className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1 [scrollbar-width:none]">
          {MORE.map(([label, href]) => pill(label, href))}
        </div>
      ) : null}
    </nav>
  );
}