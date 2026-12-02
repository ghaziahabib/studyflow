import {
  CalendarDays,
  FileText,
  LayoutDashboard,
  ListChecks,
  Settings,
  Sparkles,
  type LucideIcon,
} from "lucide-react";

export type NavItem = { label: string; href: string; icon: LucideIcon };

export const NAV_ITEMS: NavItem[] = [
  { label: "Dashboard", href: "/app", icon: LayoutDashboard },
  { label: "Tasks & Subjects", href: "/app/tasks", icon: ListChecks },
  { label: "Timetable", href: "/app/timetable", icon: CalendarDays },
  { label: "Past Papers", href: "/app/past-papers", icon: FileText },
  { label: "Assistant", href: "/app/assistant", icon: Sparkles },
  { label: "Settings", href: "/app/settings", icon: Settings },
];

/** Dashboard is active only on /app itself; other items also match sub-pages. */
export function isNavItemActive(href: string, pathname: string): boolean {
  if (href === "/app") return pathname === "/app";
  return pathname === href || pathname.startsWith(`${href}/`);
}
