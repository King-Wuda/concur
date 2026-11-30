import { redirect } from "next/navigation";

import { StyleBoard } from "@/components/style/StyleBoard";
import { createClient } from "@/lib/supabase/server";
import { listStyleItems, StyleNotSetUpError, stylePhotoUrls } from "@/lib/style-data";

export const metadata = { title: "Style - Concur" };

export default async function StylePage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let items;
  try {
    items = await listStyleItems(supabase, user.id);
  } catch (error) {
    if (error instanceof StyleNotSetUpError) {
      return (
        <section className="card space-y-2 p-4 sm:p-5">
          <h2 className="font-semibold">This needs one database step</h2>
          <p className="text-sm text-ink-secondary">
            Run <code>supabase/migrations/0011_style.sql</code> in the Supabase SQL editor. It only
            adds a new table for your saved links and notes - nothing you already have is touched. Then
            reload this page.
          </p>
        </section>
      );
    }
    throw error;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header className="space-y-1">
        <h1>Style</h1>
        <p className="text-sm text-ink-secondary">
          The looks, grooming and scents of who you are becoming: links to what inspires you, and
          your own notes.
        </p>
      </header>
      <StyleBoard
        items={items}
        photoUrls={await stylePhotoUrls(supabase, items)}
        userId={user.id}
      />
    </div>
  );
}
