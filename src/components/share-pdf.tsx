"use client";

import { useEffect, useRef, useState } from "react";

// The sheet is laid out at A4 width on screen (96 dots per inch) before it is photographed
const SHEET_PX = 794;

/** Draws the sheet off-screen at A4 width, as paper, and returns the picture. */
async function photograph(sheetId: string): Promise<HTMLCanvasElement> {
  const source = document.getElementById(sheetId);
  if (!source) throw new Error("Nothing to send");
  const { domToCanvas } = await import("modern-screenshot");
  const holder = document.createElement("div");
  holder.style.cssText = `position:fixed;left:-10000px;top:0;width:${SHEET_PX}px;background:#fff;`;
  const copy = source.cloneNode(true) as HTMLElement;
  copy.removeAttribute("id");
  copy.style.cssText = "box-shadow:none;border-radius:0;margin:0;";
  copy.querySelectorAll("[data-screen-only]").forEach((node) => node.remove());
  holder.appendChild(copy);
  document.body.appendChild(holder);
  try {
    return await domToCanvas(holder, { scale: 2, backgroundColor: "#ffffff" });
  } finally {
    holder.remove();
  }
}

// Estimates, bills and statements all go as a picture since 2026-10-20; a PDF comes from Print / PDF instead
async function makeFile(sheetId: string, filename: string): Promise<File> {
  const canvas = await photograph(sheetId);
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/jpeg", 0.9));
  if (!blob) throw new Error("Could not make the picture");
  return new File([blob], filename, { type: "image/jpeg" });
}

function download(file: File) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(file);
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/**
 * Sends the estimate or bill as a picture through the phone's share sheet, with the picture already attached;
 * the user picks WhatsApp and the contact there. A web page cannot open a WhatsApp chat with a file
 * attached by itself. Where sharing files is not possible (most computers) the picture is downloaded.
 * The picture goes alone, with no text, so no app swaps the picture for the text.
 */
export function ShareSheet({
  sheetId,
  filename,
  label,
  className = "btn btn-primary",
}: {
  sheetId: string;
  filename: string;
  /** Always a JPEG; kept so the places that send one say so */
  format: "jpeg";
  label: string;
  className?: string;
}) {
  const ready = useRef<File | null>(null);
  const [state, setState] = useState<"idle" | "working" | "again" | "saved" | "failed">("idle");

  // The file is made quietly as soon as the page is open, so the tap can go straight to sharing.
  // Phones only allow the share sheet to open directly from a tap, not after a wait.
  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      makeFile(sheetId, filename)
        .then((file) => {
          if (!cancelled) ready.current = file;
        })
        .catch(() => {});
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [sheetId, filename]);

  async function send() {
    try {
      let file = ready.current;
      if (!file) {
        setState("working");
        file = await makeFile(sheetId, filename);
        ready.current = file;
      }
      if (navigator.canShare?.({ files: [file] })) {
        try {
          await navigator.share({ files: [file] });
          setState("idle");
        } catch (problem) {
          setState((problem as Error).name === "NotAllowedError" ? "again" : "idle");
        }
        return;
      }
      download(file);
      setState("saved");
    } catch {
      setState("failed");
    }
  }

  const text = {
    idle: label,
    working: "Getting it ready…",
    again: "Ready: tap to send",
    saved: "Saved to Downloads",
    failed: "Could not make the file. Try Print / PDF",
  }[state];
  return (
    <button type="button" className={className} disabled={state === "working"} onClick={send}>
      {text}
    </button>
  );
}
