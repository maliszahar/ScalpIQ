"use client";
import "./market.css";
import { useEffect, useMemo, useState, useRef } from "react";
import {
  LayoutDashboard,
  BrainCircuit,
  ChartNoAxesCombined,
  Database,
  ChevronDown,
  RefreshCw,
  Settings2,
  Info,
  TrendingUp,
  TrendingDown,
  History,
  Download,
  X,
  Check,
  ArrowUpRight,
  ArrowDownRight,
  Upload,
  Bitcoin,
  Clock3,
  SlidersHorizontal,
  Activity,
  ChevronLeft,
  ChevronRight,
  BookOpen,
  ScanSearch,
} from "lucide-react";
import {
  base,
  demo,
  fit,
  parse,
  parseLong,
  Config,
} from "./engine";
import { Chart, Meter, num, sign, time } from "./chart";
import Guide from "./guide";
import Scan from "./scan";
const defaults: Config = {
  horizon: 5,
  fee: 0.1,
  slip: 0.02,
  threshold: 60,
  epochs: 35,
  stop: 1.5,
  tp: 2.25,
};
const tabs = ["Огляд", "Сканер", "Навчання", "Бектест"];
const icons = [LayoutDashboard, ScanSearch, BrainCircuit, ChartNoAxesCombined];
const names = ["Демо", "Binance", "CSV", "Binance · історія"];
const windows = [1, 3, 5, 10, 15];
const historyDays = [
  [30, "30 днів"],
  [90, "90 днів"],
  [180, "180 днів"],
  [365, "1 рік"],
  [1095, "3 роки"],
] as const;
export default function Market() {
  const [coin, pair] = useState<string>("BTC"),
    [bars, load] = useState(() => demo("BTC")),
    [source, mode] = useState(0),
    [cfg, set] = useState(defaults),
    [draft, edit] = useState(defaults),
    [modal, show] = useState(""),
    [busy, wait] = useState(false),
    [err, warn] = useState(""),
    [page, go] = useState(0),
    [tab, view] = useState(0),
    [filter, choose] = useState("all"),
    [typed, find] = useState(""),
    [jOpen, setJOpen] = useState(true),
    [hist, setHist] = useState({ busy: false, done: 0, target: 0, days: 30 });
  const dialog = useRef<HTMLDialogElement>(null),
    file = useRef<HTMLInputElement>(null),
    cancel = useRef(false);
  const result = useMemo(() => fit(bars, cfg), [bars, cfg]);
  const {
    log,
    acc,
    net,
    dd,
    baseline,
    trades,
    stops,
    tps,
    timed,
    p,
    rsi,
    atr,
  } = result;
  const up = p >= 0.5,
    score = 100 * Math.max(p, 1 - p),
    current = bars.at(-1)!,
    stamp = current.t + 60000,
    period = bars.slice(-60),
    change = (current.c / period[0].o - 1) * 100;
  // торговий план: вхід за поточною ціною, стоп/тейк через ATR
  const entry = current.c,
    planStop = up ? entry - cfg.stop * atr : entry + cfg.stop * atr,
    planTp = up ? entry + cfg.tp * atr : entry - cfg.tp * atr,
    signal = score >= cfg.threshold,
    riskPct = (Math.abs(entry - planStop) / entry) * 100,
    rewardPct = (Math.abs(planTp - entry) / entry) * 100;
  function open(m: string) {
    warn("");
    if (m === "coin") find("");
    edit(cfg);
    show(m);
  }
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    go(0);
  }, [result, filter, tab]);
  async function changeSource(
    kind: number,
    symbol = coin,
    f?: File,
    price?: number,
  ) {
    wait(true);
    warn("");
    try {
      let next;
      if (kind === 1) {
        const r = await fetch("/api/market?symbol=" + symbol);
        if (!r.ok)
          throw Error(
            "Binance недоступний. Перевірте з’єднання або імпортуйте CSV. Дані не змінено.",
          );
        next = parse(await r.json());
      } else if (f) {
        if (f.size > 250000000)
          throw Error("Розмір файлу — до 250 МБ (3 роки 1-хвилинних свічок).");
        const lines = (await f.text()).trim().split(/\r?\n/);
        if (!/^\d/.test(lines[0])) lines.shift();
        next = parse(
          lines.map((line) =>
            line.split(/[,;]/).map((s) => (s.trim() ? Number(s) : NaN)),
          ),
        );
      } else next = demo(symbol, price);
      load(next);
      mode(kind);
      pair(symbol);
      show("");
      return true;
    } catch (e) {
      show("data");
      warn((e as Error).message);
      return false;
    } finally {
      wait(false);
    }
  }
  // завантаження тривалої історії Binance (до 3 років) сторінками по 1000 свічок
  async function loadHistory(days: number) {
    const target = days * 1440;
    cancel.current = false;
    setHist({ busy: true, done: 0, target, days });
    warn("");
    try {
      const pages: number[][][] = [];
      let endTime: number | undefined;
      let got = 0;
      while (got < target && !cancel.current) {
        const r = await fetch(
          `/api/market?symbol=${coin}&limit=1000${endTime ? `&endTime=${endTime}` : ""}`,
        );
        if (!r.ok)
          throw Error(
            "Binance недоступний. Перевірте з’єднання. Дані не змінено.",
          );
        const rows: number[][] = await r.json();
        if (!rows.length) break;
        pages.push(rows);
        got += rows.length;
        endTime = rows[0][0] - 1;
        setHist((s) => ({ ...s, done: s.done + rows.length }));
        if (rows.length < 1000) break;
        await new Promise((r) => setTimeout(r, 120));
      }
      if (cancel.current) {
        warn("Завантаження скасовано. Дані не змінено.");
        return;
      }
      const { bars: next, total } = parseLong(pages.reverse().flat());
      load(next);
      mode(3);
      pair(coin);
      show("");
      if (total > next.length)
        warn(
          `Завантажено ${total.toLocaleString("uk-UA")} свічок, використано найдовшу безперервну ділянку: ${next.length.toLocaleString("uk-UA")}.`,
        );
    } catch (e) {
      show("data");
      warn((e as Error).message);
    } finally {
      setHist((s) => ({ ...s, busy: false }));
    }
  }
  function downloadBars() {
    const a = document.createElement("a");
    a.download = coin + "-1m.csv";
    a.href = URL.createObjectURL(
      new Blob(
        [
          "timestamp,open,high,low,close,volume\n" +
            bars.map((b) => [b.t, b.o, b.h, b.l, b.c, b.v].join(",")).join("\n"),
        ],
        { type: "text/csv" },
      ),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  function csv() {
    const a = document.createElement("a");
    a.download = coin + "-test.csv";
    a.href = URL.createObjectURL(
      new Blob(
        [
          [
            "source,symbol,utc,horizon_min,open,close,direction,confidence_pct,correct,active,exit_price,exit_kind,stop,tp,net_pct",
            ...log.map((v) =>
              [
                names[source],
                coin,
                new Date(v.t).toISOString(),
                cfg.horizon,
                v.price,
                v.close,
                v.up ? "up" : "down",
                v.confidence,
                v.hit,
                v.active,
                v.exit,
                v.kind,
                v.stop,
                v.tp,
                v.active ? v.net * 100 : "",
              ].join(","),
            ),
          ].join("\n"),
        ],
        { type: "text/csv" },
      ),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  const rows = log.filter(
    (v) =>
      filter === "all" ||
      (filter === "active" ? v.active : filter === "hit" ? v.hit : !v.hit),
  );
  const count = tab === 3 ? 15 : 6;
  const selectWindow = (
    <label className="window">
      <select
        aria-label="Горизонт прогнозу"
        value={cfg.horizon}
        onChange={(e) => set({ ...cfg, horizon: +e.target.value })}
      >
        {windows.map((w) => (
          <option value={w} key={w}>
            {w} хв
          </option>
        ))}
      </select>
      <ChevronDown />
    </label>
  );
  const fields = (
    <>
      <label>
        Горизонт прогнозу
        <select
          value={draft.horizon}
          onChange={(e) => edit({ ...draft, horizon: +e.target.value })}
        >
          {windows.map((v) => (
            <option key={v} value={v}>
              {v} хв
            </option>
          ))}
        </select>
      </label>
      {(
        [
          ["epochs", "Епохи навчання", 1, 100, 1],
          ["threshold", "Поріг для симуляції, %", 50, 100, 1],
          ["stop", "Стоп-лосс, ×ATR", 0.2, 5, 0.1],
          ["tp", "Тейк-профіт, ×ATR", 0.2, 8, 0.1],
          ["fee", "Комісія за сторону, %", 0, 2, 0.001],
          ["slip", "Спред і прослизання за сторону, %", 0, 2, 0.001],
        ] as const
      ).map(([key, title, min, max, step]) => (
        <label key={key}>
          {title}
          <input
            type="number"
            required
            min={min}
            max={max}
            step={step}
            value={Number.isNaN(draft[key]) ? "" : draft[key]}
            onChange={(e) => edit({ ...draft, [key]: e.target.valueAsNumber })}
          />
        </label>
      ))}
    </>
  );
  const form = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        set({ ...draft });
        show("");
        view(3);
      }}
    >
      {fields}
      <button className="cta">
        <BrainCircuit />
        Навчити й перевірити
      </button>
    </form>
  );
  return (
    <>
      <header>
        <div className="wrap top">
          <button className="brand" onClick={() => view(0)}>
            <svg viewBox="0 0 38 36">
              <path
                fill="currentColor"
                d="M1 25L14 3h8L9 25zm11 7L28 4h8L20 32zm12 0 12-20v13l-4 7z"
              />
            </svg>
            Scalp<b>IQ</b>
          </button>
          <nav>
            {icons.map((Icon, i) => (
              <button
                key={i}
                className={tab === i ? "active" : ""}
                onClick={() => {
                  edit(cfg);
                  view(i);
                }}
              >
                <Icon />
                {tabs[i]}
              </button>
            ))}
          </nav>
          <button
            className="source"
            disabled={busy}
            onClick={() => open("data")}
          >
            <i className={source ? "connected" : ""} />
            {busy ? "Завантаження" : source ? names[source] : "Демо-дані"}
            <ChevronDown />
          </button>
          <button
            className="help"
            title="Інструкція: як учитися та користуватися"
            onClick={() => open("guide")}
          >
            <BookOpen />
            Інструкція
          </button>
          <button
            className="box"
            title="Параметри моделі"
            onClick={() => open("settings")}
          >
            <Settings2 />
          </button>
        </div>
      </header>
      <main className="wrap">
        <div className="ticker">
          <button className="pair" onClick={() => open("coin")}>
            <span className={"coin " + coin}>
              {coin === "BTC" ? <Bitcoin /> : coin === "ETH" ? "♦" : coin[0]}
            </span>
            {coin}
            <span>/USDT</span>
            <ChevronDown />
          </button>
          <div className="price">
            {num(current.c)}
            <small className={change >= 0 ? "pos" : "neg"}>
              {change >= 0 ? <ArrowUpRight /> : <ArrowDownRight />}
              {sign(change)}
            </small>
          </div>
          <div className="metrics">
            {[
              ["Макс. · 1г", Math.max(...period.map((x) => x.h))],
              ["Мін. · 1г", Math.min(...period.map((x) => x.l))],
              ["Обсяг · 1г", period.reduce((a, v) => a + v.v, 0)],
            ].map(([label, v]) => (
              <div key={label}>
                {label}
                <strong>
                  {num(+v)}
                  {String(label).startsWith("Об") ? " " + coin : ""}
                </strong>
              </div>
            ))}
          </div>
          <div className="stamp">
            <Clock3 />
            {time(stamp)} UTC
            <button
              className={busy ? "spin" : ""}
              title={source === 1 ? "Оновити котирування" : "Джерела даних"}
              disabled={busy}
              onClick={() => (source === 1 ? changeSource(1) : open("data"))}
            >
              {source === 1 ? <RefreshCw /> : <Database />}
            </button>
          </div>
        </div>
        <div className={tab === 1 ? "" : "hide"}>
          <Scan
            cfg={cfg}
            onPick={async (sym, live, p) => {
              if (await changeSource(live ? 1 : 0, sym, undefined, p)) view(0);
            }}
            onGuide={() => open("guide")}
          />
        </div>
        {tab === 0 ? (
          <div className="dashboard">
            <Chart bars={bars} />
            <section className="card forecast">
              <div className="bar">
                <h2>
                  <BrainCircuit />
                  Прогноз ШІ
                </h2>
                <button title="Про прогноз" onClick={() => open("info")}>
                  <Info />
                </button>
                {selectWindow}
              </div>
              <Meter value={score} shade={up ? "var(--green)" : "var(--red)"} />
              <div className={"trend " + (up ? "pos" : "neg")}>
                {up ? <TrendingUp /> : <TrendingDown />}
                {up ? "Зростання" : "Зниження"}
              </div>
              <div
                className={"plan " + (signal ? (up ? "up" : "down") : "wait")}
              >
                <div className="mini">ШІ-сигнал · Торговий план</div>
                <div className="signal">
                  {signal ? (
                    up ? (
                      <>
                        <TrendingUp /> ВХІД LONG
                      </>
                    ) : (
                      <>
                        <TrendingDown /> ВХІД SHORT
                      </>
                    )
                  ) : (
                    <>
                      <Clock3 /> ЧЕКАТИ
                    </>
                  )}
                </div>
                <div className="planrows">
                  <div>
                    Ціна входу (зараз)
                    <b>{num(entry)}</b>
                  </div>
                  <div>
                    Стоп-лосс · {cfg.stop}×ATR
                    <b className="red">
                      {num(planStop)} ({sign(-riskPct)})
                    </b>
                  </div>
                  <div>
                    Тейк-профіт · {cfg.tp}×ATR
                    <b className="green">
                      {num(planTp)} ({sign(rewardPct)})
                    </b>
                  </div>
                  <div>
                    Вихід за часом
                    <b>
                      {cfg.horizon} хв · до{" "}
                      {time(stamp + cfg.horizon * 60000)} UTC
                    </b>
                  </div>
                </div>
                <p className="mini">
                  {signal
                    ? `Сигнал активний: впевненість ${num(score, 1)}% ≥ порогу ${cfg.threshold}%. `
                    : `Сигналу немає: впевненість ${num(score, 1)}% нижча за поріг ${cfg.threshold}%. `}
                  Співвідношення ризик/прибуток — 1:
                  {num(cfg.tp / cfg.stop, 2)}. Ризикуйте не більше 1–2%
                  капіталу на угоду.
                </p>
                <button className="outline" onClick={() => open("guide")}>
                  <BookOpen /> Як це працює?
                </button>
              </div>
              <div className="indicators">
                <div>
                  RSI (14)<b>{num(rsi, 1)}</b>
                </div>
                <div>
                  Тренд EMA 9/21
                  <b className={result.fast >= result.slow ? "green" : "red"}>
                    {result.fast >= result.slow ? "Висхідний" : "Низхідний"}
                  </b>
                </div>
                <div>
                  Точність на тесті
                  <button title="Про точність" onClick={() => open("info")}>
                    <Info />
                  </button>
                  <b>{num(acc, 1)}%</b>
                </div>
              </div>
            </section>
          </div>
        ) : tab === 2 ? (
          <div className="dashboard training">
            <section className="card prose">
              <h2>
                <BrainCircuit />
                Локальне навчання
              </h2>
              <p>
                Нейромережа (1 прихований шар) починає з нульових ваг. Вона
                оцінює напрямок ціни через {cfg.horizon} хв за змінами ціни
                (лаги 1–21 хв), трендом EMA, RSI, формою свічки, обсягом,
                волатильністю, ATR і часом доби. Готові моделі та ключі API не
                потрібні.
              </p>
              <h3>
                {names[source]} · {coin}/USDT · {bars.length} свічок 1 хв
              </h3>
              <p>
                {new Date(bars[0].t)
                  .toISOString()
                  .slice(0, 16)
                  .replace("T", " ")}{" "}
                — {new Date(stamp).toISOString().slice(0, 16).replace("T", " ")}{" "}
                UTC
              </p>
              <div className="split" />
              <div className="row">
                <span>Навчання · {result.split}</span>Тест ·{" "}
                {bars.length - result.split}
              </div>
              <p>
                Перші 75% даних використовуються для підбору ваг і нормалізації,
                останні 25% — тільки для оцінки. Пропускаємо початковий розігрів
                і приклади, що перетинають межу тесту. Підбір налаштувань за
                результатами тесту потребує нової незалежної перевірки.
              </p>
              <button className="outline" onClick={() => open("data")}>
                <Upload />
                Змінити дані
              </button>
              <button className="outline" onClick={downloadBars}>
                <Download />
                Скачати дані (CSV)
              </button>
            </section>
            <section className="card prose">
              <h2>
                <SlidersHorizontal />
                Параметри
              </h2>
              {form}
            </section>
          </div>
        ) : tab === 3 ? (
          <section className="card prose">
            <div className="row">
              <h2>
                <Activity />
                Бектест · {cfg.horizon} хв
              </h2>
              <button className="outline" onClick={() => open("settings")}>
                <Settings2 />
                Параметри
              </button>
            </div>
            <div className="stats">
              {[
                ["Точність", num(acc, 1) + "%"],
                ["Частка більшого класу", num(baseline, 1) + "%"],
                ["Угоди", trades],
                [
                  "Прибуткові",
                  trades ? num((result.wins / trades) * 100, 1) + "%" : "—",
                ],
                ["Стопи", stops],
                ["Тейки", tps],
                ["За часом", timed],
                ["Після витрат", sign(net)],
                ["Макс. просадка", num(dd) + "%"],
              ].map(([s, v]) => (
                <div key={s}>
                  {s}
                  <strong>{v}</strong>
                </div>
              ))}
            </div>
            <p>
              Симуляція long/short без плеча на весь умовний капітал. Вхід за
              відкриттям наступної хвилини. Вихід — за стопом {cfg.stop}×ATR,
              тейк-профітом {cfg.tp}×ATR або через {cfg.horizon} хв, що
              спрацює раніше. Якщо стоп і тейк у межах однієї свічки — вважаємо
              стоп (консервативно). Поріг входу — {cfg.threshold}%. Витрати за
              повну угоду: {num((cfg.fee + cfg.slip) * 2, 3)}%. Затримки,
              доступність шорту та ліквідність не враховані. Точність рахується
              для всіх {log.length} прогнозів, не лише угод.
            </p>
          </section>
        ) : null}
        {(tab === 0 || tab === 3) && (
          <section className="card journal">
            <div className="bar">
              <h2
                className="toggle"
                title="Згорнути / розгорнути історію"
                onClick={() => setJOpen(!jOpen)}
              >
                {jOpen ? <ChevronDown /> : <ChevronRight />}
                <History />
                Історія прогнозів
              </h2>
              <label className="window">
                <select
                  value={filter}
                  onChange={(e) => choose(e.target.value)}
                  aria-label="Фільтр прогнозів"
                >
                  <option value="all">Усі прогнози</option>
                  <option value="active">Угоди</option>
                  <option value="hit">Правильні</option>
                  <option value="miss">Помилкові</option>
                </select>
                <ChevronDown />
              </label>
              <button title="Експорт CSV" className="box" onClick={csv}>
                <Download />
              </button>
            </div>
            {jOpen && (
            <div className="scroll">
              <table>
                <thead>
                  <tr>
                    {[
                      "Час (UTC)",
                      "Пара",
                      "Прогноз",
                      "Оцінка ШІ",
                      "Ціна входу",
                      "Ціна виходу",
                      "Результат",
                      ...(tab === 3 ? ["Після витрат"] : []),
                    ].map((t) => (
                      <th key={t}>{t}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {rows.slice(page * count, (page + 1) * count).map((v) => (
                    <tr key={v.t}>
                      <td title={new Date(v.t).toISOString()}>{time(v.t)}</td>
                      <td>{coin}/USDT</td>
                      <td>
                        <span className={v.up ? "green" : "red"}>
                          {v.up ? <TrendingUp /> : <TrendingDown />}
                          {v.up ? "Зростання" : "Зниження"}
                        </span>
                      </td>
                      <td>{num(v.confidence, 1)}%</td>
                      <td>{num(v.price)}</td>
                      <td>{num(v.close)}</td>
                      <td>
                        <span className={v.hit ? "pos" : "neg"}>
                          {v.hit ? <Check /> : <X />}
                          {v.hit ? "Вірно" : "Хибно"}
                        </span>
                      </td>
                      {tab === 3 && (
                        <td>{v.active ? sign(v.net * 100) : "—"}</td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            )}
            {jOpen && (
            <div className="pages">
              {!rows.length
                ? "Немає прогнозів"
                : `${page * count + 1}–${Math.min(rows.length, (page + 1) * count)} з ${rows.length}`}
              <button disabled={!page} onClick={() => go(page - 1)}>
                <ChevronLeft />
              </button>
              <button
                disabled={(page + 1) * count >= rows.length}
                onClick={() => go(page + 1)}
              >
                <ChevronRight />
              </button>
            </div>
            )}
          </section>
        )}
        <footer>
          {source ? `Зріз ${names[source]}` : "Синтетичні демо-дані"} ·{" "}
          {new Date(stamp).toISOString().slice(0, 10)} · Дослідницька модель, не
          торговий сигнал. <a href="/agent">Lumo ↗</a>
        </footer>
      </main>
      <dialog
        ref={dialog}
        className={modal === "guide" ? "wide" : ""}
        onCancel={() => show("")}
        onClick={(e) => {
          if (e.target === dialog.current) show("");
        }}
      >
        <div className="prose">
          <div className="row">
            <h2>
              {
                {
                  settings: "Параметри моделі",
                  data: "Джерело даних",
                  coin: "Торгова пара",
                  info: "Як читати прогноз",
                  guide: "Інструкція: як учитися",
                }[modal]
              }
            </h2>
            <button onClick={() => show("")}>
              <X />
            </button>
          </div>
          {modal === "data" && (
            <>
              <p>
                Пара: {coin}/USDT. Оберіть джерело для навчання й перевірки
                моделі.
              </p>
              {[
                "Синтетичне демо",
                "Binance · зріз останніх свічок",
                "Імпорт CSV з комп’ютера",
              ].map((t, i) => (
                <button
                  className="option"
                  disabled={busy}
                  key={i}
                  onClick={() =>
                    i === 2 ? file.current?.click() : changeSource(i)
                  }
                >
                  {i === 2 ? <Upload /> : <Database />}
                  {t}
                  {source === i && <Check />}
                </button>
              ))}
              <input
                hidden
                ref={file}
                type="file"
                accept=".csv"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) changeSource(2, coin, f);
                  e.target.value = "";
                }}
              />
              <p>
                CSV: timestamp,open,high,low,close,volume. Час Unix у секундах
                або мс. 500–2 000 000 закритих свічок по 1 хв від старих до
                нових (до 250 МБ). Файл обробляється у браузері. Binance
                оновлюється вручну.
              </p>
              <h3>Історія Binance для навчання</h3>
              <p>
                Завантажує до 3 років 1-хвилинних свічок {coin}/USDT прямо з
                Binance. 3 роки ≈ 1,6 млн свічок: кілька хвилин завантаження та
                ≈1 ГБ пам’яті браузера. Чим довша історія — тим чесніший
                бектест.
              </p>
              {hist.busy ? (
                <>
                  <div className="progress">
                    <i
                      style={{
                        width: `${Math.min(100, (100 * hist.done) / hist.target)}%`,
                      }}
                    />
                  </div>
                  <p className="mini">
                    Завантажено {hist.done.toLocaleString("uk-UA")} з{" "}
                    {hist.target.toLocaleString("uk-UA")} свічок. Не
                    закривайте вікно…
                  </p>
                  <button
                    className="outline"
                    onClick={() => (cancel.current = true)}
                  >
                    <X /> Скасувати
                  </button>
                </>
              ) : (
                <div className="scanbar">
                  {historyDays.map(([d, label]) => (
                    <button
                      key={d}
                      className="outline"
                      disabled={busy}
                      onClick={() => loadHistory(d)}
                    >
                      <Download />
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {busy && "Завантаження…"}
              {err && <div className="red">{err}</div>}
              <button className="outline" onClick={downloadBars}>
                <Download />
                Скачати завантажені свічки ({bars.length.toLocaleString("uk-UA")}
                ) у CSV
              </button>
            </>
          )}
          {modal === "coin" && (
            <>
              <p>
                Працює з <b>будь-якою парою Binance</b>. Введіть тикер
                латиницею — наприклад DOGE, PEPE або 1000PEPE.
              </p>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const sym = typed.trim().toUpperCase();
                  if (!/^[A-Z0-9]{2,12}$/.test(sym)) {
                    warn(
                      "Введіть тикер латиницею без пробілів, наприклад DOGE.",
                    );
                    return;
                  }
                  changeSource(source === 1 ? 1 : 0, sym);
                }}
              >
                <label>
                  Будь-яка пара
                  <input
                    value={typed}
                    placeholder="Напр. DOGE, PEPE, 1000PEPE"
                    onChange={(e) => {
                      find(e.target.value.toUpperCase());
                      warn("");
                    }}
                  />
                </label>
                <button className="cta" disabled={busy}>
                  Завантажити пару
                </button>
              </form>
              {source === 2 && <p>Зміна пари поверне демо-дані.</p>}
              <p className="mini">
                Популярні пари
                {typed.trim() ? ` (фільтр «${typed.trim()}»)` : ""}:
              </p>
              {Object.keys(base)
                .filter((c) => c.includes(typed.trim()))
                .map((c) => (
                  <button
                    className="option"
                    key={c}
                    disabled={busy}
                    onClick={() => changeSource(source === 1 ? 1 : 0, c)}
                  >
                    {c}/USDT {c === coin && <Check />}
                  </button>
                ))}
              <p>
                Повний список монет — у вкладці «Сканер»: там усі пари Binance
                з оцінкою можливостей, і кожну можна відкрити в Огляді одним
                кліком.
              </p>
            </>
          )}
          {modal === "settings" && form}
          {modal === "info" && (
            <>
              <p>
                Прогноз від {time(stamp)} UTC на наступні {cfg.horizon} хв.
                Оцінка — вихід класифікатора для ймовірнішого напрямку, а не
                перевірена ймовірність прибутку. Незмінна ціна належить до класу
                зниження.
              </p>
              <p>
                Точність — частка правильних напрямків на останніх 25% свічок.
                Індикатори прогнозу завжди розраховано на хвилинних даних. Зміна
                інтервалу графіка не змінює горизонт моделі.
              </p>
              <button
                className="cta"
                onClick={() => {
                  show("");
                  view(3);
                }}
              >
                Переглянути бектест
              </button>
            </>
          )}
          {modal === "guide" && <Guide />}
        </div>
      </dialog>
    </>
  );
}
