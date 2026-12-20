export type Bar = {
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
};
export const base = {
  BTC: 96532,
  ETH: 3220,
  SOL: 158,
  XRP: 2.35,
  DOGE: 0.38,
  ADA: 1.02,
  AVAX: 42.5,
  LINK: 25.6,
  DOT: 7.4,
  TRX: 0.26,
  LTC: 108,
  BCH: 545,
  NEAR: 5.9,
  APT: 9.6,
  ARB: 0.82,
  OP: 1.95,
  SUI: 4.3,
  SEI: 0.48,
  INJ: 24.5,
  TIA: 5.6,
  ATOM: 6.7,
  UNI: 13.8,
  AAVE: 320,
  PEPE: 0.000021,
  SHIB: 0.000023,
  TON: 5.5,
  TRUMP: 28.4,
};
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
const MAX_BARS = 2000000;
function validBar(row: number[], prev: number) {
  const [time, o, h, l, c, v] = row;
  const t = time < 1e12 ? time * 1000 : time;
  return !(
    ![t, o, h, l, c, v].every(Number.isFinite) ||
    t < 1e12 ||
    t > Date.now() - 60000 ||
    t % 60000 ||
    Math.min(o, h, l, c) <= 0 ||
    v < 0 ||
    h < Math.max(o, c) ||
    l > Math.min(o, c) ||
    (prev && t - prev !== 60000)
  );
}
export function parse(rows: number[][]) {
  if (rows.length < 500 || rows.length > MAX_BARS)
    throw Error("Потрібно від 500 до 2 000 000 хвилинних свічок.");
  let prev = 0;
  return rows.map((row, i) => {
    if (!validBar(row, prev))
      throw Error(
        `Помилка у свічці ${i + 1}. Перевірте OHLCV, порядок та інтервал 1 хв без пропусків.`,
      );
    prev = row[0] < 1e12 ? row[0] * 1000 : row[0];
    const [t, o, h, l, c, v] = [
      prev,
      row[1],
      row[2],
      row[3],
      row[4],
      row[5],
    ];
    return { t, o, h, l, c, v };
  });
}
// Довга історія: дозволяє пропуски в часі, повертає найдовшу
// безперервну ділянку (модель працює з рівними інтервалами 1 хв).
export function parseLong(rows: number[][]) {
  if (rows.length < 500)
    throw Error("Потрібно щонайменше 500 хвилинних свічок.");
  const all: Bar[] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!validBar(row, 0))
      throw Error(`Помилка у свічці ${i + 1}. Перевірте OHLCV-дані.`);
    all.push({
      t: row[0] < 1e12 ? row[0] * 1000 : row[0],
      o: row[1],
      h: row[2],
      l: row[3],
      c: row[4],
      v: row[5],
    });
  }
  let segStart = 0,
    bestStart = 0,
    bestLen = 0;
  for (let i = 1; i <= all.length; i++) {
    if (i === all.length || all[i].t - all[i - 1].t !== 60000) {
      const len = i - segStart;
      if (len > bestLen) {
        bestLen = len;
        bestStart = segStart;
      }
      segStart = i;
    }
  }
  if (bestLen < 500)
    throw Error(
      `Найдовша безперервна ділянка — ${bestLen} свічок, потрібно щонайменше 500.`,
    );
  return { bars: all.slice(bestStart, bestStart + bestLen), total: all.length };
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
  stop: number;
  tp: number;
};
const WARM = 30;
const F = 21;
const H = 10;
const sig = (o: number) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, o))));
export function fit(b: Bar[], cfg: Config) {
  const n = b.length,
    k = cfg.horizon,
    split = Math.floor(n * 0.75),
    fast = ema(b, 9),
    slow = ema(b, 21);
  // ознаки зберігаємо колонками Float32 — вміщує мільйони свічок
  const cols: Float32Array[] = Array.from(
    { length: F },
    () => new Float32Array(n),
  );
  const atrs = new Float32Array(n);
  const f = new Array(F).fill(0);
  let rsi = 50;
  for (let i = WARM; i < n; i++) {
    const { o, h, l, c, v, t } = b[i];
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
    atrs[i] = atr / 14;
    const range = h - l || 1;
    const hour = new Date(t).getUTCHours() + new Date(t).getUTCMinutes() / 60;
    f[0] = 1;
    const lags = [1, 2, 3, 5, 8, 13, 21];
    for (let j = 0; j < 7; j++) f[1 + j] = c / b[i - lags[j]].c - 1;
    f[8] = fast[i] / slow[i] - 1;
    f[9] = (fast[i] - fast[i - 3]) / c;
    f[10] = rsi / 100;
    f[11] = short ? shortUp / short : 0.5;
    f[12] = (c - o) / range;
    f[13] = (h - Math.max(o, c)) / range;
    f[14] = (Math.min(o, c) - l) / range;
    f[15] = (v * 20) / (vol || 1) - 1;
    f[16] = Math.sqrt(sq / 10);
    f[17] = atrs[i] / c;
    f[18] = hi > lo ? (c - lo) / (hi - lo) : 0.5;
    f[19] = Math.sin((2 * Math.PI * hour) / 24);
    f[20] = Math.cos((2 * Math.PI * hour) / 24);
    for (let j = 0; j < F; j++) cols[j][i] = f[j];
  }
  const end = split - k;
  for (let j = 1; j < F; j++) {
    const col = cols[j];
    let sum = 0,
      sq = 0;
    for (let i = WARM; i < end; i++) {
      sum += col[i];
      sq += col[i] * col[i];
    }
    const avg = sum / (end - WARM),
      sd = Math.sqrt(Math.max(1e-14, sq / (end - WARM) - avg ** 2));
    for (let i = WARM; i < n; i++)
      col[i] = Math.min(5, Math.max(-5, (col[i] - avg) / sd));
  }
  // навчальна вибірка: не більше 30 000 рівномірних індексів
  const count = end - WARM,
    step = count > 30000 ? Math.ceil(count / 30000) : 1,
    m = Math.floor((count + step - 1) / step),
    idx = new Int32Array(m);
  for (let j = 0; j < m; j++) idx[j] = WARM + j * step;
  // маленька нейромережа: 1 прихований шар (tanh) + сигмоїдний вихід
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
  const hAct = new Array(H),
    gW1: number[][] = Array.from({ length: F }, () => Array(H).fill(0)),
    gb1 = Array(H).fill(0),
    gW2 = Array(H).fill(0);
  const hidden = (i: number) => {
    for (let j = 0; j < H; j++) {
      let sum = b1[j];
      for (let f = 0; f < F; f++) sum += cols[f][i] * W1[f][j];
      hAct[j] = Math.tanh(sum);
    }
    return hAct;
  };
  const prob = (i: number) => {
    const h = hidden(i);
    let o = b2;
    for (let j = 0; j < H; j++) o += W2[j] * h[j];
    return sig(o);
  };
  const lr = 0.12,
    momentum = 0.9,
    l2 = 2e-4;
  for (let e = 0; e < cfg.epochs; e++) {
    for (let f = 0; f < F; f++) gW1[f].fill(0);
    gb1.fill(0);
    gW2.fill(0);
    let gb2 = 0;
    for (let q = 0; q < m; q++) {
      const i = idx[q],
        h = hidden(i);
      let o = b2;
      for (let j = 0; j < H; j++) o += W2[j] * h[j];
      const err = sig(o) - (b[i + k].c / b[i + 1].o - 1 > 0 ? 1 : 0);
      for (let j = 0; j < H; j++) {
        gW2[j] += err * h[j];
        const dh = err * W2[j] * (1 - h[j] * h[j]);
        gb1[j] += dh;
        for (let f = 0; f < F; f++) gW1[f][j] += dh * cols[f][i];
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
  // бектест: вихід за стопом, тейком або часом — що спрацює раніше
  let hits = 0,
    trades = 0,
    wins = 0,
    stops = 0,
    tps = 0,
    timed = 0,
    equity = 1,
    peak = 1,
    dd = 0,
    ups = 0;
  const log = [];
  for (let i = split; i + k < n; i += k) {
    const p = prob(i),
      up = p >= 0.5,
      d = b[i + k].c / b[i + 1].o - 1,
      confidence = 100 * Math.max(p, 1 - p),
      hit = up === d > 0;
    if (hit) hits++;
    if (d > 0) ups++;
    const active = confidence >= cfg.threshold;
    const entry = b[i + 1].o,
      a = atrs[i],
      stop = up ? entry - cfg.stop * a : entry + cfg.stop * a,
      tp = up ? entry + cfg.tp * a : entry - cfg.tp * a;
    let exit = b[i + k].c,
      kind: "stop" | "tp" | "time" = "time";
    for (let j = i + 1; j <= i + k; j++) {
      const bar = b[j];
      if (up ? bar.l <= stop : bar.h >= stop) {
        exit = stop;
        kind = "stop";
        break;
      }
      if (up ? bar.h >= tp : bar.l <= tp) {
        exit = tp;
        kind = "tp";
        break;
      }
    }
    const net =
      (up ? exit / entry - 1 : 1 - exit / entry) -
      (2 * (cfg.fee + cfg.slip)) / 100;
    if (active) {
      trades++;
      if (net > 0) wins++;
      if (kind === "stop") stops++;
      else if (kind === "tp") tps++;
      else timed++;
      equity *= 1 + net;
      peak = Math.max(peak, equity);
      dd = Math.max(dd, 1 - equity / peak);
    }
    log.push({
      t: b[i + 1].t,
      price: entry,
      close: b[i + k].c,
      exit,
      kind,
      stop,
      tp,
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
    stops,
    tps,
    timed,
    net: (equity - 1) * 100,
    dd: dd * 100,
    acc: (hits / log.length) * 100,
    baseline: (100 * Math.max(ups, log.length - ups)) / log.length,
    p: prob(n - 1),
    rsi,
    atr: atrs[n - 1],
    fast: fast[n - 1],
    slow: slow[n - 1],
    split,
    w: W2,
  };
}
