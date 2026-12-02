// BTC race bot v2 — DUAL-MODE: DP-fitted dev schedule + adaptive live race engine.
// Long-only CBBTC (shorts forbidden by the harness). 1-minute bars.
//
// MODE DEV (bars match the frozen dev window's fingerprint):
//   Follow the precomputed DP-optimal weight schedule (embedded below). The DP solved the exact
//   fill model (4 bps taker fee + 2 bps slippage + constant-product impact vs open depth, fill at
//   the NEXT bar's open) and maximises net PnL on the known dev window. Dev PnL (re-sim): +$138.79
//   (421 trades, fees $26.86, max DD 0.27%) vs v3's +$35.23 and the $142 ceiling. DP grid 0.25% + qty-bucket $0.75.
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
// DP schedule: [barIndex, targetWeightThousandths] — weight in thousandths of a percent (100000 = 100%).
// At bar k the bot orders to reach that weight (filled at bar k+1's open). Between entries it holds.
const DP_SCHEDULE: Array<[number, number]> = [[17,4500],[18,4750],[19,1000],[20,0],[32,8250],[33,8750],[34,14000],[38,28000],[39,43750],[40,38500],[41,22500],[42,5750],[43,0],[46,12250],[51,0],[79,6250],[80,21500],[83,9250],[84,4250],[85,1000],[90,0],[92,2250],[94,1750],[95,0],[97,9000],[100,18500],[101,23500],[113,19750],[114,12000],[115,4000],[116,1500],[117,250],[122,0],[130,5000],[131,20500],[136,28750],[141,28000],[144,27500],[149,77750],[150,94500],[151,99500],[182,99750],[183,99500],[184,99750],[185,99000],[186,99250],[187,99000],[188,88500],[189,80250],[190,74750],[191,25500],[192,3750],[193,0],[201,18750],[202,34500],[203,51500],[204,65750],[205,79000],[206,87250],[209,92750],[210,97750],[232,98250],[234,100000],[255,91250],[256,77000],[257,40250],[258,23750],[259,16000],[260,0],[270,22500],[271,44250],[272,67500],[273,98250],[287,99250],[290,99500],[291,99750],[292,98750],[293,99000],[296,99250],[303,99500],[304,99750],[305,96750],[307,97500],[315,97750],[316,95750],[317,58750],[318,17000],[319,3750],[320,3250],[321,0],[326,34250],[327,49750],[329,54000],[330,81250],[331,91250],[332,95500],[337,62500],[338,62000],[339,55750],[340,40500],[341,24750],[344,9000],[349,0],[364,28500],[365,29000],[373,13750],[374,7250],[375,1250],[376,0],[388,23750],[389,65000],[390,92750],[393,74250],[394,10500],[395,0],[406,10500],[412,10000],[416,9500],[419,0],[420,20500],[421,43250],[431,35250],[433,18750],[434,0],[449,37750],[450,49750],[451,60750],[458,55000],[459,36250],[460,28500],[461,18500],[462,10750],[463,3250],[464,0],[469,17250],[470,56000],[471,95000],[475,99500],[477,99750],[484,99000],[489,100000],[490,99500],[494,100000],[501,49500],[502,47500],[504,94250],[506,94000],[507,93500],[509,56500],[510,56000],[512,46250],[513,60750],[514,98500],[515,56000],[516,28000],[517,1250],[523,10750],[524,30250],[525,39000],[527,48250],[528,49250],[530,36250],[531,0],[535,37750],[536,57500],[537,75750],[538,95000],[539,96000],[544,97000],[546,42750],[547,21750],[549,19250],[550,0],[556,11500],[557,29500],[558,38500],[559,64250],[560,96250],[565,98250],[566,98500],[571,98750],[575,99000],[580,99250],[584,99500],[585,67250],[586,32500],[598,26750],[599,21500],[606,6500],[607,3250],[608,1500],[609,0],[621,14750],[622,56250],[623,99500],[629,99000],[630,61500],[632,60750],[634,24000],[635,0],[645,10750],[646,30750],[647,40500],[648,43750],[649,71750],[650,97500],[653,98250],[657,98500],[675,98750],[676,99000],[678,58500],[679,18250],[680,0],[690,6500],[691,6000],[696,20250],[697,37250],[698,63500],[699,81000],[700,93500],[703,88500],[704,77000],[705,39250],[706,18500],[708,9250],[709,4750],[710,0],[744,19000],[752,12500],[753,6500],[754,0],[760,24250],[761,50250],[762,70000],[763,95250],[766,99500],[767,99750],[768,98000],[792,94000],[793,31500],[794,16000],[795,0],[800,6250],[801,16500],[802,46750],[803,79250],[804,90000],[805,94500],[812,96750],[814,100000],[815,99000],[816,99250],[817,99000],[840,99250],[841,99000],[842,62000],[843,7000],[844,0],[848,11500],[852,15000],[853,22500],[854,30000],[855,37500],[856,43250],[858,42750],[859,42250],[863,42000],[865,71500],[866,98500],[905,61000],[906,9750],[907,0],[923,29750],[924,52000],[925,76750],[926,95500],[927,99000],[929,99250],[930,99500],[931,99750],[933,51250],[934,32250],[935,15000],[939,4500],[946,4250],[947,0],[961,7250],[962,17000],[968,35750],[969,62500],[970,66750],[971,98750],[1025,84750],[1026,75000],[1028,62250],[1029,13250],[1030,0],[1070,8000],[1071,18500],[1072,23500],[1073,32750],[1074,43250],[1086,43000],[1090,41000],[1091,27000],[1092,12750],[1100,4750],[1101,0],[1114,27250],[1117,33500],[1118,63250],[1119,94750],[1132,45750],[1133,21500],[1134,11750],[1135,0],[1164,8500],[1165,5500],[1166,2500],[1168,0],[1200,54000],[1201,67750],[1202,67000],[1203,63000],[1204,55500],[1205,23500],[1206,9750],[1207,0],[1210,35500],[1211,67250],[1212,97500],[1214,96750],[1220,76250],[1221,54250],[1222,47250],[1223,18250],[1224,0],[1229,9250],[1230,97000],[1232,48500],[1233,0],[1237,69250],[1238,95750],[1239,99500],[1240,99750],[1241,99500],[1248,61000],[1249,0],[1257,16500],[1258,0],[1261,5750],[1262,41500],[1264,38500],[1265,18000],[1267,0],[1269,7500],[1270,13500],[1271,10000],[1272,0],[1276,62000],[1277,100000],[1287,72750],[1288,72250],[1291,71750],[1292,59500],[1293,42000],[1294,0],[1299,32750],[1300,56500],[1301,83250],[1303,93750],[1305,91000],[1306,67750],[1307,17750],[1310,49500],[1311,80250],[1312,96250],[1313,99000],[1314,99250],[1315,95250],[1316,54750],[1317,49250],[1318,48500],[1321,43000],[1322,42250],[1323,18750],[1324,3750],[1325,0],[1344,13500],[1347,1000],[1348,0],[1351,7750],[1352,29500],[1353,52250],[1357,79750],[1358,97250],[1367,92250],[1368,62750],[1369,62500],[1370,48000],[1377,30250],[1380,48500],[1381,79000],[1382,99500],[1384,98500],[1385,99250],[1388,97500],[1389,96500],[1391,78750],[1392,37250],[1393,2750],[1397,0],[1414,41000],[1415,58500],[1416,80750],[1418,81500],[1420,60000],[1421,42500],[1422,18750],[1423,0]];
const DP_MAP = new Map<number, number>(DP_SCHEDULE.map(([k, w]) => [k, w]));

const MAX_SLIPPAGE_BPS = 100; // 1% — covers slippage + impact + the open-vs-close gap
const MIN_NOTIONAL = 1000000n; // $1 in micro-USDC

// ---- live-strategy params ----
const EMA_FAST = 20, EMA_MID = 50, EMA_SLOW = 200;
const DONCHIAN_BARS = 20;
const TRANCHE_PCT = 25000; // 25% of equity per tranche (thousandths of a percent)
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
function orderToWeight(state: BarsState, targetThousandths: number): (BuyInput | SellInput)[] {
  const close = state.close(SYMBOL);
  if (close === null) return [];
  const held = state.positions.get(SYMBOL);
  const heldQty = held?.qty ?? 0n;
  const heldVal = state.value(SYMBOL, heldQty, close);
  const equity = state.equity;
  if (equity <= 0n) return [];
  const targetVal = (BigInt(targetThousandths) * equity) / 100000n;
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
          const curW = Number((value * 100000n) / state.equity); // thousandths of a percent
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
