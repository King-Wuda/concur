"use client";

import Link from "next/link";
import { useState } from "react";

import {
  excerpt,
  matchesSearch,
  noteDate,
  SOURCE_KINDS,
  sourceKindLabel,
  type LearningNote,
  type SourceKind,
} from "@/lib/notes";

/** Every learning note, newest first, filtered by kind and searchable. */
export function NotesList({ notes }: { notes: LearningNote[] }) {
  const [kind, setKind] = useState<SourceKind | "all">("all");
  const [query, setQuery] = useState("");
  const counts = new Map<string, number>();
  for (const note of notes) counts.set(note.source_kind, (counts.get(note.source_kind) ?? 0) + 1);

  const shown = notes.filter(
    (note) => (kind === "all" || note.source_kind === kind) && matchesSearch(note, query),
  );

  if (notes.length === 0) {
    return (
      <p className="card p-4 text-sm text-ink-secondary">
        No notes yet. After your next chapter or episode, write down what is worth keeping, or
        photograph the page you wrote it on.
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <input
        type="search"
        className="field"
        placeholder="Search your notes"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        aria-label="Search your notes"
      />
      <div className="flex flex-wrap gap-1.5">
        {[{ id: "all" as const, label: "All" }, ...SOURCE_KINDS]
          .filter((k) => k.id === "all" || counts.has(k.id))
          .map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={kind === k.id}
              onClick={() => setKind(k.id)}
              className={`shrink-0 rounded-full border px-3 py-1.5 text-sm font-medium ${
                kind === k.id
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line-strong text-ink-secondary"
              }`}
            >
              {k.label}
              <span className="ml-1.5 tabular opacity-70">
                {k.id === "all" ? notes.length : counts.get(k.id)}
              </span>
            </button>
          ))}
      </div>

      {shown.length === 0 ? (
        <p className="text-sm text-ink-secondary">Nothing matches that.</p>
      ) : (
        <ul className="space-y-2.5">
          {shown.map((note) => (
            <li key={note.id}>
              <Link
                href={`/who/lessons/${note.id}`}
                className="card block space-y-1 p-4 transition-colors hover:border-line-strong"
              >
                <p className="eyebrow">
                  {sourceKindLabel(note.source_kind)} · {noteDate(note.created_at)}
                  {note.image_paths.length > 0 &&
                    ` · ${note.image_paths.length} photo${note.image_paths.length === 1 ? "" : "s"}`}
                </p>
                <p className="font-display text-[1.375rem] font-semibold leading-tight">
                  {note.source_title}
                </p>
                {note.title && <p className="text-sm font-medium">{note.title}</p>}
                {note.body && <p className="text-sm text-ink-secondary">{excerpt(note.body)}</p>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
