// Vercel Serverless Function — /api/market
// Fonte primária: Binance (OHLCV diário, sem chave, histórico longo).
// Fallback: CoinGecko (só fechamento, 365 dias).
// Índices globais: Yahoo Finance.

const UA = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
  Accept: "application/json,text/plain,*/*",
};

async function getJSON(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status} em ${new URL(url).hostname}`);
  return r.json();
}

// ---- Binance: candles diários, paginado ----
async function binanceBTC() {
  const out = [];
  let endTime = Date.now();
  for (let page = 0; page < 3; page++) {
    const url = `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=1000&endTime=${endTime}`;
    const rows = await getJSON(url);
    if (!Array.isArray(rows) || rows.length === 0) break;
    const mapped = rows.map((k) => ({
      date: new Date(k[0]).toISOString().slice(0, 10),
      open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5],
    }));
    out.unshift(...mapped);
    endTime = rows[0][0] - 86400000;
    if (rows.length < 1000) break;
  }
  const seen = new Set();
  return out.filter((d) => (seen.has(d.date) ? false : seen.add(d.date)));
}

// ---- CoinGecko: fallback ----
async function geckoBTC() {
  const j = await getJSON(
    "https://api.coingecko.com/api/v3/coins/bitcoin/market_chart?vs_currency=usd&days=365&interval=daily"
  );
  return j.prices.map((p, i) => {
    const c = p[1];
    return {
      date: new Date(p[0]).toISOString().slice(0, 10),
      open: c, high: c, low: c, close: c,
      volume: j.total_volumes?.[i]?.[1] ?? 0,
    };
  });
}

async function getBTC() {
  try {
    const b = await binanceBTC();
    if (b.length > 400) return { data: b, fonte: "Binance", ohlc: true };
    throw new Error("histórico insuficiente");
  } catch (e) {
    const g = await geckoBTC();
    return { data: g, fonte: "CoinGecko", ohlc: false, aviso: String(e.message) };
  }
}

// ---- Yahoo Finance ----
async function getYahoo(symbol, range = "5y") {
  const j = await getJSON(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=${range}&interval=1d`
  );
  const r = j?.chart?.result?.[0];
  const ts = r?.timestamp;
  const q = r?.indicators?.quote?.[0];
  if (!ts || !q?.close) throw new Error("formato inesperado " + symbol);
  return ts
    .map((t, i) => ({ date: new Date(t * 1000).toISOString().slice(0, 10), close: q.close[i] }))
    .filter((p) => p.close != null);
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=900");
  const out = { erros: {} };

  let btc;
  try {
    btc = await getBTC();
  } catch (e) {
    return res.status(502).json({ erro: "Fonte do Bitcoin indisponível", detalhe: String(e.message) });
  }
  out.btc = btc.data;
  out.fonte = btc.fonte;
  out.ohlc = btc.ohlc;
  if (btc.aviso) out.erros.binance = btc.aviso;

  const idx = [["sp500", "^GSPC"], ["nasdaq", "^IXIC"], ["gold", "GC=F"], ["dxy", "DX-Y.NYB"]];
  const settled = await Promise.allSettled(idx.map(([, s]) => getYahoo(s)));
  settled.forEach((r, i) => {
    const k = idx[i][0];
    if (r.status === "fulfilled") out[k] = r.value;
    else out.erros[k] = String(r.reason?.message || r.reason);
  });

  res.status(200).json(out);
}

