# SPX Phase Oscillator - lower study companion to SPX_SwingMap (thinkorswim)
# RUN ON: the same SPX DAILY chart (works on any timeframe; daily is the one
# used for swing mean-reversion reads).
#
# Formula reverse-engineered and verified against three posted daily
# readings (2026-11-12: -10.72, 2026-11-20: -104.98, 2026-11-30: -21.57;
# reproduced within ~0.1):
#
#     raw = 100 * (close - EMA21) / (3 * WilderATR14)
#     PO  = EMA(raw, 3)
#
# Read: +/-100 means price is ~3 ATRs from its 21 EMA - the statistical
# rubber band is stretched. Dots mark the re-cross back inside +/-100,
# which is the "mean reversion begins" event (the circled spots on the
# posted charts). Zones at +/-61.8 and +/-23.6 grade the trend in between.

declare lower;

input pivotLength = 21;
input atrLength = 14;
input smoothing = 3;

def piv = ExpAverage(close, pivotLength);
def atr = WildersAverage(TrueRange(high, close, low), atrLength);
def raw = 100 * (close - piv) / (3 * atr);

plot PO = ExpAverage(raw, smoothing);
PO.SetLineWeight(2);
PO.AssignValueColor(
    if PO > 23.6 then Color.GREEN
    else if PO < -23.6 then Color.RED
    else Color.GRAY);

plot ExtremeUp = 100;
plot MidUp = 61.8;
plot Zero = 0;
plot MidDn = -61.8;
plot ExtremeDn = -100;
ExtremeUp.SetDefaultColor(Color.DARK_GRAY);
MidUp.SetDefaultColor(Color.DARK_GRAY);
Zero.SetDefaultColor(Color.GRAY);
MidDn.SetDefaultColor(Color.DARK_GRAY);
ExtremeDn.SetDefaultColor(Color.DARK_GRAY);
ExtremeUp.SetStyle(Curve.SHORT_DASH);
MidUp.SetStyle(Curve.POINTS);
MidDn.SetStyle(Curve.POINTS);
ExtremeDn.SetStyle(Curve.SHORT_DASH);

# mean-reversion markers: re-entering the +/-100 band from outside
plot MRUp = if PO crosses above -100 then -100 else Double.NaN;
plot MRDn = if PO crosses below 100 then 100 else Double.NaN;
MRUp.SetPaintingStrategy(PaintingStrategy.POINTS);
MRDn.SetPaintingStrategy(PaintingStrategy.POINTS);
MRUp.SetDefaultColor(Color.YELLOW);
MRDn.SetDefaultColor(Color.YELLOW);
MRUp.SetLineWeight(3);
MRDn.SetLineWeight(3);

AddLabel(yes, "PO " + AsText(Round(PO, 1)),
    if PO < -100 or PO > 100 then Color.YELLOW
    else if PO > 0 then Color.GREEN else Color.RED);
