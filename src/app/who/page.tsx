import { redirect } from "next/navigation";

import { VisionBoard } from "@/components/who/VisionBoard";
import { WhoSetupNeeded } from "@/components/who/WhoSetupNeeded";
import { createClient } from "@/lib/supabase/server";
import { listVision, WhoNotSetUpError } from "@/lib/who-data";

export const metadata = { title: "Who I Am - Concur" };

export default async function VisionPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  let data;
  try {
    data = await listVision(supabase, user.id);
  } catch (error) {
    if (error instanceof WhoNotSetUpError) return <WhoSetupNeeded />;
    throw error;
  }

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        <h1>Lifetime vision</h1>
        <p className="text-sm text-ink-secondary">
          Who you are becoming: the goals of a lifetime, rated by how hard, how long, and how much
          they matter to you and to the legacy you leave.
        </p>
      </header>
      <VisionBoard vision={data.vision} currentGoals={data.currentGoals} />
    </div>
  );
}
