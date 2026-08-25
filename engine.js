/* ============================================================
   BTC Terminal — motor de análise
   Indicadores causais (só usam passado), confluência ponderada,
   detecção de regime, backtest walk-forward e gestão de risco.
   ============================================================ */

// ---------- utilitários ----------
const nz = (v) => (v == null || Number.isNaN(v) ? null : v);
export const usd = (v) =>
  v == null || Number.isNaN(v) ? "—" : "$" + Math.round(v).toLocaleString("en-US");
export const pct = (v, d = 1) => (v == null ? "—" : (v >= 0 ? "+" : "") + v.toFixed(d) + "%");

// ---------- médias ----------
export function SMA(a, p) {
  const o = Array(a.length).fill(null);
  let s = 0;
  for (let i = 0; i < a.length; i++) {
    s += a[i];
    if (i >= p) s -= a[i - p];
    if (i >= p - 1) o[i] = s / p;
  }
  return o;
}
export function EMA(a, p) {
  const o = Array(a.length).fill(null);
  const k = 2 / (p + 1);
  let prev = null;
  for (let i = 0; i < a.length; i++) {
    if (i === p - 1) {
      let s = 0;
      for (let j = 0; j < p; j++) s += a[j];
      prev = s / p;
      o[i] = prev;
    } else if (i >= p) {
      prev = a[i] * k + prev * (1 - k);
      o[i] = prev;
    }
  }
  return o;
}
// média de Wilder (usada em RSI, ATR, ADX)
function wilder(a, p) {
  const o = Array(a.length).fill(null);
  let prev = null;
  for (let i = 0; i < a.length; i++) {
    if (a[i] == null) continue;
    if (prev == null) {
      let s = 0, c = 0;
      for (let j = Math.max(0, i - p + 1); j <= i; j++) { if (a[j] != null) { s += a[j]; c++; } }
      if (c < p) continue;
      prev = s / p;
    } else {
      prev = (prev * (p - 1) + a[i]) / p;
    }
    o[i] = prev;
  }
  return o;
}

// ---------- osciladores ----------
export function RSI(c, p = 14) {
  const gains = Array(c.length).fill(null), losses = Array(c.length).fill(null);
  for (let i = 1; i < c.length; i++) {
    const d = c[i] - c[i - 1];
    gains[i] = d > 0 ? d : 0;
    losses[i] = d < 0 ? -d : 0;
  }
  const ag = wilder(gains, p), al = wilder(losses, p);
  return c.map((_, i) =>
    ag[i] == null || al[i] == null ? null : al[i] === 0 ? 100 : 100 - 100 / (1 + ag[i] / al[i])
  );
}
export function MACD(c, f = 12, s = 26, sig = 9) {
  const ef = EMA(c, f), es = EMA(c, s);
  const line = c.map((_, i) => (ef[i] == null || es[i] == null ? null : ef[i] - es[i]));
  const valid = line.filter((v) => v != null);
  const sigTail = EMA(valid, sig);
  const offset = line.findIndex((v) => v != null);
  const signal = Array(c.length).fill(null);
  sigTail.forEach((v, i) => { if (v != null) signal[offset + i] = v; });
  return { line, signal, hist: line.map((v, i) => (v == null || signal[i] == null ? null : v - signal[i])) };
}
export function stochastic(h, l, c, p = 14, smooth = 3) {
  const k = Array(c.length).fill(null);
  for (let i = p - 1; i < c.length; i++) {
    let hh = -Infinity, ll = Infinity;
    for (let j = i - p + 1; j <= i; j++) { if (h[j] > hh) hh = h[j]; if (l[j] < ll) ll = l[j]; }
    k[i] = hh === ll ? 50 : ((c[i] - ll) / (hh - ll)) * 100;
  }
  const valid = k.filter((v) => v != null);
  const dTail = SMA(valid, smooth);
  const off = k.findIndex((v) => v != null);
  const d = Array(c.length).fill(null);
  dTail.forEach((v, i) => { if (v != null) d[off + i] = v; });
  return { k, d };
}

// ---------- volatilidade ----------
export function trueRange(h, l, c) {
  const tr = Array(c.length).fill(null);
  for (let i = 1; i < c.length; i++) {
    tr[i] = Math.max(h[i] - l[i], Math.abs(h[i] - c[i - 1]), Math.abs(l[i] - c[i - 1]));
  }
  return tr;
}
export const ATR = (h, l, c, p = 14) => wilder(trueRange(h, l, c), p);

export function bollinger(c, p = 20, mult = 2) {
  const mid = SMA(c, p);
  const up = Array(c.length).fill(null), lo = Array(c.length).fill(null), bw = Array(c.length).fill(null);
  for (let i = p - 1; i < c.length; i++) {
    let s = 0;
    for (let j = i - p + 1; j <= i; j++) s += (c[j] - mid[i]) ** 2;
    const sd = Math.sqrt(s / p);
    up[i] = mid[i] + mult * sd;
    lo[i] = mid[i] - mult * sd;
    bw[i] = ((up[i] - lo[i]) / mid[i]) * 100;
  }
  return { mid, up, lo, bandwidth: bw };
}

// ---------- força de tendência ----------
export function ADX(h, l, c, p = 14) {
  const plusDM = Array(c.length).fill(null), minusDM = Array(c.length).fill(null);
  for (let i = 1; i < c.length; i++) {
    const upMove = h[i] - h[i - 1], downMove = l[i - 1] - l[i];
    plusDM[i] = upMove > downMove && upMove > 0 ? upMove : 0;
    minusDM[i] = downMove > upMove && downMove > 0 ? downMove : 0;
  }
  const atr = wilder(trueRange(h, l, c), p);
  const pdi = wilder(plusDM, p), mdi = wilder(minusDM, p);
  const plusDI = c.map((_, i) => (atr[i] ? (pdi[i] / atr[i]) * 100 : null));
  const minusDI = c.map((_, i) => (atr[i] ? (mdi[i] / atr[i]) * 100 : null));
  const dx = c.map((_, i) => {
    if (plusDI[i] == null || minusDI[i] == null) return null;
    const sum = plusDI[i] + minusDI[i];
    return sum === 0 ? 0 : (Math.abs(plusDI[i] - minusDI[i]) / sum) * 100;
  });
  return { adx: wilder(dx, p), plusDI, minusDI };
}

// ---------- volume ----------
export function OBV(c, v) {
  const o = Array(c.length).fill(null);
  let acc = 0;
  o[0] = 0;
  for (let i = 1; i < c.length; i++) {
    acc += c[i] > c[i - 1] ? v[i] : c[i] < c[i - 1] ? -v[i] : 0;
    o[i] = acc;
  }
  return o;
}

// ---------- correlação ----------
export function pearson(a, b) {
  const n = Math.min(a.length, b.length);
  if (n < 5) return null;
  const A = a.slice(-n), B = b.slice(-n);
  const mA = A.reduce((s, x) => s + x, 0) / n, mB = B.reduce((s, x) => s + x, 0) / n;
  let num = 0, dA = 0, dB = 0;
  for (let i = 0; i < n; i++) {
    const x = A[i] - mA, y = B[i] - mB;
    num += x * y; dA += x * x; dB += y * y;
  }
  const den = Math.sqrt(dA * dB);
  return den === 0 ? null : num / den;
}
export const returns = (c) => c.slice(1).map((v, i) => (v - c[i]) / c[i]);

/* ============================================================
   Camada de indicadores — calculada UMA vez sobre a série toda.
   Todo indicador é causal: o valor no índice i depende apenas
   de dados até i. Isso permite backtest sem lookahead.
   ============================================================ */
export function buildIndicators(candles) {
  const close = candles.map((d) => d.close);
  const high = candles.map((d) => d.high);
  const low = candles.map((d) => d.low);
  const vol = candles.map((d) => d.volume);

  const ind = {
    close, high, low, vol,
    dates: candles.map((d) => d.date),
    ema9: EMA(close, 9),
    ema21: EMA(close, 21),
    sma50: SMA(close, 50),
    sma200: SMA(close, 200),
    rsi: RSI(close, 14),
    atr: ATR(high, low, close, 14),
    obv: OBV(close, vol),
  };
  const m = MACD(close);
  ind.macd = m.line; ind.macdSignal = m.signal; ind.macdHist = m.hist;
  const bb = bollinger(close, 20, 2);
  ind.bbUp = bb.up; ind.bbLo = bb.lo; ind.bbMid = bb.mid; ind.bbWidth = bb.bandwidth;
  const st = stochastic(high, low, close, 14, 3);
  ind.stochK = st.k; ind.stochD = st.d;
  const ax = ADX(high, low, close, 14);
  ind.adx = ax.adx; ind.plusDI = ax.plusDI; ind.minusDI = ax.minusDI;

  // OBV em tendência: inclinação de 20 dias, normalizada
  ind.obvSlope = close.map((_, i) => {
    if (i < 20 || ind.obv[i] == null || ind.obv[i - 20] == null) return null;
    const base = Math.abs(ind.obv[i - 20]) || 1;
    return ((ind.obv[i] - ind.obv[i - 20]) / base) * 100;
  });
  // ATR relativo — volatilidade em % do preço
  ind.atrPct = close.map((_, i) => (ind.atr[i] == null ? null : (ind.atr[i] / close[i]) * 100));
  // inclinação da SMA200 (tendência primária)
  ind.sma200Slope = close.map((_, i) =>
    i < 30 || ind.sma200[i] == null || ind.sma200[i - 30] == null
      ? null
      : ((ind.sma200[i] - ind.sma200[i - 30]) / ind.sma200[i - 30]) * 100
  );
  return ind;
}

/* ---------- regime de mercado ----------
   ADX mede força de tendência, não direção.
   Indicador que funciona em tendência falha em lateralização,
   e vice-versa — por isso os pesos mudam com o regime. */
export function regimeAt(ind, i) {
  const adx = ind.adx[i];
  if (adx == null) return { nome: "indefinido", trendW: 1, oscW: 1, adx: null };
  if (adx >= 25) return { nome: "tendência", trendW: 1.3, oscW: 0.6, adx };
  if (adx <= 18) return { nome: "lateral", trendW: 0.5, oscW: 1.4, adx };
  return { nome: "transição", trendW: 1, oscW: 1, adx };
}

/* ---------- motor de sinal ----------
   Retorna score contínuo, rótulo e os fatores que o compuseram. */
export function signalAt(ind, i, horizon) {
  const R = regimeAt(ind, i);
  const c = ind.close[i];
  const f = [];
  let score = 0, maxScore = 0;

  const add = (weight, cond, textUp, textDown, kind = "trend") => {
    const w = weight * (kind === "trend" ? R.trendW : R.oscW);
    maxScore += Math.abs(w);
    if (cond === null) return;
    score += cond ? w : -w;
    f.push({ txt: cond ? textUp : textDown, dir: cond ? 1 : -1, peso: +w.toFixed(2) });
  };

  if (horizon === "curto") {
    add(1, nz(ind.ema9[i]) == null ? null : c > ind.ema9[i],
      `Preço acima da EMA9 (${usd(ind.ema9[i])})`,
      `Preço abaixo da EMA9 (${usd(ind.ema9[i])})`);
    add(1, ind.ema9[i] == null || ind.ema21[i] == null ? null : ind.ema9[i] > ind.ema21[i],
      "EMA9 acima da EMA21 — cruzamento de alta",
      "EMA9 abaixo da EMA21 — cruzamento de baixa");
    const r = ind.rsi[i];
    if (r != null) {
      maxScore += 1 * R.oscW;
      if (r > 70) { score -= 1 * R.oscW; f.push({ txt: `RSI ${r.toFixed(0)} — sobrecomprado`, dir: -1, peso: +(1 * R.oscW).toFixed(2) }); }
      else if (r < 30) { score += 1 * R.oscW; f.push({ txt: `RSI ${r.toFixed(0)} — sobrevendido`, dir: 1, peso: +(1 * R.oscW).toFixed(2) }); }
      else f.push({ txt: `RSI ${r.toFixed(0)} — neutro`, dir: 0, peso: 0 });
    }
    const k = ind.stochK[i];
    if (k != null) {
      maxScore += 0.6 * R.oscW;
      if (k > 80) { score -= 0.6 * R.oscW; f.push({ txt: `Estocástico ${k.toFixed(0)} — esticado`, dir: -1, peso: +(0.6 * R.oscW).toFixed(2) }); }
      else if (k < 20) { score += 0.6 * R.oscW; f.push({ txt: `Estocástico ${k.toFixed(0)} — comprimido`, dir: 1, peso: +(0.6 * R.oscW).toFixed(2) }); }
    }
    if (ind.bbUp[i] != null) {
      maxScore += 0.5 * R.oscW;
      if (c > ind.bbUp[i]) { score -= 0.5 * R.oscW; f.push({ txt: "Acima da banda superior de Bollinger", dir: -1, peso: +(0.5 * R.oscW).toFixed(2) }); }
      else if (c < ind.bbLo[i]) { score += 0.5 * R.oscW; f.push({ txt: "Abaixo da banda inferior de Bollinger", dir: 1, peso: +(0.5 * R.oscW).toFixed(2) }); }
    }
  }

  if (horizon === "medio") {
    add(1, ind.sma50[i] == null ? null : c > ind.sma50[i],
      `Preço acima da SMA50 (${usd(ind.sma50[i])})`,
      `Preço abaixo da SMA50 (${usd(ind.sma50[i])})`);
    add(1.2, ind.macd[i] == null || ind.macdSignal[i] == null ? null : ind.macd[i] > ind.macdSignal[i],
      "MACD acima da linha de sinal", "MACD abaixo da linha de sinal");
    add(1, ind.sma50[i] == null || ind.sma200[i] == null ? null : ind.sma50[i] > ind.sma200[i],
      "SMA50 acima da SMA200 — golden cross ativo",
      "SMA50 abaixo da SMA200 — death cross ativo");
    add(0.6, ind.obvSlope[i] == null ? null : ind.obvSlope[i] > 0,
      "Volume acumulado (OBV) subindo — fluxo comprador",
      "Volume acumulado (OBV) caindo — fluxo vendedor");
    add(0.6, ind.plusDI[i] == null ? null : ind.plusDI[i] > ind.minusDI[i],
      "+DI acima de −DI — direção compradora", "−DI acima de +DI — direção vendedora");
  }

  if (horizon === "longo") {
    if (ind.sma200[i] != null) {
      const d = ((c - ind.sma200[i]) / ind.sma200[i]) * 100;
      const w = Math.abs(d) > 15 ? 2 : 1;
      maxScore += 2;
      score += d > 0 ? w : -w;
      f.push({ txt: `${pct(d)} em relação à SMA200`, dir: d > 0 ? 1 : -1, peso: w });
    }
    add(1, ind.sma200Slope[i] == null ? null : ind.sma200Slope[i] > 0,
      "SMA200 inclinada para cima — tendência primária de alta",
      "SMA200 inclinada para baixo — tendência primária de baixa");
    if (i >= 365) {
      const yr = ((c - ind.close[i - 365]) / ind.close[i - 365]) * 100;
      maxScore += 0.6;
      score += yr > 0 ? 0.6 : -0.6;
      f.push({ txt: `${pct(yr)} em 12 meses`, dir: yr > 0 ? 1 : -1, peso: 0.6 });
    }
  }

  const norm = maxScore === 0 ? 0 : (score / maxScore) * 2; // escala −2..+2
  const label =
    norm >= 1.2 ? "Alta forte" : norm >= 0.35 ? "Alta" :
    norm <= -1.2 ? "Baixa forte" : norm <= -0.35 ? "Baixa" : "Neutro";
  const tone = norm >= 0.35 ? "up" : norm <= -0.35 ? "down" : "neutral";
  return { score: norm, raw: score, maxScore, label, tone, fatores: f, regime: R };
}

/* ============================================================
   BACKTEST WALK-FORWARD
   Para cada dia i do histórico, calcula o sinal usando apenas
   dados até i, e mede o retorno futuro em h dias.
   Nenhum indicador olha para o futuro, então não há lookahead.

   O que ele responde: quando este app disse "Alta forte",
   o que aconteceu depois — historicamente?
   ============================================================ */
export const HORIZON_DAYS = { curto: 7, medio: 30, longo: 90 };

export function backtest(ind, horizon) {
  const h = HORIZON_DAYS[horizon];
  const n = ind.close.length;
  const warm = 220; // espera SMA200 + folga
  const buckets = {};
  const allFwd = [];

  for (let i = warm; i < n - h; i++) {
    if (ind.sma200[i] == null || ind.adx[i] == null) continue;
    const s = signalAt(ind, i, horizon);
    const fwd = ((ind.close[i + h] - ind.close[i]) / ind.close[i]) * 100;
    allFwd.push(fwd);
    (buckets[s.label] ||= []).push(fwd);
  }

  const stats = (arr) => {
    if (!arr.length) return null;
    const n = arr.length;
    const mean = arr.reduce((a, b) => a + b, 0) / n;
    const wins = arr.filter((v) => v > 0).length;
    const sorted = [...arr].sort((a, b) => a - b);
    const median = sorted[Math.floor(n / 2)];
    const sd = Math.sqrt(arr.reduce((s, v) => s + (v - mean) ** 2, 0) / n);
    return { n, mean, median, hitRate: (wins / n) * 100, sd, worst: sorted[0], best: sorted[n - 1] };
  };

  const baseline = stats(allFwd);
  const out = {};
  ["Alta forte", "Alta", "Neutro", "Baixa", "Baixa forte"].forEach((k) => {
    out[k] = stats(buckets[k] || []);
  });

  // Teste de significância: o sinal separa mesmo, ou é ruído?
  // t de Welch entre "Alta forte" e "Baixa forte".
  let tStat = null, edge = null;
  const A = buckets["Alta forte"] || [], B = buckets["Baixa forte"] || [];
  if (A.length > 10 && B.length > 10) {
    const sA = stats(A), sB = stats(B);
    const se = Math.sqrt(sA.sd ** 2 / sA.n + sB.sd ** 2 / sB.n);
    tStat = se === 0 ? null : (sA.mean - sB.mean) / se;
    edge = sA.mean - sB.mean;
  }

  return {
    horizon, dias: h, baseline, buckets: out, tStat, edge,
    amostras: allFwd.length,
    periodo: [ind.dates[warm], ind.dates[n - h - 1]],
  };
}

/* ---------- gestão de risco ----------
   Dimensionamento por volatilidade: o stop sai do ATR, não de
   um número redondo, e o tamanho vem do risco que você aceita. */
export function riskPlan(ind, i, { capital = 10000, riskPct = 1, atrMult = 2 } = {}) {
  const c = ind.close[i], atr = ind.atr[i];
  if (atr == null) return null;
  const stopLong = c - atrMult * atr;
  const stopShort = c + atrMult * atr;
  const riscoValor = capital * (riskPct / 100);
  const riscoUnit = atrMult * atr;
  const qtd = riscoUnit === 0 ? 0 : riscoValor / riscoUnit;
  return {
    atr, atrPct: ind.atrPct[i],
    stopLong, stopShort,
    riscoValor, qtd,
    exposicao: qtd * c,
    exposicaoPct: ((qtd * c) / capital) * 100,
    alvo2R: c + 2 * riscoUnit,
    alvo3R: c + 3 * riscoUnit,
  };
}
