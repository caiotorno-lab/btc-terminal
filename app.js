import * as E from "/engine.js";

const $ = (id) => document.getElementById(id);
let IND = null, RAW = null, tab = "curto", BT = {}, capital = 10000, riskPct = 1;

const TONE = {
  up: { c: "var(--up)", i: "↑" },
  down: { c: "var(--down)", i: "↓" },
  neutral: { c: "var(--warn)", i: "→" },
};
const SUB = { curto: "7 dias · giro tático", medio: "30 dias · posição", longo: "90 dias · estrutura" };

const ICONS = {
  curto: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h9l-1 8 10-12h-9l1-8z"/></svg>',
  medio: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 12h-4l-3 9L9 3l-3 9H2"/></svg>',
  longo: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m8 3 4 8 5-5 5 15H2L8 3z"/></svg>',
  backtest: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><rect x="7" y="12" width="3" height="6"/><rect x="12" y="8" width="3" height="10"/><rect x="17" y="4" width="3" height="14"/></svg>',
  macro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><path d="M2 12h20"/><path d="M12 2a15 15 0 0 1 0 20a15 15 0 0 1 0-20z"/></svg>',
};
const TABS = [["curto", "Curto"], ["medio", "Médio"], ["longo", "Longo"], ["backtest", "Backtest"], ["macro", "Macro"]];

// ---------- gráfico SVG ----------
function chart(rows, keys, h = 165) {
  const vals = rows.flatMap((r) => keys.map((k) => r[k.key])).filter((v) => v != null && !isNaN(v));
  if (!vals.length) return "";
  const min = Math.min(...vals), max = Math.max(...vals);
  const pad = (max - min) * 0.08 || 1, lo = min - pad, hi = max + pad;
  const W = 380, H = h;
  const X = (i) => (i / (rows.length - 1)) * W;
  const Y = (v) => H - ((v - lo) / (hi - lo)) * H;
  const paths = keys.map((k) => {
    let d = "", on = false;
    rows.forEach((r, i) => {
      const v = r[k.key];
      if (v == null || isNaN(v)) { on = false; return; }
      d += (on ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1) + " ";
      on = true;
    });
    return `<path d="${d}" fill="none" stroke="${k.color}" stroke-width="${k.w || 1.6}"
      vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/>`;
  }).join("");
  const grid = [0, .25, .5, .75, 1].map((f) =>
    `<line x1="0" y1="${(f * H).toFixed(1)}" x2="${W}" y2="${(f * H).toFixed(1)}"
     stroke="var(--line)" stroke-width="1" vector-effect="non-scaling-stroke"/>`).join("");
  const legend = keys.map((k) => `<span><span class="dot" style="background:${k.color}"></span>${k.name}</span>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:${h}px;display:block">
    ${grid}${paths}</svg>
    <div style="display:flex;justify-content:space-between;font-size:9px;color:var(--ghost);margin-top:4px">
      <span>${E.usd(lo)}</span><span>${rows[0].date} → ${rows[rows.length - 1].date}</span><span>${E.usd(hi)}</span></div>
    <div class="legend">${legend}</div>`;
}

function oscChart(rows, key, bands, color, h = 100) {
  const W = 380, H = h;
  const X = (i) => (i / (rows.length - 1)) * W, Y = (v) => H - (v / 100) * H;
  let d = "", on = false;
  rows.forEach((r, i) => {
    const v = r[key];
    if (v == null) { on = false; return; }
    d += (on ? "L" : "M") + X(i).toFixed(1) + " " + Y(v).toFixed(1) + " ";
    on = true;
  });
  const lines = bands.map(([v, col]) =>
    `<line x1="0" y1="${Y(v)}" x2="${W}" y2="${Y(v)}" stroke="${col}" stroke-dasharray="4 4"
     stroke-width="1" vector-effect="non-scaling-stroke"/>`).join("");
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" style="width:100%;height:${h}px;display:block">
    ${lines}<path d="${d}" fill="none" stroke="${color}" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>`;
}

// ---------- histograma do backtest ----------
function btBars(bt) {
  const order = ["Alta forte", "Alta", "Neutro", "Baixa", "Baixa forte"];
  const rows = order.map((k) => [k, bt.buckets[k]]).filter(([, v]) => v);
  if (!rows.length) return "<div style='font-size:11.5px;color:var(--dim)'>Amostra insuficiente.</div>";
  const maxAbs = Math.max(...rows.map(([, v]) => Math.abs(v.mean)), 1);
  return rows.map(([k, v]) => {
    const w = (Math.abs(v.mean) / maxAbs) * 50;
    const col = v.mean > 0 ? "var(--up)" : "var(--down)";
    const left = v.mean > 0 ? 50 : 50 - w;
    return `<div style="margin-bottom:11px">
      <div style="display:flex;justify-content:space-between;font-size:10.5px;color:var(--dim);margin-bottom:4px">
        <span>${k}</span><span style="color:${col};font-weight:600">${E.pct(v.mean, 2)}</span></div>
      <div style="position:relative;height:8px;background:var(--sunk);border-radius:2px">
        <div style="position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:var(--ghost)"></div>
        <div style="position:absolute;left:${left}%;width:${w}%;top:0;bottom:0;background:${col};border-radius:2px"></div>
      </div>
      <div style="font-size:9px;color:var(--faint);margin-top:3px">
        n=${v.n} · acerto ${v.hitRate.toFixed(0)}% · pior ${E.pct(v.worst, 0)} · melhor ${E.pct(v.best, 0)}</div>
    </div>`;
  }).join("");
}

// ---------- render ----------
function render() {
  const b = $("body");
  if (!IND) return;
  const L = IND.close.length - 1;

  if (tab === "backtest") {
    const veredito = (bt) => {
      if (!bt.tStat) return ["amostra insuficiente", "var(--faint)"];
      const a = Math.abs(bt.tStat);
      if (a < 2) return ["indistinguível de ruído", "var(--down)"];
      if (a < 3) return ["separação fraca", "var(--warn)"];
      return ["separação estatística real", "var(--up)"];
    };
    b.innerHTML = `<div class="fade">
      <div class="card">
        <div class="lbl">O QUE ESTE TESTE FAZ</div>
        <div style="font-size:11.5px;color:var(--dim);line-height:1.6">
          Para cada dia do histórico, o app recalcula o sinal usando <b style="color:var(--txt)">apenas dados
          disponíveis até aquele dia</b>, e mede o que o preço fez depois. Nenhum indicador enxerga o futuro.
          Se os sinais tivessem valor preditivo, "Alta forte" teria retorno futuro nitidamente maior que "Baixa forte".
        </div>
      </div>
      ${["curto", "medio", "longo"].map((hz) => {
        const bt = BT[hz];
        if (!bt || !bt.baseline) return "";
        const [vTxt, vCol] = veredito(bt);
        return `<div class="card">
          <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:4px">
            <span style="font-family:'Space Grotesk',sans-serif;font-weight:600;font-size:15px;text-transform:capitalize">${hz}</span>
            <span style="font-size:10px;color:var(--faint)">retorno em ${bt.dias} dias</span></div>
          <div style="font-size:9.5px;color:var(--ghost);margin-bottom:14px">
            ${bt.amostras} observações · ${bt.periodo[0]} a ${bt.periodo[1]}</div>
          ${btBars(bt)}
          <div style="border-top:1px solid var(--line);padding-top:12px;margin-top:6px">
            <div class="grid2">
              <div class="cell"><div class="cellTop">MÉDIA GERAL</div>
                <div class="cellVal">${E.pct(bt.baseline.mean, 2)}</div>
                <div class="cellSub">comprar e segurar</div></div>
              <div class="cell"><div class="cellTop">SEPARAÇÃO (t)</div>
                <div class="cellVal" style="color:${vCol}">${bt.tStat ? bt.tStat.toFixed(1) : "—"}</div>
                <div class="cellSub">${vTxt}</div></div>
            </div>
            ${bt.edge != null ? `<div style="font-size:10.5px;color:var(--faint);margin-top:10px;line-height:1.5">
              Diferença entre o extremo comprador e o vendedor: <b style="color:var(--txt)">${E.pct(bt.edge, 2)}</b> em ${bt.dias} dias.
              Isso é bruto — antes de spread, taxas e imposto.</div>` : ""}
          </div>
        </div>`;
      }).join("")}
      <div class="note">ⓘ Um |t| abaixo de 2 significa que a diferença entre os grupos cabe dentro do acaso.
        Backtest mede o passado; regimes de mercado mudam, e desempenho passado não se transfere ao futuro.</div>
    </div>`;
    return;
  }

  if (tab === "macro") {
    const corr = RAW.corrs;
    b.innerHTML = `<div class="fade">
      <div class="card"><div style="font-size:11.5px;color:var(--dim);line-height:1.6">
        Correlação de Pearson entre retornos diários. Perto de <b style="color:var(--txt)">+1</b>: andam juntos.
        Perto de <b style="color:var(--txt)">−1</b>: opostos. O Dólar (DXY) costuma ser o mais informativo —
        quando ele sobe, ativos de risco tendem a sofrer.</div></div>
      ${corr.map((c) => {
        const col = c.r90 == null ? "var(--faint)" : c.r90 > .3 ? "var(--up)" : c.r90 < -.3 ? "var(--down)" : "var(--warn)";
        return `<div class="card">
          <div style="display:flex;justify-content:space-between;align-items:baseline;margin-bottom:10px">
            <span style="font-family:'Space Grotesk',sans-serif;font-weight:600;font-size:14px">
              <span class="dot" style="background:${c.color}"></span>${c.name}</span>
            <span style="font-family:'Space Grotesk',sans-serif;font-weight:600;font-size:17px;color:${col}">
              ${c.r90 != null ? (c.r90 > 0 ? "+" : "") + c.r90.toFixed(2) : "—"}</span></div>
          ${c.error ? `<div style="font-size:11px;color:var(--dim)">Fonte indisponível.</div>` :
          `<div class="bar"><div class="barFill" style="width:${Math.abs(c.r90 || 0) * 100}%;background:${col}"></div></div>
           <div class="grid3" style="margin-top:12px">
             ${[["30d", c.r30], ["90d", c.r90], ["1a", c.r365]].map(([l, v]) =>
              `<div class="cell"><div class="cellTop">${l}</div>
                <div class="cellVal">${v != null ? (v > 0 ? "+" : "") + v.toFixed(2) : "—"}</div>
                <div class="cellSub">${forca(v)}</div></div>`).join("")}
           </div>
           <div style="font-size:9.5px;color:var(--faint);margin-top:10px">${c.n} pregões em comum</div>`}
        </div>`;
      }).join("")}
      <div class="note">ⓘ Bolsas fecham em fins de semana; o Bitcoin não. Só entram na conta os dias em que ambos negociaram.</div>
    </div>`;
    return;
  }

  // --- abas de horizonte ---
  const s = E.signalAt(IND, L, tab);
  const t = TONE[s.tone];
  const risk = E.riskPlan(IND, L, { capital, riskPct });
  const bt = BT[tab];
  const bucket = bt?.buckets?.[s.label];

  const N = { curto: 40, medio: 160, longo: 400 }[tab];
  const st = Math.max(0, IND.close.length - N);
  const rows = IND.dates.slice(st).map((d, i) => {
    const j = st + i;
    return {
      date: d, close: IND.close[j], ema9: IND.ema9[j], ema21: IND.ema21[j],
      sma50: IND.sma50[j], sma200: IND.sma200[j], bbUp: IND.bbUp[j], bbLo: IND.bbLo[j],
      rsi: IND.rsi[j], stochK: IND.stochK[j], adx: IND.adx[j],
    };
  });
  const keys = {
    curto: [{ key: "close", name: "BTC", color: "var(--btc)", w: 1.8 },
            { key: "ema9", name: "EMA9", color: "var(--blue)", w: 1.1 },
            { key: "ema21", name: "EMA21", color: "var(--violet)", w: 1.1 },
            { key: "bbUp", name: "Bollinger", color: "rgba(124,132,148,.5)", w: 1 },
            { key: "bbLo", name: "", color: "rgba(124,132,148,.5)", w: 1 }],
    medio: [{ key: "close", name: "BTC", color: "var(--btc)", w: 1.7 },
            { key: "sma50", name: "SMA50", color: "var(--blue)", w: 1.2 },
            { key: "sma200", name: "SMA200", color: "var(--gold)", w: 1.2 }],
    longo: [{ key: "close", name: "BTC", color: "var(--btc)", w: 1.5 },
            { key: "sma200", name: "SMA200", color: "var(--gold)", w: 1.4 }],
  }[tab];

  const regCol = s.regime.nome === "tendência" ? "var(--blue)" : s.regime.nome === "lateral" ? "var(--warn)" : "var(--faint)";

  b.innerHTML = `<div class="fade">
    <div class="card">
      <div class="sig">
        <div class="sigIcon" style="background:color-mix(in srgb,${t.c} 15%,transparent);color:${t.c}">${t.i}</div>
        <div><div class="sigName" style="color:${t.c}">${s.label}</div>
             <div class="sigSub">${SUB[tab]}</div></div>
        <div style="margin-left:auto;text-align:right">
          <span class="pill" style="background:color-mix(in srgb,${regCol} 15%,transparent);color:${regCol}">
            ${s.regime.nome.toUpperCase()}</span>
          <div style="font-size:9px;color:var(--faint);margin-top:4px">ADX ${s.regime.adx?.toFixed(0) ?? "—"}</div>
        </div>
      </div>
      <div class="meter"><div class="pin" style="left:calc(${((s.score + 2) / 4) * 100}% - 6px)"></div></div>
      <div class="scale"><span>FORTE BAIXA</span><span>NEUTRO</span><span>FORTE ALTA</span></div>
      <div style="font-size:10px;color:var(--faint);margin-top:9px;line-height:1.5">
        Score ${s.score.toFixed(2)} de −2 a +2. Em regime <b style="color:${regCol}">${s.regime.nome}</b>,
        ${s.regime.nome === "lateral" ? "os osciladores pesam mais e as médias, menos" :
          s.regime.nome === "tendência" ? "as médias pesam mais e os osciladores, menos" : "os pesos ficam neutros"}.
      </div>
    </div>

    ${bucket ? `<div class="card" style="border-color:color-mix(in srgb,${t.c} 25%,var(--line))">
      <div class="lbl">HISTÓRICO DESTE SINAL</div>
      <div style="font-size:12px;color:var(--dim);line-height:1.6">
        Nas <b style="color:var(--txt)">${bucket.n}</b> vezes anteriores em que o sinal foi
        <b style="color:${t.c}">${s.label}</b>, o retorno em ${bt.dias} dias foi
        <b style="color:${bucket.mean > 0 ? "var(--up)" : "var(--down)"}">${E.pct(bucket.mean, 2)}</b> em média,
        positivo em <b style="color:var(--txt)">${bucket.hitRate.toFixed(0)}%</b> dos casos.</div>
      <div class="grid3" style="margin-top:12px">
        <div class="cell"><div class="cellTop">MEDIANA</div><div class="cellVal">${E.pct(bucket.median, 1)}</div></div>
        <div class="cell"><div class="cellTop">PIOR CASO</div><div class="cellVal" style="color:var(--down)">${E.pct(bucket.worst, 0)}</div></div>
        <div class="cell"><div class="cellTop">MELHOR</div><div class="cellVal" style="color:var(--up)">${E.pct(bucket.best, 0)}</div></div>
      </div>
      <div style="font-size:10px;color:var(--faint);margin-top:10px;line-height:1.5">
        Compare com a média geral de ${E.pct(bt.baseline.mean, 2)}: essa é a diferença que o sinal
        realmente acrescenta, se acrescenta.</div>
    </div>` : ""}

    <div class="card">
      <div class="lbl">FATORES QUE COMPÕEM O SCORE</div>
      ${s.fatores.map((f) => {
        const col = f.dir > 0 ? "var(--up)" : f.dir < 0 ? "var(--down)" : "var(--faint)";
        return `<div class="fac"><span style="color:${col}">${f.dir > 0 ? "▲" : f.dir < 0 ? "▼" : "•"}</span>
          <span>${f.txt}</span><span class="facW">${f.peso ? "peso " + f.peso : ""}</span></div>`;
      }).join("")}
    </div>

    <div class="card">
      <div class="lbl">${{ curto: "40 DIAS", medio: "160 DIAS", longo: "400 DIAS" }[tab]}</div>
      ${chart(rows, keys)}
    </div>

    ${tab === "curto" ? `<div class="card"><div class="lbl">RSI (14) E ESTOCÁSTICO</div>
      ${oscChart(rows, "rsi", [[70, "var(--down)"], [50, "var(--line)"], [30, "var(--up)"]], "var(--warn)")}
      <div class="legend"><span><span class="dot" style="background:var(--warn)"></span>RSI ${IND.rsi[L]?.toFixed(0)}</span>
        <span>Estocástico %K ${IND.stochK[L]?.toFixed(0)}</span></div></div>` : ""}

    <div class="card">
      <div class="lbl">GESTÃO DE RISCO</div>
      <div class="grid2" style="margin-bottom:13px">
        <div><label>CAPITAL (USD)</label><input type="number" id="cap" value="${capital}" min="100" step="100"></div>
        <div><label>RISCO POR TRADE (%)</label><input type="number" id="rsk" value="${riskPct}" min="0.1" max="10" step="0.1"></div>
      </div>
      ${risk ? `
      <div class="grid2">
        <div class="cell"><div class="cellTop">VOLATILIDADE (ATR)</div>
          <div class="cellVal">${risk.atrPct.toFixed(2)}%</div>
          <div class="cellSub">${E.usd(risk.atr)}/dia</div></div>
        <div class="cell"><div class="cellTop">STOP SUGERIDO</div>
          <div class="cellVal" style="color:var(--down)">${E.usd(risk.stopLong)}</div>
          <div class="cellSub">2× ATR abaixo</div></div>
        <div class="cell"><div class="cellTop">POSIÇÃO</div>
          <div class="cellVal">${risk.qtd.toFixed(4)}</div>
          <div class="cellSub">BTC</div></div>
        <div class="cell"><div class="cellTop">EXPOSIÇÃO</div>
          <div class="cellVal">${risk.exposicaoPct.toFixed(0)}%</div>
          <div class="cellSub">${E.usd(risk.exposicao)}</div></div>
      </div>
      <div style="font-size:10.5px;color:var(--faint);margin-top:11px;line-height:1.55">
        O stop sai da volatilidade real do ativo, não de um número redondo. Arriscando ${riskPct}% de
        ${E.usd(capital)}, você perde ${E.usd(risk.riscoValor)} se o stop disparar — independente de onde ele fique.
        Alvos a 2R: ${E.usd(risk.alvo2R)} · 3R: ${E.usd(risk.alvo3R)}.</div>
      ` : "<div style='font-size:11px;color:var(--dim)'>ATR indisponível.</div>"}
    </div>

    <div class="note">ⓘ Fonte: ${RAW.fonte}${RAW.ohlc ? " (OHLCV real)" : " (só fechamento — ATR e ADX aproximados)"} ·
      ${IND.close.length} candles diários. Leitura técnica automatizada, não é recomendação de investimento.</div>
  </div>`;

  const cap = $("cap"), rsk = $("rsk");
  if (cap) cap.onchange = (e) => { capital = Math.max(100, +e.target.value || 10000); render(); };
  if (rsk) rsk.onchange = (e) => { riskPct = Math.min(10, Math.max(0.1, +e.target.value || 1)); render(); };
}

const forca = (r) => r == null ? "—" : (Math.abs(r) > .7 ? "forte" : Math.abs(r) > .4 ? "moderada" : Math.abs(r) > .15 ? "fraca" : "nula");

function renderTabs() {
  $("tabs").innerHTML = TABS.map(([id, label]) =>
    `<button class="tab ${tab === id ? "on" : ""}" data-t="${id}">${ICONS[id]}<span>${label}</span></button>`).join("");
  document.querySelectorAll(".tab").forEach((b) => b.onclick = () => { tab = b.dataset.t; renderTabs(); render(); });
}

// ---------- carga ----------
async function load() {
  const b = $("body");
  b.innerHTML = `<div class="card" style="text-align:center;padding:30px 8px">
    <div class="spin" style="font-size:22px;color:var(--btc)">◜</div>
    <div style="font-size:12px;color:var(--dim);margin-top:12px">Carregando série histórica…</div>
    <div style="font-size:10px;color:var(--ghost);margin-top:5px">indicadores e backtest rodam no seu aparelho</div></div>`;
  try {
    const res = await fetch("/api/market");
    if (!res.ok) throw new Error("status " + res.status);
    const raw = await res.json();
    if (!raw.btc?.length) throw new Error("série vazia");

    IND = E.buildIndicators(raw.btc);
    RAW = raw;
    ["curto", "medio", "longo"].forEach((hz) => { BT[hz] = E.backtest(IND, hz); });

    // correlações
    const btcR = E.returns(IND.close), map = {};
    IND.dates.slice(1).forEach((d, i) => map[d] = btcR[i]);
    const defs = [["sp500", "S&P 500", "var(--blue)"], ["nasdaq", "Nasdaq", "var(--violet)"],
                  ["gold", "Ouro", "var(--gold)"], ["dxy", "Dólar (DXY)", "var(--up)"]];
    RAW.corrs = defs.map(([k, name, color]) => {
      if (!raw[k]) return { name, color, error: true, r30: null, r90: null, r365: null, n: 0 };
      const iR = E.returns(raw[k].map((p) => p.close)), iD = raw[k].slice(1).map((p) => p.date);
      const A = [], B = [];
      iD.forEach((d, i) => { if (map[d] !== undefined) { A.push(map[d]); B.push(iR[i]); } });
      const w = (n) => E.pearson(A.slice(-n), B.slice(-n));
      return { name, color, r30: w(30), r90: w(90), r365: w(365), n: A.length };
    });

    const L = IND.close.length - 1;
    const chg = ((IND.close[L] - IND.close[L - 1]) / IND.close[L - 1]) * 100;
    $("px").textContent = E.usd(IND.close[L]);
    const c = $("chg");
    c.textContent = (chg >= 0 ? "▲ " : "▼ ") + Math.abs(chg).toFixed(2) + "%";
    c.style.color = chg >= 0 ? "var(--up)" : "var(--down)";
    $("stamp").textContent = `fechamento ${IND.dates[L]} · ${IND.close.length} candles · ${raw.fonte}`;
    render();
  } catch (e) {
    b.innerHTML = `<div class="card" style="border-color:rgba(255,92,108,.35)">
      <div style="font-size:12px;color:var(--dim);line-height:1.5">Não foi possível carregar os dados.<br>
        <span style="color:var(--ghost);font-size:10.5px">${e.message}</span></div>
      <button class="btn" id="retry">Tentar de novo</button></div>`;
    $("retry").onclick = load;
  }
}

$("reload").onclick = load;
renderTabs();
load();
