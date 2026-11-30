"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  addMedia,
  deleteMedia,
  setMediaStatus,
  updateMedia,
  updateProgress,
  type MediaInput,
} from "@/app/media/actions";
import {
  bookPercent,
  categoriesOf,
  describeProgress,
  KIND_LABELS,
  MEDIA_STATUSES,
  nextEpisode,
  nextSeason,
  sectionsFor,
  sortForSection,
  statusLabel,
  type MediaItem,
  type MediaKind,
  type MediaStatus,
} from "@/lib/media";
import { formatShortDate } from "@/lib/routine";

type Result = { ok: true } | { ok: false; error: string };

/**
 * One kind of media - books, series or movies - split by where each one is:
 * under way first, then the list, then what is finished. Books can be
 * filtered by your own categories.
 */
export function MediaBoard({ kind, items }: { kind: MediaKind; items: MediaItem[] }) {
  const [adding, setAdding] = useState(false);
  const [category, setCategory] = useState<string | null>(null);
  const categories = kind === "book" ? categoriesOf(items) : [];
  const filtered = category
    ? items.filter((item) => item.category?.trim().toLowerCase() === category.toLowerCase())
    : items;
  const label = KIND_LABELS[kind];

  return (
    <div className="space-y-5">
      {adding ? (
        <MediaForm kind={kind} categories={categories} onDone={() => setAdding(false)} />
      ) : (
        <button type="button" className="btn btn-primary" onClick={() => setAdding(true)}>
          Add a {label.one}
        </button>
      )}

      {categories.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {[null, ...categories].map((name) => (
            <button
              key={name ?? "all"}
              type="button"
              aria-pressed={category === name}
              onClick={() => setCategory(name)}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
                category === name
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line-strong text-ink-secondary"
              }`}
            >
              {name ?? "All"}
            </button>
          ))}
        </div>
      )}

      {items.length === 0 && !adding && (
        <p className="card p-4 text-sm text-ink-secondary">
          {kind === "book"
            ? "No books yet. Add the ones you are reading and the ones you mean to read next."
            : kind === "series"
              ? "No series yet. Add what you are watching and what you want to start."
              : "No movies yet. Add the ones you want to see."}
        </p>
      )}

      {sectionsFor(kind).map((status) => {
        const inSection = sortForSection(
          filtered.filter((item) => item.status === status),
          status,
        );
        if (inSection.length === 0) return null;
        return (
          <Section
            key={status}
            kind={kind}
            status={status}
            items={inSection}
            categories={categories}
          />
        );
      })}
    </div>
  );
}

function Section({
  kind,
  status,
  items,
  categories,
}: {
  kind: MediaKind;
  status: MediaStatus;
  items: MediaItem[];
  categories: string[];
}) {
  // The finished and dropped piles stay folded away until asked for.
  const foldable = status === "done" || status === "dropped";
  const [open, setOpen] = useState(!foldable);

  return (
    <section className="space-y-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="eyebrow">
          {statusLabel(kind, status)}
          <span className="ml-2 tabular">{items.length}</span>
        </h2>
        {foldable && (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            className="text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
          >
            {open ? "Hide" : "Show"}
          </button>
        )}
      </div>
      {open && (
        <ul className="space-y-2.5">
          {items.map((item) => (
            <li key={item.id}>
              <MediaCard item={item} categories={categories} />
            </li>
          ))}
        </ul>
      )}
    </section>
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

function MediaCard({ item, categories }: { item: MediaItem; categories: string[] }) {
  const [editing, setEditing] = useState(false);
  const [pageDraft, setPageDraft] = useState<string | null>(null);
  const { busy, error, run } = useRun();

  if (editing) {
    return (
      <MediaForm
        kind={item.kind}
        item={item}
        categories={categories}
        onDone={() => setEditing(false)}
      />
    );
  }

  const progress = describeProgress(item);
  const percent = item.kind === "book" && item.status === "active" ? bookPercent(item) : null;
  const byline = [item.creator, item.kind === "book" ? item.category : null].filter(Boolean).join(" · ");
  const lessonHref = `/who/lessons/new?kind=${item.kind}&title=${encodeURIComponent(item.title)}`;

  return (
    <article className={`card space-y-3 p-4 ${item.status === "dropped" ? "opacity-70" : ""}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <h3 className="font-display text-[1.375rem] font-semibold leading-tight">{item.title}</h3>
          {byline && <p className="text-sm text-ink-muted">{byline}</p>}
        </div>
        <button
          type="button"
          onClick={() => setEditing(true)}
          aria-label={`Edit ${item.title}`}
          className="shrink-0 text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
        >
          Edit
        </button>
      </div>

      {(progress || item.finished_on) && (
        <div className="space-y-1.5">
          {progress && item.status !== "done" && (
            <p className="text-sm text-ink-secondary tabular">{progress}</p>
          )}
          {percent !== null && (
            <div className="h-1.5 overflow-hidden rounded-full bg-grid" aria-hidden>
              <div className="h-full rounded-full bg-accent" style={{ width: `${percent}%` }} />
            </div>
          )}
          {item.status === "done" && item.finished_on && (
            <p className="text-sm text-ink-secondary">
              {statusLabel(item.kind, "done")} {formatShortDate(item.finished_on)}
            </p>
          )}
        </div>
      )}

      {item.notes && <p className="whitespace-pre-line text-sm text-ink-secondary">{item.notes}</p>}

      {/* The next thing you would do with it, one tap away. */}
      <div className="flex flex-wrap items-center gap-2">
        {item.status === "want" && item.kind !== "movie" && (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => run(() => setMediaStatus(item.id, "active"))}
          >
            {item.kind === "book" ? "Start reading" : "Start watching"}
          </button>
        )}

        {item.kind === "book" && item.status === "active" && (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const page = Number(pageDraft);
              if (!Number.isInteger(page) || page < 0) return;
              void run(() => updateProgress(item.id, { current_page: page }), () => setPageDraft(null));
            }}
          >
            <label htmlFor={`page-${item.id}`} className="text-sm text-ink-muted">
              On page
            </label>
            <input
              id={`page-${item.id}`}
              className="field w-20 py-2 tabular"
              type="number"
              inputMode="numeric"
              min={0}
              max={item.total_pages ?? undefined}
              placeholder="Page"
              value={pageDraft ?? String(item.current_page ?? "")}
              onChange={(e) => setPageDraft(e.target.value)}
            />
            {pageDraft !== null && pageDraft !== String(item.current_page ?? "") && (
              <button type="submit" className="btn btn-primary" disabled={busy}>
                Save page
              </button>
            )}
          </form>
        )}

        {item.kind === "series" && item.status === "active" && (
          <>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy}
              onClick={() => run(() => updateProgress(item.id, nextEpisode(item)))}
            >
              +1 episode
            </button>
            <button
              type="button"
              className="btn"
              disabled={busy || (item.total_seasons !== null && (item.season ?? 0) >= item.total_seasons)}
              onClick={() => run(() => updateProgress(item.id, nextSeason(item)))}
            >
              Next season
            </button>
          </>
        )}

        {(item.status === "active" || (item.kind === "movie" && item.status === "want")) && (
          <button
            type="button"
            className="btn"
            disabled={busy}
            onClick={() => run(() => setMediaStatus(item.id, "done"))}
          >
            {item.kind === "movie" ? "Watched" : "Finished"}
          </button>
        )}

        {(item.status === "active" || item.status === "done") && (
          <Link href={lessonHref} className="text-sm font-medium text-accent underline underline-offset-4">
            Note a lesson
          </Link>
        )}
      </div>
      {error && <p className="text-sm text-critical">{error}</p>}
    </article>
  );
}

const toNumber = (value: string) => {
  const n = Number(value);
  return value.trim() === "" || !Number.isFinite(n) ? null : Math.round(n);
};

function MediaForm({
  kind,
  item,
  categories,
  onDone,
}: {
  kind: MediaKind;
  item?: MediaItem;
  categories: string[];
  onDone: () => void;
}) {
  const { busy, error, run } = useRun();
  const [v, setV] = useState(() => ({
    title: item?.title ?? "",
    creator: item?.creator ?? "",
    category: item?.category ?? "",
    status: item?.status ?? ("want" as MediaStatus),
    current_page: item?.current_page?.toString() ?? "",
    total_pages: item?.total_pages?.toString() ?? "",
    season: item?.season?.toString() ?? "",
    episode: item?.episode?.toString() ?? "",
    total_seasons: item?.total_seasons?.toString() ?? "",
    notes: item?.notes ?? "",
  }));
  const set = (patch: Partial<typeof v>) => setV((current) => ({ ...current, ...patch }));
  const id = item?.id ?? `new-${kind}`;
  const label = KIND_LABELS[kind];
  const statuses = kind === "movie" ? MEDIA_STATUSES.filter((s) => s !== "active") : MEDIA_STATUSES;

  function payload(): MediaInput {
    return {
      kind,
      title: v.title,
      creator: v.creator.trim() || null,
      category: v.category.trim() || null,
      status: v.status,
      current_page: toNumber(v.current_page),
      total_pages: toNumber(v.total_pages),
      season: toNumber(v.season),
      episode: toNumber(v.episode),
      total_seasons: toNumber(v.total_seasons),
      notes: v.notes.trim() || null,
    };
  }

  return (
    <form
      className="card space-y-4 p-4"
      style={{ borderColor: "var(--accent)" }}
      onSubmit={(e) => {
        e.preventDefault();
        void run(() => (item ? updateMedia(item.id, payload()) : addMedia(payload())), onDone);
      }}
    >
      <p className="eyebrow">{item ? `Edit ${label.one}` : `New ${label.one}`}</p>

      <Field id={`${id}-title`} label="Title">
        <input
          id={`${id}-title`}
          className="field"
          value={v.title}
          onChange={(e) => set({ title: e.target.value })}
          maxLength={300}
          required
        />
      </Field>

      <Field
        id={`${id}-creator`}
        label={kind === "book" ? "Author" : kind === "series" ? "Where to watch" : "Director or where to watch"}
        optional
      >
        <input
          id={`${id}-creator`}
          className="field"
          value={v.creator}
          onChange={(e) => set({ creator: e.target.value })}
          placeholder={kind === "book" ? "e.g. Ryan Holiday" : "e.g. Netflix"}
          maxLength={200}
        />
      </Field>

      {kind === "book" && (
        <Field id={`${id}-category`} label="Category" optional>
          <input
            id={`${id}-category`}
            className="field"
            list={`${id}-categories`}
            value={v.category}
            onChange={(e) => set({ category: e.target.value })}
            placeholder="Pick one or type a new one, e.g. Business"
            maxLength={60}
          />
          <datalist id={`${id}-categories`}>
            {categories.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
          {categories.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {categories.map((name) => (
                <button
                  key={name}
                  type="button"
                  onClick={() => set({ category: name })}
                  className={`rounded-full border px-2.5 py-0.5 text-xs font-medium ${
                    v.category.trim().toLowerCase() === name.toLowerCase()
                      ? "border-accent bg-accent text-accent-ink"
                      : "border-line-strong text-ink-secondary"
                  }`}
                >
                  {name}
                </button>
              ))}
            </div>
          )}
        </Field>
      )}

      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">Status</legend>
        <div className="flex flex-wrap gap-1.5">
          {statuses.map((status) => (
            <button
              key={status}
              type="button"
              aria-pressed={v.status === status}
              onClick={() => set({ status })}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
                v.status === status
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line-strong text-ink-secondary"
              }`}
            >
              {statusLabel(kind, status)}
            </button>
          ))}
        </div>
      </fieldset>

      {kind === "book" && (
        <div className="grid grid-cols-2 gap-3">
          <Field id={`${id}-page`} label="Page I'm on" optional>
            <NumberInput id={`${id}-page`} value={v.current_page} onChange={(current_page) => set({ current_page })} />
          </Field>
          <Field id={`${id}-pages`} label="Total pages" optional>
            <NumberInput id={`${id}-pages`} value={v.total_pages} onChange={(total_pages) => set({ total_pages })} />
          </Field>
        </div>
      )}

      {kind === "series" && (
        <div className="grid grid-cols-3 gap-3">
          <Field id={`${id}-season`} label="Season">
            <NumberInput id={`${id}-season`} value={v.season} onChange={(season) => set({ season })} min={1} />
          </Field>
          <Field id={`${id}-episode`} label="Episode">
            <NumberInput id={`${id}-episode`} value={v.episode} onChange={(episode) => set({ episode })} />
          </Field>
          <Field id={`${id}-seasons`} label="Seasons">
            <NumberInput
              id={`${id}-seasons`}
              value={v.total_seasons}
              onChange={(total_seasons) => set({ total_seasons })}
              min={1}
            />
          </Field>
        </div>
      )}

      <Field id={`${id}-notes`} label="Notes" optional>
        <textarea
          id={`${id}-notes`}
          className="field min-h-16"
          value={v.notes}
          onChange={(e) => set({ notes: e.target.value })}
          placeholder={kind === "book" ? "Who recommended it, why you want to read it" : "Who recommended it"}
          maxLength={4000}
        />
      </Field>

      {error && <p className="text-sm text-critical">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : item ? "Save" : `Add ${label.one}`}
        </button>
        <button type="button" className="btn" onClick={onDone} disabled={busy}>
          Cancel
        </button>
        {item && (
          <button
            type="button"
            className="btn btn-danger ml-auto"
            disabled={busy}
            onClick={() => {
              if (window.confirm(`Delete "${item.title}"?`)) void run(() => deleteMedia(item.id), onDone);
            }}
          >
            Delete
          </button>
        )}
      </div>
    </form>
  );
}

function Field({
  id,
  label,
  optional,
  children,
}: {
  id: string;
  label: string;
  optional?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-sm font-medium">
        {label} {optional && <span className="font-normal text-ink-muted">(optional)</span>}
      </label>
      {children}
    </div>
  );
}

function NumberInput({
  id,
  value,
  onChange,
  min = 0,
}: {
  id: string;
  value: string;
  onChange: (value: string) => void;
  min?: number;
}) {
  return (
    <input
      id={id}
      className="field tabular"
      type="number"
      inputMode="numeric"
      min={min}
      value={value}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
