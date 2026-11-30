"use client";

import { useState, useTransition } from "react";

import { setTheme } from "@/app/settings/actions";
import { THEMES, type ThemeId } from "@/lib/themes";

/**
 * One card per theme, drawn in that theme's own colours. Picking one repaints
 * the page at once and saves it in the background.
 */
export function ThemePicker({ current }: { current: ThemeId }) {
  const [picked, setPicked] = useState<ThemeId>(current);
  const [, startTransition] = useTransition();

  function pick(id: ThemeId) {
    setPicked(id);
    document.documentElement.setAttribute("data-theme", id);
    startTransition(async () => {
      await setTheme(id);
    });
  }

  return (
    <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-3">
      {THEMES.map((theme) => {
        const selected = picked === theme.id;
        return (
          <button
            key={theme.id}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => pick(theme.id)}
            className="overflow-hidden rounded-xl border-2 text-left"
            style={{
              background: theme.page,
              borderColor: selected ? theme.accent : "transparent",
              outline: selected ? "none" : "1px solid var(--border)",
            }}
          >
            <div className="space-y-2 p-3">
              <div
                className="rounded-md p-2.5"
                style={{ background: theme.surface }}
              >
                <div className="h-1.5 w-8 rounded-full" style={{ background: theme.accent }} />
                <div
                  className="mt-2 h-1.5 w-14 rounded-full opacity-80"
                  style={{ background: theme.ink }}
                />
                <div
                  className="mt-1.5 h-1.5 w-10 rounded-full opacity-40"
                  style={{ background: theme.ink }}
                />
              </div>
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-medium" style={{ color: theme.ink }}>
                  {theme.name}
                </span>
                <span
                  aria-hidden
                  className="inline-flex size-4 shrink-0 items-center justify-center rounded-full border"
                  style={{
                    borderColor: selected ? theme.accent : "rgb(255 255 255 / 0.25)",
                    background: selected ? theme.accent : "transparent",
                  }}
                >
                  {selected && (
                    <span className="size-1.5 rounded-full" style={{ background: theme.page }} />
                  )}
                </span>
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
