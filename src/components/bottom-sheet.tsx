"use client";

import { useEffect, useState } from "react";

/**
 * How much of the bottom of the screen the phone's own keyboard is covering, in pixels (0 when it is closed).
 * Anything pinned to the bottom uses this to sit just above the keyboard instead of behind it.
 */
export function useKeyboardInset(): number {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const view = window.visualViewport;
    if (!view) return;
    const update = () => setInset(Math.max(Math.round(window.innerHeight - view.height - view.offsetTop), 0));
    update();
    view.addEventListener("resize", update);
    view.addEventListener("scroll", update);
    return () => {
      view.removeEventListener("resize", update);
      view.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

/**
 * A panel that slides up over the page for one small job (pick a product, type a quantity).
 * On a phone it sits at the bottom, within reach of the thumb, and rises above the keyboard when one is open;
 * on a computer it is a centred box.
 */
export function BottomSheet({ title, onClose, children, action }: { title: string; onClose: () => void; children: React.ReactNode; action?: React.ReactNode }) {
  const keyboard = useKeyboardInset();
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => event.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    // The page behind must not scroll while the sheet is open
    const before = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = before;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center md:items-center" style={{ paddingBottom: keyboard }} role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="absolute inset-0 cursor-default bg-black/40" aria-label="Close" onClick={onClose} />
      <div
        className="relative w-full overflow-y-auto rounded-t-[1.75rem] bg-canvas px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))] md:max-w-md md:rounded-[1.75rem] md:pb-4"
        style={{ maxHeight: `calc(92dvh - ${keyboard}px)` }}
      >
        <div className="mx-auto mb-3 h-1 w-9 rounded-full bg-[#c7c7cc] md:hidden" />
        <div className="mb-3 flex items-center justify-between gap-3">
          <h2 className="truncate text-lg font-bold">{title}</h2>
          {action ?? (
            <button type="button" className="shrink-0 cursor-pointer text-sm font-semibold text-muted" onClick={onClose}>
              Close
            </button>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}
