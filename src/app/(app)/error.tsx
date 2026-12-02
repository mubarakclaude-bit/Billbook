"use client";

import Link from "next/link";

// Shown when a screen or a save fails, most often because the internet dropped
export default function ErrorScreen({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card mx-auto mt-10 max-w-md space-y-4 text-center">
      <h1 className="h2">That did not go through</h1>
      <p className="text-muted">
        Check your internet connection and try again. If you were saving something, look for it in the list first, in case it was saved before the connection dropped.
      </p>
      <div className="flex justify-center gap-2">
        <button type="button" className="btn btn-primary" onClick={reset}>Try again</button>
        <Link className="btn btn-quiet" href="/">Go to Home</Link>
      </div>
    </div>
  );
}
