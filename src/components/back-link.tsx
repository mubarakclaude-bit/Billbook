import Link from "next/link";

/**
 * The way back, the same on every screen: a full 44px tap target, so it never sits cramped against
 * what comes after it. Put the next thing 12px below (space-y-3), or a title 4px below (mt-1).
 */
export function BackLink({ href, children, className = "" }: { href: string; children: React.ReactNode; className?: string }) {
  return (
    <Link href={href} className={`-ml-2 inline-flex min-h-11 items-center gap-1.5 rounded-full px-2 text-sm font-semibold text-muted hover:text-ink print:hidden ${className}`}>
      <span aria-hidden>←</span> {children}
    </Link>
  );
}
