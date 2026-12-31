"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type ReactNode } from "react";

import { deleteEvent } from "@/app/budget/events/actions";
import { EventForm } from "@/components/events/EventForm";
import { GearIcon } from "@/components/icons";
import type { EventCategory } from "@/lib/events";

export type TripSettingsEvent = {
  id: string;
  name: string;
  start_date: string | null;
  end_date: string | null;
  budget: number;
  notes: string | null;
  budgets: Partial<Record<EventCategory, number>>;
};

/**
 * The trip's header with a settings (gear) button beside its name. The gear
 * opens the trip's details and budget, prefilled, right under the header,
 * with deleting the trip at the bottom of the same panel.
 */
export function TripSettings({
  event,
  othersReceipts,
  children,
}: {
  event: TripSettingsEvent;
  othersReceipts: number;
  children: ReactNode;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const panel = useRef<HTMLDivElement>(null);
  const gear = useRef<HTMLButtonElement>(null);

  function close() {
    setOpen(false);
    setError(null);
    gear.current?.focus();
  }

  useEffect(() => {
    if (!open) return;
    panel.current?.querySelector<HTMLInputElement>("#event-name")?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      setError(null);
      gear.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  async function remove() {
    const extra =
      othersReceipts > 0
        ? ` The ${othersReceipts} receipt${othersReceipts === 1 ? "" : "s"} others paid will be deleted;`
        : "";
    if (!window.confirm(`Delete ${event.name}?${extra} receipts you paid stay in your monthly budget.`)) {
      return;
    }
    setDeleting(true);
    const result = await deleteEvent(event.id);
    if (!result.ok) {
      setDeleting(false);
      setError(result.error);
      return;
    }
    router.push("/budget/events");
  }

  return (
    <>
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1 space-y-1">{children}</div>
        <button
          ref={gear}
          type="button"
          aria-label="Trip settings"
          title="Trip settings"
          aria-expanded={open}
          aria-controls="trip-settings"
          onClick={() => (open ? close() : setOpen(true))}
          className={`-mr-2 inline-flex size-10 shrink-0 items-center justify-center rounded-xl hover:text-ink ${
            open ? "bg-sunken text-ink" : "text-ink-secondary"
          }`}
        >
          <GearIcon />
        </button>
      </div>

      {open && (
        <div id="trip-settings" ref={panel} className="space-y-3 pt-2">
          <EventForm initial={event} title="Trip settings" onDone={close} />
          <div className="card flex flex-wrap items-center gap-3 p-4 sm:p-5">
            <p className="flex-1 text-sm text-ink-secondary">
              Deleting the trip keeps the receipts you paid in your monthly budget.
            </p>
            <button
              type="button"
              className="btn btn-danger"
              disabled={deleting}
              onClick={() => void remove()}
            >
              {deleting ? "Deleting..." : "Delete trip"}
            </button>
            {error && (
              <p role="alert" className="w-full text-sm" style={{ color: "var(--critical)" }}>
                {error}
              </p>
            )}
          </div>
        </div>
      )}
    </>
  );
}
