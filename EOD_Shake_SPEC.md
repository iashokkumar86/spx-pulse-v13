# EOD Shake / Kill-the-Leaderboard — setup specification (research stage, NOT traded)

Assembled 2026-12-07 from Saty's "Kill the Leaderboard" working draft
(7/1/26 cards) and the EOD Study case log. Status: **spec only**, same rule
as Vomy: this is a FADE — the trade family that failed V13's ten-year
backtest — so nothing here earns alerts or capital until it passes its own
probe-style validation. Constraint set by Ashok: **zero manual inputs** —
everything must compute from price/volume on the chart.

---

## 1. The original edge (options-data version, for reference)

The full decision tree needs the live 0DTE option board, which thinkorswim
scripting cannot see:

1. **Board check (~15:00)** — leaderboard contracts with ≥100k volume and
   Last well above contract VWAP = premium that needs shaking. Empty board →
   plain pin on the gamma node still *growing*.
2. **Walls bound a ~20 pt range.** The strike gaining gamma while others
   lose it is the kill target.
3. **Fakeout (~15:30+)** — price forced opposite the obvious kill, into a
   positive-gamma / charm-supported node. That boundary is the fade. Push
   through a short-gamma strike + reclaim of the positive node = fakeout
   confirmed; the reclaim is the real path.
4. **Real shake (final ~20 min)** — whips into strikes to kill premium;
   ATM/ITM only (little extrinsic to burn, cash-settle case). Pin solidifies
   in the final 10, usually on the largest *supportive charm* node.

Case log caveat (in Saty's own words): *the leaderboard isn't always right* —
in the worked example the 7550Cs finished ITM and the shake failed.

## 2. Price-only proxy (what `SPX_EODShake.ts` implements)

| Board concept | Price-only proxy | What is lost |
| :---- | :---- | :---- |
| Pin node / burn zone | 15:00–15:30 mean close, snapped to the 5-pt strike grid, valid only if that half hour is compressed (range ≤ 0.08 × daily ATR) | Which strike actually holds the gamma; charm support |
| Positive-gamma regime (pins work) | Compression filter + day range ≤ 1.1 × ATR + node within ±1 ATR of PDC | Real gamma sign; walls |
| Fakeout leg | After 15:30, stretch of 5–15 pts away from the node | Whether the stretch targeted a real node |
| Fade trigger (the reclaim) | First 3-min close back through the midpoint of the stretch, before 15:54 | The red-bar-then-reclaim read on the ladder |
| Target | The node; hard exit 15:58 | The charm-node refinement of the final pin |
| Board populated? | Not observable. The compression filter stands in: no tight burn zone → no trade | The whole leaderboard |

One signal per day, first trigger only. Win = price touches the node again
before the close. The probe study tallies signals/hits across every loaded
day so the 20-day chart scores itself.

## 3. Rules that stay human (not in any study)

- **Profits only.** EOD is a small slice of a day already green — never a
  way to get even. (Stage 2 below can automate this.)
- **Size for zero.** Premium is the max loss; a $0 print must be acceptable.
  No stop.
- **Limits in; targets set in advance** — half off at +100% or two-thirds at
  +50%, runner only for the cash-settle case.
- ATM/ITM contracts only in the final 20 minutes.

## 4. The board read without typing: ToS watchlist column

Ashok keeps today's 0DTE SPXW contracts in a thinkorswim watchlist. A custom
quote column (`TOS_Watchlist_EOD_Column.ts`, aggregation 5 min) runs per row
and shows % of Last above that contract's own day VWAP, colored:
RED = ≥100k volume and Last well above Avg (the tax list), ORANGE = winning
but thin, GRAY = dead. Sort by the built-in Volume column = leaderboard
order. Board populated ⇔ red rows among the leaders. This gives the real
step-1 read at a glance — the chart probe stays the timing engine, the
watchlist answers "is there a board to kill and which strikes hold premium."

## 5. Staging

1. **Now — probe (`SPX_EODShake.ts`):** run beside V13, no alerts, watch the
   on-chart tally and compare live signals against the actual board reads
   for a few weeks. Tune `minStretch` / `maxStretch` / compression.
2. **Python backtest:** the rules above are price-only, so the
   BACKTEST_HANDOFF 3-min dataset can score them properly (win rate, avg
   points to node, failure tails) before any alert earns a push.
3. **If validated — wire into `SPX_Pulse_V13_live.pine`:** same detector,
   gated on the virtual-position day P&L ≥ 0 (automates "profits only"),
   emitting EOD FADE alerts through the existing single-alert channel.
   (Note: V13.25/V13.27, merged Dec 8, removed the 15:30 hard-exit alert
   and the 15:15 entry cutoff at the user's direction — unvalidated past
   15:30 per the V13.25 comment — so the EOD module no longer contradicts
   a V13 rule; it must still never touch V13's scores.) EOD alerts never touch the
   virtual position or scores.
4. **Data upgrade — DONE (`live/terrashade_board.py`):** TerraShade
   (https://terrashade.onrender.com, Ashok's GEX source) serves a free
   unauthenticated JSON API: `/api?symbol=SPXW` returns spot plus the full
   per-strike × per-expiration GEX matrix. The script isolates today's 0DTE
   column near spot and prints the step-2 board read: call wall, put wall,
   max node, neg-gamma strikes, a NEGATIVE-net-gamma stand-down warning
   (pins unreliable on trend-fuel days), and — by diffing the snapshot it
   saves per run under `live/snapshots/` (gitignored) — the strikes GAINING
   gamma, i.e. the kill candidates. Run at ~15:00 / 15:30 / 15:45;
   `--notify` adds a macOS notification. Verified live 2026-12-07 (a big
   negative-gamma down day: it correctly stood down). Caveats: hobby Render
   app — expect downtime, keep pulls to a few per day, and the probe study
   must keep working without it. CBOE's delayed feed remains the fallback
   if TerraShade dies. There is also `/api/gexhist?symbol=SPXW` (intraday
   gamma history) — unexplored, could replace the snapshot diff.
