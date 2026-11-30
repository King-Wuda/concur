import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { WhoSetupNeeded } from "@/components/who/WhoSetupNeeded";
import { noteDate, sourceKindLabel } from "@/lib/notes";
import { createClient } from "@/lib/supabase/server";
import { getNote, signedPhotoUrls, WhoNotSetUpError } from "@/lib/who-data";

export const metadata = { title: "Note - Concur" };

export default async function NotePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();

  let note;
  try {
    note = await getNote(supabase, user.id, id);
  } catch (error) {
    if (error instanceof WhoNotSetUpError) return <WhoSetupNeeded />;
    throw error;
  }
  if (!note) notFound();
  const photos = (await signedPhotoUrls(supabase, note.image_paths)).filter(Boolean);

  return (
    <article className="mx-auto max-w-2xl space-y-5">
      <Link href="/who/lessons" className="text-sm text-ink-muted hover:text-ink">
        ← All notes
      </Link>
      <header className="space-y-1.5">
        <p className="eyebrow">
          {sourceKindLabel(note.source_kind)} · {noteDate(note.created_at)}
        </p>
        <h1>{note.source_title}</h1>
        {note.title && <p className="text-lg font-medium text-ink-secondary">{note.title}</p>}
      </header>

      {note.body ? (
        <div className="card whitespace-pre-line p-5 leading-relaxed">{note.body}</div>
      ) : (
        <p className="text-sm text-ink-secondary">No text yet - only the photos below.</p>
      )}

      {photos.length > 0 && (
        <section className="space-y-2">
          <h2 className="eyebrow">Original pages</h2>
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {photos.map((url, index) => (
              <li key={url}>
                <a href={url} target="_blank" rel="noreferrer">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={url}
                    alt={`Page ${index + 1}`}
                    className="aspect-[3/4] w-full rounded-lg border border-line object-cover"
                  />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}

      <Link href={`/who/lessons/${note.id}/edit`} className="btn">
        Edit note
      </Link>
    </article>
  );
}
