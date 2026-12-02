# SPX Swing Map - long-term ATR terrain for mean-reversion context (thinkorswim)
# RUN ON: SPX DAILY chart (1D, 1+ year shown). Companion to SPX_DayMap (3-min).
#
# Self-contained swing-timeframe layer:
#   - Yearly (or quarterly) pivot = prior period's CLOSE, with the same fib
#     ATR ladder as the Day Map but in Wilder ATR(14) of YEARLY bars:
#     +/-23.6% trigger, 38.2% gate, 50%, 61.8% mid, 78.6%, 100%, 161.8%.
#   - Period range used as % of that ATR ("Yearly Range 206% ATR" style).
#   - Daily 21 EMA and 200 EMA (the swing gatekeepers).
#   - Phase Oscillator value as a label. Formula verified against posted
#     readings 2026-11-12/-20/-30 (-10.72/-104.98/-21.57; reproduced to
#     ~0.1): PO = EMA3( 100 * (close - EMA21) / (3 * WilderATR14) ).
#     Full plot with zones lives in SPX_PhaseOscillator.ts (lower study).
#   - Put/Call 3-EMA from thinkorswim's $PCALL symbol; near/above 1.0 is
#     the fear extreme cited in mean-reversion calls.
#   - VIX regime label. The "VIX>30 => avg +2.6% a month later, 90% of the
#     time" claim is quoted commentary, NOT verified here.
#
# NOTE: yearly ATR(14) needs 15+ YEARS of data to converge - use a "max"
# daily chart. On short history the ladder will read too wide.

input aggPeriod = AggregationPeriod.YEAR;  # switch to QUARTER for Position Mode
input atrLength = 14;
input showLadder = yes;
input showEMAs = yes;
input showLabels = yes;

# ---- prior completed period pivot + ATR ----
def pc  = close(period = aggPeriod);
def ph  = high(period = aggPeriod);
def pl  = low(period = aggPeriod);
def trP = TrueRange(ph, pc, pl);
def atrP = WildersAverage(trP, atrLength)[1];
def piv  = pc[1];
def rangeUsed = Round((ph - pl) / atrP * 100, 0);

plot Pivot = if showLadder then piv else Double.NaN;
Pivot.SetDefaultColor(Color.CYAN);
Pivot.SetStyle(Curve.FIRM);
plot TrigUp = if showLadder then piv + 0.236 * atrP else Double.NaN;
plot TrigDn = if showLadder then piv - 0.236 * atrP else Double.NaN;
plot GateUp = if showLadder then piv + 0.382 * atrP else Double.NaN;
plot GateDn = if showLadder then piv - 0.382 * atrP else Double.NaN;
plot HalfUp = if showLadder then piv + 0.5 * atrP else Double.NaN;
plot HalfDn = if showLadder then piv - 0.5 * atrP else Double.NaN;
plot MidUp  = if showLadder then piv + 0.618 * atrP else Double.NaN;
plot MidDn  = if showLadder then piv - 0.618 * atrP else Double.NaN;
plot SevenUp = if showLadder then piv + 0.786 * atrP else Double.NaN;
plot SevenDn = if showLadder then piv - 0.786 * atrP else Double.NaN;
plot FullUp = if showLadder then piv + atrP else Double.NaN;
plot FullDn = if showLadder then piv - atrP else Double.NaN;
plot ExtUp  = if showLadder then piv + 1.618 * atrP else Double.NaN;
plot ExtDn  = if showLadder then piv - 1.618 * atrP else Double.NaN;
TrigUp.SetDefaultColor(Color.DARK_GREEN);  TrigDn.SetDefaultColor(Color.DARK_RED);
GateUp.SetDefaultColor(Color.DARK_GRAY);   GateDn.SetDefaultColor(Color.DARK_GRAY);
HalfUp.SetDefaultColor(Color.GRAY);        HalfDn.SetDefaultColor(Color.GRAY);
MidUp.SetDefaultColor(Color.GREEN);        MidDn.SetDefaultColor(Color.RED);
SevenUp.SetDefaultColor(Color.DARK_GRAY);  SevenDn.SetDefaultColor(Color.DARK_GRAY);
FullUp.SetDefaultColor(Color.GREEN);       FullDn.SetDefaultColor(Color.RED);
ExtUp.SetDefaultColor(Color.DARK_GREEN);   ExtDn.SetDefaultColor(Color.DARK_RED);
TrigUp.SetStyle(Curve.SHORT_DASH);  TrigDn.SetStyle(Curve.SHORT_DASH);
GateUp.SetStyle(Curve.POINTS);      GateDn.SetStyle(Curve.POINTS);
HalfUp.SetStyle(Curve.POINTS);      HalfDn.SetStyle(Curve.POINTS);
MidUp.SetStyle(Curve.MEDIUM_DASH);  MidDn.SetStyle(Curve.MEDIUM_DASH);
SevenUp.SetStyle(Curve.POINTS);     SevenDn.SetStyle(Curve.POINTS);
FullUp.SetStyle(Curve.FIRM);        FullDn.SetStyle(Curve.FIRM);
ExtUp.SetStyle(Curve.LONG_DASH);    ExtDn.SetStyle(Curve.LONG_DASH);

# ---- daily EMAs ----
plot D21  = if showEMAs then ExpAverage(close, 21) else Double.NaN;
plot D200 = if showEMAs then ExpAverage(close, 200) else Double.NaN;
D21.SetDefaultColor(Color.YELLOW);
D200.SetDefaultColor(Color.BLUE);
D200.SetLineWeight(2);

# ---- Phase Oscillator (verified formula) ----
def poPivot = ExpAverage(close, 21);
def poATR   = WildersAverage(TrueRange(high, close, low), 14);
def poRaw   = 100 * (close - poPivot) / (3 * poATR);
def po      = ExpAverage(poRaw, 3);

# ---- Put/Call 3-EMA ----
def pcall  = close(symbol = "$PCALL");
def pcall3 = ExpAverage(pcall, 3);

# ---- VIX ----
def vix = close(symbol = "VIX");

# ---- labels ----
AddLabel(showLabels, "SWING MAP  " +
    (if aggPeriod == AggregationPeriod.YEAR then "Yearly" else "Quarterly") +
    " ATR " + AsText(Round(atrP, 0)) +
    "  |  Range used " + AsText(rangeUsed) + "%",
    if rangeUsed >= 150 then Color.ORANGE else Color.WHITE);

AddLabel(showLabels, "Pivot " + AsText(Round(piv, 0))
    + "  mid " + AsText(Round(piv + 0.618 * atrP, 0)) + "/" + AsText(Round(piv - 0.618 * atrP, 0))
    + "  1ATR " + AsText(Round(piv + atrP, 0)) + "/" + AsText(Round(piv - atrP, 0)),
    if close > piv then Color.GREEN else Color.RED);

AddLabel(showLabels, "PO " + AsText(Round(po, 1)) +
    (if po < -100 then "  EXTREME DOWN - mean-reversion zone"
     else if po > 100 then "  EXTREME UP - mean-reversion zone"
     else if po crosses above -100 then "  recrossing -100 (bullish MR)"
     else ""),
    if po < -100 or po > 100 then Color.YELLOW
    else if po > 0 then Color.GREEN else Color.RED);

AddLabel(showLabels and !IsNaN(pcall3), "P/C 3-EMA " + AsText(Round(pcall3, 2)) +
    (if pcall3 >= 0.95 then "  (fear extreme)" else ""),
    if pcall3 >= 0.95 then Color.YELLOW else Color.GRAY);

AddLabel(showLabels, "VIX " + AsText(Round(vix, 1)) +
    (if vix > 30 then "  >30 regime (hist. mean-reversion claim - unverified)" else ""),
    if vix > 30 then Color.ORANGE else Color.GRAY);
