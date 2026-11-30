"use server";

import { cookies } from "next/headers";

import { isTheme, THEME_COOKIE } from "@/lib/themes";

/** Remembers the theme on this device for a year. */
export async function setTheme(theme: string): Promise<{ ok: boolean }> {
  if (!isTheme(theme)) return { ok: false };
  const store = await cookies();
  store.set(THEME_COOKIE, theme, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    httpOnly: false,
  });
  return { ok: true };
}
