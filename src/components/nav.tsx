"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon, icons } from "@/components/icons";
import { InsightsButton } from "@/components/insights-button";
import { logoutAction } from "@/lib/actions";

// Five places, the same on a phone and a computer
const tabs = [
  { href: "/", label: "Home", icon: icons.home, also: [] as string[] },
  { href: "/estimates", label: "Estimates", icon: icons.estimate, also: [] },
  { href: "/stock", label: "Stock", icon: icons.products, also: ["/purchases"] },
  { href: "/reports", label: "Money", icon: icons.money, also: ["/bills", "/expenses"] },
  { href: "/more", label: "More", icon: icons.more, also: ["/customers", "/items", "/calculator", "/studio", "/settings", "/insights"] },
];
const manage = [
  { href: "/insights", label: "Insights", icon: icons.bulb },
  { href: "/customers", label: "Customers", icon: icons.people },
  { href: "/items", label: "Products", icon: icons.products },
  { href: "/calculator", label: "Calculator", icon: icons.ruler },
  { href: "/studio", label: "Window Studio", icon: icons.ruler },
  { href: "/settings", label: "Settings", icon: icons.settings },
];

/**
 * A thin line across the top while the next screen is on its way. The current screen stays in place
 * until the new one is ready, so nothing flashes blank; the line shows the tap was taken.
 */
function useNavigating(here: string): boolean {
  // The address we were on when a link was tapped; once the address changes, we have arrived
  const [leaving, setLeaving] = useState<string | null>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    function onClick(event: MouseEvent) {
      // In-app links cancel the browser's own navigation and move the app themselves, so that is not a reason to skip
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const to = new URL(link.href, location.href);
      const from = location.pathname + location.search;
      if (to.origin !== location.origin || to.pathname.startsWith("/export") || to.pathname + to.search === from) return;
      setLeaving(from);
      clearTimeout(timer);
      // Never leave the line running if a navigation is abandoned
      timer = setTimeout(() => setLeaving(null), 10_000);
    }
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("click", onClick);
      clearTimeout(timer);
    };
  }, []);
  return leaving === here;
}

// A calculator user sees only these
const calcTabs = [
  { href: "/calculator", label: "Calculator", icon: icons.ruler },
  { href: "/studio", label: "Window Studio", icon: icons.ruler },
  { href: "/calculator/saved", label: "Saved", icon: icons.estimate },
];

/** The frame for a calculator user: the calculator, Window Studio, what they saved, and log out. Nothing of the shop. */
function LimitedNav({ name, path, studio }: { name: string; path: string; studio: boolean }) {
  const on = (href: string) => (href === "/calculator" ? path === "/calculator" : path.startsWith(href));
  return (
    <>
      <header className={`sticky top-0 z-20 h-16 ${studio ? "hidden" : "flex"} items-center justify-between bg-canvas/90 px-5 backdrop-blur md:hidden print:hidden`}>
        <Link href="/calculator" aria-label="Bill Book calculator">
          <Image src="/logo.png" alt="Bill Book" width={1120} height={252} priority className="h-6 w-auto" />
        </Link>
        <form action={logoutAction}>
          <button className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-muted">{name} · Log out</button>
        </form>
      </header>
      <nav className={`fixed inset-x-4 bottom-3 z-20 mb-[env(safe-area-inset-bottom)] grid-cols-3 ${studio ? "hidden" : "grid"} gap-1 rounded-full bg-ink p-1.5 shadow-[0_10px_30px_rgba(27,24,23,0.3)] md:hidden print:hidden`}>
        {calcTabs.map((tab) => (
          <Link key={tab.href} href={tab.href} className={`flex flex-col items-center gap-0.5 rounded-full py-2 text-[11px] font-medium transition ${on(tab.href) ? "bg-brand text-white" : "text-white/60"}`}>
            <Icon d={tab.icon} />
            {tab.label}
          </Link>
        ))}
      </nav>
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col bg-white px-4 py-7 md:flex print:hidden">
        <Link href="/calculator" aria-label="Bill Book calculator" className="px-3">
          <Image src="/logo.png" alt="Bill Book" width={1120} height={252} priority className="h-7 w-auto" />
        </Link>
        <nav className="mt-8 space-y-1 font-medium">
          {calcTabs.map((tab) => (
            <Link key={tab.href} href={tab.href} className={`flex items-center gap-3 rounded-full px-4 py-2.5 transition ${on(tab.href) ? "bg-blush font-semibold text-brand-dark" : "text-muted hover:bg-soft"}`}>
              <Icon d={tab.icon} /> {tab.label}
            </Link>
          ))}
        </nav>
        <form action={logoutAction} className="mt-auto">
          <button className="w-full cursor-pointer rounded-full px-4 py-2.5 text-left font-medium text-muted hover:bg-soft">Log out ({name})</button>
        </form>
      </aside>
    </>
  );
}

export function Nav({ tips = false, limited }: { tips?: boolean; /** A calculator user's name: shows their small menu */ limited?: string }) {
  const path = usePathname();
  const query = useSearchParams().toString();
  const navigating = useNavigating(path + (query ? `?${query}` : ""));
  const on = (href: string, also: string[] = []) =>
    href === "/" ? path === "/" : [href, ...also].some((h) => path.startsWith(h));
  // While writing an estimate the tab bar steps aside so the total and Save sit at the thumb
  const editing = /^\/estimates\/(new|\d+\/(edit|bill))/.test(path);
  // Window Studio fills the phone's screen and has its own close button
  const studio = path.startsWith("/studio");
  // Cancel goes back to the estimate being worked on, or to the list for a new one
  const cancelTo = /^\/estimates\/(\d+)\//.exec(path)?.[1];
  if (limited !== undefined) {
    return (
      <>
        {navigating && <div className="nav-progress print:hidden" role="progressbar" aria-label="Loading" />}
        <LimitedNav name={limited} path={path} studio={studio} />
      </>
    );
  }
  const railItem = (active: boolean) =>
    `flex items-center gap-3 rounded-full px-4 py-2.5 transition ${active ? "bg-blush font-semibold text-brand-dark" : "text-muted hover:bg-soft"}`;

  return (
    <>
      {navigating && <div className="nav-progress print:hidden" role="progressbar" aria-label="Loading" />}
      {/* Phone: logo and the main action on top, four tabs at the thumb */}
      <header className={`sticky top-0 z-20 h-16 ${studio ? "hidden" : "flex"} items-center justify-between bg-canvas/90 px-5 backdrop-blur md:hidden print:hidden`}>
        <Link href="/" aria-label="Bill Book home">
          <Image src="/logo.png" alt="Bill Book" width={1120} height={252} priority className="h-6 w-auto" />
        </Link>
        {/* Home has its own New estimate button in the main card */}
        {editing ? (
          <Link href={cancelTo ? `/estimates/${cancelTo}` : "/estimates"} className="flex min-h-11 items-center text-sm font-medium text-muted">Cancel</Link>
        ) : path !== "/" && (
          <div className="flex items-center gap-2">
            {/* On More the Insights button sits here, next to New estimate (Home has its own, with the dot) */}
            {path === "/more" && tips && <InsightsButton />}
            <Link href="/estimates/new" className="btn btn-primary px-4 py-2.5">
              <Icon d={icons.plus} className="h-4 w-4" /> New estimate
            </Link>
          </div>
        )}
      </header>
      <nav className={`fixed inset-x-4 bottom-3 z-20 mb-[env(safe-area-inset-bottom)] grid-cols-5 ${editing || studio ? "hidden" : "grid"} gap-1 rounded-full bg-ink p-1.5 shadow-[0_10px_30px_rgba(27,24,23,0.3)] md:hidden print:hidden`}>
        {tabs.map((tab) => {
          const active = on(tab.href, tab.also);
          return (
            <Link key={tab.href} href={tab.href} className={`flex flex-col items-center gap-0.5 rounded-full py-2 text-[11px] font-medium transition ${active ? "bg-brand text-white" : "text-white/60"}`}>
              <Icon d={tab.icon} />
              {tab.label}
            </Link>
          );
        })}
      </nav>

      {/* Computer: the same places down the side */}
      <aside className="fixed inset-y-0 left-0 z-20 hidden w-64 flex-col bg-white px-4 py-7 md:flex print:hidden">
        <Link href="/" aria-label="Bill Book home" className="px-3">
          <Image src="/logo.png" alt="Bill Book" width={1120} height={252} priority className="h-7 w-auto" />
        </Link>
        <Link href="/estimates/new" className="btn btn-primary mt-8 w-full py-3.5">
          <Icon d={icons.plus} className="h-4 w-4" /> New estimate
        </Link>
        <nav className="mt-6 space-y-1 font-medium">
          {tabs.slice(0, 4).map((tab) => (
            <Link key={tab.href} href={tab.href} className={railItem(on(tab.href, tab.also))}>
              <Icon d={tab.icon} /> {tab.label}
            </Link>
          ))}
          <div className="eyebrow px-4 pt-6 pb-2">Manage</div>
          {manage.map((item) => (
            <Link key={item.href} href={item.href} className={railItem(on(item.href))}>
              <Icon d={item.icon} /> {item.label}
            </Link>
          ))}
        </nav>
        <form action={logoutAction} className="mt-auto">
          <button className="w-full cursor-pointer rounded-full px-4 py-2.5 text-left font-medium text-muted hover:bg-soft">Log out</button>
        </form>
      </aside>
    </>
  );
}
