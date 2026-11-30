"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { addStyleLink, deleteStyleLink, updateStyleLink } from "@/app/style/actions";
import {
  matchesStyleSearch,
  sourceLabel,
  STYLE_GROUPS,
  styleGroupLabel,
  type StyleGroup,
  type StyleLink,
} from "@/lib/style";

/**
 * Saved style and grooming links, grouped. Paste a link, pick its group, and
 * it is kept with the video's own title. Tapping one opens it where it lives -
 * YouTube, TikTok, Instagram - rather than playing it here.
 */
export function StyleBoard({ links }: { links: StyleLink[] }) {
  const [filter, setFilter] = useState<StyleGroup | "all">("all");
  const [query, setQuery] = useState("");
  const counts = new Map<string, number>();
  for (const link of links) counts.set(link.group, (counts.get(link.group) ?? 0) + 1);

  const shown = links.filter(
    (link) => (filter === "all" || link.group === filter) && matchesStyleSearch(link, query),
  );

  return (
    <div className="space-y-5">
      <AddLink defaultGroup={filter === "all" ? "outfits" : filter} />

      <div className="flex flex-wrap gap-1.5">
        {[{ id: "all" as const, label: "All" }, ...STYLE_GROUPS].map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={filter === g.id}
            onClick={() => setFilter(g.id)}
            className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
              filter === g.id
                ? "border-accent bg-accent text-accent-ink"
                : "border-line-strong text-ink-secondary"
            }`}
          >
            {g.label}
            <span className="ml-1.5 tabular opacity-70">
              {g.id === "all" ? links.length : (counts.get(g.id) ?? 0)}
            </span>
          </button>
        ))}
      </div>

      {links.length > 6 && (
        <input
          type="search"
          className="field"
          placeholder="Search saved links"
          aria-label="Search saved links"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}

      {links.length === 0 ? (
        <p className="card p-4 text-sm text-ink-secondary">
          Nothing saved yet. When a video shows you who you want to look like, paste its link above
          so you never lose it.
        </p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          {query ? "Nothing matches that." : `Nothing saved under ${styleGroupLabel(filter as StyleGroup)} yet.`}
        </p>
      ) : (
        <ul className="space-y-2.5">
          {shown.map((link) => (
            <li key={link.id}>
              <LinkCard link={link} showGroup={filter === "all"} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function AddLink({ defaultGroup }: { defaultGroup: StyleGroup }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [group, setGroup] = useState<StyleGroup | null>(null);
  const [note, setNote] = useState("");
  const [withNote, setWithNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const chosen = group ?? defaultGroup;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await addStyleLink({ url, group: chosen, note: note.trim() || null });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setUrl("");
    setNote("");
    setWithNote(false);
    router.refresh();
  }

  return (
    <form onSubmit={save} className="card space-y-3 p-4">
      <label htmlFor="style-url" className="eyebrow block">
        Save a link
      </label>
      <input
        id="style-url"
        className="field"
        type="url"
        inputMode="url"
        autoComplete="off"
        placeholder="Paste a YouTube, TikTok or Instagram link"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        required
      />
      <div role="radiogroup" aria-label="Group" className="flex flex-wrap gap-1.5">
        {STYLE_GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            role="radio"
            aria-checked={chosen === g.id}
            onClick={() => setGroup(g.id)}
            className="rounded-md border px-2.5 py-1.5 text-sm font-medium"
            style={{
              background:
                chosen === g.id ? "color-mix(in srgb, var(--accent) 22%, transparent)" : "var(--surface-sunken)",
              borderColor: chosen === g.id ? "var(--accent)" : "var(--border)",
              color: chosen === g.id ? "var(--ink)" : "var(--ink-secondary)",
            }}
          >
            {g.label}
          </button>
        ))}
      </div>
      {withNote ? (
        <textarea
          className="field min-h-16"
          placeholder="Why you saved it, e.g. ask for a 2 on the sides"
          aria-label="Note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={2000}
        />
      ) : null}
      {error && <p className="text-sm text-critical">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={busy || !url.trim()}>
          {busy ? "Saving…" : `Save to ${styleGroupLabel(chosen)}`}
        </button>
        {!withNote && (
          <button
            type="button"
            onClick={() => setWithNote(true)}
            className="text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
          >
            Add a note
          </button>
        )}
      </div>
    </form>
  );
}

function LinkCard({ link, showGroup }: { link: StyleLink; showGroup: boolean }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  const [thumbBroken, setThumbBroken] = useState(false);
  const [values, setValues] = useState({ group: link.group, title: link.title, note: link.note ?? "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await updateStyleLink(link.id, { ...values, note: values.note.trim() || null });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setEditing(false);
    router.refresh();
  }

  async function remove() {
    if (!window.confirm(`Delete "${link.title}"?`)) return;
    setBusy(true);
    const result = await deleteStyleLink(link.id);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.refresh();
  }

  const source = [sourceLabel(link.url), link.author].filter(Boolean).join(" · ");

  return (
    <article className="card overflow-hidden">
      <div className="flex items-stretch gap-3 p-3">
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-w-0 flex-1 items-center gap-3"
        >
          <span className="relative block aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-sunken">
            {link.thumbnail_url && !thumbBroken ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={link.thumbnail_url}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setThumbBroken(true)}
                className="size-full object-cover"
              />
            ) : (
              <span className="flex size-full items-center justify-center text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
                {sourceLabel(link.url).slice(0, 10) || "Link"}
              </span>
            )}
          </span>
          <span className="min-w-0 flex-1 space-y-0.5">
            {showGroup && <span className="eyebrow block">{styleGroupLabel(link.group)}</span>}
            <span className="line-clamp-2 block text-[0.9375rem] font-medium leading-snug">{link.title}</span>
            {source && <span className="block truncate text-xs text-ink-muted">{source} ↗</span>}
          </span>
        </a>
        <button
          type="button"
          onClick={() => setEditing((v) => !v)}
          aria-expanded={editing}
          aria-label={`Edit ${link.title}`}
          className="shrink-0 self-start px-1 text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
        >
          {editing ? "Close" : "Edit"}
        </button>
      </div>

      {link.note && !editing && (
        <p className="whitespace-pre-line border-t border-line px-3 py-2.5 text-sm text-ink-secondary">
          {link.note}
        </p>
      )}

      {editing && (
        <form onSubmit={save} className="space-y-3 border-t border-line p-3">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Group">
            {STYLE_GROUPS.map((g) => (
              <button
                key={g.id}
                type="button"
                role="radio"
                aria-checked={values.group === g.id}
                onClick={() => setValues((v) => ({ ...v, group: g.id }))}
                className={`rounded-full border px-2.5 py-1 text-xs font-medium ${
                  values.group === g.id
                    ? "border-accent bg-accent text-accent-ink"
                    : "border-line-strong text-ink-secondary"
                }`}
              >
                {g.label}
              </button>
            ))}
          </div>
          <input
            className="field"
            aria-label="Title"
            value={values.title}
            onChange={(e) => setValues((v) => ({ ...v, title: e.target.value }))}
            maxLength={300}
            required
          />
          <textarea
            className="field min-h-16"
            aria-label="Note"
            placeholder="Note (optional)"
            value={values.note}
            onChange={(e) => setValues((v) => ({ ...v, note: e.target.value }))}
            maxLength={2000}
          />
          {error && <p className="text-sm text-critical">{error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={busy}>
              Save
            </button>
            <button type="button" className="btn btn-danger ml-auto" onClick={remove} disabled={busy}>
              Delete
            </button>
          </div>
        </form>
      )}
    </article>
  );
}
