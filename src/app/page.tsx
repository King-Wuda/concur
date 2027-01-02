import Link from "next/link";
import { redirect } from "next/navigation";

import { analyseMonth } from "@/lib/aggregate";
import { getMonthSnapshot, resolveMonth } from "@/lib/data";
import { formatRand } from "@/lib/money";
import { formatMonthLong } from "@/lib/month";
import { todayInSouthAfrica } from "@/lib/period";
import { createClient } from "@/lib/supabase/server";
import { mediaGlance } from "@/lib/media-data";
import { rejectionsGlance } from "@/lib/rejections-data";
import { CHALLENGE_GOAL } from "@/lib/rejections";
import { styleCount } from "@/lib/style-data";
import { whoCounts } from "@/lib/who-data";
import {
  ensurePlan,
  listSessions,
  WorkoutsNotSetUpError,
  type WorkoutDayRow,
  type WorkoutSessionRow,
} from "@/lib/workout-data";
import { nextDayCode } from "@/lib/workouts";
import { formatSteps } from "@/lib/body";
import {
  ChartIcon,
  ChevronRightIcon,
  CompassIcon,
  DumbbellIcon,
  FlagIcon,
  GearIcon,
  HangerIcon,
  PlayBookIcon,
  TargetIcon,
} from "@/components/icons";
import {
  getStepGoal,
  GoalsNotSetUpError,
  listBodyLogs,
  listChecks,
  listGoals,
  listHabits,
  listQuotes,
} from "@/lib/goals-data";
import { DailyQuote } from "@/components/goals/DailyQuote";
import { quoteForDay } from "@/lib/quotes";
import {
  byTime,
  deadlineStatus,
  describeDeadline,
  formatDay,
  isDue,
  milestoneProgress,
  shortTime,
} from "@/lib/routine";

export const metadata = { title: "Concur" };

/**
 * The hub. Today's quote or affirmation first, then one tile per app, each
 * with the one thing worth knowing at a glance. Scroll down, pick one, go in.
 */
export default async function HomePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const today = todayInSouthAfrica();
  const [budget, workouts, goals, who, styleLinks, media, rejections] = await Promise.all([
    budgetGlance(supabase, user.id),
    workoutGlance(supabase, user.id),
    goalsGlance(supabase, user.id, today),
    whoCounts(supabase, user.id).catch(() => null),
    styleCount(supabase, user.id).catch(() => null),
    mediaGlance(supabase, user.id).catch(() => null),
    rejectionsGlance(supabase, user.id).catch(() => null),
  ]);

  const apps: AppTile[] = [
    {
      href: "/budget",
      name: "Budget",
      icon: ChartIcon,
      // An overspend is kept for inside Budget, not announced on Home.
      glance:
        budget.remaining < 0
          ? formatMonthLong(budget.monthKey)
          : `${formatRand(budget.remaining)} left to save`,
      detail: `${budget.remaining < 0 ? "" : `${formatMonthLong(budget.monthKey)} · `}${
        budget.receiptCount
      } receipt${budget.receiptCount === 1 ? "" : "s"}`,
    },
    {
      href: "/workouts",
      name: "Workouts",
      icon: DumbbellIcon,
      glance: workouts.ok
        ? workouts.next
          ? `Next: ${workouts.next.name}`
          : "No plan yet"
        : "Not set up yet",
      detail:
        workouts.ok && workouts.last
          ? `Last: ${workouts.last.day_name}, ${daysAgo(workouts.last.date)}`
          : workouts.ok
            ? "Nothing logged yet"
            : null,
    },
    {
      href: "/goals",
      name: "Goals",
      icon: FlagIcon,
      glance: goals.ok
        ? goals.dueCount > 0
          ? `${goals.doneCount} of ${goals.dueCount} done today`
          : "Nothing due today"
        : "Not set up yet",
      detail: goals.ok && goals.top ? `${goals.top.title} · ${goals.top.deadline}` : null,
      tone: goals.ok && goals.dueCount > 0 && goals.doneCount === goals.dueCount ? "good" : undefined,
    },
    {
      href: "/who",
      name: "Who I Am",
      icon: CompassIcon,
      glance: who
        ? who.vision > 0
          ? `${who.vision} lifetime goal${who.vision === 1 ? "" : "s"}${
              who.achieved > 0 ? ` · ${who.achieved} achieved` : ""
            }`
          : "Set your lifetime vision"
        : "Lifetime vision and lessons learnt",
      detail: who
        ? `${who.notes} lesson${who.notes === 1 ? "" : "s"} noted`
        : "Needs one database step",
    },
    {
      href: "/style",
      name: "Style",
      icon: HangerIcon,
      glance:
        styleLinks === null
          ? "Outfits, colours, hair, skincare, cologne"
          : styleLinks > 0
            ? `${styleLinks} saved`
            : "Save your first link or note",
      detail: styleLinks === null ? "Needs one database step" : "Outfits, colours, hair, skincare, cologne",
    },
    {
      href: "/media",
      name: "Media",
      icon: PlayBookIcon,
      glance: !media
        ? "Books, series and movies"
        : media.reading.length > 0
          ? `Reading ${media.reading[0]}${media.reading.length > 1 ? ` +${media.reading.length - 1}` : ""}`
          : media.watching.length > 0
            ? `Watching ${media.watching[0]}${media.watching.length > 1 ? ` +${media.watching.length - 1}` : ""}`
            : "Books, series and movies",
      detail: !media
        ? "Needs one database step"
        : media.waiting > 0
          ? `${media.waiting} on your list`
          : "Nothing on your list yet",
    },
    {
      href: "/rejections",
      name: "Rejections",
      icon: TargetIcon,
      glance: !rejections
        ? "The 1000 rejections challenge"
        : rejections.total > 0
          ? `${rejections.total} of ${CHALLENGE_GOAL} asks`
          : `Log your first ask of ${CHALLENGE_GOAL}`,
      detail: !rejections
        ? "Needs one database step"
        : rejections.total > 0
          ? `${rejections.yes} yes · ${rejections.no} no · ${rejections.waiting} waiting`
          : "Every bold ask counts, yes or no",
      tone: rejections && rejections.total >= CHALLENGE_GOAL ? "good" : undefined,
    },
    {
      href: "/settings",
      name: "Settings",
      icon: GearIcon,
      glance: "Theme and account",
      detail: null,
    },
  ];

  return (
    <div className="space-y-8">
      <div className="space-y-3">
        <p className="eyebrow">{formatDay(today)}</p>
        {goals.ok ? (
          <DailyQuote quotes={goals.quotes} todays={goals.todaysQuote} />
        ) : (
          <p className="card p-4 text-sm text-ink-secondary">{goals.message}</p>
        )}
      </div>

      <section className="space-y-3">
        <h2 className="eyebrow">Your apps</h2>
        <ul className="grid gap-3 sm:grid-cols-2">
          {apps.map((app) => (
            <li key={app.name}>
              <Tile app={app} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

type AppTile = {
  href: string | null;
  name: string;
  icon: () => React.JSX.Element;
  glance: string;
  detail: string | null;
  tone?: "good" | "critical";
};

function Tile({ app }: { app: AppTile }) {
  const Icon = app.icon;
  const body = (
    <>
      <span
        aria-hidden
        className="inline-flex size-12 shrink-0 items-center justify-center rounded-xl"
        style={{
          background: "color-mix(in srgb, var(--accent) 14%, transparent)",
          color: "var(--accent-text)",
        }}
      >
        <Icon />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2">
          <span className="font-display text-[1.625rem] font-semibold leading-tight">
            {app.name}
          </span>
          {!app.href && (
            <span className="rounded-full border border-line-strong px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-[0.14em] text-ink-muted">
              Soon
            </span>
          )}
        </span>
        <span
          className="block truncate text-sm font-medium"
          style={{
            color:
              app.tone === "critical"
                ? "var(--critical)"
                : app.tone === "good"
                  ? "var(--good-ink)"
                  : "var(--ink-secondary)",
          }}
        >
          {app.glance}
        </span>
        {app.detail && (
          <span className="block truncate text-xs text-ink-muted">{app.detail}</span>
        )}
      </span>
      {app.href && (
        <span className="text-ink-muted">
          <ChevronRightIcon />
        </span>
      )}
    </>
  );

  const frame = "card flex min-h-24 items-center gap-4 p-4";
  return app.href ? (
    <Link href={app.href} className={`${frame} transition-colors hover:border-line-strong`}>
      {body}
    </Link>
  ) : (
    <div aria-disabled className={`${frame} opacity-60`}>
      {body}
    </div>
  );
}

type DB = Awaited<ReturnType<typeof createClient>>;

async function budgetGlance(supabase: DB, userId: string) {
  const { monthKey } = await resolveMonth(supabase, userId, null);
  const snapshot = await getMonthSnapshot(supabase, userId, monthKey);
  const { totals } = analyseMonth(snapshot);
  return {
    monthKey,
    period: snapshot.period,
    remaining: totals.remaining,
    totalSpend: totals.totalSpend,
    receiptCount: totals.receiptCount,
  };
}

async function workoutGlance(
  supabase: DB,
  userId: string,
): Promise<
  | { ok: true; next: WorkoutDayRow | null; last: WorkoutSessionRow | null }
  | { ok: false; message: string }
> {
  try {
    const [days, sessions] = await Promise.all([
      ensurePlan(supabase, userId),
      listSessions(supabase, userId, 10),
    ]);
    const last = sessions[0] ?? null;
    const code = nextDayCode(
      days.map((day) => day.code),
      sessions,
      todayInSouthAfrica(),
    );
    return {
      ok: true,
      next: days.find((day) => day.code === code) ?? null,
      last,
    };
  } catch (error) {
    if (error instanceof WorkoutsNotSetUpError)
      return { ok: false, message: error.message };
    throw error;
  }
}

async function goalsGlance(supabase: DB, userId: string, today: string) {
  try {
    const [habits, checks, goals, quotes, stepGoal, todayLogs] =
      await Promise.all([
        listHabits(supabase, userId),
        listChecks(supabase, userId, today),
        listGoals(supabase, userId),
        listQuotes(supabase, userId),
        getStepGoal(supabase, userId),
        listBodyLogs(supabase, userId, today),
      ]);
    const steps = todayLogs.find((log) => log.date === today)?.steps ?? null;
    const due = [
      ...byTime(habits.filter((habit) => isDue(habit, today))).map(
        (habit) => ({
          name: habit.name,
          time: shortTime(habit.start_time),
          done: checks.get(habit.id)?.has(today) ?? false,
        }),
      ),
      ...(stepGoal
        ? [
            {
              name: `${formatSteps(stepGoal)} steps`,
              time: null,
              done: steps !== null && steps >= stepGoal,
            },
          ]
        : []),
    ];
    const first = goals.find((goal) => !goal.achieved_at);
    const progress = first ? milestoneProgress(first.milestones) : null;
    return {
      ok: true as const,
      quotes,
      todaysQuote: quoteForDay(quotes, today),
      hasHabits: habits.length > 0,
      due,
      dueCount: due.length,
      doneCount: due.filter((habit) => habit.done).length,
      top: first
        ? {
            title: first.title,
            deadline: describeDeadline(deadlineStatus(first.deadline, today)),
            progress:
              progress && progress.total > 0
                ? `${progress.done}/${progress.total}`
                : null,
          }
        : null,
    };
  } catch (error) {
    if (error instanceof GoalsNotSetUpError)
      return { ok: false as const, message: error.message };
    throw error;
  }
}

function daysAgo(date: string): string {
  const today = todayInSouthAfrica();
  const diff = Math.round(
    (Date.parse(`${today}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) /
      86_400_000,
  );
  if (diff <= 0) return "today";
  if (diff === 1) return "yesterday";
  return `${diff} days ago`;
}
