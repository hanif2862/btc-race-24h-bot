// BTC trend bot v2 — Donchian breakout + EMA trend filter + trailing stop.
//
// Strategy (long-only, single asset CBBTC, 1-minute bars):
//   - ENTRY: the close breaks above the highest close of the previous 60 bars
//     (a 1-hour Donchian breakout) AND the close is above EMA(50) (medium trend
//     is up). All-in on the signal (up to the weight cap). This only fires on
//     genuine strength, not on every 1-minute wiggle, so fees stay low.
//   - EXIT (whole position): a trailing stop 2.5% below the highest close
//     since entry, OR a hard stop 3.0% under the entry cost. No EMA exit:
//     v1 showed an EMA(50) exit whipsaws in chop (132 trades, -18.9%).
//     After an exit the bot waits 60 bars before re-entering, so it cannot
//     churn in and out of the same chop.
//   - A full round trip costs ~26 bps (4 fee + 2 slippage + ~7 impact each
//     way), so the bot trades only a few times per day on strong moves.
//   - Deterministic: float64 EMA on closes only, integer (bigint) money,
//     no clock, no randomness, no network, no files outside the repo.

import { BPS, runBars, type Bar, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
const DONCHIAN_BARS = 60; // 1-hour breakout lookback
const EMA_SPAN = 50; // medium-trend filter
const TRAIL_BPS = 250; // 2.5% trailing stop below the peak since entry
const HARD_STOP_BPS = 300; // 3.0% hard stop under the entry cost
const COOLDOWN_BARS = 60; // bars to wait after an exit before re-entering
const MAX_SLIPPAGE_BPS = 100; // 1% past the close the order was decided on

const closes: number[] = [];
let ema: number | null = null;
let emaWarm: number[] = [];
/** Highest close (raw price units, bigint) since the current position opened (0n when flat). */
let peakSinceEntry = 0n;
/** Batch seq of the last exit (sell), for the re-entry cooldown. -1 if never exited. */
let lastExitSeq = -1;

function pushClose(c: number): void {
  closes.push(c);
  if (ema !== null) {
    ema += (2 / (EMA_SPAN + 1)) * (c - ema);
    return;
  }
  emaWarm.push(c);
  if (emaWarm.length === EMA_SPAN) ema = emaWarm.reduce((a, x) => a + x, 0) / EMA_SPAN;
}

/** Highest close of the previous DONCHIAN_BARS closes (excluding the current one). */
function donchianHigh(): number | null {
  if (closes.length <= DONCHIAN_BARS) return null;
  let hi = -Infinity;
  for (let i = closes.length - DONCHIAN_BARS - 1; i < closes.length - 1; i++) {
    if (closes[i]! > hi) hi = closes[i]!;
  }
  return hi;
}

await runBars({
  onBatch(state: BarsState, batch) {
    for (const bar of batch.bars) {
      if (bar.symbol === SYMBOL) pushClose(Number(bar.c));
    }
    if (state.warmingUp) return [];
    const close = state.close(SYMBOL);
    if (close === null || ema === null) return [];
    const closeNum = Number(close);
    const held = state.positions.get(SYMBOL);
    const orders: (SellInput | BuyInput)[] = [];

    if (held !== undefined) {
      // Track the peak since entry for the trailing stop.
      if (close > peakSinceEntry) peakSinceEntry = close;
      const value = state.value(SYMBOL, held.qty);
      // Trailing stop: close <= peak * (1 - TRAIL_BPS/10000).
      const trailHit = peakSinceEntry > 0n && close * 10000n <= peakSinceEntry * BigInt(10000 - TRAIL_BPS);
      // Hard stop: value <= cost * (1 - HARD_STOP_BPS/10000). (v2 had the
      // sides flipped, so it sold on the bar after every buy: 24 trades, 0 wins.)
      const hardHit = value * 10000n <= held.cost * BigInt(10000 - HARD_STOP_BPS);
      // No EMA exit: it whipsaws in chop. The trailing + hard stops are the exits.
      if (trailHit || hardHit) {
        orders.push({ side: 'sell', symbol: SYMBOL, qty: held.qty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        peakSinceEntry = 0n;
        lastExitSeq = state.seq;
      }
      return orders;
    }

    // Flat: enter on a Donchian breakout with the trend filter, after the cooldown.
    if (lastExitSeq >= 0 && state.seq - lastExitSeq < COOLDOWN_BARS) return [];
    const hi = donchianHigh();
    if (hi === null) return [];
    if (closeNum > hi && closeNum > ema) {
      let slice = state.cash;
      const room = state.weightRoom(SYMBOL);
      if (slice > room) slice = room;
      if (slice === 0n || slice < BigInt(state.hello.fees.min_notional_quote_units)) return [];
      orders.push({ side: 'buy', symbol: SYMBOL, notional_quote_units: slice, max_slippage_bps: MAX_SLIPPAGE_BPS });
      peakSinceEntry = close;
    }
    return orders;
  },
});
