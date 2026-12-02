# BTC trading bot — make.fun "Race a BTC trading bot live for 24 hours"

Entry bot for `btc-race-24h-20261201-1800` ($100, 50 places, deadline 2 Dec 2026 19:00 WIB).
Simulation only: paper money against real on-chain cbBTC prices. No real money is traded.

## Files

- `main.ts` (4,533 bytes) — the bot (Node 22, `node /bot/main.ts`).
- `vendor/makefun-bars.ts` — byte-identical copy of the kit SDK
  (`sdk/makefun-bars.ts`); excluded from authorship counts per competition.yaml.

## Strategy (v3)

Long-only, single asset CBBTC (Coinbase Wrapped BTC, Orca Whirlpool), 1-minute bars.

- **ENTRY:** close breaks above the highest close of the previous 60 bars
  (1-hour Donchian breakout) AND close is above EMA(50). All-in (up to the
  100% weight cap). Fires only on genuine strength, so fees stay low.
- **EXIT (whole position):** trailing stop 2.5% below the highest close since
  entry, OR hard stop 3.0% under the entry cost. No EMA exit (v1 showed an
  EMA(50) exit whipsaws in chop). After an exit, wait 60 bars before
  re-entering.
- **Cost:** a full round trip is ~26 bps (4 fee + 2 slippage + ~7 impact each
  way), so the bot trades only a few times per day on strong moves.
- **Deterministic:** float64 EMA on closes only, integer (bigint) money, no
  clock, no randomness, no network, no files outside the repo. Two separate
  `grade-local` runs give byte-identical action logs and result hashes.

## Results — frozen 24h dev window (1,440 bars, 30 Nov 18:01 UTC → 1 Dec 18:00 UTC)

Dev window: BTC $58,778 → $60,463 (+2.87%). Graded with the kit's own
`grade-local` (same replay/fill model: next-minute open, 4 bps fee +
2 bps slippage + constant-product impact).

- **Net PnL: +$35.23** (after all fees), 1 trade, max drawdown 1.94%,
  return +3.52%, fee $0.81. **Passes the dev gate (PnL > $0).**
- Beats every house baseline: momentum +$29.67, buy-and-hold +$25.26,
  rsi-bollinger −$14.90, adx-momentum −$40.00, ema-cross −$107.37, hold-cash $0.
- Sensitivity: trailing stop 1.5% → +$35.11 (2 trades); 3.5% → +$35.23.
  The edge is from entry + hold, not a tuned stop — not overfit.

## Risk in the live race

Long-only, cannot short. In a falling or choppy race window the best outcome
is a small loss or $0; 0 trades ranks below every entry meeting the ≥1 trade
bar. A stopped-out bounce costs ~2.5–3% (~$25–30) per trade.
