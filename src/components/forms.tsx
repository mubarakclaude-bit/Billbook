"use client";

import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/lib/actions";

type Action = (state: FormState, form: FormData) => Promise<FormState>;

export function ActionForm({
  action,
  className,
  children,
}: {
  action: Action;
  className?: string;
  children: React.ReactNode;
}) {
  const [state, formAction] = useActionState(action, {});
  return (
    <form action={formAction} className={className}>
      {children}
      <Message state={state} />
    </form>
  );
}

export function Message({ state }: { state: FormState }) {
  if (state.error) {
    return (
      <p role="alert" className="col-span-full mt-1 text-sm font-medium text-brand-dark">
        {state.error}
      </p>
    );
  }
  if (state.ok) return <p className="col-span-full mt-1 text-sm font-medium text-good">{state.ok}</p>;
  return null;
}

export function Submit({
  children,
  className = "btn btn-primary",
  confirm,
}: {
  children: React.ReactNode;
  className?: string;
  confirm?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      className={className}
      onClick={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      {pending ? "Saving…" : children}
    </button>
  );
}

export function PrintButton({ className = "btn" }: { className?: string }) {
  return (
    <button type="button" className={className} onClick={() => window.print()}>
      Print / PDF
    </button>
  );
}

/** Fills a hidden field with the browser's timezone so "today" matches the shop's clock. */
export function TimezoneField() {
  return (
    <input
      type="hidden"
      name="timezone"
      ref={(el) => {
        if (el) el.value = Intl.DateTimeFormat().resolvedOptions().timeZone;
      }}
    />
  );
}
