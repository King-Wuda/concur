"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  deleteVisionGoal,
  saveVisionGoal,
  setVisionAchieved,
  type VisionInputValues,
} from "@/app/who/actions";
import { RatingMeter, RatingPicker } from "@/components/who/Ratings";
import {
  DIFFICULTY,
  difficultyLabel,
  GROUPINGS,
  groupVision,
  HORIZONS,
  horizonLabel,
  IMPORTANCE,
  importanceLabel,
  type Grouping,
} from "@/lib/vision";
import type { LinkedGoal, VisionGoalDetail } from "@/lib/who-data";

/**
 * The lifetime vision: every big goal, rated four ways, lined up by whichever
 * of those you choose. Each can be served by current goals from Goals.
 */
export function VisionBoard({
  vision,
  currentGoals,
}: {
  vision: VisionGoalDetail[];
  currentGoals: LinkedGoal[];
}) {
  const [by, setBy] = useState<Grouping>("priority");
  const [editing, setEditing] = useState<string | "new" | null>(vision.length === 0 ? "new" : null);
  const groups = groupVision(vision, by);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Line up by"
          className="flex flex-wrap gap-1.5"
        >
          {GROUPINGS.map((grouping) => (
            <button
              key={grouping.id}
              type="button"
              role="tab"
              aria-selected={by === grouping.id}
              onClick={() => setBy(grouping.id)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium ${
                by === grouping.id
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line-strong text-ink-secondary hover:text-ink"
              }`}
            >
              {grouping.label}
            </button>
          ))}
        </div>
        {editing !== "new" && (
          <button type="button" className="btn btn-primary" onClick={() => setEditing("new")}>
            Add a lifetime goal
          </button>
        )}
      </div>

      {editing === "new" && (
        <VisionForm currentGoals={currentGoals} onDone={() => setEditing(null)} />
      )}

      {groups.map((group) => (
        <section key={group.key} className="space-y-2.5">
          <h2 className="eyebrow">
            {group.label}
            <span className="ml-2 tabular">{group.goals.length}</span>
          </h2>
          <ul className="space-y-2.5">
            {group.goals.map((goal) =>
              editing === goal.id ? (
                <li key={goal.id}>
                  <VisionForm
                    goal={goal}
                    currentGoals={currentGoals}
                    onDone={() => setEditing(null)}
                  />
                </li>
              ) : (
                <li key={goal.id}>
                  <VisionCard goal={goal} onEdit={() => setEditing(goal.id)} />
                </li>
              ),
            )}
          </ul>
        </section>
      ))}

      {vision.length === 0 && editing !== "new" && (
        <p className="card p-4 text-sm text-ink-secondary">
          Nothing here yet. Add the things you want to have done by the end of your life.
        </p>
      )}
    </div>
  );
}

function VisionCard({ goal, onEdit }: { goal: VisionGoalDetail; onEdit: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(action: () => Promise<{ ok: boolean; error?: string }>) {
    setBusy(true);
    setError(null);
    const result = await action();
    setBusy(false);
    if (!result.ok) setError(result.error ?? "Something went wrong.");
    else router.refresh();
  }

  return (
    <article className={`card space-y-3 p-4 ${goal.achieved_at ? "opacity-70" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className="font-display text-[1.375rem] font-semibold leading-tight">
          {goal.achieved_at && (
            <span className="mr-1.5 text-good-ink" aria-label="Achieved">
              ✓
            </span>
          )}
          {goal.title}
        </h3>
        <button
          type="button"
          onClick={onEdit}
          className="shrink-0 text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
        >
          Edit
        </button>
      </div>

      {goal.why && <p className="whitespace-pre-line text-sm text-ink-secondary">{goal.why}</p>}

      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        <Stat label="Difficulty" detail={difficultyLabel(goal.difficulty)}>
          <RatingMeter value={goal.difficulty} label="Difficulty" />
        </Stat>
        <Stat label="Timeline" detail={horizonLabel(goal.horizon)} />
        <Stat label="For me" detail={importanceLabel(goal.importance_me)}>
          <RatingMeter value={goal.importance_me} label="Importance to me" />
        </Stat>
        <Stat label="Legacy" detail={importanceLabel(goal.importance_legacy)}>
          <RatingMeter value={goal.importance_legacy} label="Importance to my legacy" />
        </Stat>
      </dl>

      {goal.goals.length > 0 && (
        <div className="border-t border-line pt-3">
          <p className="eyebrow">Served by</p>
          <ul className="mt-1.5 flex flex-wrap gap-1.5">
            {goal.goals.map((linked) => (
              <li
                key={linked.id}
                className="rounded-full border border-line-strong px-2.5 py-0.5 text-xs text-ink-secondary"
              >
                {linked.achieved_at ? "✓ " : ""}
                {linked.title}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="flex flex-wrap gap-2 pt-1">
        <button
          type="button"
          className="btn"
          disabled={busy}
          onClick={() => run(() => setVisionAchieved(goal.id, !goal.achieved_at))}
        >
          {goal.achieved_at ? "Not achieved yet" : "Mark achieved"}
        </button>
      </div>
      {error && <p className="text-sm text-critical">{error}</p>}
    </article>
  );
}

function Stat({
  label,
  detail,
  children,
}: {
  label: string;
  detail: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-ink-muted">{label}</dt>
      <dd className="flex items-center gap-2">
        {children}
        <span className="truncate text-ink-secondary">{detail}</span>
      </dd>
    </div>
  );
}

function VisionForm({
  goal,
  currentGoals,
  onDone,
}: {
  goal?: VisionGoalDetail;
  currentGoals: LinkedGoal[];
  onDone: () => void;
}) {
  const router = useRouter();
  const [values, setValues] = useState<VisionInputValues>(() => ({
    title: goal?.title ?? "",
    why: goal?.why ?? "",
    difficulty: goal?.difficulty ?? 3,
    horizon: goal?.horizon ?? "5_10y",
    importance_me: goal?.importance_me ?? 3,
    importance_legacy: goal?.importance_legacy ?? 3,
    goalIds: goal?.goals.map((g) => g.id) ?? [],
  }));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<VisionInputValues>) => setValues((v) => ({ ...v, ...patch }));
  const formId = goal?.id ?? "new";

  // Current goals not yet serving another lifetime goal, plus this one's own.
  const linkable = currentGoals.filter(
    (g) => !g.vision_id || g.vision_id === goal?.id || values.goalIds.includes(g.id),
  );

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await saveVisionGoal(goal?.id ?? null, { ...values, why: values.why || null });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone();
    router.refresh();
  }

  async function remove() {
    if (!goal || !window.confirm(`Delete "${goal.title}"? Linked goals in Goals are kept.`)) return;
    setBusy(true);
    const result = await deleteVisionGoal(goal.id);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    onDone();
    router.refresh();
  }

  return (
    <form onSubmit={save} className="card space-y-4 p-4" style={{ borderColor: "var(--accent)" }}>
      <p className="eyebrow">{goal ? "Edit lifetime goal" : "New lifetime goal"}</p>

      <div className="space-y-1.5">
        <label htmlFor={`${formId}-title`} className="text-sm font-medium">
          What do you want to achieve?
        </label>
        <input
          id={`${formId}-title`}
          className="field"
          value={values.title}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="e.g. Build a business my children can run"
          maxLength={200}
          required
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor={`${formId}-why`} className="text-sm font-medium">
          Why it matters <span className="font-normal text-ink-muted">(optional)</span>
        </label>
        <textarea
          id={`${formId}-why`}
          className="field min-h-20"
          value={values.why ?? ""}
          onChange={(e) => set({ why: e.target.value })}
          maxLength={4000}
        />
      </div>

      <RatingPicker
        id={`${formId}-difficulty`}
        label="Difficulty"
        value={values.difficulty}
        labels={DIFFICULTY}
        onChange={(difficulty) => set({ difficulty })}
      />

      <div className="space-y-1.5">
        <span id={`${formId}-horizon`} className="text-sm font-medium">
          How long it will take
        </span>
        <div role="radiogroup" aria-labelledby={`${formId}-horizon`} className="grid grid-cols-3 gap-1.5">
          {HORIZONS.map((h) => (
            <button
              key={h.id}
              type="button"
              role="radio"
              aria-checked={values.horizon === h.id}
              onClick={() => set({ horizon: h.id })}
              className="rounded-md border px-2 py-2 text-xs font-medium"
              style={{
                background:
                  values.horizon === h.id
                    ? "color-mix(in srgb, var(--accent) 22%, transparent)"
                    : "var(--surface-sunken)",
                borderColor: values.horizon === h.id ? "var(--accent)" : "var(--border)",
                color: values.horizon === h.id ? "var(--ink)" : "var(--ink-secondary)",
              }}
            >
              {h.label}
            </button>
          ))}
        </div>
      </div>

      <RatingPicker
        id={`${formId}-me`}
        label="Importance to me"
        value={values.importance_me}
        labels={IMPORTANCE}
        onChange={(importance_me) => set({ importance_me })}
      />
      <RatingPicker
        id={`${formId}-legacy`}
        label="Importance to my legacy"
        value={values.importance_legacy}
        labels={IMPORTANCE}
        onChange={(importance_legacy) => set({ importance_legacy })}
      />

      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Current goals that serve it</legend>
        {linkable.length === 0 ? (
          <p className="text-sm text-ink-muted">
            No free goals in Goals to link. Add current goals there and link them here.
          </p>
        ) : (
          <ul className="max-h-56 space-y-1 overflow-y-auto">
            {linkable.map((g) => {
              const checked = values.goalIds.includes(g.id);
              return (
                <li key={g.id}>
                  <label className="flex items-center gap-2.5 rounded-md px-1 py-1.5 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-[var(--accent)]"
                      checked={checked}
                      onChange={() =>
                        set({
                          goalIds: checked
                            ? values.goalIds.filter((x) => x !== g.id)
                            : [...values.goalIds, g.id],
                        })
                      }
                    />
                    <span className={g.achieved_at ? "text-ink-muted line-through" : ""}>{g.title}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </fieldset>

      {error && <p className="text-sm text-critical">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : goal ? "Save" : "Add goal"}
        </button>
        <button type="button" className="btn" onClick={onDone} disabled={busy}>
          Cancel
        </button>
        {goal && (
          <button type="button" className="btn btn-danger ml-auto" onClick={remove} disabled={busy}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
