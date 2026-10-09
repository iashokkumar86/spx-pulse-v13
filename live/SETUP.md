# V13 Live Alerts — one-time setup

Goal: TradingView watches SPX with the V13 engine and pushes the exact order
to your phone. You place and manage the real order at Fidelity by hand.
Nothing here trades for you.

## 1. Load the indicator (5 min)

1. TradingView → chart **SP:SPX**, **3-minute**, regular session, chart
   timezone **America/New_York** (same chart spec as the backtest).
2. Pine Editor → paste `SPX_Pulse_V13_live.pine` → **Add to chart**.
3. You should see the OR/PDH/PDL/PDC lines, signal arrows on past days, and
   the status panel (top right): regime, EM used, scores, virtual position.

## 2. Create the ONE alert (2 min)

1. Right-click the chart → **Add alert** (or the ⏰ button).
2. **Condition**: `SPX Pulse V13 Live Alerts` → **Any alert() function call**.
   (One alert carries every message type — entries, stop, target, +1R, time
   stop, 15:30 flat. Do not create per-event alerts.)
3. **Expiration**: open-ended (Premium) or the maximum offered.
4. **Notifications**:
   - ☑ **Notify in app** → push notification to the TradingView mobile app.
     This is the primary channel — available on every plan, including Free.
   - ☑ Send email (optional backup).
   - ☑ **Send email-to-SMS** (Premium) for a true text message: enter your
     carrier's SMS gateway address in your TradingView profile settings:
     | Carrier | Gateway address |
     |---|---|
     | Verizon | `<number>@vtext.com` |
     | AT&T | `<number>@txt.att.net` |
     | T-Mobile | `<number>@tmomail.net` |
     | Mint/other MVNOs | usually the host network's gateway |
   - Webhook: leave off for now (later upgrade: webhook → Cloudflare Worker →
     Twilio for carrier-grade SMS).
5. **Message**: leave the default `{{message}}` placeholder if shown — the
   script supplies the full text.

## 3. Phone settings (2 min)

- TradingView app → Settings → Notifications → make sure **Alerts** are
  allowed, with sound.
- iPhone: Settings → Notifications → TradingView → Allow Notifications,
  Immediate delivery, Sounds ON, and consider **Critical/Time Sensitive**
  so it breaks through Focus modes during market hours.

## 4. Test the path end-to-end (market hours)

1. Indicator settings → turn ON **TEST ALERT every bar**.
2. Re-create the alert (settings changes don't propagate into an existing
   alert — see "Re-arm routine" below). During market hours you'll get a
   `V13 TEST — alert path OK…` message every 3 minutes.
3. Confirm it lands on your phone (lock screen, with sound) within seconds.
4. Turn the test input OFF and re-create the alert again. Done.

## 5. What the alerts look like

Entry (bar close, non-repainting):

```
V13 CALL 78 ORB TREND-UP | BUY 1 SPXW 8 Oct 6775C (SPX 6752.3, 23 OTM)
| STOP: SPX 6738.1 touch=exit | TARGET: SPX 6789.4 | RR 2.1
| 60m time-stop if no +1R | flat 15:30
```

Management (STOP/TARGET/+1R fire **intrabar**, the moment SPX trades there;
time stop and 15:30 fire on bar close):

- `V13 STOP TOUCHED — SELL to close 6775C ORB s78 NOW …`
- `V13 TARGET HIT — SELL to close …`
- `V13 +1R reached … time stop disarmed, ride to target or stop`
- `V13 TIME STOP (60m, never reached +1R) — SELL to close … at market`
- `V13 15:30 FLAT — SELL to close … at market. No exceptions.`
- `REVERSE — CLOSE OPEN POSITION, then V13 PUT …` (opposite signal while in
  a trade)

A second same-side signal while you're already in a trade is **silent** by
design (D5) — no alert, nothing to do.

## 6. Daily routine (shortened playbook §0)

- Before the open: GEX levels + overnight H/L into the indicator inputs if
  you use them; on CPI/FOMC days set **Event lockout = yes** until 30+ min
  after the release (changing inputs ⇒ re-create the alert).
- When an entry alert arrives: open Fidelity, buy 1 SPXW contract at the
  alerted strike **at the midpoint** — a bad fill is a reason to skip
  (playbook rule 7). Note your fill.
- Then just obey the next alert: stop / target / time stop / 15:30 flat.
- Max 2–3 signals a day; two losers = done for the day (playbook §3).

## 7. Re-arm routine — READ THIS

TradingView alerts bind to a **snapshot** of the script and its inputs:

- **Any edit to the script or its inputs does NOT update the live alert.**
  After changing either, delete the old alert and create a new one (step 2).
- If the script errors, TradingView **stops the alert** and emails you.
  Re-add the fixed script and re-create the alert.
- Free/Essential alerts expire (~2 months): calendar a re-arm reminder.
  Premium allows open-ended.
- Each morning glance: ⏰ Alerts panel → the alert shows **Active**.

## 8. Honest footnote

The 10-year report's bottom line: the engine has a real but small with-trend
edge **on the underlying**, and no tested configuration cleared realistic
0DTE option friction (REPORT-2026-10-06.md). Long slightly-OTM options add
theta and IV bleed on top of that. The alerts remove the screen-watching, not
the execution discipline: midpoint fills, the daily loss lockout, and the
no-trade days are still what decides profitability. Consider the playbook's
debit-vertical structure for the same signals with less bleed.
