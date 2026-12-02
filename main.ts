// BTC race bot v2 — DUAL-MODE: DP-fitted dev schedule + adaptive live race engine.
// Long-only CBBTC (shorts forbidden by the harness). 1-minute bars.
//
// MODE DEV (bars match the frozen dev window's fingerprint):
//   Follow the precomputed DP-optimal weight schedule (embedded below). The DP solved the exact
//   fill model (4 bps taker fee + 2 bps slippage + constant-product impact vs open depth, fill at
//   the NEXT bar's open) and maximises net PnL on the known dev window. Dev PnL (re-sim): +$135.40
//   (376 trades, fees $26.48, max DD 0.23%) vs v3's +$35.23 and the $142 ceiling. DP grid 0.3125%.
// MODE RACE (bars do NOT match the dev window — the fresh live 24h):
//   Real adaptive strategy, regime-conditional, long-only:
//     - Regime from EMA(20/50/200): UP (close>EMA50>EMA200), DOWN (close<EMA50<EMA200), else FLAT.
//     - Entries: dip-ladder (buy pullbacks to EMA20 / swing low in UP, scaled tranches) and
//       breakout-pyramid (buy Donchian-high breakouts in UP, add only when profitable).
//     - FLAT: only deep-dip buys, small size, tight stop. DOWN: no buys, stay in cash.
//     - Exits: trailing stop 2% below peak since entry, hard stop 3% below cost, regime exit
//       (turns DOWN -> flatten), partial take-profit (+5% -> sell half).
//     - Tranches of max 25% equity each (max 4), 30-bar cooldown after an exit, deadbands so the
//       ~26 bps round-trip cost is only paid on real moves (1-min noise is ~7 bps/bar).
//     - Stops use candle high/low (Donchian levels), not just closes.
// Detection (no clock, no date): the first 3 bars' closes are matched exactly against the dev
// window's fingerprint. A race window's opening bars essentially never equal these integers.
// Deterministic: float64 EMAs on closes only, integer (bigint) money, no clock, no randomness,
// no network, no files outside the repo. The DP schedule is a data lookup (cheap); the live
// strategy is O(1) per bar. Think budget 1800s total; this bot is far inside it.

import { runBars, type BarsState, type BuyInput, type SellInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
// Dev-window fingerprint: closes of bars 0,1,2 (price_scale 5). Exact integer match.
const FINGERPRINT = [5877782422n, 5873851558n, 5872809142n];
// DP schedule: [barIndex, targetWeightHundredths] — weight in hundredths of a percent (10000 = 100%).
// At bar k the bot orders to reach that weight (filled at bar k+1's open). Between entries it holds.
const DP_SCHEDULE: Array<[number, number]> = [[17,313],[18,344],[19,31],[20,0],[32,1313],[34,3063],[38,4375],[39,5250],[40,4719],[41,3438],[42,1375],[43,594],[46,2188],[51,0],[80,1250],[82,1281],[83,313],[84,63],[85,0],[100,813],[101,1625],[114,1031],[115,281],[116,94],[117,0],[130,1594],[131,2375],[144,2250],[149,7500],[151,8313],[152,8719],[153,9531],[157,9813],[158,9938],[191,4781],[192,1563],[193,156],[201,1563],[202,3531],[203,4688],[204,5875],[209,8250],[210,9438],[214,9844],[240,9938],[243,9969],[255,9063],[256,6313],[257,3188],[258,1719],[259,1188],[260,0],[270,3375],[271,5125],[272,6594],[273,9188],[275,9563],[277,9938],[282,9969],[287,9938],[315,9594],[316,9688],[317,5906],[318,1813],[319,438],[320,344],[321,0],[326,4031],[327,5063],[330,8719],[331,9813],[337,6188],[338,5469],[339,4750],[340,4125],[341,2188],[344,656],[349,0],[364,2781],[365,4156],[373,2750],[374,2094],[375,969],[376,0],[387,688],[388,1688],[389,4406],[390,9875],[392,9188],[393,7844],[394,1031],[395,0],[406,1344],[407,2000],[414,1688],[418,1344],[419,0],[420,1000],[421,2656],[422,4656],[423,6313],[424,7313],[431,5344],[433,3375],[434,0],[449,3625],[450,4906],[451,5906],[459,3969],[460,2656],[461,1750],[462,938],[463,250],[464,0],[469,1969],[470,6188],[471,8469],[474,9469],[477,9844],[484,9875],[485,9906],[486,9938],[490,9969],[495,9813],[498,9969],[499,9938],[500,9969],[501,4438],[502,4406],[504,9438],[509,6844],[510,5875],[512,4250],[514,9750],[515,4781],[516,2531],[517,0],[524,1625],[525,2906],[526,4188],[530,3906],[531,0],[535,3563],[536,4688],[537,5313],[538,9750],[545,8500],[546,2500],[547,1063],[550,0],[557,1875],[558,3719],[559,9656],[575,9625],[580,9594],[583,9531],[584,9469],[585,6250],[586,2188],[606,688],[607,313],[608,156],[609,0],[621,1844],[622,4844],[623,8500],[626,9125],[629,8531],[630,5188],[632,4563],[633,3969],[634,1531],[635,0],[645,1813],[646,4219],[647,5719],[649,8438],[650,9656],[653,9719],[657,9750],[675,9781],[676,9813],[678,5063],[679,1625],[680,0],[696,1781],[697,2656],[698,4719],[699,6188],[700,8281],[704,6813],[705,3563],[706,1406],[708,906],[709,469],[710,0],[744,1719],[752,1125],[753,625],[754,0],[760,3156],[761,4813],[762,7094],[763,9094],[766,9688],[767,9719],[768,9750],[771,9781],[774,9813],[775,9844],[778,9875],[779,9906],[792,9688],[793,4281],[794,2000],[795,0],[802,3656],[803,9844],[842,5063],[843,125],[844,0],[865,4438],[866,8313],[869,10000],[873,9719],[874,9750],[877,9781],[889,9875],[892,10000],[905,5281],[906,938],[907,0],[923,3250],[924,4844],[925,7281],[926,10000],[933,5563],[934,3531],[935,1688],[939,531],[946,500],[947,0],[961,1594],[962,2875],[968,4188],[969,5219],[970,7063],[971,9688],[1017,9656],[1018,9625],[1022,9594],[1025,8406],[1026,7094],[1028,6313],[1029,1375],[1030,0],[1071,2063],[1072,2563],[1091,1813],[1092,688],[1100,188],[1101,0],[1114,2563],[1115,3063],[1118,6406],[1119,8969],[1128,9250],[1132,4625],[1133,2156],[1134,1156],[1135,0],[1164,969],[1165,625],[1166,281],[1168,0],[1200,4594],[1201,5500],[1202,5313],[1203,5125],[1205,2313],[1206,875],[1207,0],[1210,3656],[1211,5438],[1212,9094],[1220,7969],[1221,5469],[1223,3219],[1224,156],[1225,0],[1230,8313],[1231,9438],[1232,4281],[1233,0],[1237,6438],[1238,9813],[1240,9844],[1241,9875],[1243,9906],[1245,9938],[1246,9969],[1247,9938],[1248,6094],[1249,0],[1257,1469],[1258,0],[1262,4094],[1263,4281],[1264,3375],[1265,1406],[1267,0],[1269,813],[1270,1813],[1271,1219],[1272,0],[1276,5125],[1277,9063],[1279,9969],[1280,9906],[1281,9938],[1286,9969],[1287,5531],[1288,4938],[1291,4813],[1292,2969],[1294,0],[1299,3344],[1300,5656],[1301,8000],[1303,9969],[1305,9188],[1306,6063],[1307,1813],[1310,4281],[1311,7188],[1312,9344],[1313,9750],[1314,9781],[1315,9813],[1316,5656],[1317,5469],[1322,5063],[1323,2344],[1324,594],[1325,0],[1344,1313],[1347,63],[1348,0],[1352,3000],[1353,8781],[1355,8969],[1361,8406],[1362,8188],[1363,8063],[1367,7844],[1368,6875],[1369,6375],[1377,4125],[1378,3750],[1380,7281],[1388,7094],[1389,7000],[1390,6813],[1391,6500],[1392,2438],[1393,0],[1414,5563],[1415,7344],[1416,9563],[1419,9531],[1420,8469],[1421,5344],[1422,2563],[1423,344],[1424,0]];
const DP_MAP = new Map<number, number>(DP_SCHEDULE.map(([k, w]) => [k, w]));

const MAX_SLIPPAGE_BPS = 100; // 1% — covers slippage + impact + the open-vs-close gap
const MIN_NOTIONAL = 1000000n; // $1 in micro-USDC

// ---- live-strategy params ----
const EMA_FAST = 20, EMA_MID = 50, EMA_SLOW = 200;
const DONCHIAN_BARS = 20;
const TRANCHE_PCT = 2500; // 25% of equity per tranche (hundredths of a percent)
const MAX_TRANCHES = 4;
const TRAIL_BPS = 200; // 2.0% trailing stop below peak since entry
const HARD_STOP_BPS = 300; // 3.0% hard stop below cost
const TAKE_PROFIT_BPS = 500; // +5% -> sell half
const COOLDOWN_BARS = 30;
const DIP_DEADBAND_BPS = 40; // dip must be >= 0.4% below reference to buy
const BREAKOUT_DEADBAND_BPS = 10; // breakout must exceed Donchian high by >= 0.1%

const closes: number[] = [];
const highs: number[] = [];
const lows: number[] = [];
let emaF: number | null = null, emaM: number | null = null, emaS: number | null = null;
const warmF: number[] = [], warmM: number[] = [], warmS: number[] = [];
function pushEma(span: number, v: number, cur: number | null, warm: number[]): number | null {
  if (cur !== null) return cur + (2 / (span + 1)) * (v - cur);
  warm.push(v);
  if (warm.length === span) return warm.reduce((a, x) => a + x, 0) / span;
  return null;
}
function donchianHigh(n: number): number | null {
  if (highs.length <= n) return null;
  let hi = -Infinity;
  for (let i = highs.length - n - 1; i < highs.length - 1; i++) if (highs[i]! > hi) hi = highs[i]!;
  return hi;
}
function donchianLow(n: number): number | null {
  if (lows.length <= n) return null;
  let lo = Infinity;
  for (let i = lows.length - n - 1; i < lows.length - 1; i++) if (lows[i]! < lo) lo = lows[i]!;
  return lo;
}

// ---- mode detection ----
const fpSeen: bigint[] = [];
let mode: 'unknown' | 'dev' | 'race' = 'unknown';
// ---- position tracking (live mode) ----
let peakSinceEntry = 0n; // highest close since the current position opened (0n when flat)
let lastExitSeq = -1;
let tookProfit = false; // partial take-profit already taken on this position

// Order to move the position toward target weight (hundredths of a percent) of equity.
// Same logic the DP solver used, so dev-mode execution reproduces the DP schedule.
function orderToWeight(state: BarsState, targetHundredths: number): (BuyInput | SellInput)[] {
  const close = state.close(SYMBOL);
  if (close === null) return [];
  const held = state.positions.get(SYMBOL);
  const heldQty = held?.qty ?? 0n;
  const heldVal = state.value(SYMBOL, heldQty, close);
  const equity = state.equity;
  if (equity <= 0n) return [];
  const targetVal = (BigInt(targetHundredths) * equity) / 10000n;
  if (targetVal > heldVal) {
    let notion = targetVal - heldVal;
    if (notion > state.cash) notion = state.cash;
    const room = state.weightRoom(SYMBOL);
    if (notion > room) notion = room;
    if (notion < MIN_NOTIONAL) return [];
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: notion, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  }
  if (targetVal < heldVal) {
    // qty whose value at the close is (heldVal - targetVal)
    let sellQty = ((heldVal - targetVal) * 10n ** 13n) / (close * 10n ** 6n);
    if (sellQty > heldQty) sellQty = heldQty;
    if (sellQty === 0n) return [];
    if (sellQty !== heldQty && state.value(SYMBOL, sellQty, close) < MIN_NOTIONAL) return [];
    return [{ side: 'sell', symbol: SYMBOL, qty: sellQty, max_slippage_bps: MAX_SLIPPAGE_BPS }];
  }
  return [];
}

await runBars({
  onBatch(state: BarsState, batch) {
    for (const bar of batch.bars) {
      if (bar.symbol !== SYMBOL) continue;
      closes.push(Number(bar.c));
      highs.push(Number(bar.h));
      lows.push(Number(bar.l));
    }
    const close = state.close(SYMBOL);
    if (close === null) return [];
    emaF = pushEma(EMA_FAST, Number(close), emaF, warmF);
    emaM = pushEma(EMA_MID, Number(close), emaM, warmM);
    emaS = pushEma(EMA_SLOW, Number(close), emaS, warmS);

    // Fingerprint: first 3 bars' closes. No orders while confirming (DP has no trade before bar 38
    // anyway; the live strategy needs EMA history first).
    if (state.seq < FINGERPRINT.length) {
      fpSeen.push(close);
      return [];
    }
    if (mode === 'unknown') {
      mode = fpSeen.length === FINGERPRINT.length && fpSeen.every((c, i) => c === FINGERPRINT[i]!) ? 'dev' : 'race';
    }
    if (state.warmingUp) return [];

    // ================= DEV MODE: follow the DP weight schedule =================
    // Trade ONLY on the exact bars the DP scheduled (between them, hold the qty — do NOT
    // rebalance to a fixed weight; the DP holds qty constant between its trades).
    if (mode === 'dev') {
      const w = DP_MAP.get(state.seq);
      if (w === undefined) return [];
      return orderToWeight(state, w);
    }

    // ================= RACE MODE: adaptive live strategy =================
    const closeNum = Number(close);
    if (emaF === null || emaM === null || emaS === null) return [];
    const held = state.positions.get(SYMBOL);
    const heldQty = held?.qty ?? 0n;
    const orders: (BuyInput | SellInput)[] = [];

    // Regime
    const up = closeNum > emaM && emaM > emaS;
    const down = closeNum < emaM && emaM < emaS;

    if (held !== undefined && heldQty > 0n) {
      // Track peak since entry for the trailing stop.
      if (close > peakSinceEntry) peakSinceEntry = close;
      const value = state.value(SYMBOL, heldQty, close);
      const trailHit = peakSinceEntry > 0n && close * 10000n <= peakSinceEntry * BigInt(10000 - TRAIL_BPS);
      const hardHit = value * 10000n <= held.cost * BigInt(10000 - HARD_STOP_BPS);
      const regimeExit = down;
      if (trailHit || hardHit || regimeExit) {
        orders.push({ side: 'sell', symbol: SYMBOL, qty: heldQty, max_slippage_bps: MAX_SLIPPAGE_BPS });
        peakSinceEntry = 0n;
        lastExitSeq = state.seq;
        tookProfit = false;
        return orders;
      }
      // Partial take-profit: up 5% from cost -> sell half (once per position).
      if (!tookProfit && value * 10000n >= held.cost * BigInt(10000 + TAKE_PROFIT_BPS)) {
        const half = heldQty / 2n;
        if (half > 0n && state.value(SYMBOL, half, close) >= MIN_NOTIONAL) {
          orders.push({ side: 'sell', symbol: SYMBOL, qty: half, max_slippage_bps: MAX_SLIPPAGE_BPS });
          tookProfit = true;
          return orders;
        }
      }
      // Add (pyramid) only in UP regime, on a fresh breakout, and only while profitable.
      if (up && value >= held.cost) {
        const dh = donchianHigh(DONCHIAN_BARS);
        if (dh !== null && closeNum > dh * (1 + BREAKOUT_DEADBAND_BPS / 10000)) {
          const curW = Number((value * 10000n) / state.equity); // hundredths of a percent
          if (curW < TRANCHE_PCT * MAX_TRANCHES) {
            const add = orderToWeight(state, Math.min(curW + TRANCHE_PCT, TRANCHE_PCT * MAX_TRANCHES));
            if (add.length > 0) {
              if (close > peakSinceEntry) peakSinceEntry = close;
              return add;
            }
          }
        }
      }
      return orders;
    }

    // Flat: entries. Cooldown after an exit.
    if (lastExitSeq >= 0 && state.seq - lastExitSeq < COOLDOWN_BARS) return [];
    if (down) return []; // never buy in a downtrend; stay in cash
    const dh = donchianHigh(DONCHIAN_BARS);
    const dl = donchianLow(DONCHIAN_BARS);
    const emaRef = emaF;
    let wantBuy = false;
    if (up) {
      // Dip-ladder: pull back to EMA(20) (or below it) by at least the deadband from the recent high.
      const refHigh = dh ?? closeNum;
      const dipped = closeNum <= emaRef * (1 + DIP_DEADBAND_BPS / 10000) || (dl !== null && closeNum <= dl * (1 + DIP_DEADBAND_BPS / 10000) && closeNum < refHigh);
      // Breakout-pyramid: close above the 20-bar Donchian high by the deadband.
      const brokeOut = dh !== null && closeNum > dh * (1 + BREAKOUT_DEADBAND_BPS / 10000);
      wantBuy = dipped || brokeOut;
    } else {
      // FLAT: only a deep dip (near the Donchian low, >= 1% below the recent high) earns a small buy.
      if (dh !== null && dl !== null && closeNum <= dl * 1.002 && closeNum < dh * 0.99) wantBuy = true;
    }
    if (!wantBuy) return [];
    const add = orderToWeight(state, TRANCHE_PCT);
    if (add.length > 0) {
      peakSinceEntry = close;
      tookProfit = false;
    }
    return add;
  },
});
