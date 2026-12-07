# SPX EOD Shake - price-only "Kill the Leaderboard" probe (thinkorswim)
# RUN ON: the same SPX 3-min RTH chart as SPX_Pulse_V13 (add as a second study).
# Research stage: NO alerts, NO manual inputs. See EOD_Shake_SPEC.md.
#
# Proxy logic (all computed from the chart):
#   1. Burn zone: 15:00-15:30 mean close snapped to the 5-pt strike grid =
#      the pin-node candidate. Valid only if that half hour is compressed
#      (range <= maxBurnRangeATR x daily ATR) on a non-trend day
#      (day range <= maxDayRangeATR x ATR, node within 1 ATR of PDC).
#   2. Shake: 15:30-15:54 stretch of minStretch..maxStretch points away
#      from the node (the fakeout leg).
#   3. Fade signal: first close back through the midpoint of the stretch.
#      Target = the node. Hard exit 15:58. One signal per day.
#   4. Self-scoring: every loaded day tallies signal fired / node touched
#      again before the close, shown in the EOD STATS label.
#
# Human rules the study cannot enforce: profits only, size for zero, limits
# in, targets set in advance, ATM/ITM only. The arrows are research marks,
# not entries.

declare upper;
declare once_per_bar;

input minStretch = 5.0;          # pts from node before a shake is armed
input maxStretch = 15.0;         # beyond this = runaway move, stand down
input maxBurnRangeATR = 0.08;    # 15:00-15:30 range cap, as fraction of ATR
input maxDayRangeATR = 1.10;     # day range cap at/after 15:30, x ATR
input showLines = yes;
input showLabels = yes;
input showSkipReason = no;       # label naming why today is ineligible

# ---- prior completed day's ATR and close (non-repainting intraday) ----
def dayAgg = AggregationPeriod.DAY;
def trDay  = TrueRange(high(period = dayAgg), close(period = dayAgg), low(period = dayAgg));
def atrD   = WildersAverage(trDay, 14)[1];
def pdc    = close(period = dayAgg)[1];
def dayHi  = high(period = dayAgg);
def dayLo  = low(period = dayAgg);

# ---- session windows ----
def newDay      = GetDay() != GetDay()[1];
def inBurn      = SecondsFromTime(1500) >= 0 and SecondsTillTime(1530) > 0;
def afterBurn   = SecondsFromTime(1530) >= 0;
def inShake     = SecondsFromTime(1530) >= 0 and SecondsTillTime(1554) > 0;
def beforeClose = SecondsTillTime(1600) > 0;

# ---- burn zone accumulation (15:00-15:30) ----
def burnSum = CompoundValue(1, if newDay then 0
    else if inBurn then burnSum[1] + close else burnSum[1], 0);
def burnCnt = CompoundValue(1, if newDay then 0
    else if inBurn then burnCnt[1] + 1 else burnCnt[1], 0);
def burnHi = CompoundValue(1, if newDay then 0
    else if inBurn then Max(burnHi[1], high) else burnHi[1], 0);
def burnLo = CompoundValue(1, if newDay then 999999
    else if inBurn then Min(burnLo[1], low) else burnLo[1], 999999);

def node = if afterBurn and burnCnt > 0
    then Round(burnSum / burnCnt / 5, 0) * 5 else Double.NaN;

# ---- eligibility at 15:30 ----
def burnRange  = burnHi - burnLo;
def compressed = burnRange > 0 and burnRange <= maxBurnRangeATR * atrD;
def calmDay    = (dayHi - dayLo) <= maxDayRangeATR * atrD;
def nodeNear   = !IsNaN(node) and AbsValue(node - pdc) <= 1.0 * atrD;
def eligible   = afterBurn and compressed and calmDay and nodeNear;

# ---- shake tracking (15:30-15:54) ----
def extUp = CompoundValue(1, if newDay then 0
    else if inShake and eligible then Max(extUp[1], high - node) else extUp[1], 0);
def extDn = CompoundValue(1, if newDay then 0
    else if inShake and eligible then Max(extDn[1], node - low) else extDn[1], 0);

def shakeUpArmed = extUp >= minStretch and extUp <= maxStretch;  # shoved above -> fade short
def shakeDnArmed = extDn >= minStretch and extDn <= maxStretch;  # shoved below -> fade long

# ---- fade trigger: first close back through the stretch midpoint ----
def longCand = inShake and eligible and shakeDnArmed
    and close > node - extDn / 2 and close < node + 1
    and close[1] <= node - extDn[1] / 2;
def shortCand = inShake and eligible and shakeUpArmed
    and close < node + extUp / 2 and close > node - 1
    and close[1] >= node + extUp[1] / 2;
def fired = CompoundValue(1, if newDay then 0
    else if longCand or shortCand then 1 else fired[1], 0);
# first trigger of the day only
def fadeLongTrig = longCand and fired and !fired[1];
def fadeShortTrig = shortCand and !longCand and fired and !fired[1];

def entryDir = CompoundValue(1, if newDay then 0
    else if fadeLongTrig then 1 else if fadeShortTrig then -1 else entryDir[1], 0);

# ---- outcome: did price touch the node again before the close? ----
def hitNode = CompoundValue(1, if newDay then 0
    else if fired and entryDir == 1  and high >= node then 1
    else if fired and entryDir == -1 and low  <= node then 1
    else hitNode[1], 0);

# ---- cross-day tally (counted when the next day opens) ----
def sigTotal = CompoundValue(1, if newDay and fired[1]   then sigTotal[1] + 1 else sigTotal[1], 0);
def winTotal = CompoundValue(1, if newDay and hitNode[1] then winTotal[1] + 1 else winTotal[1], 0);

# ---- plots ----
plot NodeLine = if showLines and eligible and beforeClose then node else Double.NaN;
NodeLine.SetDefaultColor(Color.CYAN);
NodeLine.SetPaintingStrategy(PaintingStrategy.DASHES);

plot ShakeLow = if showLines and eligible and beforeClose and extDn > 0
    then node - extDn else Double.NaN;
ShakeLow.SetDefaultColor(Color.DARK_GRAY);
plot ShakeHigh = if showLines and eligible and beforeClose and extUp > 0
    then node + extUp else Double.NaN;
ShakeHigh.SetDefaultColor(Color.DARK_GRAY);

plot FadeLong = fadeLongTrig;
FadeLong.SetPaintingStrategy(PaintingStrategy.BOOLEAN_ARROW_UP);
FadeLong.SetDefaultColor(Color.GREEN);
FadeLong.SetLineWeight(3);
plot FadeShort = fadeShortTrig;
FadeShort.SetPaintingStrategy(PaintingStrategy.BOOLEAN_ARROW_DOWN);
FadeShort.SetDefaultColor(Color.RED);
FadeShort.SetLineWeight(3);

# ---- labels ----
AddLabel(showLabels and sigTotal > 0,
    "EOD SHAKE " + sigTotal + " sig / " + winTotal + " hit node ("
    + Round(winTotal * 100.0 / sigTotal, 0) + "%)",
    if winTotal * 2 >= sigTotal then Color.DARK_GREEN else Color.DARK_RED);

AddLabel(showLabels and inBurn,
    "EOD burn forming: range " + Round(burnRange, 1)
    + " (cap " + Round(maxBurnRangeATR * atrD, 1) + ")", Color.GRAY);

AddLabel(showLabels and eligible and inShake and !fired,
    "EOD node " + Round(node, 0)
    + (if shakeDnArmed then " | shake DN " + Round(extDn, 1) + " - fade long on reclaim"
       else if shakeUpArmed then " | shake UP " + Round(extUp, 1) + " - fade short on reclaim"
       else " | waiting for 5-15 pt shake"), Color.CYAN);

AddLabel(showLabels and fired and beforeClose,
    "EOD FADE " + (if entryDir == 1 then "LONG" else "SHORT")
    + " -> node " + Round(node, 0)
    + (if hitNode then " | NODE HIT" else " | working, exit 15:58"),
    if hitNode then Color.GREEN else Color.ORANGE);

AddLabel(showSkipReason and afterBurn and beforeClose and !eligible,
    "EOD SKIP: " +
    (if !compressed then "burn zone not compressed"
     else if !calmDay then "trend day (range > " + maxDayRangeATR + "x ATR)"
     else if !nodeNear then "node > 1 ATR from PDC"
     else "no burn data"), Color.DARK_GRAY);
