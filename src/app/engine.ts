export type Bar = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
};
export const base = { BTC: 96532, ETH: 3220, SOL: 158 };
export type Coin = keyof typeof base;
export function demo(coin: Coin) {
  let seed = 132 + Object.keys(base).indexOf(coin) * 9;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let c = base[coin],
    drift = 0;
  return Array.from({ length: 2730 }, (_, i) => {
    const o = c;
    drift = drift * 0.91 + (rand() - 0.5) * 0.00048;
    c = o * (1 + drift + (rand() - 0.5) * 0.002);
    const h = Math.max(o, c) + rand() * 0.00055 * c,
      l = Math.min(o, c) - rand() * 0.00055 * c;
    return {
      t: Date.UTC(2026, 4, 18, 14, 30) - (2730 - i) * 60000,
      o,
      h,
      l,
      c,
      v: ((1 + rand() ** 3 * 8) * 300000) / c,
    };
  });
}
export function parse(rows: number[][]) {
  if (rows.length < 500 || rows.length > 50000)
    throw Error("Потрібно від 500 до 50 000 хвилинних свічок.");
  let prev = 0;
  return rows.map(([time, o, h, l, c, v], i) => {
    const t = time < 1e12 ? time * 1000 : time;
    if (
      ![t, o, h, l, c, v].every(Number.isFinite) ||
      t < 1e12 ||
      t > Date.now() - 60000 ||
      t % 60000 ||
      Math.min(o, h, l, c) <= 0 ||
      v < 0 ||
      h < Math.max(o, c) ||
      l > Math.min(o, c) ||
      (i && t - prev !== 60000)
    )
      throw Error(
        `Помилка у свічці ${i + 1}. Перевірте OHLCV, порядок та інтервал 1 хв без пропусків.`,
      );
    prev = t;
    return { t, o, h, l, c, v };
  });
}
export function group(b: Bar[], n: number) {
  const arr: Bar[] = [];
  for (const v of b) {
    const t = Math.floor(v.t / (60000 * n)) * 60000 * n;
    const p = arr.at(-1);
    if (p?.t === t) {
      p.h = Math.max(p.h, v.h);
      p.l = Math.min(p.l, v.l);
      p.c = v.c;
      p.v += v.v;
    } else arr.push({ ...v, t });
  }
  return arr;
}
export function ema(b: Bar[], n: number) {
  let a = b[0].c;
  return b.map((x) => (a += ((x.c - a) * 2) / (1 + n)));
}
export type Config = {
  horizon: number;
  fee: number;
  slip: number;
  threshold: number;
  epochs: number;
};
export function fit(b: Bar[], cfg: Config) {
  const n = b.length,
    k = cfg.horizon,
    split = Math.floor(n * 0.75),
    fast = ema(b, 9),
    slow = ema(b, 21);
  let rsi = 0;
  const X = b.map(({ o, c, h, l, v }, i) => {
    if (i < 21) return [];
    let vol = 0,
      total = 0,
      up = 0;
    for (let j = i - 13; j <= i; j++) {
      const d = b[j].c - b[j - 1].c;
      total += Math.abs(d);
      up += Math.max(d, 0);
      vol += b[j].v;
    }
    rsi = total ? (100 * up) / total : 50;
    return [
      1,
      ...[1, 3, 10].map((j) => c / b[i - j].c - 1),
      fast[i] / slow[i] - 1,
      rsi / 100,
      (c - o) / (h - l || 1),
      (v * 14) / (vol || 1),
      total / c,
    ];
  });
  const end = split - k;
  const w = X[21].map(() => 0);
  for (let j = 1; j < w.length; j++) {
    let sum = 0,
      sq = 0;
    for (let i = 21; i < end; i++) {
      sum += X[i][j];
      sq += X[i][j] ** 2;
    }
    const avg = sum / (end - 21),
      sd = Math.sqrt(Math.max(1e-14, sq / (end - 21) - avg ** 2));
    for (let i = 21; i < n; i++)
      X[i][j] = Math.min(5, Math.max(-5, (X[i][j] - avg) / sd));
  }
  const prob = (i: number) =>
    1 / (1 + Math.exp(-X[i].reduce((a, x, j) => a + x * w[j], 0)));
  const move = (i: number) => b[i + k].c / b[i + 1].o - 1;
  for (let e = 0; e < cfg.epochs; e++) {
    const grad = w.map(() => 0);
    for (let i = 21; i < end; i++) {
      const err = Number(move(i) > 0) - prob(i);
      for (let j = 0; j < w.length; j++) grad[j] += err * X[i][j];
    }
    for (let j = 0; j < w.length; j++)
      w[j] += 0.25 * (grad[j] / (end - 21) - 0.012 * w[j]);
  }
  let hits = 0,
    trades = 0,
    wins = 0,
    equity = 1,
    peak = 1,
    dd = 0,
    ups = 0;
  const log = [];
  for (let i = split; i + k < n; i += k) {
    const p = prob(i),
      up = p >= 0.5,
      d = move(i),
      confidence = 100 * Math.max(p, 1 - p),
      hit = up === d > 0;
    if (hit) hits++;
    if (d > 0) ups++;
    const active = confidence >= cfg.threshold;
    const net = (up ? d : -d) - (2 * (cfg.fee + cfg.slip)) / 100;
    if (active) {
      trades++;
      if (net > 0) wins++;
      equity *= 1 + net;
      peak = Math.max(peak, equity);
      dd = Math.max(dd, 1 - equity / peak);
    }
    log.push({
      t: b[i + 1].t,
      price: b[i + 1].o,
      close: b[i + k].c,
      up,
      confidence,
      hit,
      active,
      net,
    });
  }
  return {
    log: log.reverse(),
    trades,
    wins,
    net: (equity - 1) * 100,
    dd: dd * 100,
    acc: (hits / log.length) * 100,
    baseline: (100 * Math.max(ups, log.length - ups)) / log.length,
    p: prob(n - 1),
    rsi,
    fast: fast[n - 1],
    slow: slow[n - 1],
    split,
    w,
  };
}
