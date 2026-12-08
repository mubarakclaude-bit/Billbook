"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { removePhotoAction, saveLinePhotoAction, savePhotoAction } from "@/lib/actions";
import { photoUrl } from "@/lib/photo-url";

/**
 * Product photos. Every photo has the same 4:3 shape, so lists, estimates and the printed sheet stay tidy
 * and a model is always seen the same way. The phone crops the picture to 4:3 and shrinks it before sending.
 */

export { photoUrl };

/** The empty frame shown where a product has no photo yet. */
function Blank({ className = "" }: { className?: string }) {
  return (
    <span className={`grid aspect-[4/3] place-items-center rounded-xl bg-soft text-muted ${className}`} aria-hidden>
      <svg viewBox="0 0 24 24" width="40%" height="40%" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="5" width="18" height="14" rx="2.5" />
        <circle cx="9" cy="10.5" r="1.6" />
        <path d="m4 17 5-4.5 3.5 3L16 12l4 4" />
      </svg>
    </span>
  );
}

/** A photo in its fixed frame. `className` sets the width; the height follows from the 4:3 shape. */
export function Photo({ id, v, src, alt, className = "", eager = false }: { id?: number; v?: number; src?: string; alt: string; className?: string; eager?: boolean }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src ?? photoUrl(id ?? 0, v ?? 0)} alt={alt} loading={eager ? "eager" : "lazy"} decoding="async" className={`aspect-[4/3] rounded-xl bg-soft object-cover ${className}`} />;
}

/** A small photo that opens full size when tapped, so the customer can see the product properly. */
export function PhotoThumb({ id, v, src, name, className = "w-16" }: { id?: number; v?: number; src?: string; name: string; className?: string }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!open) return;
    const close = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  return (
    <>
      <button type="button" className={`shrink-0 cursor-zoom-in overflow-hidden rounded-xl ${className}`} onClick={() => setOpen(true)} aria-label={`See photo of ${name}`}>
        <Photo id={id} v={v} src={src} alt="" className="w-full" />
      </button>
      {open && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={name} onClick={() => setOpen(false)}>
          <figure className="w-full max-w-lg space-y-3">
            <Photo id={id} v={v} src={src} alt={name} className="w-full rounded-2xl" />
            <figcaption className="text-center text-base font-semibold text-white">{name}</figcaption>
          </figure>
          <button type="button" className="absolute top-4 right-4 grid h-11 w-11 cursor-pointer place-items-center rounded-full bg-white/90 text-2xl leading-none" onClick={() => setOpen(false)} aria-label="Close">×</button>
        </div>
      )}
    </>
  );
}

const WIDTH = 800;
const HEIGHT = 600;

/** Crops the middle of a picture to 4:3 and shrinks it to a small JPEG. */
async function prepare(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const scale = Math.max(WIDTH / bitmap.width, HEIGHT / bitmap.height);
  const w = bitmap.width * scale;
  const h = bitmap.height * scale;
  canvas.getContext("2d")!.drawImage(bitmap, (WIDTH - w) / 2, (HEIGHT - h) / 2, w, h);
  bitmap.close();
  for (const quality of [0.82, 0.7, 0.55]) {
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", quality));
    if (blob && blob.size < 300_000) return blob;
  }
  throw new Error("too big");
}

/** Adds, changes or removes a product's photo, from the phone's gallery or camera. */
export function PhotoField({ id, v: start, name, onChange, className = "col-span-2" }: { id: number; v: number; name: string; onChange?: (v: number) => void; className?: string }) {
  const [v, setV] = useState(start);
  const [error, setError] = useState("");
  const [busy, run] = useTransition();
  const input = useRef<HTMLInputElement>(null);
  const has = v > 0;

  function choose(file?: File) {
    if (!file) return;
    setError("");
    run(async () => {
      try {
        const form = new FormData();
        form.set("id", String(id));
        form.set("photo", await prepare(file), "photo.jpg");
        const result = await savePhotoAction(form);
        if (result.error) setError(result.error);
        else if (result.v) { setV(result.v); onChange?.(result.v); }
      } catch {
        setError("Could not use that photo. Try another one.");
      }
    });
  }

  return (
    <div className={`space-y-2 ${className}`}>
      <span className="label">Photo</span>
      <div className="flex items-end gap-4">
        <button type="button" className="w-44 shrink-0 cursor-pointer overflow-hidden rounded-xl text-left" disabled={busy} onClick={() => input.current?.click()} aria-label={has ? "Change photo" : "Add photo"}>
          {has ? <Photo id={id} v={v} alt={name} className="w-full" /> : <Blank className="w-full" />}
        </button>
        <div className="space-y-1.5 text-sm">
          <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? "Saving…" : has ? "Change photo" : "Add photo"}
          </button>
          {has && !busy && (
            <button type="button" className="link block text-muted" onClick={() => run(async () => { await removePhotoAction(id); setV(-v); onChange?.(-v); })}>
              Remove photo
            </button>
          )}
        </div>
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
      {error && <p className="text-sm font-medium text-brand-dark" role="alert">{error}</p>}
      <p className="text-xs text-muted">Choose from your gallery or take one. It is cropped to the same shape for every product.</p>
    </div>
  );
}

/**
 * The photo of one line while making an estimate: add one from the gallery or camera, change it, or take it off.
 * It belongs to this estimate only and is removed after 3 weeks; the product's own photo (in Products) is not touched.
 * `value` is undefined for the product's photo, "none" for no photo, or the id of a photo added here.
 */
export function LinePhotoControl({ src, onChange }: { src: string | null; onChange: (value: string) => void }) {
  const [error, setError] = useState("");
  const [busy, run] = useTransition();
  const input = useRef<HTMLInputElement>(null);

  function choose(file?: File) {
    if (!file) return;
    setError("");
    run(async () => {
      try {
        const form = new FormData();
        form.set("photo", await prepare(file), "photo.jpg");
        const result = await saveLinePhotoAction(form);
        if (result.id) onChange(result.id);
        else setError(result.error ?? "Could not use that photo.");
      } catch {
        setError("Could not use that photo. Try another one.");
      }
    });
  }

  return (
    <div>
      <span className="label">Photo on this estimate</span>
      <div className="flex items-center gap-4">
        <button type="button" className="w-28 shrink-0 cursor-pointer overflow-hidden rounded-xl" disabled={busy} onClick={() => input.current?.click()} aria-label={src ? "Change photo" : "Add photo"}>
          {src ? <Photo src={src} alt="" className="w-full" /> : <Blank className="w-full" />}
        </button>
        <div className="space-y-1.5 text-sm">
          <button type="button" className="btn" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? "Saving…" : src ? "Change photo" : "Add photo"}
          </button>
          {src && !busy && (
            <button type="button" className="link block text-muted" onClick={() => onChange("none")}>
              Remove photo
            </button>
          )}
        </div>
      </div>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = ""; }} />
      {error && <p className="mt-1 text-sm font-medium text-brand-dark" role="alert">{error}</p>}
      <p className="mt-1 text-xs text-muted">Only for this estimate. It is kept for 3 weeks, then removed; the estimate stays.</p>
    </div>
  );
}

export { Blank as PhotoBlank };
