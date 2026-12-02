import Link from "next/link";

const TABS = [
  ["/reports", "Overview"],
  ["/bills", "Money in"],
  ["/expenses", "Money out"],
] as const;

/** Reports, bills and expenses are three views of the same thing: the shop's money. */
export function MoneyTabs({ active }: { active: (typeof TABS)[number][0] }) {
  return (
    <div>
      {/* The tab bar already says where he is, so the title is for screen readers only */}
      <h1 className="sr-only">Money</h1>
      <div className="scroll-row">
        {TABS.map(([href, label]) => (
          <Link key={href} href={href} className={`chip shrink-0 ${active === href ? "border-ink bg-ink text-white" : ""}`}>
            {label}
          </Link>
        ))}
      </div>
    </div>
  );
}
