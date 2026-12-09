# SPX Pulse V13.30 - Dynamic Regime-Aware 0DTE Decision Study for thinkorswim
# V13.30 (USER-DIRECTED, NOT BACKTEST VALIDATED - user declined a backtest):
# transition flags feed scoring. A flag within transFlagBars (60) of a
# matching 3m Vomy/iVomy gets full trend setup weight (30) regardless of
# the regime vote, keeps full score through lunch, and its flag window
# extends 15 -> 25 bars. Motivated by the two missed Dec 8 flags (12:45,
# 13:55). Everything else = V13.28 logic.
# V13.29: research-only overlays, no decision-logic change - Vomy watch,
# Saty three-phase ladder (divergence, higher-low, 21-pullback, transition
# flag markers), EOD/phase labels.
# RUN ON: SPX, 3-min, 20 days, EXTENDED HOURS OFF.
# Decision-support study only. It does not place orders.
# Designed for an SPX 3-minute RTH chart with 10-minute confirmation.
#
# V13.23 - changes justified by the 2016-2026 TradingView deep backtest
# (backtest/REPORT-2026-10-06.md; four 10-year runs, walk-forward validated):
#   a. Exit engine: the 1R scale-half + 21-EMA trail REDUCED expectancy 1.75x
#      vs a plain structure stop and target (PF 1.17 vs 1.25, OOS 1.08 vs
#      1.13). The trail/scale plots and bubbles are removed; manage the full
#      position to the plotted stop and target. Time stop stays (net positive
#      in every run) and still applies only before +1R has been touched.
#   b. Stops are TOUCH levels now, not close-through: close-based stops let
#      16% of trades lose >1.2x the average win in the backtest.
#   c. UNDECIDED-regime signals are suppressed entirely (n=566, PF 0.93 over
#      ten years). The old +5 score bump was not enough.
#   d. MOMO put signals removed: MOMO/TREND-DOWN was the one cell negative in
#      BOTH walk-forward halves (PF 0.85 in-sample, 0.57 out-of-sample) -
#      momentum shorts into downtrends get squeezed. MOMO calls stay.
#   e. Score bands (not enforced, just guidance): 70-84 prints carried the
#      edge; 85+ prints were at or below breakeven in every run - do not give
#      a very high score extra respect or size.
#
# New in V13 vs V12.1 Lite:
#   1. Gap classifier vs prior day close (micro / medium / large) with
#      gap-fill progress tracking and fade-vs-follow bias.
#   2. 15-minute Opening Range module with volume-filtered breakout and
#      retest detection, plus a staleness cutoff.
#   3. Expected-move bands computed from VIX1D (market-implied day range).
#   4. Full level stack: Camarilla R3/S3/R4/S4, prior day H/L/C, prior-day
#      fib retracements, optional manual overnight H/L; nearest support and
#      resistance are selected from the whole stack.
#   5. Bull/bear flag detector with measured-move target.
#   6. Regime gate (TREND UP / TREND DOWN / RANGE / UNDECIDED) that reweights
#      the score by day type instead of using static weights.
#   7. Session windows: lunch suppression, 15:15 entry cutoff, 15:30 exit flag.
#   8. Suggested stop / target plots and a 60-minute time-stop marker.
#
# Still external to thinkorswim (by design): live GEX levels (enter manually
# from SpotGamma / zerogex / MenthorQ), economic-event calendar, SPXW option
# spread/liquidity checks, and account-level risk enforcement.

declare upper;
declare once_per_bar;

# ---------------- Inputs ----------------
input minimumScore = 70;
input timeStopBars = 20;        # ~60 min: 20 on a 3-min chart, 12 on a 5-min chart
input minRewardRisk = 1.5;      # 0 = off; only signal when target/stop geometry allows >= this R
input signalCooldownBars = 10;  # suppress repeat signals on the same side for this many bars
input useTenMinuteConfirmation = yes;
input useVIXConfirmation = yes;
input useVIX1DExpectedMove = yes;
input useManualGEX = no;
input gammaFlip = 0.0;
input callWall = 0.0;
input putWall = 0.0;
input overnightHigh = 0.0;      # from /ES globex, manual (SPX has no overnight prints)
input overnightLow = 0.0;
input manualSupport = 0.0;
input manualResistance = 0.0;
input eventLockout = no;
input dailyRiskLockout = no;
input showEMBands = no;         # EM still used in scoring; lines hidden
input showCamarilla = no;       # enable when trading range days off these levels
input showATRLevels = yes;      # V13.28: Saty-style ATR levels off PDC (display only)
input atrTriggerPct = 0.236;    # trigger distance as a fraction of the daily ATR
input showATRFibs = no;         # adds the +-38.2/50/78.6% intermediate rungs
input showOpeningRange = yes;
input showRibbon = no;          # off by default: duplicates the Saty ribbon
input showTradeManagement = yes;
input showLabels = yes;          # the score/signal label
input showContextLabels = no;    # regime, gap, OR, EM, S/R and session labels
input enableAlerts = yes;
input enableTestAlert = no;     # fires every bar while on: proves the alert pipeline works
input showDiagnosticMarkers = no;    # turn on to see candidate scores and data health

# NaN armor: any score bucket that goes NaN (cross-symbol data gaps)
# contributes 0 instead of poisoning the whole score. The DATA GAP label
# names the culprit so failures are never silent.
script nz {
    input value = 0;
    plot v = if IsNaN(value) then 0 else value;
}

# ---------------- Core series (carried over from V12.1) ----------------
def tr = TrueRange(high, close, low);
def phaseATR = WildersAverage(tr, 14);
def phasePivot = ExpAverage(close, 21);
def phaseRaw = if phaseATR != 0
               then ((close - phasePivot) / (3 * phaseATR)) * 100
               else 0;
def phase = ExpAverage(phaseRaw, 3);
def phaseSlope = phase - phase[1];
def phaseBull = phaseSlope > 0 and phase > -61.8;
def phaseBear = phaseSlope < 0 and phase < 61.8;
def leavingDownExtreme = phase crosses above -61.8;
def leavingUpExtreme = phase crosses below 61.8;

def ema8 = ExpAverage(close, 8);
def ema13 = ExpAverage(close, 13);
def ema21 = ExpAverage(close, 21);
def ema48 = ExpAverage(close, 48);
def ema200 = ExpAverage(close, 200);
def bullRibbon = ema8 > ema13 and ema13 > ema21 and ema21 > ema48;
def bearRibbon = ema8 < ema13 and ema13 < ema21 and ema21 < ema48;

def c10 = close(period = AggregationPeriod.TEN_MIN);
def ema8_10 = ExpAverage(c10, 8);
def ema13_10 = ExpAverage(c10, 13);
def ema21_10 = ExpAverage(c10, 21);
def ema48_10 = ExpAverage(c10, 48);
def bull10 = ema8_10 > ema13_10 and ema13_10 > ema21_10 and ema21_10 > ema48_10;
def bear10 = ema8_10 < ema13_10 and ema13_10 < ema21_10 and ema21_10 < ema48_10;
def bullRegimeTrend = bullRibbon and (!useTenMinuteConfirmation or bull10);
def bearRegimeTrend = bearRibbon and (!useTenMinuteConfirmation or bear10);

# ---- Vomy/iVomy detection (defs up here so scoring can see transition
# recency; plots and labels stay in the Vomy watch section below).
# Calibration Dec 3 2026: 0.5 ATR / 4 bars / 6-bar window. ----
input showVomyMarkers = yes;
input vomyStretchATR = 0.5;    # ribbon spread threshold, in ATR(14)
input vomyMinStretchBars = 4;  # bars price must hold beyond the far EMA
input vomyCrossWindow = 6;     # bars from ribbon re-entry to full cross
input showVomyRejected = no;   # also mark patterns the fractal filter rejects

def vmySpreadOK = AbsValue(ema8 - ema21) >= vomyStretchATR * phaseATR;
def vmyFarUp = Max(ema8, Max(ema13, ema21));
def vmyFarDn = Min(ema8, Min(ema13, ema21));
def vmyAboveAll = close > ema8 and close > ema13 and close > ema21;
def vmyBelowAll = close < ema8 and close < ema13 and close < ema21;
def vmyUpBars = if close > vmyFarUp then vmyUpBars[1] + 1 else 0;
def vmyDnBars = if close < vmyFarDn then vmyDnBars[1] + 1 else 0;
def vmyStretchUp = vmyUpBars >= vomyMinStretchBars and vmySpreadOK;
def vmyStretchDn = vmyDnBars >= vomyMinStretchBars and vmySpreadOK;

def vmyArmDn = if vmyStretchUp[1] and !vmyStretchUp and !vmyBelowAll then vomyCrossWindow
               else if vmyArmDn[1] > 0 and !vmyBelowAll and !vmyStretchUp then vmyArmDn[1] - 1
               else 0;
def vmyArmUp = if vmyStretchDn[1] and !vmyStretchDn and !vmyAboveAll then vomyCrossWindow
               else if vmyArmUp[1] > 0 and !vmyAboveAll and !vmyStretchDn then vmyArmUp[1] - 1
               else 0;

def vomyRaw  = (vmyArmDn[1] > 0 or (vmyStretchUp[1] and !vmyStretchUp)) and vmyBelowAll;
def ivomyRaw = (vmyArmUp[1] > 0 or (vmyStretchDn[1] and !vmyStretchDn)) and vmyAboveAll;

# fractal filter: skip when the 10m 8/13/21 ribbon is cleanly stacked
# against the signal (then it is a 10m pullback, not a reversal)
def vmyStack10Up = ema8_10 > ema13_10 and ema13_10 > ema21_10;
def vmyStack10Dn = ema8_10 < ema13_10 and ema13_10 < ema21_10;
def vomySig  = vomyRaw  and !vmyStack10Up;
def ivomySig = ivomyRaw and !vmyStack10Dn;

# V13.30 (user-directed, NO backtest - user declined one): transition
# recency feeds the scoring engine. A flag within transFlagBars of a
# matching-direction Vomy/iVomy is a TRANSITION FLAG: it gets full trend
# setup weight regardless of the (lagging) regime vote, keeps full score
# through lunch, and its flag window extends 15 -> 25 bars. Motivated by
# the two missed Dec 8 flags (12:45, 13:55). Unvalidated by construction.
#
# V13.30 tuning notes (kept here, not in BACKTEST_HANDOFF, at the user's
# direction - judge these against live tape):
# - Why: the regime gate votes on morning stats, so it lags at intraday
#   reversals and was haircutting the first post-transition flag to fade
#   weights (10/18 instead of 30) at the best momentum entry of the day.
# - transFlagBars 60 (~3h) is a guess; too long re-admits late chases,
#   too short misses the second flag of a new trend. 0 disables V13.30.
# - The 25-bar flag window exists because Saty's "flag into the ribbon"
#   can grind 45+ min on the 3m (Dec 8 13:55 flag ran ~18 bars). If late
#   stale breaks start firing, drop it back toward 15.
# - Not changed: targets (flags already use measured-move capped at the
#   EM band - the nearest-level R:R cap was NOT the Dec 8 killer), the
#   fade families, and every non-flag setup.
# - Still open, judged on tape instead of a backtest: entry on the cross
#   bar vs. anticipatory reclaim vs. first pullback to the 3m 21; and
#   phase-1 (PO +/-100 re-cross) trades target the 21 EMA, never trend
#   targets - a mean reversion is a different trade, not a failed
#   reversal.
input transFlagBars = 60;      # bars a transition stays "fresh"
def tfBarsIV = if ivomySig then 0 else tfBarsIV[1] + 1;
def tfBarsV = if vomySig then 0 else tfBarsV[1] + 1;
def transUp = tfBarsIV <= transFlagBars;
def transDn = tfBarsV <= transFlagBars;

# ---------------- Day-level data (no look-ahead: prior values use [1]) ----
def dayHigh = high(period = AggregationPeriod.DAY);
def dayLow = low(period = AggregationPeriod.DAY);
def dayClose = close(period = AggregationPeriod.DAY);
def dayOpen = open(period = AggregationPeriod.DAY);
def pdc = dayClose[1];
def pdh = dayHigh[1];
def pdl = dayLow[1];
def dayRange = dayHigh - dayLow;
def adr14raw = Average(dayRange, 14)[1];
def dayTR = TrueRange(dayHigh, dayClose, dayLow);
def priorATRraw = WildersAverage(dayTR, 14)[1];
# On charts with < 15 days of data the 14-day aggregates are NaN. Fall back
# to shorter lookbacks / intraday ATR so the study still works on short charts.
# NOTE: in thinkscript "!IsNaN(x) and x > 0" is NOT NaN-safe - the NaN
# comparison contaminates the "and". IsNaN must be its own branch, first.
def adrOK = if IsNaN(adr14raw) then 0 else if adr14raw > 0 then 1 else 0;
def adr14 = if adrOK then adr14raw
            else if IsNaN(dayRange[1]) then 0
            else if dayRange[1] > 0 then dayRange[1]
            else 0;
def intradayATRx40 = 40 * WildersAverage(TrueRange(high, close, low), 14);
def priorATR = if IsNaN(priorATRraw) then
                   (if IsNaN(dayTR[1]) then intradayATRx40
                    else if dayTR[1] > 0 then dayTR[1]
                    else intradayATRx40)
               else if priorATRraw > 0 then priorATRraw
               else intradayATRx40;

def newSession = GetYYYYMMDD() != GetYYYYMMDD()[1];
def tolerance = Max(phaseATR * .12, 1.0);

# ---------------- Participation + VWAP proxy (SPX-only mode) -------------
# SPY cross-symbol data is DELAYED on this account while SPX is real-time,
# and thinkorswim silently refuses to render plots/labels for a study that
# mixes real-time and delayed feeds (established by bisection probes A-E).
# All SPY references are therefore removed: the VWAP proxy is a session
# TWAP of SPX typical price and relative volume is treated as neutral.
def srcTypical = (high + low + close) / 3;
def spyCumulativePV = if newSession then srcTypical
                      else spyCumulativePV[1] + srcTypical;
def spyCumulativeVolume = if newSession then 1
                          else spyCumulativeVolume[1] + 1;
def spyVWAP = spyCumulativePV / spyCumulativeVolume;
def aboveVWAPProxy = close >= spyVWAP;
def spyRVOL = 1.0;

def vixClose = close(symbol = "VIX");
def vixMean = ExpAverage(vixClose, 8);
# Treat missing VIX data as "no objection"; IsNaN decided first, alone.
def vixDataOK = if IsNaN(vixClose) or IsNaN(vixMean) then 0 else 1;
def vixCallOK = if !useVIXConfirmation then 1 else if !vixDataOK then 1
                else if vixClose <= vixMean then 1 else 0;
def vixPutOK = if !useVIXConfirmation then 1 else if !vixDataOK then 1
               else if vixClose >= vixMean then 1 else 0;

# ================= MODULE 1: Gap classifier =================
# Buckets from SPY/ES gap-fill statistics:
#   micro  < 0.20%  -> fills intraday ~87-92% of the time (fade bias)
#   medium 0.20-0.40% -> coin flip (neutral)
#   large  > 0.40%  -> fills < 50% (gap-and-go bias; do NOT fade)
def gapPts = dayOpen - pdc;
def gapPct = if pdc > 0 then 100 * gapPts / pdc else 0;
def gapUp = gapPct >= 0.02;          # ignore sub-noise opens
def gapDown = gapPct <= -0.02;
def gapAbs = AbsValue(gapPct);
def gapMicro = gapAbs < 0.20;
def gapMedium = gapAbs >= 0.20 and gapAbs <= 0.40;
def gapLarge = gapAbs > 0.40;

# Fill progress: how much of the gap has been retraced toward PDC today.
def sessionLow = CompoundValue(1, if newSession then low else Min(sessionLow[1], low), low);
def sessionHigh = CompoundValue(1, if newSession then high else Max(sessionHigh[1], high), high);
def gapFillProgress =
    if gapUp and gapPts != 0 then Min(1, Max(0, (dayOpen - sessionLow) / gapPts))
    else if gapDown and gapPts != 0 then Min(1, Max(0, (sessionHigh - dayOpen) / (-gapPts)))
    else 1;
def gapFilled = (gapUp and sessionLow <= pdc) or (gapDown and sessionHigh >= pdc);

# Fade thesis dies if < 30% of the gap filled by 10:30.
def after1030 = SecondsFromTime(1030) >= 0;
def gapFadeAlive = !gapLarge and (gapUp or gapDown) and !gapFilled and
                   (!after1030 or gapFillProgress >= 0.30);
# Gap-and-go: large gap holding (< 30% filled) after the opening range forms.
def gapAndGoUp = gapLarge and gapUp and gapFillProgress < 0.30;
def gapAndGoDown = gapLarge and gapDown and gapFillProgress < 0.30;

# ================= MODULE 2: 15-minute Opening Range =================
def inOR = SecondsFromTime(0930) >= 0 and SecondsTillTime(0945) > 0;
def orComplete = SecondsFromTime(0945) >= 0;
def orHigh = CompoundValue(1,
             if newSession then high
             else if inOR then Max(orHigh[1], high)
             else orHigh[1], high);
def orLow = CompoundValue(1,
            if newSession then low
            else if inOR then Min(orLow[1], low)
            else orLow[1], low);

# Breakout quality windows (research: 9:45-10:00 strongest, dead after noon).
def before1000 = SecondsTillTime(1000) > 0;
def before1200 = SecondsTillTime(1200) > 0;
def orbVolumeOK = yes;  # no reliable volume feed: ORB validated by price/retest only
def orbBreakUp = orComplete and close > orHigh and close[1] <= orHigh;
def orbBreakDown = orComplete and close < orLow and close[1] >= orLow;
# Retest: prior break, then a pullback that holds the OR level.
def brokeUpToday = if newSession then 0
                   else if orbBreakUp then 1 else brokeUpToday[1];
def brokeDownToday = if newSession then 0
                     else if orbBreakDown then 1 else brokeDownToday[1];
def orbRetestUp = brokeUpToday and close > orHigh and
                  low <= orHigh + tolerance and close > open;
def orbRetestDown = brokeDownToday and close < orLow and
                    high >= orLow - tolerance and close < open;

def orbCallSetup = before1200 and orbVolumeOK and (orbBreakUp or orbRetestUp);
def orbPutSetup = before1200 and orbVolumeOK and (orbBreakDown or orbRetestDown);
def orbPrimeTime = orComplete and before1000;   # highest-stat window

# ================= MODULE 3: Expected-move bands from VIX1D =================
# EM = SPX_open * (VIX1D/100) / sqrt(252). ~68% of sessions close inside +-1 EM.
# VIX1D is not available on this data feed; requesting it raises the
# chart warning icon, so the EM uses VIX directly.
def vix1dRaw = Double.NaN;
# IsNaN-first branching throughout: see the adr14 note above.
def vix1dUsable = if IsNaN(vix1dRaw) then 0 else if vix1dRaw > 0 then 1 else 0;
def vixUsable = if IsNaN(vixClose) then 0 else if vixClose > 0 then 1 else 0;
def vixForEM = if useVIX1DExpectedMove and vix1dUsable then vix1dRaw
               else if vixUsable then vixClose
               else 0;
def emPtsRaw = dayOpen * (vixForEM / 100) / Sqrt(252);
def emPts = if IsNaN(emPtsRaw) then priorATR * 0.5
            else if emPtsRaw > 0 then emPtsRaw
            else priorATR * 0.5;
def emUpper1 = dayOpen + emPts;
def emLower1 = dayOpen - emPts;
def emUpperHalf = dayOpen + emPts * 0.5;
def emLowerHalf = dayOpen - emPts * 0.5;
def emUsedRaw = if emPts > 0 then (close - dayOpen) / emPts else 0;
def emUsed = if IsNaN(emUsedRaw) then 0 else emUsedRaw;  # signed, in EM units

# ================= MODULE 4: Level stack + nearest S/R =================
def pRange = pdh - pdl;
def camR3 = pdc + pRange * 1.1 / 4;
def camR4 = pdc + pRange * 1.1 / 2;
def camS3 = pdc - pRange * 1.1 / 4;
def camS4 = pdc - pRange * 1.1 / 2;
def fib382 = pdl + pRange * 0.382;
def fib500 = pdl + pRange * 0.500;
def fib618 = pdl + pRange * 0.618;

# Nearest support = highest stack level below price; resistance = lowest above.
script belowOr {
    input lvl = 0;
    input ref = 0;
    plot v = if !IsNaN(lvl) and lvl > 0 and lvl < ref then lvl else -999999;
}
script aboveOr {
    input lvl = 0;
    input ref = 0;
    plot v = if !IsNaN(lvl) and lvl > 0 and lvl > ref then lvl else 999999;
}
def nsRaw = Max(Max(Max(Max(belowOr(pdl, close), belowOr(pdh, close)),
                        Max(belowOr(pdc, close), belowOr(camS3, close))),
                    Max(Max(belowOr(camS4, close), belowOr(fib382, close)),
                        Max(belowOr(fib500, close), belowOr(fib618, close)))),
                Max(Max(belowOr(overnightLow, close), belowOr(overnightHigh, close)),
                    Max(belowOr(orLow, close), belowOr(manualSupport, close))));
def nrRaw = Min(Min(Min(Min(aboveOr(pdl, close), aboveOr(pdh, close)),
                        Min(aboveOr(pdc, close), aboveOr(camR3, close))),
                    Min(Min(aboveOr(camR4, close), aboveOr(fib382, close)),
                        Min(aboveOr(fib500, close), aboveOr(fib618, close)))),
                Min(Min(aboveOr(overnightLow, close), aboveOr(overnightHigh, close)),
                    Min(aboveOr(orHigh, close), aboveOr(manualResistance, close))));
def nearestSupport = if nsRaw > -999999 then nsRaw else close - priorATR * 0.5;
def nearestResistance = if nrRaw < 999999 then nrRaw else close + priorATR * 0.5;

# ================= MODULE 5: Flag detector =================
# Pole: >= 2x phaseATR net move within 10 bars. Flag: 4-15 bars holding above
# (below) the 50% pole retrace with contracting range. Trigger: breakout close.
def pole10Up = close - Lowest(low, 10);
def pole10Dn = Highest(high, 10) - close;
def impulseUp = pole10Up >= 2 * phaseATR and close > open;
def impulseDn = pole10Dn >= 2 * phaseATR and close < open;
def poleTopRec = if impulseUp then high else poleTopRec[1];
def poleBotForUp = if impulseUp then Lowest(low, 10) else poleBotForUp[1];
def poleBotRec = if impulseDn then low else poleBotRec[1];
def poleTopForDn = if impulseDn then Highest(high, 10) else poleTopForDn[1];
def barsSinceImpUp = if impulseUp then 0 else barsSinceImpUp[1] + 1;
def barsSinceImpDn = if impulseDn then 0 else barsSinceImpDn[1] + 1;
def poleHtUp = poleTopRec - poleBotForUp;
def poleHtDn = poleTopForDn - poleBotRec;
# V13.30: after a matching transition the window extends to 25 bars -
# Saty's "flag into the ribbon" can grind sideways 45+ min on the 3m
# (the 13:55 Dec 8 flag ran ~18 bars and was stale under the 15 cap).
def flagWindowUp = barsSinceImpUp >= 4 and
    barsSinceImpUp <= (if transUp then 25 else 15);
def flagWindowDn = barsSinceImpDn >= 4 and
    barsSinceImpDn <= (if transDn then 25 else 15);
def flagHoldsUp = flagWindowUp and
                  Lowest(low, 4) > poleTopRec - 0.5 * poleHtUp and
                  Highest(high, 4) - Lowest(low, 4) < 0.6 * poleHtUp;
def flagHoldsDn = flagWindowDn and
                  Highest(high, 4) < poleBotRec + 0.5 * poleHtDn and
                  Highest(high, 4) - Lowest(low, 4) < 0.6 * poleHtDn;
def flagCallSetup = flagHoldsUp[1] and close > Highest(high[1], 4) and close > open;
def flagPutSetup = flagHoldsDn[1] and close < Lowest(low[1], 4) and close < open;
def flagCallTarget = Highest(high[1], 4) + poleHtUp;
def flagPutTarget = Lowest(low[1], 4) - poleHtDn;

# ================= MODULE 6: Regime gate =================
# First-hour range as % of 14-day ADR, frozen after 10:30.
def fhHigh = CompoundValue(1,
             if newSession then high
             else if !after1030 then Max(fhHigh[1], high)
             else fhHigh[1], high);
def fhLow = CompoundValue(1,
            if newSession then low
            else if !after1030 then Min(fhLow[1], low)
            else fhLow[1], low);
def fhRangePctADR = if adr14 > 0 then (fhHigh - fhLow) / adr14 else 0;
def insidePriorRange = close < pdh and close > pdl;
# GEX: price below the gamma flip = negative gamma = moves amplify (trend);
# above = positive gamma = mean reversion (range). Used as a tiebreak only.
def gexTrendy = useManualGEX and gammaFlip > 0 and close < gammaFlip;
def gexRangy = useManualGEX and gammaFlip > 0 and close > gammaFlip;

def trendUpEvidence =
    (if gapAndGoUp then 2 else 0) +
    (if after1030 and fhRangePctADR > 0.45 and close > orHigh then 2 else 0) +
    (if close > pdh then 1 else 0) +
    (if bullRegimeTrend then 1 else 0) +
    (if emUsed > 0.6 then 1 else 0) +
    (if gexTrendy and close > dayOpen then 1 else 0);
def trendDnEvidence =
    (if gapAndGoDown then 2 else 0) +
    (if after1030 and fhRangePctADR > 0.45 and close < orLow then 2 else 0) +
    (if close < pdl then 1 else 0) +
    (if bearRegimeTrend then 1 else 0) +
    (if emUsed < -0.6 then 1 else 0) +
    (if gexTrendy and close < dayOpen then 1 else 0);
def rangeEvidence =
    (if gapMicro then 1 else 0) +
    (if after1030 and adr14 > 0 and fhRangePctADR > 0 and fhRangePctADR < 0.35 then 2 else 0) +
    (if insidePriorRange then 1 else 0) +
    (if gexRangy then 1 else 0) +
    (if AbsValue(emUsed) < 0.35 and after1030 then 1 else 0);

# regime: 0 undecided, 1 trend up, 2 trend down, 3 range
def regime =
    if !orComplete then 0
    else if trendUpEvidence >= 3 and trendUpEvidence > trendDnEvidence and trendUpEvidence >= rangeEvidence then 1
    else if trendDnEvidence >= 3 and trendDnEvidence > trendUpEvidence and trendDnEvidence >= rangeEvidence then 2
    else if rangeEvidence >= 3 then 3
    else 0;

# ================= MODULE 7: Session windows =================
# V13.27: afternoon entry cutoff removed at the user's direction (was 15:15;
# NOT backtest validated - late entries tested weak and cannot complete the
# 60-min time stop). Entries now allowed from 9:45 ET until the close.
def eligibleTime = SecondsFromTime(0945) >= 0 and SecondsTillTime(1600) > 0;
def lunch = SecondsFromTime(1200) >= 0 and SecondsTillTime(1300) > 0;
def exitWindow = SecondsFromTime(1530) >= 0;
def sessionMult = if !eligibleTime then 0
                  else if lunch then 0.85
                  else 1.0;
# V13.30: a transition flag keeps full weight through lunch (the 12:45
# Dec 8 flag broke inside the haircut window). Per side, flags only.
def callSessionMult = if sessionMult > 0 and lunch and flagCallSetup and transUp
                      then 1.0 else sessionMult;
def putSessionMult = if sessionMult > 0 and lunch and flagPutSetup and transDn
                     then 1.0 else sessionMult;
def lockoutCondition = eventLockout or dailyRiskLockout or !eligibleTime;

# ================= Setups (candidates) =================
# 1. Trend pullback continuation (V12.1, kept).
# In a confirmed trend regime, strong grinds hold the 8 EMA and rarely
# reach the 13, so a shallow 8-EMA touch also qualifies as the pullback.
def trendCall = bullRegimeTrend and phaseBull and aboveVWAPProxy and
                (low <= ema13 + tolerance or
                 (regime == 1 and low <= ema8 + tolerance)) and
                close > ema8 and close > open;
def trendPut = bearRegimeTrend and phaseBear and !aboveVWAPProxy and
               (high >= ema13 - tolerance or
                (regime == 2 and high >= ema8 - tolerance)) and
               close < ema8 and close < open;

# 2. Level rejection against the full stack or an EM band extreme.
def nearSupport = AbsValue(low - nearestSupport) <= tolerance or low <= emLower1 + tolerance;
def nearResistance = AbsValue(high - nearestResistance) <= tolerance or high >= emUpper1 - tolerance;
def reversalCall = nearSupport and close > nearestSupport and close > open and
                   phaseSlope > 0 and (leavingDownExtreme or phase < -23.6);
def reversalPut = nearResistance and close < nearestResistance and close < open and
                  phaseSlope < 0 and (leavingUpExtreme or phase > 23.6);

# 3. Gap fade toward PDC (micro/medium gaps only, thesis must be alive).
def gapFadePut = gapFadeAlive and gapUp and close < dayOpen and
                 phaseSlope < 0 and close < open and !aboveVWAPProxy;
def gapFadeCall = gapFadeAlive and gapDown and close > dayOpen and
                  phaseSlope > 0 and close > open and aboveVWAPProxy;

# 4. ORB and 5. Flags defined above.
# 6. Compression breakout (V12.1, kept).
def compressed = 2 * StDev(close, 21) <= 2 * phaseATR;
def rangeHigh10 = Highest(high[1], 10);
def rangeLow10 = Lowest(low[1], 10);
def breakoutCall = compressed[1] and close > rangeHigh10 and aboveVWAPProxy and
                   phaseSlope > 0;
def breakoutPut = compressed[1] and close < rangeLow10 and !aboveVWAPProxy and
                  phaseSlope < 0;

# 7. Momentum continuation: a decisive push to new session extremes with
# participation. Catches trend-day waterfalls that never pull back to the
# ribbon (the only continuation entry V12/V13.0 had). Requires both EMAs
# and phase agreement so it can't fire against structure.
def momoCall = orComplete and close > sessionHigh[1] and close > open and
               bullRibbon and phaseSlope > 0 and aboveVWAPProxy;
def momoPut = orComplete and close < sessionLow[1] and close < open and
              bearRibbon and phaseSlope < 0 and !aboveVWAPProxy;

def callCandidate = trendCall or reversalCall or breakoutCall or
                    orbCallSetup or flagCallSetup or gapFadeCall or momoCall;
# V13.23(d): momoPut removed - MOMO shorts were negative in both walk-forward
# halves of the 2016-2026 backtest. The definition stays above for reference.
def putCandidate = trendPut or reversalPut or breakoutPut or
                   orbPutSetup or flagPutSetup or gapFadePut;

# ================= Regime-weighted scoring (0-100) =================
# Buckets: setup quality (max 30, regime-weighted) + trend alignment (max 20,
# ribbon/phase merged so momentum cannot triple-count) + location (15) +
# participation (10) + room/EM (10) + GEX (5) + volatility (10) = 100.

# Setup-quality weights by regime. "With-trend" = trend/ORB/flag/breakout,
# "counter/fade" = reversal/gap-fade.
def wTrendSetup = if regime == 1 or regime == 2 then 30
                  else if regime == 3 then 10
                  else 18;
def wFadeSetup = if regime == 3 then 30
                 else if regime == 1 or regime == 2 then 8
                 else 18;
def orbBonus = if orbPrimeTime then 4 else 0;   # 9:45-10:00 stat edge

# Momentum-continuation gets slightly less than pullback entries (worse
# location by definition) but still counts as a with-trend setup.
def callSetupScore =
    Min(30, Max(Max(Max(if trendCall or breakoutCall then wTrendSetup else 0,
                        if momoCall then Max(0, wTrendSetup - 4) else 0),
                    if orbCallSetup then Min(30, wTrendSetup + orbBonus) else 0),
                Max(if flagCallSetup then (if transUp then 30 else wTrendSetup) else 0,
                    if reversalCall or gapFadeCall then wFadeSetup else 0)));
def putSetupScore =
    Min(30, Max(Max(if trendPut or breakoutPut then wTrendSetup else 0,
                    if orbPutSetup then Min(30, wTrendSetup + orbBonus) else 0),
                Max(if flagPutSetup then (if transDn then 30 else wTrendSetup) else 0,
                    if reversalPut or gapFadePut then wFadeSetup else 0)));

# Trend alignment (merged ribbon + phase, single bucket).
def callAlign = if bullRegimeTrend and phaseBull then 20
                else if bullRibbon and phaseSlope > 0 then 12
                else if bullRibbon or phaseBull then 6 else 0;
def putAlign = if bearRegimeTrend and phaseBear then 20
               else if bearRibbon and phaseSlope < 0 then 12
               else if bearRibbon or phaseBear then 6 else 0;
# In a range regime alignment matters less; rescale it down.
def alignMult = if regime == 3 then 0.5 else 1.0;

# Location: entering near a level in your favor, on the right side of VWAP.
def callLocation = if aboveVWAPProxy and
                      (AbsValue(low - ema13) <= tolerance or
                       AbsValue(low - nearestSupport) <= tolerance)
                   then 15
                   else if reversalCall or gapFadeCall then 12   # fades are location-entries by definition
                   else if aboveVWAPProxy then 7 else 0;
def putLocation = if !aboveVWAPProxy and
                     (AbsValue(high - ema13) <= tolerance or
                      AbsValue(high - nearestResistance) <= tolerance)
                  then 15
                  else if reversalPut or gapFadePut then 12
                  else if !aboveVWAPProxy then 7 else 0;

# Participation: in range regime demand more volume for breakout-type entries.
def participationScore = 7;  # neutral: no reliable volume feed (SPY is delayed on this account)

# Room: distance to the opposing level / EM exhaustion. Calls near +1 EM and
# puts near -1 EM get no room credit (chasing an exhausted day).
def callRoom = nearestResistance - close;
def putRoom = close - nearestSupport;
def roomNeed = Max(5, phaseATR * 1.5);
# The level stack is dense, so a minor level a few points away shouldn't
# zero the room score: credit either distance-to-level OR remaining EM.
# In a confirmed trend regime, continuation at new session extremes is the
# trade (trend days close near their extremes) - the EM anti-chase rule
# applies to every other context but must not veto it.
def callRoomScore = if regime == 1 and close >= sessionHigh - tolerance and emUsed <= 1.0 then 10
                    else if emUsed > 0.85 then 0
                    else if callRoom >= roomNeed or emUsed < 0.35 then 10
                    else if callRoom >= roomNeed * 0.6 then 5 else 0;
def putRoomScore = if regime == 2 and close <= sessionLow + tolerance and emUsed >= -1.0 then 10
                   else if emUsed < -0.85 then 0
                   else if putRoom >= roomNeed or emUsed > -0.35 then 10
                   else if putRoom >= roomNeed * 0.6 then 5 else 0;

def callGEXScore = if useManualGEX and gammaFlip > 0 and close > gammaFlip and callWall > close then 5 else 0;
def putGEXScore = if useManualGEX and gammaFlip > 0 and close < gammaFlip and putWall > 0 and putWall < close then 5 else 0;
def callVolScore = if vixCallOK then 10 else 0;
def putVolScore = if vixPutOK then 10 else 0;

def callScore = Round(callSessionMult * (nz(callSetupScore) + nz(callAlign * alignMult) +
                nz(callLocation) + nz(participationScore) + nz(callRoomScore) +
                nz(callGEXScore) + nz(callVolScore)), 0);
def putScore = Round(putSessionMult * (nz(putSetupScore) + nz(putAlign * alignMult) +
               nz(putLocation) + nz(participationScore) + nz(putRoomScore) +
               nz(putGEXScore) + nz(putVolScore)), 0);

# Name any bucket that is currently NaN - shown always, not just in diagnostics.
def anyNaN = IsNaN(callSetupScore + putSetupScore + callAlign + putAlign +
                   callLocation + putLocation + participationScore +
                   callRoomScore + putRoomScore + callVolScore + putVolScore);
AddLabel(anyNaN,
    "DATA GAP:" +
    (if IsNaN(callSetupScore + putSetupScore) then " SETUP" else "") +
    (if IsNaN(callAlign + putAlign) then " ALIGN" else "") +
    (if IsNaN(callLocation + putLocation) then " LOCATION" else "") +
    (if IsNaN(participationScore) then " SPY-VOL" else "") +
    (if IsNaN(callRoomScore + putRoomScore) then " ROOM" else "") +
    (if IsNaN(callVolScore + putVolScore) then " VIX" else ""),
    Color.RED);

# V13.24: UNDECIDED trades only with a clean directional lean - at least two
# regime votes WITH the trade's direction and zero against. Vote-tagged
# backtest (2016-2026): that sub-group ran PF 1.18 and was positive in both
# walk-forward halves (1.12 / 1.47); trades against the lean ran PF 0.21.
# (V13.23 had blocked all UNDECIDED; the old +5 bump remains retired.)
def effMinScore = minimumScore;
def callRegimeOK = if regime != 0 then 1
                   else if trendUpEvidence >= 2 and trendDnEvidence == 0 then 1
                   else 0;
def putRegimeOK = if regime != 0 then 1
                  else if trendDnEvidence >= 2 and trendUpEvidence == 0 then 1
                  else 0;

# Structure stop: beyond the nearest level / recent swing, capped at 2.2x ATR.
def callStopCalc = Min(Lowest(low, 3), nearestSupport) - 0.25 * tolerance;
def putStopCalc = Max(Highest(high, 3), nearestResistance) + 0.25 * tolerance;
def callStopF = Max(callStopCalc, close - 2.2 * phaseATR);
def putStopF = Min(putStopCalc, close + 2.2 * phaseATR);
# Targets must sit on the trade's side of entry. When price has already
# traded beyond the +-1 EM band, the EM cap would land behind the entry and
# produce a negative R; fall back to pure structure in that case.
def callTargetRaw = if flagCallSetup then Min(flagCallTarget, emUpper1)
                    else if emUpper1 > close + tolerance then Min(nearestResistance, emUpper1)
                    else nearestResistance;
def putTargetRaw = if flagPutSetup then Max(flagPutTarget, emLower1)
                   else if emLower1 < close - tolerance then Max(nearestSupport, emLower1)
                   else nearestSupport;
def callTargetCalc = Max(callTargetRaw, close + tolerance);
def putTargetCalc = Min(putTargetRaw, close - tolerance);

# Reward:risk geometry at the candidate bar. 2.5R winners are made by
# entering where the stop is tight relative to the room, so optionally
# refuse trades whose geometry cannot pay.
def callRR = if close - callStopF > 0
             then (callTargetCalc - close) / (close - callStopF) else 0;
def putRR = if putStopF - close > 0
            then (close - putTargetCalc) / (putStopF - close) else 0;
def callRROK = minRewardRisk == 0 or nz(callRR) >= minRewardRisk;
def putRROK = minRewardRisk == 0 or nz(putRR) >= minRewardRisk;

# ================= Confirmation (completed bar [1] + follow-through) =======
def confirmedCall = !lockoutCondition and callRegimeOK and nz(callCandidate[1]) == 1 and
                    nz(callRROK[1]) == 1 and
                    nz(callScore[1]) >= effMinScore and close > close[1];
def confirmedPut = !lockoutCondition and putRegimeOK and nz(putCandidate[1]) == 1 and
                   nz(putRROK[1]) == 1 and
                   nz(putScore[1]) >= effMinScore and close < close[1];

# One signal per side per cooldown window - a trend leg re-confirming every
# few bars is the same trade, not a new one.
def rawCall = confirmedCall and !confirmedCall[1];
def rawPut = confirmedPut and !confirmedPut[1];
def barsSinceCallSig = CompoundValue(1,
    if rawCall and barsSinceCallSig[1] >= signalCooldownBars then 0
    else barsSinceCallSig[1] + 1, signalCooldownBars);
def barsSincePutSig = CompoundValue(1,
    if rawPut and barsSincePutSig[1] >= signalCooldownBars then 0
    else barsSincePutSig[1] + 1, signalCooldownBars);

plot TradeCall = rawCall and barsSinceCallSig == 0;
plot TradePut = rawPut and barsSincePutSig == 0;
TradeCall.SetPaintingStrategy(PaintingStrategy.BOOLEAN_ARROW_UP);
TradeCall.SetDefaultColor(Color.CYAN);
TradeCall.SetLineWeight(4);
TradePut.SetPaintingStrategy(PaintingStrategy.BOOLEAN_ARROW_DOWN);
TradePut.SetDefaultColor(Color.MAGENTA);
TradePut.SetLineWeight(4);

# ================= MODULE 8: Trade management =================
def activeSide = if TradeCall then 1
                 else if TradePut then -1
                 else if newSession then 0
                 else activeSide[1];
def heldStop = if TradeCall then callStopF
               else if TradePut then putStopF
               else heldStop[1];
def heldTarget = if TradeCall then callTargetCalc
                 else if TradePut then putTargetCalc
                 else heldTarget[1];
def heldEntry = if TradeCall or TradePut then close else heldEntry[1];
def heldRisk = if TradeCall then close - callStopF
               else if TradePut then putStopF - close
               else heldRisk[1];
# Scale half at 1R, then trail the runner behind the 21 EMA.
def hit1R = if TradeCall or TradePut then 0
            else if activeSide == 1 and high >= heldEntry + heldRisk then 1
            else if activeSide == -1 and low <= heldEntry - heldRisk then 1
            else hit1R[1];
def barsInTrade = if TradeCall or TradePut then 0
                  else if activeSide != 0 then barsInTrade[1] + 1
                  else 0;
# V13.23(b): stop is a TOUCH level now. Close-through stops let 16% of trades
# lose more than 1.2x the average win in the 2016-2026 backtest.
def stopHit = activeSide != 0 and
              ((activeSide == 1 and low <= heldStop) or
               (activeSide == -1 and high >= heldStop));
def targetHit = activeSide != 0 and
                ((activeSide == 1 and high >= heldTarget) or
                 (activeSide == -1 and low <= heldTarget));
# Time-stop losers, never winners: once 1R is banked the runner rides the trail.
def timeStop = activeSide != 0 and barsInTrade == timeStopBars and !hit1R;

# Flash clouds removed in V13.18: full-pane AddCloud rendering suppressed
# every other label/plot of the study on live charts.

plot StopLine = if showTradeManagement and activeSide != 0 and !stopHit and !targetHit
                then heldStop else Double.NaN;
plot TargetLine = if showTradeManagement and activeSide != 0 and !stopHit and !targetHit
                  then heldTarget else Double.NaN;
StopLine.SetDefaultColor(Color.RED);
StopLine.SetStyle(Curve.POINTS);
TargetLine.SetDefaultColor(Color.GREEN);
TargetLine.SetStyle(Curve.POINTS);
plot TimeStopMark = if showTradeManagement and timeStop then close else Double.NaN;
TimeStopMark.SetPaintingStrategy(PaintingStrategy.POINTS);
TimeStopMark.SetDefaultColor(Color.ORANGE);
TimeStopMark.SetLineWeight(5);
# V13.23(a): scale-half + 21-EMA trail removed. The 2016-2026 backtest showed
# it cut expectancy 1.75x vs holding full size to the structure target (PF
# 1.17 vs 1.25). Manage the whole position to the plotted stop and target.
# hit1R is still tracked: it only exempts the trade from the time stop.

# ================= Reference plots =================
plot Ribbon8 = if showRibbon then ema8 else Double.NaN;
plot Ribbon13 = if showRibbon then ema13 else Double.NaN;
plot Ribbon21 = if showRibbon then ema21 else Double.NaN;
plot Ribbon48 = if showRibbon then ema48 else Double.NaN;
plot Ribbon200 = if showRibbon then ema200 else Double.NaN;
Ribbon8.SetDefaultColor(Color.GREEN);
Ribbon13.SetDefaultColor(Color.LIGHT_GREEN);
Ribbon21.SetDefaultColor(Color.WHITE);
Ribbon48.SetDefaultColor(Color.ORANGE);
Ribbon200.SetDefaultColor(Color.CYAN);

plot OpenRangeHi = if showOpeningRange and orComplete then orHigh else Double.NaN;
plot OpenRangeLo = if showOpeningRange and orComplete then orLow else Double.NaN;
OpenRangeHi.SetDefaultColor(Color.ORANGE);
OpenRangeLo.SetDefaultColor(Color.PINK);
OpenRangeHi.SetStyle(Curve.FIRM);
OpenRangeLo.SetStyle(Curve.FIRM);
OpenRangeHi.SetLineWeight(2);
OpenRangeLo.SetLineWeight(2);

plot PriorDayHigh = pdh;
plot PriorDayLow = pdl;
PriorDayHigh.SetDefaultColor(Color.LIGHT_RED);
PriorDayLow.SetDefaultColor(Color.LIGHT_GREEN);
PriorDayHigh.SetStyle(Curve.FIRM);
PriorDayLow.SetStyle(Curve.FIRM);
PriorDayHigh.SetLineWeight(2);
PriorDayLow.SetLineWeight(2);

plot EMUpper = if showEMBands then emUpper1 else Double.NaN;
plot EMLower = if showEMBands then emLower1 else Double.NaN;
EMUpper.SetDefaultColor(Color.DARK_GREEN);
EMLower.SetDefaultColor(Color.DARK_RED);
EMUpper.SetStyle(Curve.LONG_DASH);
EMLower.SetStyle(Curve.LONG_DASH);

plot CamarillaR3 = if showCamarilla then camR3 else Double.NaN;
plot CamarillaS3 = if showCamarilla then camS3 else Double.NaN;
plot CamarillaR4 = if showCamarilla then camR4 else Double.NaN;
plot CamarillaS4 = if showCamarilla then camS4 else Double.NaN;
CamarillaR3.SetDefaultColor(Color.PLUM);
CamarillaS3.SetDefaultColor(Color.PLUM);
CamarillaR4.SetDefaultColor(Color.VIOLET);
CamarillaS4.SetDefaultColor(Color.VIOLET);
CamarillaR3.SetStyle(Curve.SHORT_DASH);
CamarillaS3.SetStyle(Curve.SHORT_DASH);
CamarillaR4.SetStyle(Curve.SHORT_DASH);
CamarillaS4.SetStyle(Curve.SHORT_DASH);

plot PriorDayClose = pdc;

# ========== V13.28: Saty-style ATR levels (ported from "ATR Levels [Saty x
# MMT]" Pine, by request). PDC +/- ratio x daily Wilder ATR(14): trigger at
# +-23.6%, golden gate at +-61.8%, targets at +-1 ATR, optional fib rungs.
# DISPLAY ONLY - these levels do NOT join the nearest-S/R stack, so signals,
# stops and targets are unchanged. Wiring them into the stack is a semantic
# change that goes through the Pine backtest first. Note: our priorATR is
# computed from RTH daily bars; Saty's Pine uses the extended session, so
# values can differ from his chart by a fraction of a point.
plot ATRUpperTrigger = if showATRLevels then pdc + atrTriggerPct * priorATR else Double.NaN;
plot ATRLowerTrigger = if showATRLevels then pdc - atrTriggerPct * priorATR else Double.NaN;
plot ATRUpperGate = if showATRLevels then pdc + 0.618 * priorATR else Double.NaN;
plot ATRLowerGate = if showATRLevels then pdc - 0.618 * priorATR else Double.NaN;
plot ATRUpperTarget = if showATRLevels then pdc + priorATR else Double.NaN;
plot ATRLowerTarget = if showATRLevels then pdc - priorATR else Double.NaN;
ATRUpperTrigger.SetDefaultColor(Color.CYAN);
ATRLowerTrigger.SetDefaultColor(Color.YELLOW);
ATRUpperTrigger.SetStyle(Curve.SHORT_DASH);
ATRLowerTrigger.SetStyle(Curve.SHORT_DASH);
ATRUpperGate.SetDefaultColor(Color.PLUM);
ATRLowerGate.SetDefaultColor(Color.PLUM);
ATRUpperGate.SetStyle(Curve.MEDIUM_DASH);
ATRLowerGate.SetStyle(Curve.MEDIUM_DASH);
ATRUpperGate.SetLineWeight(2);
ATRLowerGate.SetLineWeight(2);
ATRUpperTarget.SetDefaultColor(Color.WHITE);
ATRLowerTarget.SetDefaultColor(Color.WHITE);
ATRUpperTarget.SetStyle(Curve.LONG_DASH);
ATRLowerTarget.SetStyle(Curve.LONG_DASH);
plot ATRFibUp382 = if showATRLevels and showATRFibs then pdc + 0.382 * priorATR else Double.NaN;
plot ATRFibDn382 = if showATRLevels and showATRFibs then pdc - 0.382 * priorATR else Double.NaN;
plot ATRFibUp500 = if showATRLevels and showATRFibs then pdc + 0.5 * priorATR else Double.NaN;
plot ATRFibDn500 = if showATRLevels and showATRFibs then pdc - 0.5 * priorATR else Double.NaN;
plot ATRFibUp786 = if showATRLevels and showATRFibs then pdc + 0.786 * priorATR else Double.NaN;
plot ATRFibDn786 = if showATRLevels and showATRFibs then pdc - 0.786 * priorATR else Double.NaN;
ATRFibUp382.SetDefaultColor(Color.GRAY);
ATRFibDn382.SetDefaultColor(Color.GRAY);
ATRFibUp500.SetDefaultColor(Color.GRAY);
ATRFibDn500.SetDefaultColor(Color.GRAY);
ATRFibUp786.SetDefaultColor(Color.GRAY);
ATRFibDn786.SetDefaultColor(Color.GRAY);
ATRFibUp382.SetStyle(Curve.POINTS);
ATRFibDn382.SetStyle(Curve.POINTS);
ATRFibUp500.SetStyle(Curve.POINTS);
ATRFibDn500.SetStyle(Curve.POINTS);
ATRFibUp786.SetStyle(Curve.POINTS);
ATRFibDn786.SetStyle(Curve.POINTS);

# Name tags on the right edge so each V13 level is identifiable at a glance.
def lastBar = IsNaN(close[-1]);
AddChartBubble(lastBar and showATRLevels, pdc + atrTriggerPct * priorATR, "+T", Color.CYAN, yes);
AddChartBubble(lastBar and showATRLevels, pdc - atrTriggerPct * priorATR, "-T", Color.YELLOW, no);
AddChartBubble(lastBar and showATRLevels, pdc + 0.618 * priorATR, "GG+", Color.PLUM, yes);
AddChartBubble(lastBar and showATRLevels, pdc - 0.618 * priorATR, "GG-", Color.PLUM, no);
AddChartBubble(lastBar and showATRLevels, pdc + priorATR, "+1ATR", Color.WHITE, yes);
AddChartBubble(lastBar and showATRLevels, pdc - priorATR, "-1ATR", Color.WHITE, no);
AddChartBubble(lastBar and showOpeningRange and orComplete, orHigh, "ORH", Color.ORANGE, yes);
AddChartBubble(lastBar and showOpeningRange and orComplete, orLow, "ORL", Color.PINK, no);
AddChartBubble(lastBar, pdh, "PDH", Color.LIGHT_RED, yes);
AddChartBubble(lastBar, pdl, "PDL", Color.LIGHT_GREEN, no);
AddChartBubble(lastBar, pdc, "PDC", Color.YELLOW, yes);
PriorDayClose.SetDefaultColor(Color.YELLOW);
PriorDayClose.SetStyle(Curve.FIRM);
PriorDayClose.SetLineWeight(2);

# ================= Bubbles, labels, alerts =================
AddChartBubble(TradeCall, low,
    "V13 CALL " + callScore[1] +
    (if orbCallSetup[1] then " ORB" else if flagCallSetup[1] then " FLAG"
     else if reversalCall[1] then " LVL" else if gapFadeCall[1] then " GAPFADE"
     else if momoCall[1] and !trendCall[1] then " MOMO"
     else " TREND") + " " + Round(callRR[1], 1) + "R",
    Color.CYAN, no);
AddChartBubble(TradePut, high,
    "V13 PUT " + putScore[1] +
    (if orbPutSetup[1] then " ORB" else if flagPutSetup[1] then " FLAG"
     else if reversalPut[1] then " LVL" else if gapFadePut[1] then " GAPFADE"
     else " TREND") + " " + Round(putRR[1], 1) + "R",
    Color.MAGENTA, yes);

# Warnings only appear when something is actually wrong.
AddLabel(GetSymbol() != "SPX", "CHART IS " + GetSymbol() + " - GEX/level inputs are SPX-scale", Color.DARK_ORANGE);
# Extended-hours bars corrupt every session window, EMA and rolling range.
def ethBar = SecondsFromTime(0930) < 0 or SecondsFromTime(1615) >= 0;
def seenETH = CompoundValue(1, seenETH[1] or (ethBar and !IsNaN(close)), 0);
AddLabel(seenETH, "EXTENDED HOURS ON - disable ETH on this chart", Color.RED);
AddLabel(showDiagnosticMarkers,
    "DATA: SPX-TWAP mode (SPY removed - delayed feed)" +
    (if aboveVWAPProxy then " >VWAP" else " <VWAP") +
    " | VIX " + (if IsNaN(vixClose) then "N/A!" else "" + Round(vixClose, 2)),
    if IsNaN(vixClose) then Color.RED else Color.DARK_GRAY);

# V13.25 label slimming: the whole day context lives in ONE chip -
# regime / gap / EM used - colored by regime. Everything the chart already
# draws (OR, S/R, levels) no longer repeats as a label; OR/S/R numbers moved
# to diagnostics. The static GEX / SPXW reminders are retired (playbook).
AddLabel(showContextLabels,
    (if regime == 1 then "TREND UP"
     else if regime == 2 then "TREND DOWN"
     else if regime == 3 then "RANGE"
     else "UNDECIDED") +
    " · gap " + Round(gapPct, 2) + "%" +
    (if gapAndGoUp or gapAndGoDown then " go" else if gapFadeAlive then " fade"
     else if gapLarge then " go-dead" else "") +
    " · EM " + Round(100 * emUsed, 0) + "%",
    if regime == 1 then Color.GREEN
    else if regime == 2 then Color.RED
    else if regime == 3 then Color.ORANGE
    else Color.GRAY);
AddLabel(showDiagnosticMarkers and orComplete,
    "OR " + Round(orLow, 0) + "-" + Round(orHigh, 0) +
    (if brokeUpToday then " BROKE UP" else if brokeDownToday then " BROKE DN" else " INSIDE") +
    " | S " + Round(nearestSupport, 0) + " / R " + Round(nearestResistance, 0),
    Color.LIGHT_GRAY);
AddLabel(showContextLabels and exitWindow, "GAMMA HOUR", Color.RED);
AddLabel(showContextLabels and lunch, "LUNCH", Color.DARK_ORANGE);
AddLabel(showLabels,
    "V13.28 · " +
    (if lockoutCondition then "LOCKED OUT"
     else if TradeCall then "TRADE CALL · " + callScore[1]
     else if TradePut then "TRADE PUT · " + putScore[1]
     else "WAIT · C " + callScore + " / P " + putScore + " · need " + effMinScore),
    if lockoutCondition then Color.RED
    else if TradeCall then Color.CYAN
    else if TradePut then Color.MAGENTA
    else Color.GRAY);

AddChartBubble(showDiagnosticMarkers and IsNaN(close[-1]), close,
    "V13 | regime " + regime + " | C " + callScore + " P " + putScore +
    " | tU " + trendUpEvidence + " tD " + trendDnEvidence + " rg " + rangeEvidence,
    Color.YELLOW, yes);
# Score-bucket breakdown so a starving component is visible at a glance:
# setup / alignment / location / participation / room / vix.
AddLabel(showDiagnosticMarkers,
    "C: su " + callSetupScore + " al " + Round(callAlign * alignMult, 0) +
    " lo " + callLocation + " pa " + participationScore +
    " rm " + callRoomScore + " vx " + callVolScore,
    Color.CYAN);
AddLabel(showDiagnosticMarkers,
    "P: su " + putSetupScore + " al " + Round(putAlign * alignMult, 0) +
    " lo " + putLocation + " pa " + participationScore +
    " rm " + putRoomScore + " vx " + putVolScore,
    Color.MAGENTA);
AddLabel(showDiagnosticMarkers and !adrOK,
    "SHORT CHART: 14-day ADR unavailable - using 1-day fallback. Use 20d:3m.",
    Color.RED);
# Every candidate bar prints its score so missed entries explain themselves.
# thinkorswim renders only a limited number of bubbles per chart and drops
# everything after the cap, so restrict these to the most recent bars.
# ~2.3 sessions on a 3-min chart; close[-300] is NaN only within the last
# 300 bars of the chart (fixed index - thinkorswim needs a constant here).
def isRecentBar = IsNaN(close[-300]);
# Bubble shows every gate, not just the score, so a non-converting candidate
# explains itself: score/need, the printed R:R (x = fails the minRewardRisk
# gate), rG x = regime gate (incl. the 2-0 lean) blocks this side, and the
# reminder that the arrow still needs next-bar follow-through.
AddChartBubble(showDiagnosticMarkers and isRecentBar and callCandidate,
               low - phaseATR * .3,
               callScore + "/" + effMinScore + " · " + Round(callRR, 1) + "R" +
               (if !callRROK then "x" else "") + (if !callRegimeOK then " rGx" else ""),
               if callScore >= effMinScore and callRROK and callRegimeOK then Color.CYAN else Color.DARK_GRAY, no);
AddChartBubble(showDiagnosticMarkers and isRecentBar and putCandidate,
               high + phaseATR * .3,
               putScore + "/" + effMinScore + " · " + Round(putRR, 1) + "R" +
               (if !putRROK then "x" else "") + (if !putRegimeOK then " rGx" else ""),
               if putScore >= effMinScore and putRROK and putRegimeOK then Color.MAGENTA else Color.DARK_GRAY, yes);

plot RawCallCandidate = if showDiagnosticMarkers and callCandidate then low - phaseATR * .08 else Double.NaN;
plot RawPutCandidate = if showDiagnosticMarkers and putCandidate then high + phaseATR * .08 else Double.NaN;
RawCallCandidate.SetPaintingStrategy(PaintingStrategy.POINTS);
RawCallCandidate.SetDefaultColor(Color.CYAN);
RawCallCandidate.SetLineWeight(3);
RawPutCandidate.SetPaintingStrategy(PaintingStrategy.POINTS);
RawPutCandidate.SetDefaultColor(Color.MAGENTA);
RawPutCandidate.SetLineWeight(3);

# Pipeline test: if this one doesn't fire either, the problem is TOS alert
# settings or the chart not streaming, not the signal logic.
Alert(enableTestAlert, "V13 TEST ALERT - pipeline OK", Alert.BAR, Sound.Ding);

Alert(enableAlerts and TradeCall,
      "SPX PULSE V13 CALL - check regime label, SPXW liquidity, event risk",
      Alert.BAR, Sound.Chimes);
Alert(enableAlerts and TradePut,
      "SPX PULSE V13 PUT - check regime label, SPXW liquidity, event risk",
      Alert.BAR, Sound.Bell);
Alert(enableAlerts and timeStop,
      "SPX PULSE V13 TIME STOP - 60 min in trade, theta is winning",
      Alert.BAR, Sound.Ring);
# V13.25: 15:30 hard-exit alert removed at the user's direction. NOT backtest
# validated - the 2016-2026 runs only measured holds UP TO 15:30 (those were
# net positive); behavior from 15:30 to the close is untested. The context
# label below still marks the gamma hour for awareness.

# ================= Vomy watch (research overlay - NO alerts) =================
# Saty-derived Vomy/iVomy reversal markers per Vomy_SPEC.md, folded into V13
# so the one study carries them. RESEARCH ONLY: the Vomy is a FADE - the
# family V13's ten-year backtest removed - so these markers fire no Alert()
# and feed no score until the spec section-7 probe backtest passes. They are
# context: "the range-day engine would be looking here."
#
# Calibration (Dec 3 2026, 5 days of 3m data, sweep 0.3-0.5 ATR x 3-5 bars
# x 3-9 window): defaults 0.5/4/6 catch both Dec 2 reference trades (9:45
# iVomy, 10:12 Vomy) with 3 passing fires in 5 days; the fractal filter
# rejected 11/14 raw fires, all counter-trend. A gap-open reclaim (Dec 3) is
# NOT a 3m Vomy - it confirms as a 10m iVomy only after the gap fills, so
# the probe must also test an anticipatory level-reclaim entry.
# (V13.30: detection defs moved up beside the ribbon defs so scoring can
# use transition recency; this section keeps the plots and labels.)

plot VomyMark = if showVomyMarkers and vomySig then high + phaseATR * 0.15 else Double.NaN;
VomyMark.SetPaintingStrategy(PaintingStrategy.ARROW_DOWN);
VomyMark.SetDefaultColor(Color.MAGENTA);
VomyMark.SetLineWeight(3);
plot IVomyMark = if showVomyMarkers and ivomySig then low - phaseATR * 0.15 else Double.NaN;
IVomyMark.SetPaintingStrategy(PaintingStrategy.ARROW_UP);
IVomyMark.SetDefaultColor(Color.CYAN);
IVomyMark.SetLineWeight(3);
plot VomyRejMark = if showVomyMarkers and showVomyRejected and
    ((vomyRaw and vmyStack10Up) or (ivomyRaw and vmyStack10Dn))
    then if vomyRaw then high + phaseATR * 0.15 else low - phaseATR * 0.15 else Double.NaN;
VomyRejMark.SetPaintingStrategy(PaintingStrategy.POINTS);
VomyRejMark.SetDefaultColor(Color.DARK_GRAY);

AddLabel(showVomyMarkers and (vomySig or ivomySig),
    if vomySig then "VOMY (research - no trade)" else "iVOMY (research - no trade)",
    if vomySig then Color.MAGENTA else Color.CYAN);

# ---- mean-reversion markers (same research-only status as the Vomy) ----
# The verified Phase Oscillator (def phase above) re-crossing +/-100 is the
# "mean reversion begins" event on this timeframe: price was ~3 ATR from its
# 21 EMA and the rubber band just started to let go. On the 3m it often
# precedes or accompanies a Vomy/iVomy (spec section 2's end-of-trend
# exception). Yellow dots, no alerts, no score effect.

input showMeanReversionDots = yes;

plot MRUp = if showMeanReversionDots and phase crosses above -100
            then low - phaseATR * 0.25 else Double.NaN;
MRUp.SetPaintingStrategy(PaintingStrategy.POINTS);
MRUp.SetDefaultColor(Color.YELLOW);
MRUp.SetLineWeight(3);
plot MRDn = if showMeanReversionDots and phase crosses below 100
            then high + phaseATR * 0.25 else Double.NaN;
MRDn.SetPaintingStrategy(PaintingStrategy.POINTS);
MRDn.SetDefaultColor(Color.YELLOW);
MRDn.SetLineWeight(3);

AddLabel(showMeanReversionDots and (phase > 100 or phase < -100),
    "PO " + AsText(Round(phase, 0)) + " EXTREME - stretched " +
    (if phase > 100 then "up" else "down") + ", watch for MR re-cross",
    Color.YELLOW);

# ============ Phase ladder (Saty three-phase reversal - research) ============
# Dec 8 2026 stream + his annotated SPX chart. Wyckoff: big move ->
# equilibrium (accumulation/distribution) -> reversal in three enterable
# phases:
#   1 MEAN REVERSION  PO re-crosses +/-100 (yellow dots above); QUALIFIED
#     when the re-cross follows a price LL/HH while the PO holds a higher
#     low / lower high ("divergence and/or accumulation") - orange dot.
#     Entry (d) "next higher low": first swing low above the divergence
#     low (light-orange dot) - enterable before the ribbon cut.
#   2 TRANSITION      the Vomy/iVomy ribbon cut. His transition entry is the
#     FIRST pullback that holds the 3m 21 with the 8/13/21 freshly stacked
#     (ribbon "flipped green") - small cyan/magenta dot.
#   3 NEW TREND       full ribbon stacked incl. the 48. His "full first
#     trend entry" is V13's own FLAG setup; a flag inside ~60 bars of a
#     transition gets a TRANSITION FLAG square, because the regime gate
#     votes on morning stats and likely underscores it at turns
#     (BACKTEST_HANDOFF question 8).
# White dot: Vomy/iVomy VETOED by the 10m fractal filter while phase 1 is
# confirmed behind it. The filter is structurally late at turns - it would
# have rejected Saty's own Dec 8 reference iVomy - so the probe needs both
# populations. Labels and markers only: no Alert(), no score contribution.

input showPhaseLadder = yes;

# -- phase-1 divergence qualifier --
def plBelow = phase < -100;
def plAbove = phase > 100;
def plTroughPO = if plBelow and !plBelow[1] then phase
                 else if plBelow then Min(plTroughPO[1], phase) else plTroughPO[1];
def plTroughPx = if plBelow and !plBelow[1] then low
                 else if plBelow then Min(plTroughPx[1], low) else plTroughPx[1];
def plPeakPO = if plAbove and !plAbove[1] then phase
               else if plAbove then Max(plPeakPO[1], phase) else plPeakPO[1];
def plPeakPx = if plAbove and !plAbove[1] then high
               else if plAbove then Max(plPeakPx[1], high) else plPeakPx[1];
def plXUp = phase crosses above -100;
def plXDn = phase crosses below 100;
def plLastTroughPO = CompoundValue(1, if plXUp then plTroughPO else plLastTroughPO[1], 0);
def plLastTroughPx = CompoundValue(1, if plXUp then plTroughPx else plLastTroughPx[1], 0);
def plLastPeakPO = CompoundValue(1, if plXDn then plPeakPO else plLastPeakPO[1], 0);
def plLastPeakPx = CompoundValue(1, if plXDn then plPeakPx else plLastPeakPx[1], 0);
def plBarsXUp = if plXUp then 0 else plBarsXUp[1] + 1;
def plBarsXDn = if plXDn then 0 else plBarsXDn[1] + 1;
# divergence: this re-cross vs the previous one, within 60 bars (3 hours)
def plBullDiv = plXUp and plBarsXUp[1] <= 60 and plLastTroughPx[1] > 0 and
    plTroughPx < plLastTroughPx[1] and plTroughPO > plLastTroughPO[1];
def plBearDiv = plXDn and plBarsXDn[1] <= 60 and plLastPeakPx[1] > 0 and
    plPeakPx > plLastPeakPx[1] and plPeakPO < plLastPeakPO[1];

plot PLDivUp = if showPhaseLadder and plBullDiv then low - phaseATR * 0.4 else Double.NaN;
PLDivUp.SetPaintingStrategy(PaintingStrategy.POINTS);
PLDivUp.SetDefaultColor(Color.ORANGE);
PLDivUp.SetLineWeight(4);
plot PLDivDn = if showPhaseLadder and plBearDiv then high + phaseATR * 0.4 else Double.NaN;
PLDivDn.SetPaintingStrategy(PaintingStrategy.POINTS);
PLDivDn.SetDefaultColor(Color.ORANGE);
PLDivDn.SetLineWeight(4);

# -- recency counters --
def plBarsIV = if ivomySig then 0 else plBarsIV[1] + 1;
def plBarsV = if vomySig then 0 else plBarsV[1] + 1;
def plBarsDivUp = if plBullDiv then 0 else plBarsDivUp[1] + 1;
def plBarsDivDn = if plBearDiv then 0 else plBarsDivDn[1] + 1;

# -- ladder state label --
def plState = if bullRibbon then 3 else if bearRibbon then -3
    else if plBarsIV <= 25 then 2 else if plBarsV <= 25 then -2
    else if plBarsXUp <= 20 then 1 else if plBarsXDn <= 20 then -1 else 0;
AddLabel(showPhaseLadder and plState != 0,
    "PHASE: " +
    (if plState == 3 then "NEW TREND UP"
     else if plState == -3 then "NEW TREND DOWN"
     else if plState == 2 then "TRANSITION UP (iVomy)"
     else if plState == -2 then "TRANSITION DOWN (Vomy)"
     else if plState == 1 then "MEAN-REV UP"
     else "MEAN-REV DOWN"),
    if plState == 3 then Color.GREEN
    else if plState == -3 then Color.RED
    else if plState == 2 then Color.CYAN
    else if plState == -2 then Color.MAGENTA
    else Color.YELLOW);

# -- entry (d): "next higher low" (Dec 8 Discord) - after a qualified
#    phase-1 divergence, the first swing low holding ABOVE the divergence
#    low (lower high below the divergence high, for shorts) is enterable
#    BEFORE any ribbon cut; the Vomy is then confirmation. Invalidation =
#    the divergence extreme breaks. Light-orange dot, one per divergence. --
def plDivLo = CompoundValue(1, if plBullDiv then plTroughPx else plDivLo[1], 0);
def plDivHi = CompoundValue(1, if plBearDiv then plPeakPx else plDivHi[1], 999999);
def plSwingLo = low[1] < low[2] and low[1] < low and low[1] > plDivLo;
def plSwingHi = high[1] > high[2] and high[1] > high and high[1] < plDivHi;
def plHLRaw = plBarsDivUp >= 3 and plBarsDivUp <= 40 and plSwingLo;
def plLHRaw = plBarsDivDn >= 3 and plBarsDivDn <= 40 and plSwingHi;
def plHLDone = if plBullDiv then 0 else if plHLRaw then 1 else plHLDone[1];
def plLHDone = if plBearDiv then 0 else if plLHRaw then 1 else plLHDone[1];

plot PLHigherLow = if showPhaseLadder and plHLRaw and !plHLDone[1]
    then low - phaseATR * 0.3 else Double.NaN;
PLHigherLow.SetPaintingStrategy(PaintingStrategy.POINTS);
PLHigherLow.SetDefaultColor(Color.LIGHT_ORANGE);
PLHigherLow.SetLineWeight(3);
plot PLLowerHigh = if showPhaseLadder and plLHRaw and !plLHDone[1]
    then high + phaseATR * 0.3 else Double.NaN;
PLLowerHigh.SetPaintingStrategy(PaintingStrategy.POINTS);
PLLowerHigh.SetDefaultColor(Color.LIGHT_ORANGE);
PLLowerHigh.SetLineWeight(3);

# -- transition entry (c): first pullback holding the 3m 21, ribbon flipped --
def plStackUp = ema8 > ema13 and ema13 > ema21;
def plStackDn = ema8 < ema13 and ema13 < ema21;
def plPBUpRaw = plBarsIV > 0 and plBarsIV <= 25 and plStackUp and
    low <= ema21 + tolerance and close > ema21 and close > open;
def plPBDnRaw = plBarsV > 0 and plBarsV <= 25 and plStackDn and
    high >= ema21 - tolerance and close < ema21 and close < open;
def plPBUpDone = if ivomySig then 0 else if plPBUpRaw then 1 else plPBUpDone[1];
def plPBDnDone = if vomySig then 0 else if plPBDnRaw then 1 else plPBDnDone[1];

plot PLPullbackUp = if showPhaseLadder and plPBUpRaw and !plPBUpDone[1]
    then low - phaseATR * 0.25 else Double.NaN;
PLPullbackUp.SetPaintingStrategy(PaintingStrategy.POINTS);
PLPullbackUp.SetDefaultColor(Color.CYAN);
PLPullbackUp.SetLineWeight(3);
plot PLPullbackDn = if showPhaseLadder and plPBDnRaw and !plPBDnDone[1]
    then high + phaseATR * 0.25 else Double.NaN;
PLPullbackDn.SetPaintingStrategy(PaintingStrategy.POINTS);
PLPullbackDn.SetDefaultColor(Color.MAGENTA);
PLPullbackDn.SetLineWeight(3);

# -- phase-3 entry: flag soon after a transition --
def plTFlagUp = flagCallSetup and plBarsIV <= 60;
def plTFlagDn = flagPutSetup and plBarsV <= 60;
plot PLTransFlagUp = if showPhaseLadder and plTFlagUp
    then low - phaseATR * 0.35 else Double.NaN;
PLTransFlagUp.SetPaintingStrategy(PaintingStrategy.SQUARES);
PLTransFlagUp.SetDefaultColor(Color.GREEN);
PLTransFlagUp.SetLineWeight(3);
plot PLTransFlagDn = if showPhaseLadder and plTFlagDn
    then high + phaseATR * 0.35 else Double.NaN;
PLTransFlagDn.SetPaintingStrategy(PaintingStrategy.SQUARES);
PLTransFlagDn.SetDefaultColor(Color.RED);
PLTransFlagDn.SetLineWeight(3);
AddLabel(showPhaseLadder and (plTFlagUp or plTFlagDn),
    "TRANSITION FLAG - regime gate may underscore (handoff Q8)", Color.WHITE);

# -- fractal-vetoed Vomy with confirmed phase 1 behind it --
plot PLOverrideUp = if showPhaseLadder and ivomyRaw and vmyStack10Dn and
    plBarsDivUp <= 40 then low - phaseATR * 0.15 else Double.NaN;
PLOverrideUp.SetPaintingStrategy(PaintingStrategy.POINTS);
PLOverrideUp.SetDefaultColor(Color.WHITE);
PLOverrideUp.SetLineWeight(4);
plot PLOverrideDn = if showPhaseLadder and vomyRaw and vmyStack10Up and
    plBarsDivDn <= 40 then high + phaseATR * 0.15 else Double.NaN;
PLOverrideDn.SetPaintingStrategy(PaintingStrategy.POINTS);
PLOverrideDn.SetDefaultColor(Color.WHITE);
PLOverrideDn.SetLineWeight(4);
