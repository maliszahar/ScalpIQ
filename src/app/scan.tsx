"use client";
import { useEffect, useRef, useState } from "react";
import { Bar, Config, demo, fit, parse } from "./engine";
import { Chart, num, sign, time } from "./chart";
import {
  ScanSearch,
  Sparkles,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  AlertTriangle,
  RefreshCw,
  Info,
  Download,
  BrainCircuit,
  Clock3,
  ChevronRight,
  ChevronDown,
  Target,
  ShieldAlert,
  LogIn,
  X,
} from "lucide-react";

type Hist = {
  t: number;
  up: boolean;
  conf: number;
  hit: boolean;
  net: number;
  active: boolean;
};
type Lite = {
  conf: number;
  up: boolean;
  acc: number;
  baseline: number;
  net: number;
  trades: number;
  wins: number;
  stops: number;
  tps: number;
  timed: number;
  atr: number;
  end: number;
  n: number;
  hist: Hist[];
};
type Row = {
  s: string;
  b: string;
  p: number;
  c: number;
  q: number;
  h: number;
  l: number;
  live: boolean;
  status: "" | "wait" | "ok" | "err";
  res?: Lite;
};
const clamp = (v: number) => Math.min(1, Math.max(0, v));
function scores(r: Row) {
  const liq = clamp((Math.log10(Math.max(r.q, 1)) - 5) / 3);
  const rng = r.l > 0 ? (r.h / r.l - 1) * 100 : 0;
  const vols = rng < 1 ? rng : rng <= 6 ? 1 : Math.max(0, 1 - (rng - 6) / 10);
  let edge = 0.15;
  if (r.res && r.res.trades > 0) {
    const skill = clamp((r.res.acc - r.res.baseline) / 12);
    const profit = clamp(r.res.net / 3);
    edge = clamp(0.05 + 0.4 * skill + 0.55 * profit);
  }
  return {
    liq,
    vols,
    edge,
    rng,
    total: 100 * (0.3 * liq + 0.3 * vols + 0.4 * edge),
  };
}
const usd = (v: number) =>
  v >= 1e9
    ? num(v / 1e9, 2) + " млрд"
    : v >= 1e6
      ? num(v / 1e6, 1) + " млн"
      : num(v / 1e3, 0) + " тис";
const price = (p: number) => num(p, p >= 100 ? 2 : p >= 1 ? 4 : 6);
function h32(s: string) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return Math.abs(h);
}
const DEMO_LIST =
  "BTC ETH SOL XRP DOGE ADA AVAX LINK DOT TRX LTC BCH NEAR APT ARB OP SUI SEI INJ TIA RUNE ATOM UNI AAVE MKR LDO ALGO ICP FIL HBAR VET GRT SAND MANA AXS GALA CHZ ENS CRV SNX COMP ZRX BAT ZIL ONE IOTA KAVA ROSE FTM EGLD THETA".split(
    " ",
  );
function demoRows(): Row[] {
  return DEMO_LIST.map((b) => {
    const h = h32(b);
    const q = 2e5 * 10 ** (h % 5.2);
    return {
      s: b + "USDT",
      b,
      p: 0.04 + ((h >> 3) % 60000) / 100,
      c: ((h >> 5) % 1600) / 100 - 8,
      q,
      h: 0,
      l: 0,
      live: false,
      status: "" as const,
    };
  }).map((r) => {
    const rng = 0.4 + (h32(r.b + "r") % 1200) / 100;
    const mid = r.p;
    return { ...r, h: mid * (1 + rng / 200), l: mid * (1 - rng / 200) };
  });
}
function lite(res: ReturnType<typeof fit>, bars: Bar[]): Lite {
  return {
    conf: 100 * Math.max(res.p, 1 - res.p),
    up: res.p >= 0.5,
    acc: res.acc,
    baseline: res.baseline,
    net: res.net,
    trades: res.trades,
    wins: res.wins,
    stops: res.stops,
    tps: res.tps,
    timed: res.timed,
    atr: res.atr,
    end: bars[bars.length - 1].t,
    n: res.log.length,
    hist: res.log.slice(0, 25).map((v) => ({
      t: v.t,
      up: v.up,
      conf: v.confidence,
      hit: v.hit,
      net: v.net,
      active: v.active,
    })),
  };
}
function Fold({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: React.ReactNode;
}) {
  const [open, toggle] = useState(false);
  return (
    <section className="fold">
      <button className="foldhead" onClick={() => toggle(!open)}>
        {open ? <ChevronDown /> : <ChevronRight />}
        <b>{title}</b>
        {hint && <span className="mini">{hint}</span>}
      </button>
      {open && <div className="foldbody">{children}</div>}
    </section>
  );
}
const SCOPES = [
  ["5", "Модель: топ-5"],
  ["10", "Модель: топ-10"],
  ["15", "Модель: топ-15"],
  ["25", "Модель: топ-25"],
  ["50", "Модель: топ-50"],
  ["all", "Модель: усі монети"],
] as const;
export default function Scan({
  cfg,
  onPick,
  onGuide,
}: {
  cfg: Config;
  onPick: (b: string, live: boolean, price: number) => void;
  onGuide: () => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false),
    [prog, setProg] = useState({ done: 0, total: 0 }),
    [err, setErr] = useState(""),
    [scope, setScope] = useState<string>("15"),
    [last, setLast] = useState<"live" | "demo">("live"),
    [seen, setSeen] = useState(0),
    [sel, setSel] = useState(""),
    [selBars, setSelBars] = useState<Bar[] | null>(null),
    [next, setNext] = useState(0),
    [query, setQuery] = useState("");
  const cancel = useRef(false);
  const cache = useRef<Map<string, Bar[]>>(new Map());

  async function fetchBars(r: Row) {
    if (cache.current.has(r.s)) {
      setSelBars(cache.current.get(r.s)!);
      return;
    }
    setSelBars(null);
    try {
      let bars: Bar[];
      if (r.live) {
        const kr = await fetch("/api/market?symbol=" + r.b);
        if (!kr.ok) throw Error();
        bars = parse(await kr.json());
      } else
        bars = demo(r.b, r.p, clamp((r.h / r.l - 1) * 20) + 0.4);
      cache.current.set(r.s, bars);
      if (cache.current.size > 30) {
        const first = cache.current.keys().next().value;
        if (first) cache.current.delete(first);
      }
      setSelBars(bars);
    } catch {
      setSelBars([]);
    }
  }
  function selectRow(r: Row) {
    setSel(r.s);
    fetchBars(r);
  }

  async function run(mode: "live" | "demo") {
    setBusy(true);
    setErr("");
    setProg({ done: 0, total: 0 });
    cancel.current = false;
    try {
      let base: Row[];
      if (mode === "live") {
        const r = await fetch("/api/scan");
        if (!r.ok)
          throw Error(
            "Binance недоступний. Перевірте інтернет або скористайтеся демо-сканом. Дані не змінено.",
          );
        const data = await r.json();
        base = (data.rows as Array<Omit<Row, "live" | "status">>).map((t) => ({
          ...t,
          live: true,
          status: "" as const,
        }));
        setSeen(data.total ?? base.length);
      } else {
        base = demoRows();
        setSeen(base.length);
      }
      if (!base.length) throw Error("Binance не повернув пар. Спробуйте пізніше.");
      setLast(mode);
      cache.current.clear();
      setRows(base);
      const ranked = [...base]
        .sort((a, b) => scores(b).total - scores(a).total)
        .map((r) => r.s);
      const queue =
        scope === "all" ? base.map((r) => r.s) : ranked.slice(0, +scope);
      setProg({ done: 0, total: queue.length });
      let done = 0,
        qi = 0;
      const worker = async () => {
        while (qi < queue.length && !cancel.current) {
          const sym = queue[qi++];
          setRows((rs) =>
            rs.map((x) => (x.s === sym ? { ...x, status: "wait" } : x)),
          );
          try {
            let bars: Bar[];
            if (mode === "live") {
              const kr = await fetch("/api/market?symbol=" + sym.slice(0, -4));
              if (!kr.ok) throw Error();
              bars = parse(await kr.json());
            } else {
              const row = base.find((x) => x.s === sym)!;
              bars = demo(row.b, row.p, clamp((row.h / row.l - 1) * 20) + 0.4);
            }
            const l = lite(fit(bars, cfg), bars);
            setRows((rs) =>
              rs.map((x) =>
                x.s === sym ? { ...x, status: "ok", res: l } : x,
              ),
            );
          } catch {
            setRows((rs) =>
              rs.map((x) => (x.s === sym ? { ...x, status: "err" } : x)),
            );
          }
          done++;
          setProg({ done, total: queue.length });
        }
      };
      await Promise.all(Array.from({ length: 5 }, worker));
      if (!cancel.current) {
        const first = [...base]
          .sort((a, b) => scores(b).total - scores(a).total)[0];
        if (first) selectRow(first);
        if (mode === "live") setNext(60);
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function refreshTickers() {
    try {
      const r = await fetch("/api/scan");
      if (!r.ok) return;
      const data = await r.json();
      setRows((rs) =>
        rs.map((x) => {
          const t = (data.rows as Row[]).find((y) => y.s === x.s);
          return t ? { ...x, p: t.p, c: t.c, q: t.q, h: t.h, l: t.l } : x;
        }),
      );
      setSeen(data.total ?? seen);
    } catch {
      /* тихо: ціни просто залишаться старими */
    }
    setNext(60);
  }

  // зворотний відлік до оновлення цін (як на сканері ринку)
  useEffect(() => {
    if (!next || last !== "live") return;
    const id = setTimeout(
      () => {
        if (next > 1) setNext(next - 1);
        else refreshTickers();
      },
      1000,
    );
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [next, last]);

  function exportCsv() {
    const header = [
      "pair",
      "price",
      "change_24h_pct",
      "volume_24h_usd",
      "range_pct",
      "prediction",
      "confidence_pct",
      "test_acc_pct",
      "baseline_pct",
      "edge_pp",
      "signals",
      "wins",
      "losses",
      "net_after_costs_pct",
      "liquidity",
      "volatility",
      "edge_model",
      "score",
    ];
    const lines = sorted.map(({ r, sc }) =>
      [
        r.s,
        r.p,
        r.c,
        r.q,
        sc.rng,
        r.res ? (r.res.up ? "up" : "down") : "",
        r.res ? r.res.conf : "",
        r.res ? r.res.acc : "",
        r.res ? r.res.baseline : "",
        r.res ? r.res.acc - r.res.baseline : "",
        r.res ? r.res.trades : "",
        r.res ? r.res.wins : "",
        r.res ? r.res.trades - r.res.wins : "",
        r.res ? r.res.net : "",
        sc.liq,
        sc.vols,
        sc.edge,
        sc.total,
      ].join(","),
    );
    const a = document.createElement("a");
    a.download = "scalpiq-scan.csv";
    a.href = URL.createObjectURL(
      new Blob(["\ufeff" + [header.join(","), ...lines].join("\n")], {
        type: "text/csv",
      }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  const sorted = rows
    .filter((r) => r.b.includes(query.trim().toUpperCase()))
    .map((r) => ({ r, sc: scores(r) }))
    .sort((a, b) => b.sc.total - a.sc.total);
  const selR = rows.find((x) => x.s === sel);
  const res = selR?.res;
  const analysed = rows.filter((r) => r.res);
  const totTrades = analysed.reduce((a, r) => a + r.res!.trades, 0);
  const totWins = analysed.reduce((a, r) => a + r.res!.wins, 0);
  const totForecasts = analysed.reduce((a, r) => a + r.res!.n, 0) || 1;
  const wAcc =
    analysed.reduce((a, r) => a + r.res!.acc * r.res!.n, 0) / totForecasts;
  const wBase =
    analysed.reduce((a, r) => a + r.res!.baseline * r.res!.n, 0) / totForecasts;
  const profitCoins = analysed.filter((r) => r.res!.net > 0).length;
  const avgNet = analysed.length
    ? analysed.reduce((a, r) => a + r.res!.net, 0) / analysed.length
    : 0;
  const edge = wAcc - wBase;
  const verdict =
    edge >= 5
      ? {
          t: "Добра перевага: модель суттєво краща за базовий рівень на цих парах.",
          cls: "good",
        }
      : edge >= 2
        ? {
            t: "Слабка перевага над базовим рівнем — щось модель вгадує, але ненадійно.",
            cls: "mid",
          }
        : edge >= 0
          ? {
              t: "Перевага мінімальна — модель майже не краща за випадковість.",
              cls: "mid",
            }
          : {
              t: "Модель гірша за базовий рівень — цим сигналам не варто довіряти.",
              cls: "bad",
            };
  const top50 = analysed
    .filter((r) => r.res!.trades >= 3)
    .map((r) => ({ r, e: r.res!.acc - r.res!.baseline }))
    .sort((a, b) => b.e - a.e || b.r.res!.net - a.r.res!.net)
    .slice(0, 50);

  // параметри плану для обраної пари
  const entry = selR?.p ?? 0,
    sigActive = res ? res.conf >= cfg.threshold : false,
    stop = res
      ? res.up
        ? entry - cfg.stop * res.atr
        : entry + cfg.stop * res.atr
      : 0,
    target = res
      ? res.up
        ? entry + cfg.tp * res.atr
        : entry - cfg.tp * res.atr
      : 0,
    growth = res ? (res.up ? res.conf : 100 - res.conf) : 0;

  return (
    <section className="card prose scan">
      <div className="row scanhead">
        <h2>
          <ScanSearch />
          Сканер ринку
          <span className="spot">Binance Spot</span>
        </h2>
        <div className="scanbar">
          {next > 0 && last === "live" && (
            <span className="mini">
              <Clock3 /> Оновлення через {next} с
            </span>
          )}
          <button
            className="outline"
            disabled={busy || last !== "live" || !rows.length}
            onClick={refreshTickers}
            title="Оновити ціни"
          >
            <RefreshCw />
            Оновити
          </button>
          <button className="cta" disabled={busy} onClick={() => run("live")}>
            {busy ? <RefreshCw className="spin" /> : <ScanSearch />}
            {busy ? "Сканування…" : "Сканувати Binance"}
          </button>
          <button
            className="outline"
            disabled={busy}
            onClick={() => run("demo")}
            title="Синтетичні дані, щоб побачити як працює сканер"
          >
            <Sparkles />
            Демо-скан
          </button>
          <label className="window">
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value)}
              aria-label="Глибина аналізу"
              disabled={busy}
            >
              {SCOPES.map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button
            className="outline"
            disabled={!sorted.length}
            onClick={exportCsv}
            title="Зберегти таблицю сканера у CSV"
          >
            <Download />
            CSV
          </button>
          {busy && (
            <button className="outline" onClick={() => (cancel.current = true)}>
              <X />
              Скасувати
            </button>
          )}
        </div>
      </div>
      {busy && prog.total > 0 && (
        <>
          <div className="progress">
            <i
              style={{ width: `${(100 * prog.done) / prog.total}%` }}
            />
          </div>
          <p className="mini">
            Нейромережа аналізує пари: {prog.done}/{prog.total}
            {scope === "all" ? " (усі монети)" : ""} · кожна пара отримує
            прогноз, історію сигналів і результат після витрат.
          </p>
        </>
      )}
      {err && <div className="red">{err}</div>}

      <div className="scanmain">
        <aside className="pairs">
          <div className="row">
            <h2>
              Торгові пари <span className="count">{rows.length || seen}</span>
            </h2>
            <span className="mini">USDT</span>
          </div>
          <input
            className="pairsearch"
            placeholder="Пошук монети…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <div className="pairhead">
            <span>Пара</span>
            <span>Ціна</span>
            <span>24 год</span>
            <span>Бал</span>
          </div>
          <div className="pairlist scroll">
            {sorted.map(({ r, sc }) => (
              <button
                key={r.s}
                className={"pairrow " + (sel === r.s ? "on" : "")}
                onClick={() => selectRow(r)}
                title={`Ліквідність ${num(sc.liq, 2)} · Волатильність ${num(sc.vols, 2)} · Edge моделі ${num(sc.edge, 2)} · Обсяг ${usd(r.q)} $`}
              >
                <span className={"coin " + r.b}>{r.b[0]}</span>
                <span className="pairname">
                  <b>{r.b}</b>
                  <small>/USDT</small>
                </span>
                <span className="pairprice">{price(r.p)}</span>
                <span className={r.c >= 0 ? "pos" : "neg"}>
                  {sign(r.c)}
                </span>
                <span className="score">
                  <span className="sbar">
                    <i
                      style={{
                        width: `${sc.total}%`,
                        background:
                          sc.total >= 65
                            ? "var(--green)"
                            : sc.total >= 45
                              ? "#e8c34a"
                              : "var(--red)",
                      }}
                    />
                  </span>
                  <b>{num(sc.total, 0)}</b>
                </span>
              </button>
            ))}
            {!rows.length && (
              <p className="mini">
                Натисніть «Сканувати Binance» або «Демо-скан», щоб побачити
                пари.
              </p>
            )}
          </div>
          <button className="minilink" onClick={onGuide}>
            <Info /> Як розраховується бал?
          </button>
        </aside>

        <div className="detail">
          {selR ? (
            <>
              <div className="detailhead">
                <span className={"coin " + selR.b}>{selR.b[0]}</span>
                <b>
                  {selR.b}/USDT
                </b>
                <span className="detailprice">{price(selR.p)}</span>
                <span className={selR.c >= 0 ? "pos" : "neg"}>
                  {sign(selR.c)} · 24 год
                </span>
                <button
                  className="outline"
                  title="Відкрити пару в Огляді"
                  onClick={() => onPick(selR.b, selR.live, selR.p)}
                >
                  <ArrowUpRight />
                  В Огляд
                </button>
              </div>
              {selBars && selBars.length > 0 ? (
                <Chart bars={selBars} />
              ) : (
                <div className="chartstub">
                  {selBars === null
                    ? "Завантаження графіка…"
                    : "Немає даних для графіка цієї пари."}
                </div>
              )}
              <div className="signalcard">
                <div className="row">
                  <h2>
                    <BrainCircuit />
                    ШІ-сигнал
                  </h2>
                  <span
                    className={
                      "pill " +
                      (res
                        ? sigActive
                          ? res.up
                            ? "up"
                            : "down"
                          : "wait"
                        : "wait")
                    }
                  >
                    {!res
                      ? "аналіз…"
                      : sigActive
                        ? res.up
                          ? "ВХІД LONG"
                          : "ВХІД SHORT"
                        : "Чекати"}
                  </span>
                </div>
                <div className="sigrow">
                  <div className="sigcell">
                    <LogIn /> Вхід
                    <b>{res ? price(entry) : "—"}</b>
                  </div>
                  <div className="sigcell">
                    <Target /> Ціль
                    <b className="green">{res ? price(target) : "—"}</b>
                  </div>
                  <div className="sigcell">
                    <ShieldAlert /> Стоп-лосс
                    <b className="red">{res ? price(stop) : "—"}</b>
                  </div>
                  <div className="sigcell">
                    <Clock3 /> Час виходу
                    <b>
                      {res
                        ? time(res.end + 60000 + cfg.horizon * 60000) + " UTC"
                        : "—"}
                    </b>
                  </div>
                </div>
                <p className="mini">
                  ScalpIQ · оцінка зростання {num(growth, 1)}% за{" "}
                  {cfg.horizon} хв. Поріг входу — {cfg.threshold}%.{" "}
                  {res
                    ? sigActive
                      ? "Рівень умов досягнуто, вхід підтверджено. Ставте стоп і ціль за рівнями."
                      : "Рівень умов не досягнуто, вхід не підтверджено."
                    : "Натисніть «Сканувати», щоб модель оцінила пару."}{" "}
                  {res &&
                    `Бектест пари: ${res.trades} сигналів, вгадано ${res.wins}, після витрат ${sign(res.net)}.`}
                </p>
              </div>
            </>
          ) : (
            <div className="chartstub">
              Оберіть пару зліва — тут з’являться графік і ШІ-сигнал.
            </div>
          )}
        </div>
      </div>

      <Fold
        title="Топ-50 монет, які модель вгадує"
        hint={
          analysed.length
            ? `перевага над базовим рівнем, пар із сигналами: ${top50.length}`
            : "запустіть скан"
        }
      >
        <div className="scroll">
          <table>
            <thead>
              <tr>
                {[
                  "#",
                  "Пара",
                  "Точність",
                  "Базова",
                  "Перевага",
                  "Сигналів",
                  "Вгадала / Промах",
                  "Після витрат",
                  "Зараз",
                ].map((t) => (
                  <th key={t}>{t}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {top50.map(({ r, e }, i) => (
                <tr key={r.s} onClick={() => selectRow(r)}>
                  <td>{i + 1}</td>
                  <td>
                    <b>{r.b}</b>
                    <span className="mini">/USDT</span>
                  </td>
                  <td>{num(r.res!.acc, 1)}%</td>
                  <td>{num(r.res!.baseline, 1)}%</td>
                  <td>
                    <span className={e >= 0 ? "pos" : "neg"}>
                      {e >= 0 ? "+" : ""}
                      {num(e, 1)} п.п.
                    </span>
                  </td>
                  <td>{r.res!.trades}</td>
                  <td>
                    {r.res!.wins} / {r.res!.trades - r.res!.wins}
                  </td>
                  <td>
                    <span className={r.res!.net >= 0 ? "pos" : "neg"}>
                      {sign(r.res!.net)}
                    </span>
                  </td>
                  <td>
                    <span className={"pill " + (r.res!.up ? "up" : "down")}>
                      {r.res!.up ? <TrendingUp /> : <TrendingDown />}
                      {r.res!.up ? "Ріст" : "Падіння"}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mini">
          Рейтинг за перевагою точності над базовим рівнем («вгадує» = частка
          правильних напрямків вища за наївну). Парі з менш ніж 3 сигналами до
          рейтингу не потрапляють. Після витрат — симуляція з комісіями, стопом
          і тейком.
        </p>
      </Fold>

      <Fold
        title={`Історія прогнозів${selR ? " · " + selR.b + "/USDT" : ""}`}
        hint={res ? `${res.hist.length} останніх` : "оберіть пару"}
      >
        {res ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  {[
                    "Час (UTC)",
                    "Прогноз",
                    "Оцінка ШІ",
                    "Результат",
                    "Після витрат",
                  ].map((t) => (
                    <th key={t}>{t}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {res.hist.map((v) => (
                  <tr key={v.t}>
                    <td>{time(v.t)}</td>
                    <td>
                      <span className={v.up ? "green" : "red"}>
                        {v.up ? "Зростання" : "Зниження"}
                      </span>
                    </td>
                    <td>{num(v.conf, 1)}%</td>
                    <td>
                      <span className={v.hit ? "pos" : "neg"}>
                        {v.hit ? "Вірно" : "Хибно"}
                      </span>
                    </td>
                    <td>{v.active ? sign(v.net * 100) : "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mini">Оберіть пару та запустіть аналіз моделлю.</p>
        )}
      </Fold>

      <Fold
        title="Підсумок: усі сигнали, заробіток і збитки"
        hint={analysed.length ? `проаналізовано пар: ${analysed.length}` : ""}
      >
        <div className="stats">
          {[
            ["Проаналізовано пар", analysed.length],
            ["Усього сигналів", totTrades],
            ["Вгадано", totWins],
            ["Промахнуто", totTrades - totWins],
            [
              "Частка вдалих",
              totTrades ? num((totWins / totTrades) * 100, 1) + "%" : "—",
            ],
            ["Точність усереднена", num(wAcc, 1) + "%"],
            ["Базовий рівень", num(wBase, 1) + "%"],
            ["Перевага", num(edge, 1) + " п.п."],
            ["Сер. результат після витрат", sign(avgNet)],
            [
              "Пар із прибутком",
              analysed.length ? `${profitCoins} з ${analysed.length}` : "—",
            ],
          ].map(([s, v]) => (
            <div key={s}>
              {s}
              <strong>{v}</strong>
            </div>
          ))}
        </div>
        <div className={"verdict " + verdict.cls}>
          <b>Чи добре передбачує:</b> {verdict.t}
        </div>
        <p className="mini">
          «Вгадано/Промахнуто» — активні сигнали (впевненість ≥ {cfg.threshold}
          %) з бектесту кожної пари: прибуткова угода після комісій{" "}
          {num((cfg.fee + cfg.slip) * 2, 3)}% із стопом {cfg.stop}×ATR і тейком{" "}
          {cfg.tp}×ATR. Це оцінка історичної якості сигналів, а не гарантія
          майбутнього прибутку.
        </p>
      </Fold>
    </section>
  );
}
