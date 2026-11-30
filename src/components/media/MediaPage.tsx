import { redirect } from "next/navigation";

import { MediaBoard } from "@/components/media/MediaBoard";
import type { MediaKind } from "@/lib/media";
import { listMedia, MediaNotSetUpError } from "@/lib/media-data";
import { createClient } from "@/lib/supabase/server";

const INTRO: Record<MediaKind, { title: string; text: string }> = {
  book: { title: "Books", text: "What you are reading, what is next, and what you have finished." },
  series: { title: "Series", text: "What you are watching, where you are up to, and what is next." },
  movie: { title: "Movies", text: "The films you want to see, and the ones you have." },
};

/** The page for one kind of media; Books, Series and Movies each render this. */
export async function MediaPage({ kind }: { kind: MediaKind }) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let items;
  try {
    items = await listMedia(supabase, user.id, kind);
  } catch (error) {
    if (error instanceof MediaNotSetUpError) {
      return (
        <section className="card space-y-2 p-4 sm:p-5">
          <h2 className="font-semibold">This needs one database step</h2>
          <p className="text-sm text-ink-secondary">
            Run <code>supabase/migrations/0012_media.sql</code> in the Supabase SQL editor. It only
            adds a new table for your books, series and movies - nothing you already have is
            touched. Then reload this page.
          </p>
        </section>
      );
    }
    throw error;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header className="space-y-1">
        <h1>{INTRO[kind].title}</h1>
        <p className="text-sm text-ink-secondary">{INTRO[kind].text}</p>
      </header>
      <MediaBoard kind={kind} items={items} />
    </div>
  );
}
