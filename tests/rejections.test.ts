import assert from "node:assert/strict";
import { test } from "node:test";

import {
  askNumbers,
  matchesFilter,
  newestFirst,
  pace,
  percentDone,
  tally,
  type RejectionAsk,
} from "@/lib/rejections";

const ask = (over: Partial<RejectionAsk>): RejectionAsk => ({
  id: "x",
  ask: "Asked for a discount",
  outcome: null,
  asked_on: "2027-01-02",
  created_at: "2027-01-02T08:00:00Z",
  updated_at: "2027-01-02T08:00:00Z",
  ...over,
});

test("every ask counts, and unanswered ones are waiting", () => {
  const counts = tally([ask({ outcome: "yes" }), ask({ outcome: "no" }), ask({ outcome: "no" }), ask({})]);
  assert.deepEqual(counts, { total: 4, yes: 1, no: 2, waiting: 1 });
  assert.deepEqual(tally([]), { total: 0, yes: 0, no: 0, waiting: 0 });
});

test("percentage done stays between 0 and 100", () => {
  assert.equal(percentDone(0), 0);
  assert.equal(percentDone(250), 25);
  assert.equal(percentDone(999), 99);
  assert.equal(percentDone(1200), 100);
});

test("pace spreads 1000 evenly over 2027", () => {
  const first = pace(0, "2027-01-01");
  assert.ok(first);
  assert.equal(first.target, 3); // 1000 / 365, rounded up
  assert.equal(first.daysLeft, 365);
  assert.equal(first.perDayToFinish, 2.7);

  const last = pace(990, "2027-12-31");
  assert.ok(last);
  assert.equal(last.target, 1000);
  assert.equal(last.daysLeft, 1);
  assert.equal(last.perDayToFinish, 10);

  assert.equal(pace(1000, "2027-06-01")?.perDayToFinish, 0);
});

test("no pace outside the challenge year", () => {
  assert.equal(pace(5, "2026-12-31"), null);
  assert.equal(pace(5, "2028-01-01"), null);
});

test("asks are numbered in the order they were asked", () => {
  const asks = [
    ask({ id: "c", asked_on: "2027-01-03" }),
    ask({ id: "a", asked_on: "2027-01-01" }),
    ask({ id: "b2", asked_on: "2027-01-02", created_at: "2027-01-02T10:00:00Z" }),
    ask({ id: "b1", asked_on: "2027-01-02", created_at: "2027-01-02T09:00:00Z" }),
  ];
  const numbers = askNumbers(asks);
  assert.deepEqual(
    ["a", "b1", "b2", "c"].map((id) => numbers.get(id)),
    [1, 2, 3, 4],
  );
  assert.deepEqual(
    newestFirst(asks).map((a) => a.id),
    ["c", "b2", "b1", "a"],
  );
});

test("filters pick out yes, no and waiting", () => {
  assert.ok(matchesFilter(ask({ outcome: "yes" }), "all"));
  assert.ok(matchesFilter(ask({ outcome: null }), "waiting"));
  assert.ok(!matchesFilter(ask({ outcome: "no" }), "waiting"));
  assert.ok(matchesFilter(ask({ outcome: "no" }), "no"));
  assert.ok(!matchesFilter(ask({ outcome: "no" }), "yes"));
});
