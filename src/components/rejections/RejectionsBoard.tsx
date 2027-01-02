"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { addAsk, deleteAsk, setOutcome, updateAsk } from "@/app/rejections/actions";
import {
  askNumbers,
  CHALLENGE_GOAL,
  matchesFilter,
  newestFirst,
  pace,
  percentDone,
  tally,
  type Filter,
  type Outcome,
  type RejectionAsk,
} from "@/lib/rejections";
import { formatShortDate } from "@/lib/routine";

type Result = { ok: true } | { ok: false; error: string };

const SHOW_STEP = 50;

/**
 * The count towards 1000 on top, a box to log the next ask, then every ask,
 * newest first, each with a Yes and a No to tick once you hear back.
 */
export function RejectionsBoard({ asks, today }: { asks: RejectionAsk[]; today: string }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [shown, setShown] = useState(SHOW_STEP);
  const counts = tally(asks);
  const numbers = askNumbers(asks);
  const list = newestFirst(asks).filter((ask) => matchesFilter(ask, filter));

  const filters: { id: Filter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.total },
    { id: "waiting", label: "Waiting", count: counts.waiting },
    { id: "yes", label: "Yes", count: counts.yes },
    { id: "no", label: "No", count: counts.no },
  ];

  return (
    <div className="space-y-5">
      <Progress total={counts.total} yes={counts.yes} no={counts.no} waiting={counts.waiting} today={today} />

      <AddAsk today={today} />

      {asks.length === 0 ? (
        <p className="card p-4 text-sm text-ink-secondary">
          No asks yet. Log the first bold ask you make, then tick Yes or No when you hear back.
        </p>
      ) : (
        <section className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {filters.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={filter === f.id}
                onClick={() => {
                  setFilter(f.id);
                  setShown(SHOW_STEP);
                }}
                className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
                  filter === f.id
                    ? "border-accent bg-accent text-accent-ink"
                    : "border-line-strong text-ink-secondary"
                }`}
              >
                {f.label} <span className="tabular">{f.count}</span>
              </button>
            ))}
          </div>

          {list.length === 0 ? (
            <p className="text-sm text-ink-muted">Nothing here yet.</p>
          ) : (
            <ul className="space-y-2">
              {list.slice(0, shown).map((ask) => (
                <li key={ask.id}>
                  <AskRow ask={ask} number={numbers.get(ask.id) ?? 0} today={today} />
                </li>
              ))}
            </ul>
          )}

          {list.length > shown && (
            <button type="button" className="btn w-full" onClick={() => setShown((n) => n + SHOW_STEP)}>
              Show {Math.min(SHOW_STEP, list.length - shown)} more
            </button>
          )}
        </section>
      )}
    </div>
  );
}

function Progress({
  total,
  yes,
  no,
  waiting,
  today,
}: {
  total: number;
  yes: number;
  no: number;
  waiting: number;
  today: string;
}) {
  const percent = percentDone(total);
  const onPace = pace(total, today);
  const done = total >= CHALLENGE_GOAL;

  return (
    <section className="card space-y-4 p-4 sm:p-5" aria-label="Progress towards 1000 asks">
      <div className="flex items-baseline gap-2">
        <span className="font-display text-5xl font-semibold leading-none tabular">{total}</span>
        <span className="text-lg text-ink-muted tabular">/ {CHALLENGE_GOAL} asks</span>
      </div>

      <div
        className="h-2 overflow-hidden rounded-full bg-grid"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={CHALLENGE_GOAL}
        aria-valuenow={Math.min(total, CHALLENGE_GOAL)}
        aria-label={`${total} of ${CHALLENGE_GOAL} asks`}
      >
        <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
      </div>

      <dl className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Yes" value={yes} />
        <Stat label="No" value={no} />
        <Stat label="Waiting" value={waiting} />
      </dl>

      {done ? (
        <p className="text-sm font-medium" style={{ color: "var(--good-ink)" }}>
          A thousand asks. Challenge done.
        </p>
      ) : (
        onPace && (
          <p className="text-sm text-ink-secondary tabular">
            {total >= onPace.target
              ? `On pace: an even pace has you at ${onPace.target} by today.`
              : `An even pace has you at ${onPace.target} by today, ${onPace.target - total} more than now.`}{" "}
            About {onPace.perDayToFinish} a day from here reaches {CHALLENGE_GOAL} by 31 December.
          </p>
        )
      )}
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-line px-2 py-2.5">
      <dt className="eyebrow">{label}</dt>
      <dd className="font-display text-2xl font-semibold tabular">{value}</dd>
    </div>
  );
}

function useRun() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function run(action: () => Promise<Result>, after?: () => void) {
    setBusy(true);
    setError(null);
    const result = await action();
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    after?.();
    router.refresh();
    return true;
  }
  return { busy, error, run };
}

function AddAsk({ today }: { today: string }) {
  const { busy, error, run } = useRun();
  const [ask, setAsk] = useState("");
  const [askedOn, setAskedOn] = useState(today);
  const [outcome, setOutcomeDraft] = useState<Outcome | null>(null);

  return (
    <form
      className="card space-y-3 p-4"
      onSubmit={(e) => {
        e.preventDefault();
        void run(
          () => addAsk({ ask, asked_on: askedOn, outcome }),
          () => {
            setAsk("");
            setOutcomeDraft(null);
          },
        );
      }}
    >
      <label htmlFor="new-ask" className="eyebrow block">
        Log an ask
      </label>
      <input
        id="new-ask"
        className="field"
        value={ask}
        onChange={(e) => setAsk(e.target.value)}
        placeholder="What did you ask for?"
        maxLength={300}
        required
      />
      <div className="flex flex-wrap items-center gap-2">
        <label htmlFor="new-ask-date" className="sr-only">
          Date asked
        </label>
        <input
          id="new-ask-date"
          className="field w-auto py-2 tabular"
          type="date"
          value={askedOn}
          max={today}
          onChange={(e) => setAskedOn(e.target.value || today)}
        />
        <OutcomeTicks value={outcome} onChange={setOutcomeDraft} disabled={busy} />
      </div>
      {error && <p className="text-sm text-critical">{error}</p>}
      <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={busy}>
        {busy ? "Saving…" : outcome ? `Add with a ${outcome}` : "Add ask"}
      </button>
    </form>
  );
}

/** Two boxes, Yes and No. Ticking the one already ticked clears it back to waiting. */
function OutcomeTicks({
  value,
  onChange,
  disabled,
}: {
  value: Outcome | null;
  onChange: (next: Outcome | null) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex gap-1.5" role="group" aria-label="Answer">
      {(["yes", "no"] as const).map((option) => {
        const on = value === option;
        return (
          <button
            key={option}
            type="button"
            aria-pressed={on}
            disabled={disabled}
            onClick={() => onChange(on ? null : option)}
            className={`inline-flex min-h-10 items-center gap-1.5 rounded-lg border px-3 text-sm font-semibold ${
              on ? "border-accent bg-accent text-accent-ink" : "border-line-strong text-ink-secondary"
            }`}
          >
            <span
              aria-hidden
              className={`inline-flex size-4 items-center justify-center rounded border text-[0.625rem] leading-none ${
                on ? "border-current" : "border-line-strong"
              }`}
            >
              {on ? "✓" : ""}
            </span>
            {option === "yes" ? "Yes" : "No"}
          </button>
        );
      })}
    </div>
  );
}

function AskRow({ ask, number, today }: { ask: RejectionAsk; number: number; today: string }) {
  const { busy, error, run } = useRun();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(ask.ask);
  const [askedOn, setAskedOn] = useState(ask.asked_on);

  if (editing) {
    return (
      <form
        className="card space-y-3 p-3"
        style={{ borderColor: "var(--accent)" }}
        onSubmit={(e) => {
          e.preventDefault();
          void run(() => updateAsk(ask.id, { ask: text, asked_on: askedOn }), () => setEditing(false));
        }}
      >
        <label htmlFor={`ask-${ask.id}`} className="eyebrow block">
          Edit ask #{number}
        </label>
        <input
          id={`ask-${ask.id}`}
          className="field"
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={300}
          required
        />
        <input
          aria-label="Date asked"
          className="field w-auto py-2 tabular"
          type="date"
          value={askedOn}
          max={today}
          onChange={(e) => setAskedOn(e.target.value || ask.asked_on)}
        />
        {error && <p className="text-sm text-critical">{error}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn btn-primary" disabled={busy}>
            {busy ? "Saving…" : "Save"}
          </button>
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => {
              setText(ask.ask);
              setAskedOn(ask.asked_on);
              setEditing(false);
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            className="btn btn-danger ml-auto"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Delete ask #${number}?`)) void run(() => deleteAsk(ask.id));
            }}
          >
            Delete
          </button>
        </div>
      </form>
    );
  }

  return (
    <article className="card space-y-2.5 p-3">
      <div className="flex items-start gap-3">
        <span className="mt-0.5 shrink-0 text-xs font-semibold text-ink-muted tabular">#{number}</span>
        <div className="min-w-0 flex-1 space-y-0.5">
          <p className="break-words font-medium">{ask.ask}</p>
          <p className="text-xs text-ink-muted">{formatShortDate(ask.asked_on)}</p>
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={`Edit ask #${number}`}
          className="shrink-0 text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
        >
          Edit
        </button>
      </div>
      <OutcomeTicks
        value={ask.outcome}
        disabled={busy}
        onChange={(next) => void run(() => setOutcome(ask.id, next))}
      />
      {error && <p className="text-sm text-critical">{error}</p>}
    </article>
  );
}
