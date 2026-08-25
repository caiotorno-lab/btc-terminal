// Vercel Serverless Function — /api/market
// BTC: Binance (OHLCV) com fallback CoinGecko.
// Índices: Stooq (CSV aberto, não bloqueia datacenter) com fallback Yahoo.

const UA = {
  "User-Agent":
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
  Accept: "*/*",
};

async function getJSON(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.json();
}
async function getText(url) {
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(`${r.status}`);
  return r.text();
}

// ---------- Bitcoin ----------
async function binanceBTC() {
  const out = [];
  let endTime = Date.now();
  for (let page = 0; page < 3; page++) {
    const rows = await getJSON(
      `https://api.binance.com/api/v3/klines?symbol=BTCUSDT&interval=1d&limit=1000&endTime=${endTime}`
    );
    if (!Array.isArray(rows) || !rows.length) break;
    out.unshift(
      ...rows.map((k) => ({
        date: new Date(k[0]).toISOString().slice(0, 10),
        open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5],
      }))
    );
    endTime = rows[0][0] - 86400000;
    if (rows.length < 1000) break;
  }
  const seen = new Set();
  return out.filter((d) => (seen.has(d.date) ? false : seen.add(d.date)));
}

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

// ---------- Índices: Stooq (CSV) ----------
// Formato: Date,Open,High,Low,Close,Volume
async function stooq(symbol) {
  const csv = await getText(
    `https://stooq.com/q/d/l/?s=${encodeURIComponent(symbol)}&i=d`
  );
  const lines = csv.trim().split("\n");
  if (lines.length < 50) throw new Error("csv vazio ou curto");
  const head = lines[0].toLowerCase();
  if (!head.startsWith("date")) throw new Error("csv inesperado");
  const out = [];
  for (let i = 1; i < lines.length; i++) {
    const p = lines[i].split(",");
    const close = parseFloat(p[4]);
    if (!p[0] || Number.isNaN(close)) continue;
    out.push({ date: p[0], close });
  }
  if (out.length < 50) throw new Error("poucos pontos");
  return out.slice(-1300); // ~5 anos
}

// ---------- Índices: Yahoo (reserva) ----------
async function yahoo(symbol) {
  const j = await getJSON(
    `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(symbol)}?range=5y&interval=1d`
  );
  const r = j?.chart?.result?.[0];
  const ts = r?.timestamp, q = r?.indicators?.quote?.[0];
  if (!ts || !q?.close) throw new Error("formato inesperado");
  return ts
    .map((t, i) => ({ date: new Date(t * 1000).toISOString().slice(0, 10), close: q.close[i] }))
    .filter((p) => p.close != null);
}

// tenta Stooq, depois Yahoo; devolve o erro de cada tentativa
async function getIndex(stooqSym, yahooSym) {
  const tentativas = [];
  try {
    return { data: await stooq(stooqSym), via: "Stooq" };
  } catch (e) {
    tentativas.push(`stooq(${stooqSym}): ${e.message}`);
  }
  try {
    return { data: await yahoo(yahooSym), via: "Yahoo" };
  } catch (e) {
    tentativas.push(`yahoo(${yahooSym}): ${e.message}`);
  }
  throw new Error(tentativas.join(" | "));
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "s-maxage=300, stale-while-revalidate=900");
  const out = { erros: {}, fontes: {} };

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

  // [chave, símbolo Stooq, símbolo Yahoo]
  const idx = [
    ["sp500", "^spx", "^GSPC"],
    ["nasdaq", "^ndq", "^IXIC"],
    ["gold", "xauusd", "GC=F"],
    ["dxy", "^dxy", "DX-Y.NYB"],
  ];

  const settled = await Promise.allSettled(idx.map(([, s, y]) => getIndex(s, y)));
  settled.forEach((r, i) => {
    const k = idx[i][0];
    if (r.status === "fulfilled") {
      out[k] = r.value.data;
      out.fontes[k] = r.value.via;
    } else {
      out.erros[k] = String(r.reason?.message || r.reason);
    }
  });

  res.status(200).json(out);
}
