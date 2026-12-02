import { z } from "zod";

/**
 * Public (browser-safe) environment. Validated lazily on first use so that
 * `next build` does not fail when keys are absent, but a missing key gives a
 * clear message the moment the app actually needs it.
 *
 * NEXT_PUBLIC_* values must be read with literal `process.env.X` so Next can
 * inline them into the client bundle.
 */
const publicSchema = z.object({
  NEXT_PUBLIC_SUPABASE_URL: z.url(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().min(1),
});

export type PublicEnv = z.infer<typeof publicSchema>;

let cached: PublicEnv | undefined;

export function publicEnv(): PublicEnv {
  if (cached) return cached;
  const parsed = publicSchema.safeParse({
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  });
  if (!parsed.success) {
    const missing = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
    throw new Error(
      `Missing or invalid public env vars: ${missing}. Copy .env.example to .env.local and fill them in.`,
    );
  }
  cached = parsed.data;
  return cached;
}
