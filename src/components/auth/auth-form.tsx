"use client";

import { Suspense, useActionState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Loader2, MailCheck } from "lucide-react";
import { login, signup, type AuthFormState } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useDetectedTimeZone } from "@/lib/use-detected-time-zone";

const COPY = {
  login: {
    title: "Welcome back",
    description: "Log in to see your study plan.",
    submit: "Log in",
    pending: "Logging in…",
    switchText: "New to StudyFlow?",
    switchLink: "Create an account",
    switchHref: "/signup",
  },
  signup: {
    title: "Create your account",
    description: "Start planning your O/AS/A-Level revision in minutes.",
    submit: "Sign up",
    pending: "Creating account…",
    switchText: "Already have an account?",
    switchLink: "Log in",
    switchHref: "/login",
  },
} as const;

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const copy = COPY[mode];
  const timeZone = useDetectedTimeZone();
  const [state, formAction, pending] = useActionState<AuthFormState, FormData>(
    mode === "login" ? login : signup,
    {},
  );

  if (state.notice) {
    return (
      <Card className="w-full max-w-sm">
        <CardHeader className="items-center text-center">
          <div className="mx-auto mb-2 flex size-11 items-center justify-center rounded-full bg-accent text-accent-foreground">
            <MailCheck className="size-5" aria-hidden />
          </div>
          <CardTitle className="text-xl">Check your email</CardTitle>
          <CardDescription>{state.notice}</CardDescription>
        </CardHeader>
        <CardFooter className="justify-center">
          <Button asChild variant="outline">
            <Link href="/login">Back to log in</Link>
          </Button>
        </CardFooter>
      </Card>
    );
  }

  return (
    <Card className="w-full max-w-sm">
      <CardHeader>
        <CardTitle className="text-xl">{copy.title}</CardTitle>
        <CardDescription>{copy.description}</CardDescription>
      </CardHeader>
      <form action={formAction}>
        <CardContent className="flex flex-col gap-4">
          <Suspense fallback={null}>
            <UrlParams />
          </Suspense>
          {mode === "signup" && timeZone && <input type="hidden" name="timezone" value={timeZone} />}
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="you@example.com"
              defaultValue={state.email}
              required
            />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete={mode === "login" ? "current-password" : "new-password"}
              minLength={8}
              required
            />
            {mode === "signup" && (
              <p className="text-xs text-muted-foreground">At least 8 characters.</p>
            )}
          </div>
          {state.error && (
            <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {state.error}
            </p>
          )}
        </CardContent>
        <CardFooter className="mt-6 flex flex-col gap-4">
          <Button type="submit" size="lg" className="w-full" disabled={pending}>
            {pending && <Loader2 className="animate-spin" aria-hidden />}
            {pending ? copy.pending : copy.submit}
          </Button>
          <p className="text-sm text-muted-foreground">
            {copy.switchText}{" "}
            <Link href={copy.switchHref} className="font-medium text-primary hover:underline">
              {copy.switchLink}
            </Link>
          </p>
        </CardFooter>
      </form>
    </Card>
  );
}

/**
 * Reads `?next=` (where to go after login) and `?error=` (from a failed email
 * link). Kept in its own Suspense boundary so the rest of the form is part of
 * the static shell.
 */
function UrlParams() {
  const params = useSearchParams();
  const next = params.get("next");
  const error = params.get("error");
  return (
    <>
      {next && <input type="hidden" name="next" value={next} />}
      {error && (
        <p role="alert" className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </>
  );
}
