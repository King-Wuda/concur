"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

import { addStyleLink, addStyleNote, deleteStyleItem, updateStyleItem } from "@/app/style/actions";
import { NoteScanner } from "@/components/who/NoteScanner";
import { appendTranscript, withoutHeading } from "@/lib/notes";
import {
  matchesStyleSearch,
  sourceLabel,
  STYLE_GROUPS,
  styleGroupLabel,
  type StyleGroup,
  type StyleItem,
} from "@/lib/style";
import { createClient } from "@/lib/supabase/client";

/**
 * Everything your look is built from, grouped: links to videos and posts, and
 * your own notes - typed, scanned from handwritten pages, or with photos.
 * Links open where they live rather than playing here.
 */
export function StyleBoard({
  items,
  photoUrls,
  userId,
}: {
  items: StyleItem[];
  /** Short-lived links to the notes' photos, keyed by storage path. */
  photoUrls: Record<string, string>;
  userId: string;
}) {
  const [filter, setFilter] = useState<StyleGroup | "all">("all");
  const [query, setQuery] = useState("");
  const counts = new Map<string, number>();
  for (const item of items) counts.set(item.group, (counts.get(item.group) ?? 0) + 1);

  const shown = items.filter(
    (item) => (filter === "all" || item.group === filter) && matchesStyleSearch(item, query),
  );

  return (
    <div className="space-y-5">
      <Composer defaultGroup={filter === "all" ? "outfits" : filter} userId={userId} />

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
              {g.id === "all" ? items.length : (counts.get(g.id) ?? 0)}
            </span>
          </button>
        ))}
      </div>

      {items.length > 6 && (
        <input
          type="search"
          className="field"
          placeholder="Search links and notes"
          aria-label="Search links and notes"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      )}

      {items.length === 0 ? (
        <p className="card p-4 text-sm text-ink-secondary">
          Nothing saved yet. Paste a link to a video that shows the look you want, or write down
          what you have worked out about your style.
        </p>
      ) : shown.length === 0 ? (
        <p className="text-sm text-ink-secondary">
          {query
            ? "Nothing matches that."
            : `Nothing saved under ${styleGroupLabel(filter as StyleGroup)} yet.`}
        </p>
      ) : (
        <ul className="space-y-2.5">
          {shown.map((item) => (
            <li key={item.id}>
              {item.kind === "link" ? (
                <LinkCard item={item} showGroup={filter === "all"} />
              ) : (
                <NoteCard
                  item={item}
                  photoUrls={photoUrls}
                  showGroup={filter === "all"}
                  userId={userId}
                />
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Adding                                                                     */
/* -------------------------------------------------------------------------- */

function GroupPicker({
  value,
  onChange,
  compact = false,
}: {
  value: StyleGroup;
  onChange: (group: StyleGroup) => void;
  compact?: boolean;
}) {
  return (
    <div role="radiogroup" aria-label="Group" className="flex flex-wrap gap-1.5">
      {STYLE_GROUPS.map((g) => (
        <button
          key={g.id}
          type="button"
          role="radio"
          aria-checked={value === g.id}
          onClick={() => onChange(g.id)}
          className={`rounded-md border font-medium ${compact ? "px-2.5 py-1 text-xs" : "px-2.5 py-1.5 text-sm"}`}
          style={{
            background:
              value === g.id
                ? "color-mix(in srgb, var(--accent) 22%, transparent)"
                : "var(--surface-sunken)",
            borderColor: value === g.id ? "var(--accent)" : "var(--border)",
            color: value === g.id ? "var(--ink)" : "var(--ink-secondary)",
          }}
        >
          {g.label}
        </button>
      ))}
    </div>
  );
}

function Composer({ defaultGroup, userId }: { defaultGroup: StyleGroup; userId: string }) {
  const [mode, setMode] = useState<"link" | "note">("link");
  const [group, setGroup] = useState<StyleGroup | null>(null);
  const chosen = group ?? defaultGroup;

  return (
    <section className="card space-y-3 p-4">
      <div className="flex items-center justify-between gap-3">
        <p className="eyebrow">Save to Style</p>
        <div role="tablist" aria-label="What to save" className="flex rounded-lg border border-line-strong p-0.5">
          {(["link", "note"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-md px-3 py-1 text-sm font-medium ${
                mode === m ? "bg-accent text-accent-ink" : "text-ink-secondary"
              }`}
            >
              {m === "link" ? "Link" : "Note"}
            </button>
          ))}
        </div>
      </div>
      {mode === "link" ? (
        <AddLink group={chosen} onGroup={setGroup} />
      ) : (
        <AddNote group={chosen} onGroup={setGroup} userId={userId} />
      )}
    </section>
  );
}

function AddLink({ group, onGroup }: { group: StyleGroup; onGroup: (g: StyleGroup) => void }) {
  const router = useRouter();
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [withNote, setWithNote] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await addStyleLink({ url, group, note: note.trim() || null });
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
    <form onSubmit={save} className="space-y-3">
      <input
        id="style-url"
        className="field"
        type="url"
        inputMode="url"
        autoComplete="off"
        aria-label="Link"
        placeholder="Paste a YouTube, TikTok or Instagram link"
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        required
      />
      <GroupPicker value={group} onChange={onGroup} />
      {withNote && (
        <textarea
          className="field min-h-16"
          placeholder="Why you saved it, e.g. ask for a 2 on the sides"
          aria-label="Note"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={2000}
        />
      )}
      {error && <p className="text-sm text-critical">{error}</p>}
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" className="btn btn-primary" disabled={busy || !url.trim()}>
          {busy ? "Saving…" : `Save to ${styleGroupLabel(group)}`}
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

type Photo = { path: string; url: string };

function PhotoStrip({ photos, onRemove }: { photos: Photo[]; onRemove?: (path: string) => void }) {
  if (photos.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2">
      {photos.map((photo, index) => (
        <li key={photo.path} className="relative">
          <a href={photo.url || undefined} target="_blank" rel="noopener noreferrer">
            {photo.url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={photo.url}
                alt={`Photo ${index + 1}`}
                className="size-20 rounded-lg border border-line object-cover"
              />
            ) : (
              <span className="flex size-20 items-center justify-center rounded-lg border border-line text-xs text-ink-muted">
                Photo
              </span>
            )}
          </a>
          {onRemove && (
            <button
              type="button"
              onClick={() => onRemove(photo.path)}
              aria-label={`Remove photo ${index + 1}`}
              className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full border border-line-strong bg-surface text-xs"
            >
              ✕
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Photos uploaded in this visit and not saved: removing one deletes the file. */
function useNotePhotos(initial: Photo[]) {
  const [photos, setPhotos] = useState<Photo[]>(initial);
  const [fresh, setFresh] = useState<string[]>([]);
  return {
    photos,
    add(paths: string[], previews: string[]) {
      setPhotos((current) => [...current, ...paths.map((path, i) => ({ path, url: previews[i] ?? "" }))]);
      setFresh((current) => [...current, ...paths]);
    },
    remove(path: string) {
      setPhotos((current) => current.filter((p) => p.path !== path));
      if (fresh.includes(path)) {
        setFresh((current) => current.filter((p) => p !== path));
        void createClient().storage.from("notes").remove([path]);
      }
    },
    reset() {
      setPhotos([]);
      setFresh([]);
    },
  };
}

function NoteFields({
  idPrefix,
  title,
  body,
  onTitle,
  onBody,
  userId,
  photos,
}: {
  idPrefix: string;
  title: string;
  body: string;
  onTitle: (title: string) => void;
  onBody: (update: (body: string) => string) => void;
  userId: string;
  photos: ReturnType<typeof useNotePhotos>;
}) {
  return (
    <>
      <input
        id={`${idPrefix}-title`}
        className="field"
        aria-label="Title"
        placeholder="Title (optional), e.g. My colours"
        value={title}
        onChange={(e) => onTitle(e.target.value)}
        maxLength={300}
      />
      <NoteScanner
        userId={userId}
        allowPlainPhotos
        onScanned={({ paths, previews, text, suggestedTitle }) => {
          photos.add(paths, previews);
          if (text) {
            const useHeading = !title.trim() && suggestedTitle;
            if (useHeading) onTitle(suggestedTitle);
            onBody((current) =>
              appendTranscript(current, useHeading ? withoutHeading(text, suggestedTitle) : text),
            );
          }
        }}
      />
      <PhotoStrip photos={photos.photos} onRemove={photos.remove} />
      <textarea
        id={`${idPrefix}-body`}
        className="field min-h-32 leading-relaxed"
        aria-label="Note"
        placeholder="What suits you, what to buy, what to ask the barber…"
        value={body}
        onChange={(e) => onBody(() => e.target.value)}
      />
    </>
  );
}

function AddNote({
  group,
  onGroup,
  userId,
}: {
  group: StyleGroup;
  onGroup: (g: StyleGroup) => void;
  userId: string;
}) {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const photos = useNotePhotos([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await addStyleNote({
      group,
      title: title.trim() || null,
      body,
      image_paths: photos.photos.map((p) => p.path),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setTitle("");
    setBody("");
    photos.reset();
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-3">
      <GroupPicker value={group} onChange={onGroup} />
      <NoteFields
        idPrefix="new-note"
        title={title}
        body={body}
        onTitle={setTitle}
        onBody={(update) => setBody(update)}
        userId={userId}
        photos={photos}
      />
      {error && <p className="text-sm text-critical">{error}</p>}
      <button
        type="submit"
        className="btn btn-primary"
        disabled={busy || (!body.trim() && photos.photos.length === 0)}
      >
        {busy ? "Saving…" : `Save note to ${styleGroupLabel(group)}`}
      </button>
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Showing and editing                                                        */
/* -------------------------------------------------------------------------- */

function useItemActions(id: string) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return {
    busy,
    error,
    async run(action: () => Promise<{ ok: true } | { ok: false; error: string }>, after?: () => void) {
      setBusy(true);
      setError(null);
      const result = await action();
      setBusy(false);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      after?.();
      router.refresh();
    },
    remove(title: string) {
      if (!window.confirm(`Delete "${title}"?`)) return;
      return this.run(() => deleteStyleItem(id));
    },
  };
}

function EditToggle({ editing, onClick, title }: { editing: boolean; onClick: () => void; title: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-expanded={editing}
      aria-label={editing ? "Close" : `Edit ${title}`}
      className="shrink-0 self-start px-1 text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
    >
      {editing ? "Close" : "Edit"}
    </button>
  );
}

function LinkCard({ item, showGroup }: { item: StyleItem; showGroup: boolean }) {
  const [editing, setEditing] = useState(false);
  const [thumbBroken, setThumbBroken] = useState(false);
  const [values, setValues] = useState({ group: item.group, title: item.title, note: item.body ?? "" });
  const actions = useItemActions(item.id);
  const url = item.url ?? "";
  const source = [sourceLabel(url), item.author].filter(Boolean).join(" · ");

  return (
    <article className="card overflow-hidden">
      <div className="flex items-stretch gap-3 p-3">
        <a href={url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-3">
          <span className="relative block aspect-video w-28 shrink-0 overflow-hidden rounded-lg bg-sunken">
            {item.thumbnail_url && !thumbBroken ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={item.thumbnail_url}
                alt=""
                loading="lazy"
                referrerPolicy="no-referrer"
                onError={() => setThumbBroken(true)}
                className="size-full object-cover"
              />
            ) : (
              <span className="flex size-full items-center justify-center text-xs font-semibold uppercase tracking-[0.14em] text-ink-muted">
                {sourceLabel(url).slice(0, 10) || "Link"}
              </span>
            )}
          </span>
          <span className="min-w-0 flex-1 space-y-0.5">
            {showGroup && <span className="eyebrow block">{styleGroupLabel(item.group)}</span>}
            <span className="line-clamp-2 block text-[0.9375rem] font-medium leading-snug">{item.title}</span>
            {source && <span className="block truncate text-xs text-ink-muted">{source} ↗</span>}
          </span>
        </a>
        <EditToggle editing={editing} onClick={() => setEditing((v) => !v)} title={item.title} />
      </div>

      {item.body && !editing && (
        <p className="whitespace-pre-line border-t border-line px-3 py-2.5 text-sm text-ink-secondary">
          {item.body}
        </p>
      )}

      {editing && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void actions.run(
              () =>
                updateStyleItem(item.id, {
                  group: values.group,
                  title: values.title,
                  body: values.note.trim() || null,
                }),
              () => setEditing(false),
            );
          }}
          className="space-y-3 border-t border-line p-3"
        >
          <GroupPicker value={values.group} onChange={(group) => setValues((v) => ({ ...v, group }))} compact />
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
          {actions.error && <p className="text-sm text-critical">{actions.error}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="submit" className="btn btn-primary" disabled={actions.busy}>
              Save
            </button>
            <button
              type="button"
              className="btn btn-danger ml-auto"
              onClick={() => actions.remove(item.title)}
              disabled={actions.busy}
            >
              Delete
            </button>
          </div>
        </form>
      )}
    </article>
  );
}

function NoteCard({
  item,
  photoUrls,
  showGroup,
  userId,
}: {
  item: StyleItem;
  photoUrls: Record<string, string>;
  showGroup: boolean;
  userId: string;
}) {
  const [editing, setEditing] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const stored = item.image_paths.map((path) => ({ path, url: photoUrls[path] ?? "" }));
  // A note named from its first line shows that line once, as the title.
  const body = item.body ? withoutHeading(item.body, item.title) : "";
  const long = body.length > 220 || body.split("\n").length > 4;

  return (
    <article className="card overflow-hidden">
      <div className="flex items-start gap-3 p-4">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="eyebrow">
            {showGroup ? `${styleGroupLabel(item.group)} · ` : ""}Note
            {item.image_paths.length > 0 &&
              ` · ${item.image_paths.length} photo${item.image_paths.length === 1 ? "" : "s"}`}
          </p>
          <h3 className="font-display text-[1.25rem] font-semibold leading-tight">{item.title}</h3>
        </div>
        <EditToggle editing={editing} onClick={() => setEditing((v) => !v)} title={item.title} />
      </div>

      {editing ? (
        <EditNote item={item} photos={stored} userId={userId} onDone={() => setEditing(false)} />
      ) : (
        <div className="space-y-3 px-4 pb-4">
          {body && (
            <div>
              <p
                className={`whitespace-pre-line text-sm leading-relaxed text-ink-secondary ${
                  expanded ? "" : "line-clamp-4"
                }`}
              >
                {body}
              </p>
              {long && (
                <button
                  type="button"
                  onClick={() => setExpanded((v) => !v)}
                  className="mt-1 text-sm font-medium text-accent"
                >
                  {expanded ? "Show less" : "Show all"}
                </button>
              )}
            </div>
          )}
          <PhotoStrip photos={stored} />
        </div>
      )}
    </article>
  );
}

function EditNote({
  item,
  photos: initialPhotos,
  userId,
  onDone,
}: {
  item: StyleItem;
  photos: Photo[];
  userId: string;
  onDone: () => void;
}) {
  const [group, setGroup] = useState(item.group);
  const [title, setTitle] = useState(item.title);
  const [body, setBody] = useState(item.body ?? "");
  const photos = useNotePhotos(initialPhotos);
  const actions = useItemActions(item.id);

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void actions.run(
          () =>
            updateStyleItem(item.id, {
              group,
              title: title.trim() || null,
              body,
              image_paths: photos.photos.map((p) => p.path),
            }),
          onDone,
        );
      }}
      className="space-y-3 border-t border-line p-4"
    >
      <GroupPicker value={group} onChange={setGroup} compact />
      <NoteFields
        idPrefix={`note-${item.id}`}
        title={title}
        body={body}
        onTitle={setTitle}
        onBody={(update) => setBody(update)}
        userId={userId}
        photos={photos}
      />
      {actions.error && <p className="text-sm text-critical">{actions.error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary" disabled={actions.busy}>
          Save
        </button>
        <button
          type="button"
          className="btn btn-danger ml-auto"
          onClick={() => actions.remove(item.title)}
          disabled={actions.busy}
        >
          Delete
        </button>
      </div>
    </form>
  );
}
