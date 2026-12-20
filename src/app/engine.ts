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
function hash(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
export function demo(coin: string, price?: number, vol = 1): Bar[] {
  const known = Object.keys(base).indexOf(coin);
  let seed = (known >= 0 ? 132 + known * 9 : 1 + (hash(coin) % 9973)) || 7;
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let c = price ?? (known >= 0 ? base[coin as Coin] : 1 + (seed % 40000) / 100),
    drift = 0;
  return Array.from({ length: 2730 }, (_, i) => {
    const o = c;
    drift = drift * 0.91 + (rand() - 0.5) * 0.00048 * vol;
    c = o * (1 + drift + (rand() - 0.5) * 0.002 * vol);
    const h = Math.max(o, c) + rand() * 0.00055 * vol * c,
      l = Math.min(o, c) - rand() * 0.00055 * vol * c;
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
const WARM = 30;
const sig = (o: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, o))));
export function fit(b: Bar[], cfg: Config) {
  const n = b.length,
    k = cfg.horizon,
    split = Math.floor(n * 0.75),
    fast = ema(b, 9),
    slow = ema(b, 21);
  let rsi = 50;
  const X: number[][] = b.map(({ o, h, l, c, v, t }, i) => {
    if (i < WARM) return [];
    let total = 0,
      up = 0,
      vol = 0,
      short = 0,
      shortUp = 0,
      atr = 0,
      sq = 0,
      hi = -Infinity,
      lo = Infinity;
    for (let j = i - 13; j <= i; j++) {
      const d = b[j].c - b[j - 1].c;
      total += Math.abs(d);
      up += Math.max(d, 0);
      vol += b[j].v;
      atr += Math.max(
        b[j].h - b[j].l,
        Math.abs(b[j].h - b[j - 1].c),
        Math.abs(b[j].l - b[j - 1].c),
      );
    }
    for (let j = i - 6; j <= i; j++) {
      const d = b[j].c - b[j - 1].c;
      short += Math.abs(d);
      shortUp += Math.max(d, 0);
    }
    for (let j = i - 9; j <= i; j++) {
      const r = b[j].c / b[j - 1].c - 1;
      sq += r * r;
    }
    for (let j = i - 29; j <= i; j++) {
      hi = Math.max(hi, b[j].h);
      lo = Math.min(lo, b[j].l);
    }
    rsi = total ? (100 * up) / total : 50;
    const range = h - l || 1;
    const hour = new Date(t).getUTCHours() + new Date(t).getUTCMinutes() / 60;
    return [
      1,
      ...[1, 2, 3, 5, 8, 13, 21].map((j) => c / b[i - j].c - 1),
      fast[i] / slow[i] - 1,
      (fast[i] - fast[i - 3]) / c,
      rsi / 100,
      short ? shortUp / short : 0.5,
      (c - o) / range,
      (h - Math.max(o, c)) / range,
      (Math.min(o, c) - l) / range,
      (v * 20) / (vol || 1) - 1,
      Math.sqrt(sq / 10),
      atr / 14 / c,
      hi > lo ? (c - lo) / (hi - lo) : 0.5,
      Math.sin((2 * Math.PI * hour) / 24),
      Math.cos((2 * Math.PI * hour) / 24),
    ];
  });
  const end = split - k;
  for (let j = 1; j < X[WARM].length; j++) {
    let sum = 0,
      sq = 0;
    for (let i = WARM; i < end; i++) {
      sum += X[i][j];
      sq += X[i][j] ** 2;
    }
    const avg = sum / (end - WARM),
      sd = Math.sqrt(Math.max(1e-14, sq / (end - WARM) - avg ** 2));
    for (let i = WARM; i < n; i++)
      X[i][j] = Math.min(5, Math.max(-5, (X[i][j] - avg) / sd));
  }
  const y: number[] = [];
  for (let i = WARM; i < end; i++) y[i] = b[i + k].c / b[i + 1].o - 1 > 0 ? 1 : 0;
  let idx = [];
  for (let i = WARM; i < end; i++) idx.push(i);
  if (idx.length > 30000) {
    const step = Math.ceil(idx.length / 30000);
    idx = idx.filter((_, j) => j % step === 0);
  }
  // маленька нейромережа: 1 прихований шар (tanh) + сигмоїдний вихід
  const F = X[WARM].length,
    H = 10,
    m = idx.length;
  let s = 20261220;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const W1: number[][] = Array.from({ length: F }, () =>
    Array.from({ length: H }, () => (rnd() - 0.5) * (2 / Math.sqrt(F))),
  );
  const b1 = Array(H).fill(0),
    W2 = Array.from({ length: H }, () => (rnd() - 0.5) * (2 / Math.sqrt(H)));
  let b2 = 0;
  const vW1: number[][] = Array.from({ length: F }, () => Array(H).fill(0)),
    vb1 = Array(H).fill(0),
    vW2 = Array(H).fill(0);
  let vb2 = 0;
  const hidden = (x: number[]) => {
    const h = new Array(H);
    for (let j = 0; j < H; j++) {
      let sum = b1[j];
      for (let f = 0; f < F; f++) sum += x[f] * W1[f][j];
      h[j] = Math.tanh(sum);
    }
    return h;
  };
  const prob = (i: number) => {
    const h = hidden(X[i]);
    let o = b2;
    for (let j = 0; j < H; j++) o += W2[j] * h[j];
    return sig(o);
  };
  const lr = 0.12,
    momentum = 0.9,
    l2 = 2e-4;
  for (let e = 0; e < cfg.epochs; e++) {
    const gW1: number[][] = Array.from({ length: F }, () => Array(H).fill(0)),
      gb1 = Array(H).fill(0),
      gW2 = Array(H).fill(0);
    let gb2 = 0;
    for (const i of idx) {
      const x = X[i],
        h = hidden(x);
      let o = b2;
      for (let j = 0; j < H; j++) o += W2[j] * h[j];
      const err = sig(o) - y[i];
      for (let j = 0; j < H; j++) {
        gW2[j] += err * h[j];
        const dh = err * W2[j] * (1 - h[j] * h[j]);
        gb1[j] += dh;
        for (let f = 0; f < F; f++) gW1[f][j] += dh * x[f];
      }
      gb2 += err;
    }
    for (let f = 0; f < F; f++)
      for (let j = 0; j < H; j++) {
        vW1[f][j] = momentum * vW1[f][j] + lr * (gW1[f][j] / m + l2 * W1[f][j]);
        W1[f][j] -= vW1[f][j];
      }
    for (let j = 0; j < H; j++) {
      vW2[j] = momentum * vW2[j] + lr * (gW2[j] / m + l2 * W2[j]);
      W2[j] -= vW2[j];
      vb1[j] = momentum * vb1[j] + lr * (gb1[j] / m);
      b1[j] -= vb1[j];
    }
    vb2 = momentum * vb2 + lr * (gb2 / m);
    b2 -= vb2;
  }
  const move = (i: number) => b[i + k].c / b[i + 1].o - 1;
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
    w: W2,
  };
}
