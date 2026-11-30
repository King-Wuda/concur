/**
 * Who I Am: lifetime goals, rated four ways, and the ways to line them up.
 * Pure functions only; the database side is in who-data.ts.
 */

export const HORIZONS = [
  { id: "within_1y", label: "Within a year" },
  { id: "1_3y", label: "1–3 years" },
  { id: "3_5y", label: "3–5 years" },
  { id: "5_10y", label: "5–10 years" },
  { id: "10y_plus", label: "10+ years" },
  { id: "lifetime", label: "A lifetime" },
] as const;

export type Horizon = (typeof HORIZONS)[number]["id"];

export function isHorizon(value: unknown): value is Horizon {
  return typeof value === "string" && HORIZONS.some((h) => h.id === value);
}

export function horizonLabel(horizon: Horizon): string {
  return HORIZONS.find((h) => h.id === horizon)?.label ?? horizon;
}

/** Ratings run 1 to 5. */
export const DIFFICULTY = ["Easy", "Manageable", "Demanding", "Hard", "Extreme"] as const;
export const IMPORTANCE = [
  "Nice to have",
  "Matters",
  "Important",
  "Very important",
  "Essential",
] as const;

export function difficultyLabel(rating: number): string {
  return DIFFICULTY[clampRating(rating) - 1];
}

export function importanceLabel(rating: number): string {
  return IMPORTANCE[clampRating(rating) - 1];
}

export function clampRating(rating: number): number {
  return Math.min(5, Math.max(1, Math.round(Number(rating) || 3)));
}

export type VisionGoal = {
  id: string;
  title: string;
  why: string | null;
  difficulty: number;
  horizon: Horizon;
  importance_me: number;
  importance_legacy: number;
  achieved_at: string | null;
  position: number;
};

/** What matters most first: to you and to your legacy, equally weighted. */
export function priorityScore(goal: Pick<VisionGoal, "importance_me" | "importance_legacy">) {
  return goal.importance_me + goal.importance_legacy;
}

export const GROUPINGS = [
  { id: "priority", label: "Priority" },
  { id: "difficulty", label: "Difficulty" },
  { id: "horizon", label: "Timeline" },
  { id: "me", label: "For me" },
  { id: "legacy", label: "Legacy" },
] as const;

export type Grouping = (typeof GROUPINGS)[number]["id"];

export function isGrouping(value: unknown): value is Grouping {
  return typeof value === "string" && GROUPINGS.some((g) => g.id === value);
}

export type VisionGroup<T> = { key: string; label: string; goals: T[] };

/**
 * Lines the goals up by one of the four ratings, or by overall priority.
 * Within a group the most important come first; achieved goals always gather
 * at the end, under their own heading.
 */
export function groupVision<T extends VisionGoal>(goals: readonly T[], by: Grouping): VisionGroup<T>[] {
  const byPriority = (a: T, b: T) =>
    priorityScore(b) - priorityScore(a) ||
    b.importance_me - a.importance_me ||
    a.position - b.position;

  const open = goals.filter((g) => !g.achieved_at).sort(byPriority);
  const achieved = goals.filter((g) => g.achieved_at).sort(byPriority);

  const buckets: VisionGroup<T>[] = (() => {
    switch (by) {
      case "priority":
        return [{ key: "all", label: "In order of importance", goals: open }];
      case "difficulty":
        return [5, 4, 3, 2, 1].map((r) => ({
          key: `d${r}`,
          label: difficultyLabel(r),
          goals: open.filter((g) => clampRating(g.difficulty) === r),
        }));
      case "horizon":
        return HORIZONS.map((h) => ({
          key: h.id,
          label: h.label,
          goals: open.filter((g) => g.horizon === h.id),
        }));
      case "me":
        return [5, 4, 3, 2, 1].map((r) => ({
          key: `m${r}`,
          label: importanceLabel(r),
          goals: open.filter((g) => clampRating(g.importance_me) === r),
        }));
      case "legacy":
        return [5, 4, 3, 2, 1].map((r) => ({
          key: `l${r}`,
          label: importanceLabel(r),
          goals: open.filter((g) => clampRating(g.importance_legacy) === r),
        }));
    }
  })();

  return [
    ...buckets.filter((group) => group.goals.length > 0),
    ...(achieved.length > 0 ? [{ key: "achieved", label: "Achieved", goals: achieved }] : []),
  ];
}
