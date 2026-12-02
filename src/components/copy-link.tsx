"use client";

import { useState } from "react";

/** A calculator user's link, to copy or send on WhatsApp. */
export function CopyLink({ link, name }: { link: string; name: string }) {
  const [copied, setCopied] = useState(false);
  const message = `Hi ${name}, use this link for the CurtainDesk curtain calculator. Sign in with the user name and password I gave you:\n${link}`;
  return (
    <div className="space-y-2">
      <div className="truncate rounded-xl bg-soft px-3 py-2.5 text-sm tabular-nums select-all">{link}</div>
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          className="btn"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(link);
              setCopied(true);
              setTimeout(() => setCopied(false), 2000);
            } catch {
              window.prompt("Copy this link", link);
            }
          }}
        >
          {copied ? "Copied" : "Copy link"}
        </button>
        <a className="btn" href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer">
          Send on WhatsApp
        </a>
      </div>
    </div>
  );
}
