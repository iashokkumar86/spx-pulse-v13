# SPX Day Map - ATR-based daily terrain for the V13 routine (thinkorswim)
# RUN ON: the same SPX 3-min RTH chart as SPX_Pulse_V13 (add as a second study).
#
# Self-contained: computes everything from daily OHLC + VIX. No external
# indicators, no alerts. The whole "day trade idea" lives in chart labels that
# stay on screen all session and update live:
#
#   DAY MAP | ATR 110 | Range used 43% | Up: trigger 7546 -> 7570c | Down:
#   trigger 7494 -> 7470p | GG: none | VIX 20.4 vs 20.5
#
# The map answers "where is there room today?", not "enter now" - V13 keeps
# the entry decision. Levels are fractions of the prior COMPLETED day's
# 14-day Wilder ATR around the prior close (PDC), so nothing repaints
# intraday:
#   +/- 23.6%  trigger   - day has picked a direction once this breaks
#   +/- 38.2%  gate      - crossing it historically continues to 61.8%
#                          ("golden gate open")
#   +/- 61.8%  midrange  - the magnet; suggested strike sits near here
#   +/- 100%   full ATR  - normal day's travel ends around here
#   +/- 161.8% extension - only trend days reach this
#
# Suggested strikes: PDC +/- strikeATR (default 0.5 ATR), rounded to the
# 5-wide SPX strike grid. A V13 signal whose target sits just PAST a level
# has room; one fired beyond +/-1 ATR is chasing a finished move.

input atrLength = 14;
input strikeATR = 0.5;      # strike distance from PDC, in ATR fractions
input showLevelLines = yes; # plot the level ladder on the chart
input showLabels = yes;     # the always-on day-map message

# ---- prior completed day's ATR and close (non-repainting intraday) ----
def dayAgg = AggregationPeriod.DAY;
def trDay  = TrueRange(high(period = dayAgg), close(period = dayAgg), low(period = dayAgg));
def atrD   = WildersAverage(trDay, atrLength)[1];
def pdc    = close(period = dayAgg)[1];

# ---- today's running range vs ATR ----
def dayHi     = high(period = dayAgg);
def dayLo     = low(period = dayAgg);
def rangeUsed = Round((dayHi - dayLo) / atrD * 100, 0);

# ---- the level ladder ----
def trigUp  = pdc + 0.236 * atrD;
def trigDn  = pdc - 0.236 * atrD;
def gateUp  = pdc + 0.382 * atrD;
def gateDn  = pdc - 0.382 * atrD;
def midUp   = pdc + 0.618 * atrD;
def midDn   = pdc - 0.618 * atrD;
def fullUp  = pdc + 1.000 * atrD;
def fullDn  = pdc - 1.000 * atrD;
def extUp   = pdc + 1.618 * atrD;
def extDn   = pdc - 1.618 * atrD;

plot PDCLine = if showLevelLines then pdc else Double.NaN;
PDCLine.SetDefaultColor(Color.GRAY);
PDCLine.SetStyle(Curve.FIRM);
plot TriggerUp = if showLevelLines then trigUp else Double.NaN;
plot TriggerDn = if showLevelLines then trigDn else Double.NaN;
TriggerUp.SetDefaultColor(Color.DARK_GREEN);
TriggerDn.SetDefaultColor(Color.DARK_RED);
TriggerUp.SetStyle(Curve.SHORT_DASH);
TriggerDn.SetStyle(Curve.SHORT_DASH);
plot GateUp = if showLevelLines then gateUp else Double.NaN;
plot GateDn = if showLevelLines then gateDn else Double.NaN;
GateUp.SetDefaultColor(Color.DARK_GRAY);
GateDn.SetDefaultColor(Color.DARK_GRAY);
GateUp.SetStyle(Curve.POINTS);
GateDn.SetStyle(Curve.POINTS);
plot MidUp = if showLevelLines then midUp else Double.NaN;
plot MidDn = if showLevelLines then midDn else Double.NaN;
MidUp.SetDefaultColor(Color.GREEN);
MidDn.SetDefaultColor(Color.RED);
MidUp.SetStyle(Curve.MEDIUM_DASH);
MidDn.SetStyle(Curve.MEDIUM_DASH);
plot FullUp = if showLevelLines then fullUp else Double.NaN;
plot FullDn = if showLevelLines then fullDn else Double.NaN;
FullUp.SetDefaultColor(Color.GREEN);
FullDn.SetDefaultColor(Color.RED);
FullUp.SetStyle(Curve.FIRM);
FullDn.SetStyle(Curve.FIRM);
plot ExtUp = if showLevelLines then extUp else Double.NaN;
plot ExtDn = if showLevelLines then extDn else Double.NaN;
ExtUp.SetDefaultColor(Color.DARK_GREEN);
ExtDn.SetDefaultColor(Color.DARK_RED);
ExtUp.SetStyle(Curve.LONG_DASH);
ExtDn.SetStyle(Curve.LONG_DASH);

# ---- suggested strikes on the 5-wide SPX grid ----
def callStrike = Round((pdc + strikeATR * atrD) / 5, 0) * 5;
def putStrike  = Round((pdc - strikeATR * atrD) / 5, 0) * 5;

# ---- golden-gate state from the last trade price ----
def px     = close;
def ggUp   = px >= gateUp;
def ggDn   = px <= gateDn;
def ggUpDone = px >= midUp;  # gate already paid - 61.8% reached
def ggDnDone = px <= midDn;

# ---- VIX vs its nearest half-point pivot ----
def vix    = close(symbol = "VIX", period = dayAgg);
def vixKey = Round(vix * 2, 0) / 2;

# ---- the always-on message ----
AddLabel(showLabels, "DAY MAP  ATR " + AsText(Round(atrD, 1))
    + "  |  Range used " + AsText(rangeUsed) + "%",
    if rangeUsed >= 85 then Color.ORANGE else Color.WHITE);

AddLabel(showLabels, "UP: trigger " + AsText(Round(trigUp, 0))
    + "  gate " + AsText(Round(gateUp, 0))
    + "  mid " + AsText(Round(midUp, 0))
    + "  +1ATR " + AsText(Round(fullUp, 0))
    + "  ->  " + AsText(callStrike) + "c",
    if px > trigUp then Color.GREEN else Color.DARK_GREEN);

AddLabel(showLabels, "DOWN: trigger " + AsText(Round(trigDn, 0))
    + "  gate " + AsText(Round(gateDn, 0))
    + "  mid " + AsText(Round(midDn, 0))
    + "  -1ATR " + AsText(Round(fullDn, 0))
    + "  ->  " + AsText(putStrike) + "p",
    if px < trigDn then Color.RED else Color.DARK_RED);

AddLabel(showLabels,
    if ggUpDone then "GG UP PAID (61.8% hit) - room thin above"
    else if ggUp then "GOLDEN GATE OPEN UP -> " + AsText(Round(midUp, 0))
    else if ggDnDone then "GG DOWN PAID (61.8% hit) - room thin below"
    else if ggDn then "GOLDEN GATE OPEN DOWN -> " + AsText(Round(midDn, 0))
    else "GG: closed - inside +/-38.2%",
    if ggUp or ggUpDone then Color.GREEN
    else if ggDn or ggDnDone then Color.RED
    else Color.GRAY);

AddLabel(showLabels, "VIX " + AsText(Round(vix, 1)) + " vs " + AsText(vixKey)
    + (if vix > vixKey then "  (above - respect downside)"
       else "  (below - calls can work)"),
    if vix > vixKey then Color.ORANGE else Color.LIGHT_GREEN);
