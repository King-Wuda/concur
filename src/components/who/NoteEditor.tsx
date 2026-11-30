"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { deleteNote, saveNote, type NoteInputValues } from "@/app/who/actions";
import { NoteScanner } from "@/components/who/NoteScanner";
import {
  appendTranscript,
  SOURCE_KINDS,
  withoutHeading,
  type LearningNote,
  type SourceKind,
} from "@/lib/notes";
import { createClient } from "@/lib/supabase/client";

type Photo = { path: string; url: string };

/**
 * Writing or editing a learning note: what it was from, and what you took
 * from it - typed, or scanned from photos of handwritten pages.
 */
export function NoteEditor({
  userId,
  note,
  photos: initialPhotos = [],
  defaultKind = "book",
  defaultSourceTitle = "",
}: {
  userId: string;
  note?: LearningNote;
  /** The note's stored photos with short-lived links to show them. */
  photos?: Photo[];
  defaultKind?: SourceKind;
  /** Filled in when coming from a book, series or movie in Media. */
  defaultSourceTitle?: string;
}) {
  const router = useRouter();
  const [values, setValues] = useState<Omit<NoteInputValues, "image_paths">>(() => ({
    source_kind: note?.source_kind ?? defaultKind,
    source_title: note?.source_title ?? defaultSourceTitle,
    title: note?.title ?? "",
    body: note?.body ?? "",
  }));
  const [photos, setPhotos] = useState<Photo[]>(initialPhotos);
  // Uploaded in this visit and not saved yet: removing one deletes the file.
  const [fresh, setFresh] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<typeof values>) => setValues((v) => ({ ...v, ...patch }));

  function removePhoto(path: string) {
    setPhotos((current) => current.filter((p) => p.path !== path));
    if (fresh.includes(path)) {
      setFresh((current) => current.filter((p) => p !== path));
      void createClient().storage.from("notes").remove([path]);
    }
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const result = await saveNote(note?.id ?? null, {
      ...values,
      title: values.title?.trim() || null,
      image_paths: photos.map((p) => p.path),
    });
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push(`/who/lessons/${result.data.id}`);
    router.refresh();
  }

  async function remove() {
    if (!note || !window.confirm("Delete this note and its photos?")) return;
    setBusy(true);
    const result = await deleteNote(note.id);
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    router.push("/who/lessons");
    router.refresh();
  }

  return (
    <form onSubmit={save} className="space-y-5">
      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium">From a</legend>
        <div className="flex flex-wrap gap-1.5">
          {SOURCE_KINDS.map((kind) => (
            <button
              key={kind.id}
              type="button"
              aria-pressed={values.source_kind === kind.id}
              onClick={() => set({ source_kind: kind.id })}
              className={`rounded-full border px-3 py-1.5 text-sm font-medium ${
                values.source_kind === kind.id
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line-strong text-ink-secondary"
              }`}
            >
              {kind.label}
            </button>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor="note-source" className="text-sm font-medium">
          Title of the {SOURCE_KINDS.find((k) => k.id === values.source_kind)?.label.toLowerCase()}
        </label>
        <input
          id="note-source"
          className="field"
          value={values.source_title}
          onChange={(e) => set({ source_title: e.target.value })}
          placeholder={
            values.source_kind === "book"
              ? "e.g. Meditations"
              : values.source_kind === "biography"
                ? "e.g. Steve Jobs by Walter Isaacson"
                : "e.g. Suits"
          }
          maxLength={200}
          required
        />
      </div>

      <div className="space-y-1.5">
        <label htmlFor="note-title" className="text-sm font-medium">
          Heading <span className="font-normal text-ink-muted">(optional)</span>
        </label>
        <input
          id="note-title"
          className="field"
          value={values.title ?? ""}
          onChange={(e) => set({ title: e.target.value })}
          placeholder="e.g. Chapter 4 - on discipline"
          maxLength={200}
        />
      </div>

      <section className="card space-y-3 p-4">
        <div>
          <p className="text-sm font-medium">Notes on paper?</p>
          <p className="text-sm text-ink-secondary">
            Photograph the pages and they are typed out for you.
          </p>
        </div>
        <NoteScanner
          userId={userId}
          onScanned={({ paths, previews, text, suggestedTitle }) => {
            setPhotos((current) => [
              ...current,
              ...paths.map((path, i) => ({ path, url: previews[i] ?? "" })),
            ]);
            setFresh((current) => [...current, ...paths]);
            if (text) {
              setValues((v) => {
                // An empty heading takes the one written on the page, which
                // then comes off the top of the text.
                const useHeading = !v.title?.trim() && suggestedTitle;
                return {
                  ...v,
                  body: appendTranscript(v.body, useHeading ? withoutHeading(text, suggestedTitle) : text),
                  title: useHeading ? suggestedTitle : v.title,
                };
              });
            }
          }}
        />
        {photos.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {photos.map((photo, index) => (
              <li key={photo.path} className="relative">
                {photo.url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={photo.url}
                    alt={`Page ${index + 1}`}
                    className="size-20 rounded-lg border border-line object-cover"
                  />
                ) : (
                  <span className="flex size-20 items-center justify-center rounded-lg border border-line text-xs text-ink-muted">
                    PDF
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => removePhoto(photo.path)}
                  aria-label={`Remove page ${index + 1}`}
                  className="absolute -right-1.5 -top-1.5 flex size-6 items-center justify-center rounded-full border border-line-strong bg-surface text-xs"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="space-y-1.5">
        <label htmlFor="note-body" className="text-sm font-medium">
          What I learnt
        </label>
        <textarea
          id="note-body"
          className="field min-h-64 leading-relaxed"
          value={values.body}
          onChange={(e) => set({ body: e.target.value })}
          placeholder="The ideas, quotes and lessons worth keeping."
        />
      </div>

      {error && <p className="text-sm text-critical">{error}</p>}

      <div className="flex flex-wrap gap-2">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? "Saving…" : "Save note"}
        </button>
        <Link href={note ? `/who/lessons/${note.id}` : "/who/lessons"} className="btn">
          Cancel
        </Link>
        {note && (
          <button type="button" className="btn btn-danger ml-auto" onClick={remove} disabled={busy}>
            Delete
          </button>
        )}
      </div>
    </form>
  );
}
