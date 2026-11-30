import assert from "node:assert/strict";
import { test } from "node:test";

import { appendTranscript, excerpt, matchesSearch } from "@/lib/notes";
import { groupVision, priorityScore, type VisionGoal } from "@/lib/vision";

const goal = (title: string, over: Partial<VisionGoal> = {}): VisionGoal => ({
  id: title,
  title,
  why: null,
  difficulty: 3,
  horizon: "5_10y",
  importance_me: 3,
  importance_legacy: 3,
  achieved_at: null,
  position: 0,
  ...over,
});

const business = goal("Business my children can run", {
  difficulty: 5,
  horizon: "lifetime",
  importance_me: 5,
  importance_legacy: 5,
});
const marathon = goal("Run a marathon", { difficulty: 4, horizon: "1_3y", importance_me: 4, importance_legacy: 1 });
const house = goal("Buy a house", { difficulty: 4, horizon: "3_5y", importance_me: 5, importance_legacy: 4, position: 1 });
const language = goal("Speak French", { achieved_at: "2026-01-01T00:00:00Z", importance_me: 5, importance_legacy: 5 });
const all = [marathon, language, house, business];

test("priority weighs what matters to you and to your legacy equally", () => {
  assert.equal(priorityScore(business), 10);
  const [first, achieved] = groupVision(all, "priority");
  assert.deepEqual(
    first.goals.map((g) => g.title),
    ["Business my children can run", "Buy a house", "Run a marathon"],
  );
  // Achieved goals gather at the end, whatever the grouping.
  assert.equal(achieved.label, "Achieved");
  assert.deepEqual(achieved.goals.map((g) => g.title), ["Speak French"]);
});

test("grouped by difficulty, hardest first, empty groups left out", () => {
  const groups = groupVision(all, "difficulty");
  assert.deepEqual(
    groups.map((g) => `${g.label}:${g.goals.length}`),
    ["Extreme:1", "Hard:2", "Achieved:1"],
  );
  // Within a group, the more important one leads.
  assert.deepEqual(groups[1].goals.map((g) => g.title), ["Buy a house", "Run a marathon"]);
});

test("grouped by timeline, soonest first", () => {
  assert.deepEqual(
    groupVision(all, "horizon").map((g) => g.label),
    ["1–3 years", "3–5 years", "A lifetime", "Achieved"],
  );
});

test("grouped by legacy, what outlives you first", () => {
  assert.deepEqual(
    groupVision(all, "legacy").map((g) => `${g.label}:${g.goals.map((x) => x.title).join("+")}`),
    [
      "Essential:Business my children can run",
      "Very important:Buy a house",
      "Nice to have:Run a marathon",
      "Achieved:Speak French",
    ],
  );
});

test("notes search every word across the source, title and text", () => {
  const note = { source_title: "Meditations", title: "On control", body: "You have power over your mind." };
  assert.equal(matchesSearch(note, "meditations power"), true);
  assert.equal(matchesSearch(note, "  "), true);
  assert.equal(matchesSearch(note, "power money"), false);
});

test("a scan is added under what is already typed", () => {
  assert.equal(appendTranscript("", "  First page.  "), "First page.");
  assert.equal(appendTranscript("My thoughts\n", "Page two."), "My thoughts\n\nPage two.");
  assert.equal(appendTranscript("Kept", "   "), "Kept");
  assert.equal(excerpt("a\n\nb   c"), "a b c");
  assert.equal(excerpt("x".repeat(200), 10), `${"x".repeat(9)}…`);
});

test("a note's date is the South African day it was written", async () => {
  const { noteDate } = await import("@/lib/notes");
  // 23:30 UTC on the 29th is already the 30th in Johannesburg.
  assert.equal(noteDate("2026-11-29T23:30:00Z"), "30 Nov 2026");
  assert.equal(noteDate("2026-11-30T08:00:00+00:00"), "30 Nov 2026");
  assert.equal(noteDate("nonsense"), "");
});

test("a scanned heading used as the note's heading is not repeated in the text", async () => {
  const { withoutHeading } = await import("@/lib/notes");
  const text = "ZZ Test - Discipline\n- Win the morning.";
  assert.equal(withoutHeading(text, "ZZ Test - Discipline"), "- Win the morning.");
  assert.equal(withoutHeading("# On control:\n\nYou have power.", "On control"), "You have power.");
  // A different first line is left alone.
  assert.equal(withoutHeading(text, "Something else"), text);
  assert.equal(withoutHeading(text, ""), text);
});
