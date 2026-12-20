export async function GET(req: Request) {
  const url = new URL(req.url);
  const symbol = url.searchParams.get("symbol");
  if (!symbol || !/^[A-Za-z0-9]{2,25}$/.test(symbol))
    return new Response(null, { status: 400 });
  const limit = Math.min(1000, Math.max(1, Number(url.searchParams.get("limit")) || 1000));
  const endTimeRaw = Number(url.searchParams.get("endTime"));
  const endTime =
    Number.isFinite(endTimeRaw) && endTimeRaw > 1e12 ? endTimeRaw : undefined;
  try {
    const params = new URLSearchParams({
      symbol: symbol.toUpperCase() + "USDT",
      interval: "1m",
      limit: String(limit),
    });
    if (endTime) params.set("endTime", String(endTime));
    const res = await fetch(
      `https://data-api.binance.vision/api/v3/klines?${params}`,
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
