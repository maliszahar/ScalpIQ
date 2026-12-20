"use client";
import { useState } from "react";
import { Config, demo, fit, parse } from "./engine";
import { num, sign } from "./chart";
import {
  ScanSearch,
  Sparkles,
  TrendingUp,
  TrendingDown,
  ArrowUpRight,
  Trophy,
  AlertTriangle,
  RefreshCw,
  Info,
  Download,
} from "lucide-react";

type Lite = {
  conf: number;
  up: boolean;
  acc: number;
  baseline: number;
  net: number;
  trades: number;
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
  return { liq, vols, edge, rng, total: 100 * (0.3 * liq + 0.3 * vols + 0.4 * edge) };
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
// синтетичні дані для демо-скану: назви реальні, числа — вигадані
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
export default function Scan({
  cfg,
  onPick,
}: {
  cfg: Config;
  onPick: (b: string, live: boolean, price: number) => void;
}) {
  const [rows, setRows] = useState<Row[]>([]);
  const [busy, setBusy] = useState(false),
    [prog, setProg] = useState({ done: 0, total: 0 }),
    [err, setErr] = useState(""),
    [deep, setDeep] = useState(15),
    [filter, setFilter] = useState("all"),
    [last, setLast] = useState<"live" | "demo">("live"),
    [seen, setSeen] = useState(0);

  async function run(mode: "live" | "demo") {
    setBusy(true);
    setErr("");
    setProg({ done: 0, total: 0 });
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
      setRows(base);
      const queue = [...base]
        .sort((a, b) => scores(b).total - scores(a).total)
        .slice(0, deep)
        .map((r) => r.s);
      setProg({ done: 0, total: queue.length });
      for (const sym of queue) {
        setRows((rs) =>
          rs.map((x) => (x.s === sym ? { ...x, status: "wait" } : x)),
        );
        await new Promise((r) => setTimeout(r, 0));
        try {
          let bars;
          if (mode === "live") {
            const kr = await fetch("/api/market?symbol=" + sym.slice(0, -4));
            if (!kr.ok) throw Error();
            bars = parse(await kr.json());
          } else {
            const row = base.find((x) => x.s === sym)!;
            bars = demo(row.b, row.p, clamp((row.h / row.l - 1) * 20) + 0.4);
          }
          const res = fit(bars, cfg);
          const lite: Lite = {
            conf: 100 * Math.max(res.p, 1 - res.p),
            up: res.p >= 0.5,
            acc: res.acc,
            baseline: res.baseline,
            net: res.net,
            trades: res.trades,
          };
          setRows((rs) =>
            rs.map((x) => (x.s === sym ? { ...x, status: "ok", res: lite } : x)),
          );
        } catch {
          setRows((rs) =>
            rs.map((x) => (x.s === sym ? { ...x, status: "err" } : x)),
          );
        }
        setProg((p) => ({ done: p.done + 1, total: p.total }));
      }
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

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
      "net_after_costs_pct",
      "liquidity",
      "volatility",
      "edge",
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
    .filter((r) => filter !== "model" || r.res)
    .map((r) => ({ r, sc: scores(r) }))
    .sort((a, b) => b.sc.total - a.sc.total);
  const withModel = sorted.filter((x) => x.r.res);
  const picks = (withModel.length >= 3 ? withModel : sorted).slice(0, 3);

  return (
    <section className="card prose scan">
      <div className="row">
        <h2>
          <ScanSearch />
          Сканер можливостей Binance
        </h2>
        <label className="window">
          <select
            value={deep}
            onChange={(e) => setDeep(+e.target.value)}
            aria-label="Глибина аналізу"
            disabled={busy}
          >
            {[5, 10, 15, 25, 50].map((v) => (
              <option key={v} value={v}>
                Модель на топ-{v}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p>
        Сканер переглядає <b>усі спот-пари USDT на Binance</b>, оцінює
        ліквідність, волатильність і проганяє нейромережу ScalpIQ на
        найперспективніших парах. Відповідь на питання «де зараз найбільший
        шанс заробити» — це статистична оцінка можливостей, а не гарантія.
      </p>
      <div className="scanbar">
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
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            aria-label="Фільтр пар"
          >
            <option value="all">Усі пари</option>
            <option value="model">Тільки з прогнозом</option>
          </select>
        </label>
        <button
          className="outline"
          disabled={!sorted.length}
          onClick={exportCsv}
          title="Зберегти таблицю сканера у CSV"
        >
          <Download />
          Скачати CSV
        </button>
        {seen > 0 && (
          <span className="mini">
            Проскановано пар з обсягом &gt; 100k $: {seen} · показано{" "}
            {sorted.length}
            {last === "demo" ? " · демо-дані" : ""}
          </span>
        )}
      </div>
      {busy && prog.total > 0 && (
        <>
          <div className="progress">
            <i style={{ width: `${(100 * prog.done) / prog.total}%` }} />
          </div>
          <p className="mini">
            Нейромережа аналізує пари: {prog.done}/{prog.total}. Кожна пара
            отримує прогноз, точність на тесті та результат після витрат.
          </p>
        </>
      )}
      {err && <div className="red">{err}</div>}
      {picks.length > 0 && (
        <div className="picks">
          {picks.map(({ r, sc }, i) => (
            <div className="pick" key={r.s}>
              <div className="row">
                <b>
                  {i === 0 && <Trophy />} {r.b}/USDT
                </b>
                <span className={"pill " + (sc.total >= 65 ? "up" : "wait")}>
                  {num(sc.total, 0)}/100
                </span>
              </div>
              <p>
                {r.res ? (
                  <>
                    Прогноз:{" "}
                    <b className={r.res.up ? "green" : "red"}>
                      {r.res.up ? "зростання" : "зниження"}
                    </b>{" "}
                    · впевненість {num(r.res.conf, 1)}% · тест{" "}
                    {num(r.res.acc, 1)}% (базова {num(r.res.baseline, 1)}%) ·
                    після витрат {sign(r.res.net)}
                  </>
                ) : (
                  <>
                    Ліквідність {num(sc.liq, 2)} · волатильність{" "}
                    {num(sc.vols, 2)} · модель ще не аналізувала пару.
                  </>
                )}
              </p>
              <button
                className="outline"
                onClick={() => onPick(r.b, r.live, r.p)}
              >
                <ArrowUpRight />
                Відкрити в Огляді
              </button>
            </div>
          ))}
        </div>
      )}
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Пара",
                "Ціна",
                "Зміна 24г",
                "Обсяг 24г",
                "Діапазон",
                "Прогноз ШІ",
                "Впевненість",
                "Точність тесту",
                "Після витрат",
                "Оцінка",
                "",
              ].map((t) => (
                <th key={t}>{t}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sorted.slice(0, 60).map(({ r, sc }) => (
              <tr key={r.s}>
                <td>
                  <b>{r.b}</b>
                  <span className="mini">/USDT</span>
                </td>
                <td>{price(r.p)}</td>
                <td>
                  <span className={r.c >= 0 ? "pos" : "neg"}>
                    {r.c >= 0 ? <TrendingUp /> : <TrendingDown />}
                    {sign(r.c)}
                  </span>
                </td>
                <td>{usd(r.q)} $</td>
                <td>{num(sc.rng, 1)}%</td>
                <td>
                  {r.res ? (
                    <span className={"pill " + (r.res.up ? "up" : "down")}>
                      {r.res.up ? <TrendingUp /> : <TrendingDown />}
                      {r.res.up ? "Ріст" : "Падіння"}
                    </span>
                  ) : r.status === "wait" ? (
                    <span className="pill wait">
                      <RefreshCw className="spin" />
                      аналіз…
                    </span>
                  ) : r.status === "err" ? (
                    <span className="pill wait" title="Мало даних або помилка">
                      н/д
                    </span>
                  ) : (
                    <span className="pill wait">—</span>
                  )}
                </td>
                <td>{r.res ? num(r.res.conf, 1) + "%" : "—"}</td>
                <td>
                  {r.res ? (
                    <>
                      {num(r.res.acc, 1)}%
                      <div className="mini">базова {num(r.res.baseline, 1)}%</div>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  {r.res ? (
                    <span className={r.res.net >= 0 ? "pos" : "neg"}>
                      {sign(r.res.net)}
                    </span>
                  ) : (
                    "—"
                  )}
                </td>
                <td>
                  <span
                    className="score"
                    title={`Ліквідність ${num(sc.liq, 2)} · Волатильність ${num(sc.vols, 2)} · Edge моделі ${num(sc.edge, 2)}`}
                  >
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
                </td>
                <td>
                  <button
                    className="outline"
                    title="Відкрити пару в Огляді"
                    onClick={() => onPick(r.b, r.live, r.p)}
                  >
                    <ArrowUpRight />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {!rows.length && !busy && (
        <p>
          Натисніть «Сканувати Binance», щоб переглянути всі пари, або
          «Демо-скан», щоб побачити як це працює на синтетичних даних.
        </p>
      )}
      <h3>
        <Info />
        Як читати оцінку
      </h3>
      <p>
        <b>Оцінка</b> = 30% ліквідність (обсяг торгів, щоб угоди не ковзали) +
        30% волатильність (діапазон 24г; для скальпінгу корисні пари з рухом
        1–6%, а не штиль і не хаос) + 40% edge моделі (перевага точності над
        базовим рівнем і результат симуляції після комісій).{" "}
        <b>Точність тесту</b> — на останніх 25% свічок, <b>після витрат</b> —
        симуляція з комісією {cfg.fee}% і спредом {cfg.slip}% за сторону.
      </p>
      <p className="mini">
        <AlertTriangle /> Сканер не є фінансовою порадою. Минулі результати не
        гарантують майбутніх. Перед реальними угодами перевірте ідею на новому
        періоді та в паперовому режимі.
      </p>
    </section>
  );
}
