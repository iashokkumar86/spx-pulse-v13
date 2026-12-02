---
name: lt-check
description: Long-term stock check — given a ticker symbol, classify it per the Saty-derived accumulation ladder (SIZE = buy shares for long term per framework / DCA = nibble only / NOT READY) with the measurements behind each rule. Use when the user types a symbol asking if it's ready to buy long term, for a position trade, or to DCA.
---

# Long-term check (lt-check)

Given one or more ticker symbols, fetch fresh data and classify each per the
accumulation framework reverse-engineered from Saty Mahajan's public material
(Nov–Dec 2026). The output is a **mechanical readout of these rules — never a
personal buy/sell recommendation**. Always end with: "This is the framework's
readout, not financial advice — the decision is yours."

## How to run

```bash
python3 .claude/skills/lt-check/scripts/ltcheck.py SYMBOL [SYMBOL2 ...]
```

The script fetches Yahoo Finance chart data (weekly 15y, daily 2y, quarterly
max) and prints measurements + a verdict per symbol. If it errors (API change,
no network), compute the same measurements manually per the Framework section
below; never answer from memory.

## The framework (3-tier accumulation ladder)

Universe note first: the framework is meant for **solid, profitable companies
likely to stay profitable through macro headwinds** (his examples: AAPL-class
mega caps). The chart rules below cannot judge that; say so, and if the symbol
is a speculative/unprofitable name, flag that the framework may not apply.

Tiers (buying SHARES, long horizon — years, not weeks):

1. **NIBBLES** — slow DCA regardless of chart state (quality names only).
2. **BITES** — bigger buys at key levels (quarterly/yearly ATR ladder rungs,
   demand-zone retests) or clear fundamental value.
3. **SIZE** — largest buys only on a **bullish weekly 13/48 EMA cross**,
   price holding the weekly ribbon. The lag is deliberately paid as
   confirmation. Verified case: his 2026-05-26 MU post marked the W13/48
   cross ("accumulation in the 100s") before ~$900. Counter-caveat: his
   Mar-2025 mega-cap crosses rode full ribbon breakdowns — crosses ride
   through drawdowns; long horizon is mandatory.

## Measurements (what the script computes)

- **W13/48**: 13 EMA vs 48 EMA on weekly bars; state + weeks since cross.
- **Weekly ribbon hold**: last close vs weekly 21 EMA.
- **Daily structure**: close vs D21 EMA and D200 EMA; % off 52-week high.
- **Phase Oscillator (daily)**: PO = EMA3(100·(close−EMA21)/(3·WilderATR14));
  |PO| > 100 = statistically stretched (≈3 ATR from the mean).
- **Quarterly ATR extension**: (close − prior-quarter close) / WilderATR14 of
  quarterly bars. Past ±0.618 = midrange paid; past ±1.0 = stretched.

## Verdict rules (in order)

1. W13 > W48 AND close ≥ W21ema AND daily PO ≤ +100 AND qATR ext ≤ +1.0
   → **SIZE tier — "ready to buy shares for long term per the framework"**.
2. W13 > W48 but PO > 100 or qATR ext > 1.0
   → **SIZE regime but STRETCHED — DCA now, size on a pullback that holds
   the weekly ribbon**.
3. W13 > W48 but close < W21ema
   → **Ribbon test — DCA only; size tier suspended until the ribbon holds**
   (if close also < W48ema, treat as rule 4).
4. W13 < W48 (or cross imminent from below): base case **NOT READY for
   size**. If price is at a mapped key level (qATR lower rung, prior base)
   → note it as a possible BITE spot for conviction holders; otherwise
   **NIBBLE/DCA only or stand aside**.
5. Daily PO < −100: whatever the tier, note "falling-knife zone — the
   framework waits for the PO to re-cross −100 before adding".

Always also flag imminent macro/earnings if known, and remember rule
checks don't assess fundamentals (tier 2's "value" half is the user's call).

## Output format

Per symbol: a compact table of the measurements with PASS/FAIL/NEUTRAL, the
verdict line in the tier's words ("SIZE — ready per framework" / "DCA" /
"NOT READY"), weeks-since-cross context, then the not-advice closer. Keep it
short — the user wants a readout, not an essay.
