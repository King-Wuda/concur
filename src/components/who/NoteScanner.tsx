"use client";

import { useRef, useState } from "react";

import { prepareForUpload } from "@/lib/prepare-upload";
import { createClient } from "@/lib/supabase/client";

/**
 * Photograph pages of notes and have them typed out. The photos go straight
 * from the browser to private storage; only their paths go to the server,
 * which reads them and sends the text back. Nothing is saved until the note
 * is: the text lands in the form to be checked first.
 */

const MAX_PAGES = 6;
const MAX_UPLOAD_BYTES = 15 * 1024 * 1024;

type Phase = { kind: "idle" } | { kind: "uploading"; done: number; of: number } | { kind: "reading"; pages: number };

export function NoteScanner({
  userId,
  onScanned,
  allowPlainPhotos = false,
}: {
  userId: string;
  /** Also offer adding photos as they are, with nothing typed out. */
  allowPlainPhotos?: boolean;
  /** Called with the stored photos, and the text when it could be read. */
  onScanned: (result: {
    paths: string[];
    previews: string[];
    text: string | null;
    suggestedTitle: string | null;
  }) => void;
}) {
  const [phase, setPhase] = useState<Phase>({ kind: "idle" });
  const [error, setError] = useState<string | null>(null);
  const [warning, setWarning] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const plainRef = useRef<HTMLInputElement>(null);
  const busy = phase.kind !== "idle";

  async function scan(list: FileList | null, transcribe = true) {
    const files = Array.from(list ?? []);
    if (fileRef.current) fileRef.current.value = "";
    if (cameraRef.current) cameraRef.current.value = "";
    if (plainRef.current) plainRef.current.value = "";
    if (files.length === 0) return;
    setError(null);
    setWarning(null);
    if (files.length > MAX_PAGES) {
      setError(`Up to ${MAX_PAGES} pages at a time. Scan the rest in a second go.`);
      return;
    }
    if (files.some((file) => file.size > MAX_UPLOAD_BYTES)) {
      setError("One of those is larger than 15 MB. Try a photo of it instead.");
      return;
    }

    const supabase = createClient();
    const paths: string[] = [];
    const previews: string[] = [];
    try {
      setPhase({ kind: "uploading", done: 0, of: files.length });
      for (const file of files) {
        const prepared = await prepareForUpload(file);
        const path = `${userId}/${crypto.randomUUID()}.${prepared.extension}`;
        const upload = await supabase.storage
          .from("notes")
          .upload(path, prepared.blob, { contentType: prepared.mimeType, upsert: false });
        if (upload.error) throw new Error(upload.error.message);
        paths.push(path);
        previews.push(prepared.mimeType === "application/pdf" ? "" : URL.createObjectURL(prepared.blob));
        setPhase({ kind: "uploading", done: paths.length, of: files.length });
      }
    } catch (cause) {
      setPhase({ kind: "idle" });
      setError(cause instanceof Error ? cause.message : "Could not upload that photo.");
      if (paths.length > 0) onScanned({ paths, previews, text: null, suggestedTitle: null });
      return;
    }

    if (!transcribe) {
      onScanned({ paths, previews, text: null, suggestedTitle: null });
      setPhase({ kind: "idle" });
      return;
    }

    setPhase({ kind: "reading", pages: paths.length });
    try {
      const response = await fetch("/api/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paths }),
      });
      const payload = (await response.json()) as
        | {
            transcript: {
              text: string;
              suggested_title: string | null;
              confidence: string;
              notes: string | null;
            };
          }
        | { error: string };
      if (!response.ok || !("transcript" in payload)) {
        throw new Error("error" in payload ? payload.error : "Could not read those notes.");
      }
      const { transcript } = payload;
      onScanned({ paths, previews, text: transcript.text, suggestedTitle: transcript.suggested_title });
      if (transcript.notes || transcript.confidence === "low") {
        setWarning(transcript.notes ?? "Parts were hard to read - check the text against the photo.");
      }
    } catch (cause) {
      // The photos are stored and stay on the note; the text can be typed.
      onScanned({ paths, previews, text: null, suggestedTitle: null });
      setError(
        `${cause instanceof Error ? cause.message : "Could not read those notes."} The photos are kept on the note.`,
      );
    } finally {
      setPhase({ kind: "idle" });
    }
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <label className={`btn touch-only ${busy ? "pointer-events-none opacity-55" : ""}`}>
          Photograph notes
          <input
            ref={cameraRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={busy}
            onChange={(e) => scan(e.target.files)}
          />
        </label>
        <label className={`btn ${busy ? "pointer-events-none opacity-55" : ""}`}>
          Scan photos of notes
          <input
            ref={fileRef}
            type="file"
            accept="image/*,application/pdf"
            multiple
            className="sr-only"
            disabled={busy}
            onChange={(e) => scan(e.target.files)}
          />
        </label>
        {allowPlainPhotos && (
          <label className={`btn ${busy ? "pointer-events-none opacity-55" : ""}`}>
            Add photos
            <input
              ref={plainRef}
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              disabled={busy}
              onChange={(e) => scan(e.target.files, false)}
            />
          </label>
        )}
      </div>
      <p className="text-xs text-ink-muted" aria-live="polite">
        {phase.kind === "uploading"
          ? `Uploading ${phase.done} of ${phase.of}…`
          : phase.kind === "reading"
            ? `Typing out ${phase.pages === 1 ? "the page" : `${phase.pages} pages`}… this takes a few seconds.`
            : allowPlainPhotos
              ? `Scanning types out handwritten notes (up to ${MAX_PAGES} pages at once). Add photos keeps pictures as they are.`
              : `Up to ${MAX_PAGES} pages at once. The text is added below for you to check.`}
      </p>
      {warning && <p className="text-sm text-warning">{warning}</p>}
      {error && <p className="text-sm text-critical">{error}</p>}
    </div>
  );
}
