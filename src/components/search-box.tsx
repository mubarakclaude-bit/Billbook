"use client";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useRef, useState, useTransition } from "react";

/**
 * The search box for a list: results update as you type (after a short pause), nothing to press.
 * Filters and dates already chosen are kept; the list goes back to its first page.
 */
export function SearchBox({ placeholder, param = "q" }: { placeholder: string; param?: string }) {
  const router = useRouter();
  const path = usePathname();
  const params = useSearchParams();
  const current = params.get(param) ?? "";
  const [text, setText] = useState(current);
  const [pending, start] = useTransition();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // The address changed from outside (a chip, Back): follow it
  const [seen, setSeen] = useState(current);
  if (current !== seen) {
    setSeen(current);
    setText(current);
  }

  function go(value: string) {
    const next = new URLSearchParams(params.toString());
    if (value.trim()) next.set(param, value.trim());
    else next.delete(param);
    next.delete("page");
    start(() => router.replace(`${path}${next.size ? `?${next}` : ""}`, { scroll: false }));
  }

  function change(value: string) {
    setText(value);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => go(value), 250);
  }

  return (
    <form role="search" className="relative" onSubmit={(e) => { e.preventDefault(); clearTimeout(timer.current); go(text); }}>
      <input
        className="input rounded-full pr-11"
        type="search"
        enterKeyHint="search"
        autoComplete="off"
        placeholder={placeholder}
        aria-label={placeholder}
        value={text}
        onChange={(e) => change(e.target.value)}
      />
      {text ? (
        <button type="button" className="absolute top-1/2 right-2 grid h-8 w-8 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-xl leading-none text-muted" aria-label="Clear search" onClick={() => { setText(""); go(""); }}>
          ×
        </button>
      ) : (
        pending && <span className="absolute top-1/2 right-4 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-line border-t-brand" aria-hidden />
      )}
    </form>
  );
}
