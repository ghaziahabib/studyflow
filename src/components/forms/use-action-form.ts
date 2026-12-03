"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import type { ActionResult } from "@/lib/actions/result";

/**
 * Submits a form to a Server Action and reports the outcome. A success toast
 * is shown only when the action returns ok: true, which actions return only
 * after the database confirmed the write. Field errors stay on the form, and
 * inputs are not reset on failure.
 */
export function useActionForm<T>(
  action: (formData: FormData) => Promise<ActionResult<T>>,
  { onSuccess }: { onSuccess?: (result: Extract<ActionResult<T>, { ok: true }>) => void } = {},
) {
  const [pending, startTransition] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    startTransition(async () => {
      try {
        const result = await action(formData);
        if (!result) return; // the action redirected; Next is navigating
        if (result.ok) {
          setErrors({});
          notifySuccess(result);
          onSuccess?.(result);
        } else {
          setErrors(result.fieldErrors ?? {});
          toast.error(result.error);
        }
      } catch (error) {
        // redirect() from an action is delivered as a thrown control-flow
        // signal; let Next handle it.
        if (isNextRedirect(error)) throw error;
        toast.error("Something went wrong. Check your connection and try again.");
      }
    });
  }

  return { onSubmit, pending, errors, setErrors };
}

/** Runs a one-off action (delete, status change) with the same toast rules. */
export function useAction() {
  const [pending, startTransition] = useTransition();

  function run<T>(action: () => Promise<ActionResult<T>>, onSuccess?: () => void) {
    startTransition(async () => {
      try {
        const result = await action();
        if (!result) return; // the action redirected; Next is navigating
        if (result.ok) {
          notifySuccess(result);
          onSuccess?.();
        } else {
          toast.error(result.error);
        }
      } catch (error) {
        if (isNextRedirect(error)) throw error;
        toast.error("Something went wrong. Check your connection and try again.");
      }
    });
  }

  return { run, pending };
}

function notifySuccess(result: { message: string; warning?: string }) {
  if (result.warning) toast.warning(result.message, { description: result.warning, duration: 8000 });
  else toast.success(result.message);
}

function isNextRedirect(error: unknown): boolean {
  return (
    typeof error === "object" &&
    error !== null &&
    "digest" in error &&
    typeof (error as { digest: unknown }).digest === "string" &&
    (error as { digest: string }).digest.startsWith("NEXT_REDIRECT")
  );
}
