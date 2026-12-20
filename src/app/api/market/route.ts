export async function GET(req: Request) {
  const symbol = new URL(req.url).searchParams.get("symbol");
  if (!symbol || !/^[A-Za-z0-9]{2,25}$/.test(symbol))
    return new Response(null, { status: 400 });
  try {
    const res = await fetch(
      `https://data-api.binance.vision/api/v3/klines?symbol=${symbol.toUpperCase()}USDT&interval=1m&limit=1000`,
      { cache: "no-store", signal: AbortSignal.timeout(9000) },
    );
    if (!res.ok) throw Error();
    const rows = await res.json();
    return Response.json(
      rows
        .filter((r: number[]) => r[6] < Date.now())
        .map((r: number[]) => r.slice(0, 6).map(Number)),
    );
  } catch {
    return new Response(null, { status: 503 });
  }
}
