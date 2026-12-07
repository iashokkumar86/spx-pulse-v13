# EOD "tax list" column for the SPXW 0DTE watchlist (thinkorswim custom quote)
#
# WHERE IT RUNS: not on a chart. Watchlist gear icon -> Customize ->
# scroll to "Custom..." -> pick a free Custom slot -> thinkScript Editor ->
# paste this -> set the column's AGGREGATION TO 5 MIN -> rename it "EOD".
# Add it to the watchlist that holds today's 0DTE SPXW contracts, next to
# the built-in Volume column (sort by Volume = the leaderboard order).
#
# WHAT IT SHOWS, per contract row: percent of Last above that contract's own
# day VWAP (Saty's "Avg"). Background color is the board read:
#   RED    = volume >= 100k AND Last well above Avg  -> real premium, the
#            tax list; these are the contracts that need to be shaken.
#   ORANGE = winning vs Avg but volume under 100k    -> watch, not a driver.
#   GRAY   = Last at/below Avg                       -> dead, already burned.
#
# Board populated = any red rows among the volume leaders. No red rows =
# plan the plain pin, not the kill. (Kill-the-Leaderboard guide, step 1.)

def avgPrice = reference VWAP."VWAP";          # the contract's own day VWAP
def dayVol   = volume(period = AggregationPeriod.DAY);

def winning = close > avgPrice * 1.10;         # "well above Avg": +10%+
def hot     = dayVol >= 100000;

plot PctAboveAvg = Round(100 * (close / avgPrice - 1), 0);

AssignBackgroundColor(
    if hot and winning then Color.RED
    else if winning then Color.DARK_ORANGE
    else Color.DARK_GRAY);
