import { NextResponse, type NextRequest } from "next/server";
import * as z from "zod";

import {
  ExtractionError,
  ExtractionUnavailableError,
  isSupportedMimeType,
  transcribeNotes,
  type NoteImage,
} from "@/lib/extract";
import { createClient } from "@/lib/supabase/server";

/**
 * Types out photos of notes that are already in private storage. Like the
 * receipt reader, only storage paths come in; the images are fetched here.
 * Nothing is saved: the text goes back to the form to be checked first.
 */

export const maxDuration = 60;

const MAX_FILE_BYTES = 15 * 1024 * 1024;
const MAX_PAGES = 6;

const BodySchema = z.object({
  paths: z.array(z.string().min(1).max(400)).min(1).max(MAX_PAGES),
});

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: "Not signed in." }, { status: 401 });
  }

  let body: z.infer<typeof BodySchema>;
  try {
    body = BodySchema.parse(await request.json());
  } catch {
    return NextResponse.json(
      { error: `Expected between 1 and ${MAX_PAGES} pages to read.` },
      { status: 400 },
    );
  }

  if (body.paths.some((path) => !path.startsWith(`${user.id}/`))) {
    return NextResponse.json({ error: "That file is not yours." }, { status: 403 });
  }

  const images: NoteImage[] = [];
  for (const path of body.paths) {
    const download = await supabase.storage.from("notes").download(path);
    if (download.error || !download.data) {
      return NextResponse.json(
        { error: "Could not read an uploaded page. Try adding it again." },
        { status: 404 },
      );
    }
    const blob = download.data;
    if (blob.size > MAX_FILE_BYTES) {
      return NextResponse.json({ error: "A page is too large. Try a smaller photo." }, { status: 413 });
    }
    const mimeType = blob.type || "application/octet-stream";
    if (!isSupportedMimeType(mimeType)) {
      return NextResponse.json(
        { error: `Cannot read ${mimeType}. Use a JPEG, PNG, WebP, GIF or PDF.` },
        { status: 415 },
      );
    }
    images.push({ base64: Buffer.from(await blob.arrayBuffer()).toString("base64"), mimeType });
  }

  try {
    const transcript = await transcribeNotes(images);
    return NextResponse.json({ transcript });
  } catch (error) {
    if (error instanceof ExtractionUnavailableError) {
      return NextResponse.json({ error: error.message }, { status: 503 });
    }
    if (error instanceof ExtractionError) {
      return NextResponse.json({ error: error.message }, { status: 422 });
    }
    console.error("Note transcription failed", error);
    return NextResponse.json(
      { error: "Reading the notes failed. Try again in a moment." },
      { status: 502 },
    );
  }
}
