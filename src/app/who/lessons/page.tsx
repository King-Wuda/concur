import Link from "next/link";
import { redirect } from "next/navigation";

import { NotesList } from "@/components/who/NotesList";
import { WhoSetupNeeded } from "@/components/who/WhoSetupNeeded";
import { createClient } from "@/lib/supabase/server";
import { listNotes, WhoNotSetUpError } from "@/lib/who-data";

export const metadata = { title: "Lessons - Concur" };

export default async function LessonsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let notes;
  try {
    notes = await listNotes(supabase, user.id);
  } catch (error) {
    if (error instanceof WhoNotSetUpError) return <WhoSetupNeeded />;
    throw error;
  }

  return (
    <div className="space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1>Lessons learnt</h1>
          <p className="text-sm text-ink-secondary">
            What books, series, anime, films and lives have taught you.
          </p>
        </div>
        <Link href="/who/lessons/new" className="btn btn-primary">
          New note
        </Link>
      </header>
      <NotesList notes={notes} />
    </div>
  );
}
