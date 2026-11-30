"use client";

import Link from "next/link";
import { useState } from "react";

import type { Quote } from "@/lib/quotes";

/**
 * Today's quote or affirmation. The day decides which one (see lib/quotes),
 * so it is the same everywhere all day; "Show another" picks a different one
 * at random for the moment, without changing what the day shows next time.
 */
export function DailyQuote({
  quotes,
  todays,
}: {
  quotes: Quote[];
  todays: Quote | null;
}) {
  const [shown, setShown] = useState<Quote | null>(todays);

  if (!shown) {
    return (
      <section className="card p-4 text-sm text-ink-secondary">
        Add your own quotes and affirmations and one will greet you here each
        day.{" "}
        <Link
          href="/goals/quotes"
          className="font-medium text-accent underline underline-offset-4"
        >
          Add some
        </Link>
      </section>
    );
  }

  function another() {
    const others = quotes.filter((quote) => quote.id !== shown?.id);
    if (others.length === 0) return;
    setShown(others[Math.floor(Math.random() * others.length)]);
  }

  return (
    <figure
      className="relative overflow-hidden rounded-2xl border border-line px-5 pb-5 pt-6 sm:px-7 sm:pt-7"
      style={{
        background:
          "radial-gradient(120% 90% at 100% 0%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 62%), var(--surface)",
      }}
    >
      <figcaption className="eyebrow" style={{ color: "var(--accent-text)" }}>
        {shown.kind === "affirmation" ? "Today's affirmation" : "Today's quote"}
      </figcaption>
      <blockquote className="mt-3 font-display text-[1.75rem] font-semibold leading-[1.15] sm:text-[2.125rem]">
        {shown.kind === "quote" ? `“${shown.text}”` : shown.text}
      </blockquote>
      <div className="mt-4 flex items-center justify-between gap-3">
        <span className="text-xs font-medium uppercase tracking-[0.14em] text-ink-secondary">
          {shown.author ? `— ${shown.author}` : ""}
        </span>
        {quotes.length > 1 && (
          <button
            type="button"
            onClick={another}
            className="shrink-0 text-sm font-medium text-ink-muted underline underline-offset-4 hover:text-ink"
          >
            Show another
          </button>
        )}
      </div>
    </figure>
  );
}
