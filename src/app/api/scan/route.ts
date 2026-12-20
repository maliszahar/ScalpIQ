// Сканер усіх пар Binance: один запит 24h тікера, фільтр USDT-споту,
// повертає сирі метрики — оцінка можливостей рахується на клієнті.
const STABLE = new Set([
  "USDC",
  "TUSD",
  "FDUSD",
  "DAI",
  "USDP",
  "USDE",
  "AEUR",
  "EUR",
  "TRY",
  "BRL",
  "ARS",
  "MXN",
  "ZAR",
  "COP",
  "IDRT",
  "NGN",
  "UAH",
  "RUB",
  "GBP",
  "AUD",
  "JPY",
  "PLN",
  "RON",
  "CZK",
  "CHF",
  "CAD",
]);

export async function GET() {
  try {
    const res = await fetch(
      "https://data-api.binance.vision/api/v3/ticker/24hr",
      { cache: "no-store", signal: AbortSignal.timeout(12000) },
    );
    if (!res.ok) throw Error();
    const data = (await res.json()) as Array<Record<string, string>>;
    const rows: Array<{
      s: string;
      b: string;
      p: number;
      c: number;
      q: number;
      h: number;
      l: number;
      n: number;
    }> = [];
    let total = 0;
    for (const r of data) {
      const s = String(r.symbol || "");
      if (!s.endsWith("USDT")) continue;
      const b = s.slice(0, -4);
      if (
        !b ||
        STABLE.has(b) ||
        /^(UP|DOWN|BULL|BEAR)$/.test(b) ||
        (b.length > 4 && /(UP|DOWN|BULL|BEAR)$/.test(b))
      )
        continue;
      const q = Number(r.quoteVolume);
      if (!Number.isFinite(q) || q < 100000) continue;
      total++;
      rows.push({
        s,
        b,
        p: Number(r.lastPrice),
        c: Number(r.priceChangePercent),
        q,
        h: Number(r.highPrice),
        l: Number(r.lowPrice),
        n: Number(r.count),
      });
    }
    rows.sort((x, y) => y.q - x.q);
    return Response.json({ at: Date.now(), seen: data.length, total, rows: rows.slice(0, 250) });
  } catch {
    return new Response(null, { status: 503 });
  }
}
