import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { ThemePicker } from "@/components/ThemePicker";
import { getUser } from "@/lib/supabase/server";
import { isTheme, DEFAULT_THEME, THEME_COOKIE } from "@/lib/themes";

export const metadata = { title: "Settings - Concur" };

export default async function SettingsPage() {
  const user = await getUser();
  if (!user) redirect("/login");

  const saved = (await cookies()).get(THEME_COOKIE)?.value;
  const theme = isTheme(saved) ? saved : DEFAULT_THEME;

  return (
    <div className="mx-auto max-w-xl space-y-8 pt-1">
      <h1 className="sr-only">Settings</h1>

      <section className="space-y-3">
        <div>
          <h2 className="eyebrow">Theme</h2>
          <p className="mt-1 text-sm text-ink-secondary">
            Remembered on this device.
          </p>
        </div>
        <ThemePicker current={theme} />
      </section>

      <section className="space-y-3">
        <h2 className="eyebrow">Account</h2>
        <div className="card flex flex-wrap items-center justify-between gap-3 p-4">
          <div className="min-w-0">
            <p className="text-sm text-ink-muted">Signed in as</p>
            <p className="truncate font-medium">{user.email}</p>
          </div>
          <form action="/auth/signout" method="post">
            <button type="submit" className="btn">
              Sign out
            </button>
          </form>
        </div>
      </section>
    </div>
  );
}
