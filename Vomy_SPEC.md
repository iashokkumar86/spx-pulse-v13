# Vomy / iVomy — setup specification (research stage, NOT traded)

Assembled 2026-12-01 from Saty Mahajan's public tweets (Nov 11–30, 2026) and
stream commentary. Status: **spec only.** A Vomy is a FADE — the trade family
(LVL/GAPFADE) that failed V13's ten-year backtest — so nothing here earns
alerts or capital until it passes its own Probe-style backtest. The no-trade
signal is where the money is.

---

## 1. Definition

A **Vomy** is a snap reversal through the entire pivot ribbon (8/13/21 EMAs)
after the ribbon has stretched away from price. Price is fully on one side of
the ribbon, then cuts through all three EMAs in quick succession — the market
"vomits" back through it. **iVomy** is the same pattern in the opposite
direction. Named per timeframe: "1m Vomy", "3m Vomy", "10m Vomy".

Proposed mechanical trigger (to be tuned in backtest):
- Ribbon stretched: EMA8–EMA21 spread ≥ X × ATR(14) of that timeframe
  (start X ≈ 0.5), with price beyond the far EMA for ≥ N bars (start N ≈ 5).
- Cross: close beyond all three EMAs on the opposite side within ≤ K bars of
  first re-entering the ribbon (start K ≈ 3).

## 2. Regime filters (when a Vomy is even eligible)

- **VIX**: works at any level but materially better when VIX is elevated
  and/or above its key round level (Day Map label). Current-era 25+ tape =
  prime conditions.
- **Market state**: consolidation / range — V13 regime RANGE or UNDECIDED.
  **Never hunt Vomies inside a strong trend** (V13 TREND regime): that is
  where fades blow out. Exception: the *end* of a strong trend, flagged by a
  Phase Oscillator extreme (|PO| > 100) while the ribbon first flattens.
- **Time of day**: end-of-day on 1m/3m is its own sub-setup (late-day mean
  reversion; e.g. the 1m Vomy that cleared the 53 then the 50-strike).

## 3. The fractal rule (anti-blowout filter)

A Vomy on one timeframe is just a pullback on the next timeframe up:

    1m Vomy  ≈ 3m pullback
    3m Vomy  ≈ 10m pullback
    10m Vomy ≈ hourly (H1) pullback

Therefore the detector must check the ribbon one timeframe UP:
- Higher-TF ribbon cleanly stacked against the Vomy direction → it is a
  pullback entry FOR the higher-TF trend, not a reversal. Skip (or flip).
- Higher-TF ribbon flattening/mixed → genuine reversal candidate.

## 4. Confluence gating ("the trios") — never the pattern in isolation

Before entry, map everything between entry and the targets:
- Higher-timeframe 21 EMAs (10m 21, H1 21, D21) — "ran into the hourly 21"
  kills downside follow-through even on a valid 10m Vomy.
- S/R: PDC/PDH/PDL, LOD/HOD, pre-market H/L, overnight H/L, demand/supply
  zones, ATR ladder rungs (Day Map), gap edges.
- A level that appears on TWO timeframes (e.g. 3m ribbon flip sitting inside
  a 10m demand zone) counts double.

### Supply/demand zones — mechanical definition (no longer discretionary)

The zones themselves derive from **equilibrium**: a stretch of bars where
price holds a tight balance (neither side outstripping the other). When an
equilibrium zone BREAKS:
- break UP → that zone becomes a **demand zone** (buyers proved willing to
  pay up from there; expect bids on retest);
- break DOWN → it becomes a **supply zone** (mirror).
Support/resistance are just narrow bands of the same thing, and the ribbon
is the dynamic version: a stacked ribbon acts as a demand zone, a flipped
ribbon as supply. Everything else is derivative of supply/demand.

Proposed detector form (tune in backtest): equilibrium = ≥ M bars whose
total range ≤ Y × ATR of that timeframe (start M ≈ 8–10, Y ≈ 0.8); zone =
that range's band; it becomes demand/supply on a close beyond it and stays
active until traded fully through. This replaces "demand/supply zones" as a
manual input wherever referenced above.

**Support-density rule**: the COUNT of confluences in the path sets
expectations. Dense stack (≥ ~4 floors before the far target) → expect only
the near targets, scale early, keep the runner on a short leash (small cut
the moment a floor holds). Clean path → the full ladder is realistic.
Example count from the source material (3m short below the "48" level):
long trigger → 3m ribbon flip in 10m demand → LOD → pre-market low → PDC →
H1 21 = six floors; "expecting it to go all the way to the ribbon flip is
a lot."

## 5. Managing the trade — three phases, scaling at each promotion

Reversals are scaled, unlike V13's with-trend hold-to-target rule 9 — most
reversals die in phase 1.

1. **Mean reversion**: initial target is the mean itself — the ribbon /
   21 EMA of the Vomy timeframe. Scale a piece there.
2. **Level hunt**: if it keeps going and the ribbon FLIPS, targets become
   the mapped key levels beyond (next ATR rung, LOD/HOD, PDC), scaled in
   order, each discounted by the support-density rule.
3. **New trend**: if pullbacks hold the flipped ribbon, it is now an
   opposite-side trend trade; runner managed as a trend position.

Exit tooling per phase: phase 1 fails → small cut, no questions (the
morning-runner example). Phase boundaries are observable (ribbon flip;
pullback holds), not predicted.

## 6. Integration points with this repo

- Regime/VIX gates: already computed (V13 regime votes; Day Map VIX label).
- ATR rungs, PDC/LOD ladder: SPX_DayMap.ts.
- Phase Oscillator extreme (end-of-trend exception): SPX_PhaseOscillator.ts
  (formula verified against posted readings).
- Higher-TF EMAs: SPX_SwingMap.ts has D21/D200; 10m/H1 21s trivial to add.
- Pre-market/overnight levels: manual inputs (RTH-only chart), as in V13.

## 7. Research path (in order, before any trading)

1. Detector study (thinkorswim, 3m + 10m): mark historical Vomies with the
   §1 trigger + §2/§3 filters; eyeball precision vs. the posted examples.
   **DONE Dec 3 2026** — detector folded into SPX_Pulse_V13.ts as the
   "Vomy watch" section (markers + label only, no Alert() and no score
   contribution until step 2 passes) + Python twin, calibrated on
   5 days of 3m data (sweep: stretchATR 0.3–0.5 × minStretchBars 3–5 ×
   crossWindow 3–9; winner 0.5/4/6). Results: both Dec 2 reference trades
   caught (9:45 iVomy, 10:12 Vomy, both PASS the fractal filter; 3 passing
   fires total in 5 days). The Dec 3 gap-reclaim long is NOT a 3m Vomy at
   any setting — it fires as a 10m iVomy only at 11:00, after the gap had
   filled. Finding for step 2: on the higher TF the full 3-EMA cross lags
   badly; the tradeable trigger was the pre-market pivot reclaim (9:41)
   with the cross as confirmation. The probe must therefore test TWO entry
   forms: (a) cross-confirmed (this detector), (b) anticipatory level
   reclaim (pivot/LOD reclaim while stretched below a ribbon) confirmed by
   the later cross. The fractal filter earned its keep in the sample: it
   rejected every with-trend-week counter-signal (11 of 14 raw fires).
2. Probe backtest (SPX_Probe style): entries per spec, exits as the §5
   ladder vs. a fixed-R control; cells by regime × VIX band × time of day ×
   support-density count. The fade family's prior is NEGATIVE — the burden
   of proof is on the Vomy.
3. Only if positive in both walk-forward halves: alert wiring, smallest
   size, same discipline as V13.23's promotion process.

---

## Addendum (Dec 8 2026 stream): the three-phase reversal ladder

Saty's own framing, with an annotated SPX chart (Dec 8) as reference trade
#4. Wyckoff cycle: markup/markdown → equilibrium (accumulation/
distribution) → reversal in **three enterable phases**, hardest first:

1. **Mean reversion** — PO re-crosses ±100. Often it is ONLY a mean
   reversion ("that reversal may not actually fully turn into a reversal"),
   so phase-1 entries target the 21 EMA, never trend targets. Qualifier
   from his chart: price LL/HH on the retest while the PO holds a higher
   low / lower high ("divergence and/or accumulation"), after an
   equilibrium stretch.
2. **Trend transition** — the Vomy/iVomy. Entry forms, now three:
   (a) cross bar, (b) anticipatory level reclaim, (c) **first pullback to
   the 3m 21 with the 8/13/21 freshly stacked** ("ribbon flipped green") —
   his stated transition entry. Second pullback = the momentum entry.
   Entries live on the trading TF; higher TFs grant permission only.
3. **New trend** — ribbon stacked including the **intraday 48 EMA** (his
   21-reclaim → pullback holds → 48 break → flag sequence makes the 48 the
   phase-2→3 boundary). His "full first trend entry" is V13's existing
   FLAG setup — the ladder terminates in a signal family V13 already
   detects, so the engine's job is phases 1–2 plus context.

**Fractal filter amendment:** the 10m-only veto has now rejected two of
his reference trades at turns (Dec 3 gap reclaim, Dec 8 iVomy) while
correctly killing 11/14 with-trend counter-fires. His actual check is a
stack read ("what's above me — the 10-minute, the 30-minute, the hourly"),
not a single-TF veto. Keep the veto, and mark separately any vetoed
Vomy with a confirmed phase 1 behind it (white dot in the study); the
probe compares both populations and should test a graded stack score with
a phase-1 softening at turns.

**V13 scoring implication** (research → BACKTEST_HANDOFF question 8): the
regime gate lags at turns, haircutting the post-transition flag to fade
weights at the best momentum moment of the day. The candidate fix — flag
within ~60 bars of a matching-direction Vomy/iVomy gets trend weights —
changes scores, so it waits for the backtest.

Implemented in SPX_Pulse_V13.ts as the research-only "Phase ladder"
section (Dec 8 2026): phase state label, orange divergence dots, cyan/
magenta first-pullback dots, green/red transition-flag squares, white
fractal-override dots. No alerts, no score contribution.

**Dec 8 Discord addendum — the full entry list, Saty's own words:**
"Divergence / accumulation, next higher low, First 21 hold pullback, 2nd
21 pullback, flag break all ok." Adds entry (d), **next higher low**: after
a qualified divergence, the first swing low holding above the divergence
low (mirror for shorts), enterable BEFORE the ribbon cut; the Vomy is then
confirmation, invalidation = the divergence extreme breaks. "All ok" = the
five entries are earlier-riskier to later-safer slices of one reversal,
scored separately in the probe, not ranked. Light-orange dots in the study.
