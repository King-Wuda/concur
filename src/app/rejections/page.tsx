import { redirect } from "next/navigation";

import { RejectionsBoard } from "@/components/rejections/RejectionsBoard";
import { todayInSouthAfrica } from "@/lib/period";
import { listAsks, RejectionsNotSetUpError } from "@/lib/rejections-data";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Rejections - Concur" };

/**
 * The 1000 rejections challenge: every bold ask, ticked yes or no, counting
 * up to a thousand.
 */
export default async function RejectionsPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let asks;
  try {
    asks = await listAsks(supabase, user.id);
  } catch (error) {
    if (error instanceof RejectionsNotSetUpError) {
      return (
        <section className="card mx-auto max-w-2xl space-y-2 p-4 sm:p-5">
          <h2 className="font-semibold">This needs one database step</h2>
          <p className="text-sm text-ink-secondary">
            Run <code>supabase/migrations/0013_rejections.sql</code> in the Supabase SQL editor. It
            only adds a new table for your asks - nothing you already have is touched. Then reload
            this page.
          </p>
        </section>
      );
    }
    throw error;
  }

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <header className="space-y-1">
        <h1>1000 rejections</h1>
        <p className="text-sm text-ink-secondary">
          Every bold ask counts, yes or no. A no just proves you asked.
        </p>
      </header>
      <RejectionsBoard asks={asks} today={todayInSouthAfrica()} />
    </div>
  );
}
