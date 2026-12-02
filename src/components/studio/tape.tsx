"use client";

import { useEffect, useRef } from "react";
import css from "./studio.module.css";

// Only a smallest size; there is no largest. A tape starts at a comfortable length and grows as it is slid.
export const SCALE = {
  in: { min: 6, px: 6, w: 240, h: 120, label: 12, mid: 6, every: 1 },
  cm: { min: 15, px: 2.4, w: 600, h: 300, label: 50, mid: 10, every: 2 },
} as const;

/** A slide faster than this many pixels a millisecond counts whole numbers only */
const FAST = 0.35;
const tenth = (n: number) => Math.round(n * 10) / 10;

/** A measuring tape built into the edge of the 3D frame: slide it to set the width (along the bottom) or height (up the side). */
export function Tape({
  vertical,
  unit,
  value,
  shown,
  onChange,
  onEdit,
}: {
  vertical: boolean;
  unit: "in" | "cm";
  value: number;
  /** The size as typed, for the reading on the tape */
  shown: string;
  onChange: (value: number) => void;
  /** Tapping the reading asks to type the size */
  onEdit: () => void;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const setRef = useRef<(value: number) => void>(() => {});
  const lastRef = useRef(Number.NaN);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    valueRef.current = value;
    onChangeRef.current = onChange;
  });

  useEffect(() => {
    const scroll = scrollRef.current;
    if (!scroll) return;
    const s = SCALE[unit];
    let max = 0;
    let pad = 0;
    let syncing = false;
    let frame = 0;

    function draw() {
      const length = (max - s.min) * s.px + pad * 2;
      let marks = "";
      for (let v = s.min; v <= max; v++) {
        if (v % s.every) continue;
        const p = pad + (vertical ? max - v : v - s.min) * s.px;
        const big = v % s.label === 0;
        const len = big ? 13 : v % s.mid === 0 ? 8 : 4;
        const color = big ? "rgba(28,28,30,.72)" : "rgba(28,28,30,.26)";
        marks += vertical
          ? `<line x1="${48 - len}" y1="${p}" x2="48" y2="${p}" stroke="${color}"/>` + (big ? `<text x="${45 - len}" y="${p + 3.5}" text-anchor="end" font-size="9" font-weight="650" fill="rgba(28,28,30,.55)">${v}</text>` : "")
          : `<line x1="${p}" y1="${44 - len}" x2="${p}" y2="44" stroke="${color}"/>` + (big ? `<text x="${p}" y="${40 - len}" text-anchor="middle" font-size="9" font-weight="650" fill="rgba(28,28,30,.55)">${v}</text>` : "");
      }
      scroll!.innerHTML = `<svg width="${vertical ? 48 : length}" height="${vertical ? length : 44}" aria-hidden="true">${marks}</svg>`;
    }
    // Sliding near the far end lengthens the tape, so there is always more
    function grow(v: number) {
      max = Math.ceil((Math.max(max, v) * 1.5) / s.label) * s.label;
      draw();
      set(v);
    }
    function set(value: number) {
      const v = Math.max(tenth(value), s.min);
      if (v > max - s.label) return grow(v);
      lastRef.current = v;
      syncing = true;
      if (vertical) scroll!.scrollTop = (max - v) * s.px;
      else scroll!.scrollLeft = (v - s.min) * s.px;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => (frame = requestAnimationFrame(() => (syncing = false))));
    }
    function build() {
      pad = (vertical ? scroll!.clientHeight : scroll!.clientWidth) / 2;
      const v = valueRef.current || s.min;
      max = Math.max(vertical ? s.h : s.w, Math.ceil((v * 1.6) / s.label) * s.label);
      draw();
      set(v);
    }
    // A quick slide counts whole numbers; slowing down brings in tenths, so an exact size is easy to reach.
    // When a quick slide ends, the size settles on the whole number it stopped at.
    let lastRaw = Number.NaN;
    let lastTime = 0;
    let speed = 0;
    let peak = 0;
    let idle: ReturnType<typeof setTimeout> | undefined;
    function settle() {
      speed = 0;
      lastRaw = Number.NaN;
      if (peak > FAST) {
        const whole = Math.max(Math.round(lastRef.current), s.min);
        if (whole !== lastRef.current) {
          set(whole);
          onChangeRef.current(whole);
        }
      }
      peak = 0;
    }
    function onScroll() {
      if (syncing) return;
      const raw = Math.max(vertical ? max - scroll!.scrollTop / s.px : s.min + scroll!.scrollLeft / s.px, s.min);
      const now = performance.now();
      if (!Number.isNaN(lastRaw) && now > lastTime) {
        // How fast the finger is moving the tape, in screen pixels per millisecond
        speed = speed * 0.6 + ((Math.abs(raw - lastRaw) * s.px) / (now - lastTime)) * 0.4;
        peak = Math.max(peak, speed);
      }
      lastRaw = raw;
      lastTime = now;
      clearTimeout(idle);
      idle = setTimeout(settle, 160);
      const v = speed > FAST ? Math.round(raw) : tenth(raw);
      if (v === lastRef.current) return;
      // A small tick of vibration for every whole step, firmer on the marked ones (phones that allow it)
      if (Math.floor(v) !== Math.floor(lastRef.current)) {
        const whole = Math.floor(v);
        try {
          navigator.vibrate?.(whole % s.label === 0 ? 16 : whole % s.mid === 0 ? 9 : 4);
        } catch {}
      }
      lastRef.current = v;
      onChangeRef.current(v);
      if (v > max - s.label * 2) grow(v);
    }
    setRef.current = set;
    build();
    scroll.addEventListener("scroll", onScroll, { passive: true });
    const observer = new ResizeObserver(build);
    observer.observe(scroll);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(idle);
      observer.disconnect();
      scroll.removeEventListener("scroll", onScroll);
    };
  }, [unit, vertical]);

  // A size changed elsewhere (a swipe, another room) moves the tape to it
  useEffect(() => {
    if (Math.max(tenth(value), SCALE[unit].min) !== lastRef.current) setRef.current(value || SCALE[unit].min);
  }, [value, unit]);

  return (
    <div className={`${css.glass} ${css.tape} ${vertical ? css.htape : css.wtape}`}>
      <div className={css.scroll} ref={scrollRef} />
      <div className={css.needle} />
      <button type="button" className={css.read} onClick={onEdit} aria-label={`${vertical ? "Height" : "Width"} ${shown || "not set"}. Tap to type the exact size`}>
        {shown || "–"}
        {!vertical && <i>{unit}</i>}
      </button>
      <div className={css.tag}>{vertical ? "Height" : "Width"}</div>
    </div>
  );
}
