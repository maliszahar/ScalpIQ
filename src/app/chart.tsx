import { useState, useRef, useEffect, useMemo } from "react";
import { Bar, ema, group } from "./engine";
import {
  ChartCandlestick,
  ChartNoAxesCombined,
  Maximize,
  Minimize,
} from "lucide-react";
export const time = (t: number) => new Date(t).toISOString().slice(11, 16);
export const num = (n: number, d = 2) =>
  n.toLocaleString("en-US", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
export const sign = (n: number) => `${n > 0 ? "+" : ""}${num(n)}%`;
export function Chart({ bars }: { bars: Bar[] }) {
  const [step, setStep] = useState(1),
    [line, toggle] = useState(false),
    [big, expand] = useState(false),
    [hover, point] = useState<number | null>(null),
    [size, measure] = useState([800, 320]);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const obs = new ResizeObserver(([e]) =>
      measure([e.contentRect.width, e.contentRect.height]),
    );
    obs.observe(ref.current!);
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") expand(false);
    };
    window.addEventListener("keydown", escape);
    return () => {
      obs.disconnect();
      window.removeEventListener("keydown", escape);
    };
  }, []);
  const all = useMemo(() => group(bars, step), [bars, step]),
    fastAll = useMemo(() => ema(all, 9), [all]),
    slowAll = useMemo(() => ema(all, 21), [all]);
  const [W, H] = size,
    w = Math.max(200, W - 75),
    h = Math.max(120, H - 28),
    n = Math.min(all.length, Math.round(w / 10)),
    a = all.slice(-n),
    fast = fastAll.slice(-n),
    slow = slowAll.slice(-n),
    dx = w / n,
    x = (i: number) => (i + 0.5) * dx,
    high = Math.max(...a.map((b) => b.h), ...slow, ...fast),
    low = Math.min(...a.map((b) => b.l), ...slow, ...fast),
    range = high - low || high * 0.01,
    y = (v: number) => (((high - v) / range) * 0.69 + 0.07) * h,
    vol = Math.max(...a.map((b) => b.v), 1),
    last = a[n - 1],
    color = last.c >= last.o ? "var(--green)" : "var(--red)",
    idx = Math.min(hover ?? n - 1, n - 1),
    cur = a[idx],
    path = (s: number[]) =>
      s.map((v, i) => `${i ? "L" : "M"}${x(i)},${y(v)}`).join(" ");
  return (
    <section className={"card graph " + (big ? "big" : "")}>
      <div className="bar">
        <h2>Графік ціни</h2>
        <div className="segments">
          {[1, 3, 5, 15].map((v) => (
            <button
              key={v}
              onClick={() => setStep(v)}
              className={step === v ? "on" : ""}
            >
              {v}хв
            </button>
          ))}
        </div>
        <div className="switch">
          <button
            className={!line ? "lit" : ""}
            onClick={() => toggle(false)}
            title="Свічки"
          >
            <ChartCandlestick />
          </button>
          <button
            className={line ? "lit" : ""}
            onClick={() => toggle(true)}
            title="Лінія"
          >
            <ChartNoAxesCombined />
          </button>
          <button onClick={() => expand(!big)} title="Змінити розмір">
            {big ? <Minimize /> : <Maximize />}
          </button>
        </div>
      </div>
      <div className="legend">
        <span>
          EMA 9 <b>{num(fast[idx])}</b>
        </span>
        <span>
          EMA 21 <b>{num(slow[idx])}</b>
        </span>
        <span>
          Обсяг <b>{num(cur.v)}</b>
        </span>
      </div>
      <div ref={ref} className="plot">
        <svg
          width="100%"
          height="100%"
          onPointerLeave={() => point(null)}
          onPointerMove={(e) =>
            point(
              Math.max(
                0,
                Math.min(
                  n - 1,
                  Math.floor(
                    (e.clientX - e.currentTarget.getBoundingClientRect().left) /
                      dx,
                  ),
                ),
              ),
            )
          }
        >
          <defs>
            <linearGradient id="fill" x2="0" y2="1">
              <stop stopColor="#27e5ba" stopOpacity=".23" />
              <stop offset="1" stopColor="#27e5ba" stopOpacity="0" />
            </linearGradient>
          </defs>
          {Array.from({ length: 6 }, (_, i) => {
            const v = high - (range * i) / 5;
            return (
              <g key={i}>
                <path d={`M0 ${y(v)}H${w}`} className="gridline" />
                <text x={w + 10} y={y(v) + 4}>
                  {num(v, high > 1000 ? 0 : 2)}
                </text>
              </g>
            );
          })}
          {a.map((v, i) => {
            const c = v.c >= v.o ? "var(--green)" : "var(--red)",
              vh = (v.v / vol) * h * 0.18;
            return (
              <g key={i} fill={c}>
                {i % Math.ceil(n / (w / 92)) === 0 && (
                  <>
                    <path d={`M${x(i)} 0V${h}`} className="gridline" />
                    <text x={Math.max(18, x(i))} y={h + 20} textAnchor="middle">
                      {time(v.t)}
                    </text>
                  </>
                )}
                {!line && (
                  <>
                    <path stroke={c} d={`M${x(i)} ${y(v.h)}V${y(v.l)}`} />
                    <rect
                      x={x(i) - dx * 0.33}
                      width={dx * 0.66}
                      y={y(Math.max(v.c, v.o))}
                      height={Math.max(1, Math.abs(y(v.o) - y(v.c)))}
                    />
                  </>
                )}
                <rect
                  x={x(i) - dx * 0.35}
                  width={dx * 0.7}
                  y={h - vh}
                  height={vh}
                  opacity=".42"
                />
              </g>
            );
          })}
          {line && (
            <>
              <path
                fill="url(#fill)"
                d={path(a.map((v) => v.c)) + `L${x(n - 1)} ${h}H0Z`}
              />
              <path
                fill="none"
                stroke="var(--green)"
                strokeWidth="2"
                d={path(a.map((v) => v.c))}
              />
            </>
          )}
          {[fast, slow].map((values, i) => (
            <path
              key={i}
              d={path(values)}
              fill="none"
              strokeWidth="1.6"
              stroke={i ? "#ab8aff" : "#f3b653"}
            />
          ))}
          <path
            d={`M0 ${y(last.c)}H${w}`}
            stroke={color}
            strokeDasharray="4 4"
          />
          <rect
            x={w}
            y={y(last.c) - 11}
            width="75"
            height="22"
            rx="4"
            fill={color}
          />
          <text
            x={w + 37}
            y={y(last.c) + 4}
            textAnchor="middle"
            style={{ fill: "#071714", fontWeight: 700 }}
          >
            {num(last.c)}
          </text>
          {hover !== null && (
            <path
              d={`M${x(idx)} 0V${h}`}
              stroke="#b3c1d5"
              strokeDasharray="3 4"
            />
          )}
        </svg>
        {hover !== null && (
          <div
            className="tip"
            style={idx < n / 2 ? { right: 76 } : { left: 5 }}
          >
            {time(cur.t)} UTC
            <br />O {num(cur.o)} · H {num(cur.h)}
            <br />L {num(cur.l)} · C {num(cur.c)}
          </div>
        )}
      </div>
    </section>
  );
}
export function Meter({ value, shade }: { value: number; shade: string }) {
  return (
    <div className="meter">
      <svg viewBox="0 0 260 135">
        {Array.from({ length: 55 }, (_, i) => (
          <rect
            key={i}
            x="8"
            y="128"
            width="21"
            height="4"
            rx="1.7"
            fill={i < Math.round(value * 0.55) ? shade : "#2a3343"}
            transform={`rotate(${(180 * i) / 54} 130 130)`}
          />
        ))}
      </svg>
      <strong>{Math.round(value)}%</strong>
      <span>Оцінка моделі</span>
    </div>
  );
}
