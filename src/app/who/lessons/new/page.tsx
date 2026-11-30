import { redirect } from "next/navigation";

import { NoteEditor } from "@/components/who/NoteEditor";
import { isSourceKind } from "@/lib/notes";
import { getUser } from "@/lib/supabase/server";

export const metadata = { title: "New note - Concur" };

export default async function NewNotePage({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; title?: string }>;
}) {
  const user = await getUser();
  if (!user) redirect("/login");
  const { kind, title } = await searchParams;

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <h1>New note</h1>
      <NoteEditor
        userId={user.id}
        defaultKind={isSourceKind(kind) ? kind : "book"}
        defaultSourceTitle={typeof title === "string" ? title.slice(0, 200) : ""}
      />
    </div>
  );
}
