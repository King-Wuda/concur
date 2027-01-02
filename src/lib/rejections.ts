/**
 * The 1000 rejections challenge: ask boldly, a thousand times in 2027, and
 * count every ask whether it got a yes or a no. Pure helpers; the database
 * side is in rejections-data.ts.
 */

export const CHALLENGE_GOAL = 1000;
export const CHALLENGE_START = "2027-01-01";
export const CHALLENGE_END = "2027-12-31";

export const OUTCOMES = ["yes", "no"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export function isOutcome(value: unknown): value is Outcome {
  return typeof value === "string" && (OUTCOMES as readonly string[]).includes(value);
}

export type RejectionAsk = {
  id: string;
  ask: string;
  /** Null while you wait to hear back. */
  outcome: Outcome | null;
  asked_on: string;
  created_at: string;
  updated_at: string;
};

export type Tally = { total: number; yes: number; no: number; waiting: number };

export function tally(asks: Pick<RejectionAsk, "outcome">[]): Tally {
  let yes = 0;
  let no = 0;
  for (const a of asks) {
    if (a.outcome === "yes") yes += 1;
    else if (a.outcome === "no") no += 1;
  }
  return { total: asks.length, yes, no, waiting: asks.length - yes - no };
}

/** How far along the goal, as a whole percentage from 0 to 100. */
export function percentDone(total: number, goal = CHALLENGE_GOAL): number {
  if (goal <= 0) return 100;
  return Math.max(0, Math.min(100, Math.floor((total / goal) * 100)));
}

const DAY = 86_400_000;
const dayNumber = (date: string) => Date.parse(`${date}T00:00:00Z`) / DAY;

/**
 * Where an even pace to the goal would have you by the end of `today`, and
 * how many asks a day from today on would still finish on time. Null outside
 * the challenge year, when there is no pace to speak of.
 */
export function pace(
  total: number,
  today: string,
  goal = CHALLENGE_GOAL,
  start = CHALLENGE_START,
  end = CHALLENGE_END,
): { target: number; perDayToFinish: number; daysLeft: number } | null {
  if (today < start || today > end) return null;
  const days = dayNumber(end) - dayNumber(start) + 1;
  const elapsed = dayNumber(today) - dayNumber(start) + 1;
  const daysLeft = dayNumber(end) - dayNumber(today) + 1; // today still counts
  const remaining = Math.max(0, goal - total);
  return {
    target: Math.ceil((goal * elapsed) / days),
    perDayToFinish: Math.round((remaining / daysLeft) * 10) / 10,
    daysLeft,
  };
}

/** Oldest first, so ask number 1 is the first one you ever logged. */
export function inOrderAsked<T extends Pick<RejectionAsk, "asked_on" | "created_at">>(asks: T[]): T[] {
  return [...asks].sort(
    (a, b) => a.asked_on.localeCompare(b.asked_on) || a.created_at.localeCompare(b.created_at),
  );
}

/** Each ask's place in the challenge, 1 for the first, keyed by id. */
export function askNumbers(asks: RejectionAsk[]): Map<string, number> {
  return new Map(inOrderAsked(asks).map((a, i) => [a.id, i + 1]));
}

export type Filter = "all" | "waiting" | Outcome;

export function matchesFilter(ask: Pick<RejectionAsk, "outcome">, filter: Filter): boolean {
  if (filter === "all") return true;
  if (filter === "waiting") return ask.outcome === null;
  return ask.outcome === filter;
}

/** Newest first, the way the list is read. */
export function newestFirst(asks: RejectionAsk[]): RejectionAsk[] {
  return inOrderAsked(asks).reverse();
}
