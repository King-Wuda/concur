import type { Metadata, Viewport } from "next";
import { Cormorant_Garamond, Inter } from "next/font/google";
import { cookies } from "next/headers";
import { Suspense } from "react";

import "./globals.css";
import { AppShell } from "@/components/AppShell";
import { CategoriesProvider } from "@/components/CategoriesContext";
import { categoryList } from "@/lib/categories";
import { listCustomCategories, resolveMonth } from "@/lib/data";
import { createClient, getUser } from "@/lib/supabase/server";
import { DEFAULT_THEME, isTheme, THEME_COOKIE, themeOf, type ThemeId } from "@/lib/themes";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

/** The display serif: page titles, the daily quote, the wordmark. */
const cormorant = Cormorant_Garamond({
  subsets: ["latin"],
  weight: ["500", "600", "700"],
  style: ["normal", "italic"],
  variable: "--font-cormorant",
  display: "swap",
});

async function savedTheme(): Promise<ThemeId> {
  const value = (await cookies()).get(THEME_COOKIE)?.value;
  return isTheme(value) ? value : DEFAULT_THEME;
}

export const metadata: Metadata = {
  title: "Concur",
  description:
    "Personal monthly budgeting in rand: scan a receipt, categorise the spend, track it against the plan.",
  applicationName: "Concur",
  appleWebApp: { capable: true, title: "Concur", statusBarStyle: "black" },
};

export async function generateViewport(): Promise<Viewport> {
  return {
    width: "device-width",
    initialScale: 1,
    // Opened from the home screen, the page runs edge to edge; the header pads
    // itself with env(safe-area-inset-top), which only has a value with
    // viewport-fit=cover.
    viewportFit: "cover",
    colorScheme: "dark",
    themeColor: themeOf(await savedTheme()).page,
  };
}

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await getUser();
  // The pay period running today, which the header shows when no month is
  // picked. Best effort: the header is no reason to fail the whole page.
  const currentKey = user
    ? await resolveMonth(await createClient(), user.id, null)
        .then((r) => r.currentKey)
        .catch(() => null)
    : null;

  // Every category, built-in and your own, for the forms that offer them.
  const categories = categoryList(
    user ? await listCustomCategories(await createClient(), user.id).catch(() => []) : [],
  );

  const theme = await savedTheme();

  return (
    <html
      lang="en-ZA"
      data-theme={theme}
      className={`${inter.variable} ${cormorant.variable}`}
      suppressHydrationWarning
    >
      <body className="min-h-dvh antialiased">
        {/* AppShell reads the `m` search param, which needs a boundary. */}
        <Suspense fallback={null}>
          <CategoriesProvider categories={categories}>
            <AppShell userEmail={user?.email ?? null} currentKey={currentKey}>
              {children}
            </AppShell>
          </CategoriesProvider>
        </Suspense>
      </body>
    </html>
  );
}
