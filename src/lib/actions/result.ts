/**
 * What every Server Action returns. `ok: true` is only ever returned after the
 * database confirmed the write, so the UI can safely show a success toast.
 */
export type ActionResult<T = undefined> =
  | { ok: true; message: string; data?: T }
  | { ok: false; error: string; fieldErrors?: Record<string, string> };
