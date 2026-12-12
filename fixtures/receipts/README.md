# Receipt fixtures

Synthetic receipts for exercising the extraction pipeline by hand:

| File | What it tests |
|---|---|
| `till-slip.png` | A Checkers till slip with a per-item discount, a VAT line and a **R250 gift card**. The printed total is R787.26; the amount that should be logged is the R537.26 actually paid. |
| `uber-trip.png` | A single Uber trip receipt, the kind the app shows after one ride: fare breakdown, a **promotion**, booking fee, and a card payment row. The printed trip fare is R45.00; what was charged is R38.52. |
| `uber-history.png` | An Uber trip history mixing three trips with a **KFC** and a **Pizza Perfect** order. Each trip and order is **its own receipt** on its own date; the trips belong in Transport, the food in Chill. |
| `bank-app.png` | A banking app's transaction list across four days: four card purchases and debit orders (two on the **same day**), a **salary** and a **payment received**, and a **transfer to savings**. Each purchase is its own receipt; the two credits are money in; the transfer is ignored. |

```bash
npm run try:extract
```

Both were rendered from the `.html` files beside them, so they can be edited and
regenerated:

```bash
chromium --headless --screenshot=till-slip.png --window-size=520,640 \
  "file://$PWD/till-slip.html"
chromium --headless --screenshot=uber-trip.png --window-size=390,760 \
  "file://$PWD/uber-trip.html"
```

They are synthetic: the stores are real chains, but the transaction details,
card digits and VAT number are invented.

## What is checked, and what deliberately is not

`npm run compare:models` runs these through several models and reports named
checks. Only rules the brief actually states are asserted:

| Fixture | Checked |
|---|---|
| `till-slip.png` | Total is the **R537.26 paid**, not the R787.26 printed · nappies are Lily · the basket discount is netted off the mince (R104.39) · no subtotal, VAT or change row is treated as a line item |
| `uber-trip.png` | Total is the **R38.52 charged**, not the R45.00 trip fare · the trip is **Transport** · the subtotal, total and card rows are not treated as line items |
| `uber-history.png` | **Five receipts** coming to R693.30 · each dated on its own day (12, 12, 12, 14, 15 September) · trips are **Transport** (R350.30) · the KFC and Pizza Perfect orders are **Chill** (R343.00) |
| `bank-app.png` | **Four receipts**, two of them on 15 September · R1,449.35 in all, the savings transfer left out · each in its merchant's category · the salary and the payment received are **money in** (R28,850.00), on their own dates |
| `till-slip.png`, `uber-trip.png` | Read as **one** receipt, not split |
| all three | No note complaining that the date is in another month. They are read as if October were on screen — the catch-up case — and each is filed under the month on its own date, so such a note would only flag every catch-up receipt as needing a look. |

**The Purity baby food is deliberately not checked.** Tinned baby food bought at
a supermarket is defensibly Groceries and defensibly Lily, and models pick
differently between runs — including the same model twice. An earlier version of
this compared whole category maps against one model's output and so reported
that judgement call as a failure, which measured agreement with a guess rather
than correctness. If a check here ever fails, look at whether the receipt is
genuinely ambiguous before treating it as a regression.

## Measured

Last run, on the checks above:

| Model | Checks | Per receipt | 100 receipts |
|---|---|---|---|
| **Claude Sonnet 5.5** (default) | **15/15** | **2.8s** | **$0.86** |

Opus and Haiku were measured on the first two fixtures before `uber-trip` was
added: Opus matched Sonnet at 7/7 but cost $2.48 per hundred, and Haiku was
6/7 — it stopped netting a basket discount off the item it belonged to.

Sonnet matches Opus on every stated rule, faster and at under half the cost.
Haiku is cheaper again but stopped netting the basket discount off the mince —
which is exactly the out-of-pocket rule this app exists to get right, so the
saving is not worth it.

Set `RECEIPT_MODEL` to try another model without a code change.
