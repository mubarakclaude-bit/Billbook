"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";

/** "Sort by" as one plain list. Picking an option reorders the list straight away, keeping any search and filters. */
export function SortSelect({ value, options, name = "sort" }: { value: string; options: (readonly [string, string])[]; name?: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  return (
    <label className="flex items-center gap-2 text-sm text-muted">
      Sort by
      <select
        className="min-h-10 rounded-full border border-[#d1d1d6] bg-white px-3 text-sm font-semibold text-ink"
        value={value}
        onChange={(e) => {
          const next = new URLSearchParams(params);
          next.set(name, e.target.value);
          router.replace(`${path}?${next}`);
        }}
      >
        {options.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
      </select>
    </label>
  );
}
