"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";

import { GearIcon, HomeIcon } from "@/components/icons";
import { formatMonthShort, isMonthKey, type MonthKey } from "@/lib/month";
import { budgetMonthFor, todayInSouthAfrica } from "@/lib/period";

/**
 * Header, navigation and page frame.
 *
 * Home is the hub: today's quote, then one tile per app. Inside an app the
 * header has a Home button and the app's own pages as tabs along the top, so
 * there is no bar along the bottom of the screen.
 *
 * In Budget, the month being worked on lives in the `m` query parameter, and
 * every Budget link carries it forward so switching tabs never loses your
 * place.
 */

type Tab = { href: string; label: string };

const SECTIONS: { id: string; label: string; href: string; tabs: Tab[] }[] = [
  {
    id: "budget",
    label: "Budget",
    href: "/budget",
    tabs: [
      { href: "/budget", label: "Dashboard" },
      { href: "/budget/add", label: "Add" },
      { href: "/budget/receipts", label: "Receipts" },
      { href: "/budget/events", label: "Trips" },
      { href: "/budget/plan", label: "Plan" },
    ],
  },
  {
    id: "workouts",
    label: "Workouts",
    href: "/workouts",
    tabs: [
      { href: "/workouts", label: "Train" },
      { href: "/workouts/history", label: "History" },
      { href: "/workouts/body", label: "Body" },
      { href: "/workouts/plan", label: "Plan" },
    ],
  },
  {
    id: "goals",
    label: "Goals",
    href: "/goals",
    tabs: [
      { href: "/goals", label: "Today" },
      { href: "/goals/list", label: "Goals" },
      { href: "/goals/routine", label: "Routine" },
      { href: "/goals/quotes", label: "Quotes" },
    ],
  },
  {
    id: "who",
    label: "Who I Am",
    href: "/who",
    tabs: [
      { href: "/who", label: "Vision" },
      { href: "/who/lessons", label: "Lessons" },
    ],
  },
  { id: "style", label: "Style", href: "/style", tabs: [] },
  {
    id: "media",
    label: "Media",
    href: "/media",
    tabs: [
      { href: "/media", label: "Books" },
      { href: "/media/series", label: "Series" },
      { href: "/media/movies", label: "Movies" },
    ],
  },
  { id: "rejections", label: "Rejections", href: "/rejections", tabs: [] },
  { id: "settings", label: "Settings", href: "/settings", tabs: [] },
];

export function AppShell({
  userEmail,
  currentKey,
  children,
}: {
  userEmail: string | null;
  /** The budget month running today, worked out from the stored paydays. */
  currentKey: MonthKey | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const picked = searchParams.get("m");
  const thisMonth = currentKey ?? budgetMonthFor(todayInSouthAfrica(), []);
  const monthKey = isMonthKey(picked) ? picked : thisMonth;

  const isAuthPage = pathname === "/login" || pathname.startsWith("/auth");

  if (isAuthPage || !userEmail) {
    return <main className="mx-auto w-full max-w-md px-4 py-10">{children}</main>;
  }

  const isHome = pathname === "/";
  const section = SECTIONS.find((s) => isActive(pathname, s.href)) ?? null;
  const inBudget = section?.id === "budget";

  // Only Budget pages know about months; elsewhere links stay clean.
  const link = (href: string) =>
    href.startsWith("/budget") && monthKey !== thisMonth ? `${href}?m=${monthKey}` : href;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="sticky top-0 z-20 border-b border-line bg-page/85 pt-[env(safe-area-inset-top)] backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-5xl items-center gap-3 px-4 py-3">
          {isHome ? (
            <Link
              href="/"
              className="font-display text-xl font-semibold tracking-[0.28em] text-ink"
            >
              CONCUR
            </Link>
          ) : (
            <>
              <Link
                href="/"
                aria-label="Home"
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-xl border border-line-strong text-ink-secondary hover:text-ink"
              >
                <HomeIcon />
              </Link>
              <span className="font-display text-2xl font-semibold leading-none">
                {section?.label ?? "Concur"}
              </span>
              {inBudget && (
                <span className="mt-1 text-sm text-ink-muted tabular">
                  {formatMonthShort(monthKey)}
                </span>
              )}
            </>
          )}

          {isHome && (
            <Link
              href="/settings"
              aria-label="Settings"
              title={`Signed in as ${userEmail}`}
              className="ml-auto inline-flex size-10 items-center justify-center rounded-xl text-ink-secondary hover:text-ink"
            >
              <GearIcon />
            </Link>
          )}
        </div>

        {section && section.tabs.length > 0 && (
          <nav
            aria-label={`${section.label} pages`}
            className="no-scrollbar mx-auto flex w-full max-w-5xl gap-1 overflow-x-auto px-2"
          >
            {section.tabs.map((tab) => {
              const active = isTabActive(pathname, tab.href, section.href);
              return (
                <Link
                  key={tab.href}
                  href={link(tab.href)}
                  aria-current={active ? "page" : undefined}
                  className={`relative shrink-0 px-3 pb-3 pt-1 text-sm font-medium tracking-wide ${
                    active ? "text-ink" : "text-ink-muted hover:text-ink-secondary"
                  }`}
                >
                  {tab.label}
                  {active && (
                    <span
                      aria-hidden
                      className="absolute inset-x-3 bottom-0 h-0.5 rounded-full bg-accent"
                    />
                  )}
                </Link>
              );
            })}
          </nav>
        )}
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-12 pt-5">{children}</main>
    </div>
  );
}

/** A section's own root tab is active only on that exact page, not its children. */
function isTabActive(pathname: string, href: string, sectionHref: string) {
  return href === sectionHref ? pathname === href : isActive(pathname, href);
}

function isActive(pathname: string, href: string) {
  return href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`);
}
