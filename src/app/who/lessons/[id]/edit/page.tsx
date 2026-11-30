import { notFound, redirect } from "next/navigation";

import { NoteEditor } from "@/components/who/NoteEditor";
import { WhoSetupNeeded } from "@/components/who/WhoSetupNeeded";
import { createClient } from "@/lib/supabase/server";
import { getNote, signedPhotoUrls, WhoNotSetUpError } from "@/lib/who-data";

export const metadata = { title: "Edit note - Concur" };

export default async function EditNotePage({ params }: { params: Promise<{ id: string }> }) {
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

  // Signed links in the same order as the paths, so each photo keeps its file.
  const urls = await signedPhotoUrls(supabase, note.image_paths);
  const photos = note.image_paths.map((path, i) => ({ path, url: urls[i] ?? "" }));

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1>Edit note</h1>
      <NoteEditor userId={user.id} note={note} photos={photos} />
    </div>
  );
}
