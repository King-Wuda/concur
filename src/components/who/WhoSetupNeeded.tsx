/** Shown until migration 0010 has been run on the database. */
export function WhoSetupNeeded() {
  return (
    <section className="card space-y-2 p-4 sm:p-5">
      <h2 className="font-semibold">This needs one database step</h2>
      <p className="text-sm text-ink-secondary">
        Run <code>supabase/migrations/0010_who_i_am.sql</code> in the Supabase SQL editor. It only
        adds new tables for your lifetime goals and learning notes - nothing you already have is
        touched. Then reload this page.
      </p>
    </section>
  );
}
