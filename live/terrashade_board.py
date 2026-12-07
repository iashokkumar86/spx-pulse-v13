#!/usr/bin/env python3
"""EOD board read from TerraShade (https://terrashade.onrender.com).

Pulls the per-strike GEX matrix for SPXW, isolates today's (0DTE)
expiration, and prints the Kill-the-Leaderboard step-2 read:
call wall, put wall, max-gamma node, gamma flip, and - when a prior
snapshot from earlier today exists - which strikes are GAINING gamma
(the kill-strike candidates).

Usage:
    python3 live/terrashade_board.py            # read + save snapshot
    python3 live/terrashade_board.py --notify   # also macOS notification

Run it at ~15:00, ~15:30 and ~15:45 ET. Each run saves a snapshot to
live/snapshots/ so the next run can diff gamma evolution. Free hobby
API: be polite, a few pulls per day, and expect it to be down sometimes
(the probe study works without it).
"""

import json
import pathlib
import subprocess
import sys
import urllib.request
from datetime import datetime, timezone, timedelta

API = "https://terrashade.onrender.com/api?symbol=SPXW"
ET = timezone(timedelta(hours=-5))  # EST; good enough for date + labels
WINDOW = 60.0  # points around spot to show

SNAP_DIR = pathlib.Path(__file__).resolve().parent / "snapshots"


def fetch():
    req = urllib.request.Request(API, headers={"User-Agent": "spx-pulse-board-read"})
    with urllib.request.urlopen(req, timeout=30) as r:
        return json.load(r)


def today_ladder(data):
    """-> (spot, {strike: gex}) for today's expiration, near spot."""
    today = datetime.now(ET).strftime("%Y-%m-%d")
    exps = data["expirations"]
    if today not in exps:
        sys.exit(f"no {today} expiration in feed (holiday or stale feed?)")
    col = exps.index(today)
    spot = data["spot"]
    ladder = {}
    for strike, row in zip(data["strikes"], data["gex"]):
        if abs(strike - spot) <= WINDOW and row[col] != 0.0:
            ladder[strike] = row[col]
    return spot, ladder


def board_read(spot, ladder, prev):
    lines = []
    pos = {k: v for k, v in ladder.items() if v > 0}
    call_wall = max((k for k in pos if k > spot), key=lambda k: pos[k], default=None)
    put_wall = max((k for k in pos if k < spot), key=lambda k: pos[k], default=None)
    max_node = max(ladder, key=lambda k: ladder[k], default=None)

    # gamma flip: lowest strike above which net gex (cumulative) turns positive
    neg_below = [k for k, v in ladder.items() if v < 0 and k < spot]
    lines.append(f"SPXW 0DTE board read  spot {spot:.1f}")
    net = sum(ladder.values())
    if net < 0:
        lines.append("NEGATIVE net gamma near spot - trend fuel, pins unreliable: "
                     "EOD shake/pin fade STANDS DOWN today")
    lines.append(f"call wall {call_wall}  put wall {put_wall}  max node {max_node}")
    if neg_below:
        lines.append(f"neg-gamma strikes below spot: {sorted(neg_below, reverse=True)[:4]}")

    growing = []
    if prev:
        for k, v in ladder.items():
            dv = v - prev.get(str(k), prev.get(k, 0.0))
            if dv > 0 and v > 0:
                growing.append((dv, k))
        growing.sort(reverse=True)
        if growing:
            top = ", ".join(f"{k:.0f} (+{dv / 1000:.1f}k)" for dv, k in growing[:3])
            lines.append(f"GAINING gamma (kill candidates): {top}")
        else:
            lines.append("no strike gaining gamma vs last snapshot")
    else:
        lines.append("first snapshot today - run again later for gamma evolution")

    lines.append("ladder (strike  gex, * = spot side):")
    for k in sorted(ladder, reverse=True):
        mark = "<-- spot" if abs(k - spot) <= 2.5 else ""
        lines.append(f"  {k:7.0f}  {ladder[k]:12,.0f}  {mark}")
    return "\n".join(lines)


def main():
    data = fetch()
    spot, ladder = today_ladder(data)
    if not ladder:
        sys.exit("empty 0DTE ladder near spot")

    SNAP_DIR.mkdir(exist_ok=True)
    day = datetime.now(ET).strftime("%Y%m%d")
    snap_path = SNAP_DIR / f"spxw_{day}.json"
    prev = json.loads(snap_path.read_text())["ladder"] if snap_path.exists() else None

    text = board_read(spot, ladder, prev)
    print(text)

    snap_path.write_text(json.dumps(
        {"ts": datetime.now(ET).isoformat(), "spot": spot, "ladder": ladder}))

    if "--notify" in sys.argv and sys.platform == "darwin":
        head = text.splitlines()[1]
        subprocess.run(["osascript", "-e",
                        f'display notification "{head}" with title "EOD board read"'],
                       check=False)


if __name__ == "__main__":
    main()
