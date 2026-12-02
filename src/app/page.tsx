import { Suspense } from "react";
import Link from "next/link";
import { ArrowRight, CalendarClock, ClipboardList, LineChart, RefreshCw } from "lucide-react";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { getCurrentUser } from "@/lib/supabase/server";

const LOOP = [
  { icon: ClipboardList, title: "Plan", text: "Add subjects, assignments, exams and deadlines." },
  { icon: CalendarClock, title: "Study", text: "Follow a timetable split into manageable sessions." },
  { icon: LineChart, title: "Track", text: "Mark sessions done or missed and see your progress." },
  { icon: RefreshCw, title: "Adapt", text: "Fall behind? The plan reschedules around real life." },
];

export default function LandingPage() {
  return (
    <div className="flex flex-1 flex-col">
      <header className="mx-auto flex w-full max-w-6xl items-center justify-between px-6 py-5">
        <Brand />
        <nav className="flex items-center gap-2">
          <Suspense fallback={<GuestActions compact />}>
            <HeaderActions />
          </Suspense>
        </nav>
      </header>

      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col items-center px-6 pt-16 pb-24 text-center sm:pt-24">
        <span className="rounded-full border bg-card px-3 py-1 text-xs font-medium text-muted-foreground">
          For Cambridge O Level, AS &amp; A Level students
        </span>
        <h1 className="mt-6 max-w-3xl text-4xl font-semibold tracking-tight text-balance sm:text-6xl">
          A study plan that <span className="text-primary">adapts</span> when life happens
        </h1>
        <p className="mt-6 max-w-2xl text-lg text-pretty text-muted-foreground">
          StudyFlow turns your assignments, deadlines and exams into a realistic timetable, leaves room for
          the unexpected, and reschedules when you fall behind.
        </p>
        <div className="mt-10 flex flex-col gap-3 sm:flex-row">
          <Suspense fallback={<GuestActions />}>
            <HeroActions />
          </Suspense>
        </div>

        <ol className="mt-20 grid w-full gap-4 text-left sm:grid-cols-2 lg:grid-cols-4">
          {LOOP.map(({ icon: Icon, title, text }, i) => (
            <li key={title} className="rounded-2xl border bg-card p-6 shadow-xs">
              <div className="flex items-center gap-3">
                <span className="flex size-9 items-center justify-center rounded-lg bg-accent text-accent-foreground">
                  <Icon className="size-4.5" aria-hidden />
                </span>
                <span className="text-xs font-medium text-muted-foreground">Step {i + 1}</span>
              </div>
              <h2 className="mt-4 font-semibold">{title}</h2>
              <p className="mt-1 text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ol>
      </main>

      <footer className="border-t py-6 text-center text-sm text-muted-foreground">
        StudyFlow · built as a student project
      </footer>
    </div>
  );
}

async function HeaderActions() {
  const user = await getCurrentUser();
  if (!user) return <GuestActions compact />;
  return (
    <Button asChild>
      <Link href="/app">Open app</Link>
    </Button>
  );
}

async function HeroActions() {
  const user = await getCurrentUser();
  if (!user) return <GuestActions />;
  return (
    <Button asChild size="lg" className="h-11 px-6">
      <Link href="/app">
        Open your dashboard <ArrowRight aria-hidden />
      </Link>
    </Button>
  );
}

function GuestActions({ compact = false }: { compact?: boolean }) {
  if (compact) {
    return (
      <>
        <Button asChild variant="ghost">
          <Link href="/login">Log in</Link>
        </Button>
        <Button asChild>
          <Link href="/signup">Sign up</Link>
        </Button>
      </>
    );
  }
  return (
    <>
      <Button asChild size="lg" className="h-11 px-6">
        <Link href="/signup">
          Get started free <ArrowRight aria-hidden />
        </Link>
      </Button>
      <Button asChild size="lg" variant="outline" className="h-11 px-6">
        <Link href="/login">Log in</Link>
      </Button>
    </>
  );
}
