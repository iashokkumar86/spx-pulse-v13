#!/usr/bin/env python3
"""lt-check: classify a symbol per the Saty-derived long-term accumulation ladder.

Usage: python3 ltcheck.py SYMBOL [SYMBOL2 ...]
Fetches Yahoo Finance chart data. Output is a mechanical rule readout,
not financial advice.
"""
import json
import sys
import urllib.request

UA = {"User-Agent": "Mozilla/5.0"}


def fetch(symbol, rng, interval):
    url = (f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}"
           f"?range={rng}&interval={interval}")
    req = urllib.request.Request(url, headers=UA)
    with urllib.request.urlopen(req, timeout=30) as r:
        data = json.load(r)
    res = data["chart"]["result"][0]
    q = res["indicators"]["quote"][0]
    bars = [(h, l, c) for h, l, c in zip(q["high"], q["low"], q["close"])
            if c is not None]
    return bars


def ema(vals, n):
    k = 2 / (n + 1)
    e = vals[0]
    out = [e]
    for v in vals[1:]:
        e = v * k + e * (1 - k)
        out.append(e)
    return out


def wilder_atr(bars, n=14):
    trs = []
    for i in range(1, len(bars)):
        h, l, _ = bars[i]
        pc = bars[i - 1][2]
        trs.append(max(h - l, abs(h - pc), abs(l - pc)))
    a = sum(trs[:n]) / n
    for tr in trs[n:]:
        a = (a * (n - 1) + tr) / n
    return a


def analyze(symbol):
    wk = fetch(symbol, "15y", "1wk")
    dy = fetch(symbol, "2y", "1d")
    qt = fetch(symbol, "max", "3mo")

    wc = [b[2] for b in wk]
    e13, e48 = ema(wc, 13), ema(wc, 48)
    e21w = ema(wc, 21)
    bull = e13[-1] > e48[-1]
    weeks_since = 0
    for i in range(len(wc) - 1, 0, -1):
        if (e13[i] > e48[i]) != bull:
            break
        weeks_since += 1

    dc = [b[2] for b in dy]
    px = dc[-1]
    d21, d200 = ema(dc, 21)[-1], ema(dc, 200)[-1]
    hi52 = max(b[0] for b in dy[-252:])
    off_hi = (px / hi52 - 1) * 100

    # daily Phase Oscillator (verified formula)
    atr_d = wilder_atr(dy)
    e21_series = ema(dc, 21)
    raw = [100 * (c - p) / (3 * atr_d) for c, p in zip(dc[-10:], e21_series[-10:])]
    po = ema(raw, 3)[-1]

    # quarterly extension: pivot = last COMPLETED quarter close
    qdone = qt[:-1]
    atr_q = wilder_atr(qdone) if len(qdone) > 15 else None
    qext = (px - qdone[-1][2]) / atr_q if atr_q else None

    hold_ribbon = px >= e21w[-1]
    print(f"\n=== {symbol}  last {px:.2f} ===")
    print(f"W13/48      : {'BULLISH' if bull else 'BEARISH'} "
          f"({weeks_since} wks since cross)  W13 {e13[-1]:.2f} / W48 {e48[-1]:.2f}")
    print(f"Weekly ribbon: close {'>=':<2} W21 {e21w[-1]:.2f}" if hold_ribbon
          else f"Weekly ribbon: close <  W21 {e21w[-1]:.2f}  (ribbon lost)")
    print(f"Daily       : D21 {d21:.2f} ({'above' if px > d21 else 'below'}), "
          f"D200 {d200:.2f} ({'above' if px > d200 else 'below'}), "
          f"{off_hi:+.1f}% vs 52w high {hi52:.2f}")
    print(f"Daily PO    : {po:+.1f}" + ("  (STRETCHED)" if abs(po) > 100 else ""))
    if qext is not None:
        print(f"qATR ext    : {qext:+.2f} ATR from prior-Q close "
              f"(ATRq {atr_q:.1f})")
    else:
        print("qATR ext    : n/a (short quarterly history)")

    if bull and hold_ribbon and po <= 100 and (qext is None or qext <= 1.0):
        v = "SIZE — ready to buy shares for long term per the framework"
    elif bull and (po > 100 or (qext is not None and qext > 1.0)):
        v = "SIZE regime but STRETCHED — DCA now; size on a ribbon-hold pullback"
    elif bull and not hold_ribbon:
        v = ("NOT READY — bullish cross but ribbon lost (below W48 too)"
             if px < e48[-1] else
             "RIBBON TEST — DCA only; size suspended until W21 holds")
    else:
        v = "NOT READY for size — nibble/DCA only (or stand aside)"
    if po < -100:
        v += "  [falling-knife: wait for PO re-cross of -100]"
    print(f"VERDICT     : {v}")
    print("(Framework readout, not financial advice.)")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        sys.exit("usage: ltcheck.py SYMBOL [SYMBOL2 ...]")
    for s in sys.argv[1:]:
        try:
            analyze(s.upper())
        except Exception as e:  # noqa: BLE001
            print(f"\n=== {s.upper()} === ERROR: {e}")
