import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeNextPath } from "@/lib/auth/paths";

/**
 * Landing point for links in Supabase auth emails (sign-up confirmation).
 * Supports both link styles Supabase can send:
 *  - PKCE: `?code=…` (default template with @supabase/ssr)
 *  - OTP:  `?token_hash=…&type=signup` (custom email templates)
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const next = safeNextPath(searchParams.get("next"));
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;

  const supabase = await createClient();

  if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  } else if (tokenHash && type) {
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type });
    if (!error) return NextResponse.redirect(`${origin}${next}`);
  }

  const error = encodeURIComponent("That link is invalid or has expired. Please log in or sign up again.");
  return NextResponse.redirect(`${origin}/login?error=${error}`);
}
