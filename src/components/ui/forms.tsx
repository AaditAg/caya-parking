"use client";

import { useCallback, useEffect, useId, useRef, useState, type InputHTMLAttributes, type ReactNode } from "react";
import { unstable_isUnrecognizedActionError } from "next/navigation";
import { leaveTo } from "@/lib/leave";
import type { Result } from "@/server/actions";

export function Field({ label, hint, ...props }: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="label">{label}</label>
      <input id={id} className="field" aria-describedby={hint ? `${id}-hint` : undefined} {...props} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-muted">{hint}</p>}
    </div>
  );
}

export const ErrorNote = ({ children }: { children: ReactNode }) =>
  children ? <p role="alert" className="rounded-xl bg-clay-soft px-3 py-2 text-sm font-medium text-danger">{children}</p> : null;

/** Runs a server action with busy and error state. Resolves to true when it worked. */
export function useAction() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const run = useCallback(async <T,>(work: () => Promise<Result<T>>, onDone?: (data: T) => void | Promise<void>, onError?: (code: string, message: string) => boolean): Promise<boolean> => {
    setBusy(true);
    setError("");
    try {
      const result = await work();
      if (result.ok) {
        await onDone?.(result.data);
        return true;
      }
      if (result.code === "SIGNED_OUT") leaveTo("/login");
      if (!onError?.(result.code, result.error)) setError(result.error);
    } catch (e) {
      // A page left open while a new version went live still has the old version's buttons.
      setError(unstable_isUnrecognizedActionError(e) ? "The app has just been updated. Please refresh this page and try again." : "We couldn't reach the server. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
    return false;
  }, []);
  return { busy, error, setError, run };
}

/** A native dialog, so focus is trapped and Escape closes it. */
export function Dialog({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const el = ref.current;
    if (el && !el.open) el.showModal();
  }, []);
  return (
    <dialog ref={ref} aria-labelledby={id} onClose={onClose} className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl bg-paper p-5 text-ink shadow-xl">
      <h2 id={id} className="text-lg font-bold">{title}</h2>
      <div className="mt-3 space-y-4">{children}</div>
    </dialog>
  );
}
