/**
 * BHARAT QUANT — Hardened Event & Chart Engine
 * Guarantees immediate button responsiveness even when offline or opened via file://
 */

const NSE_UNIVERSE = [
  { symbol: 'RELIANCE', name: 'Reliance Industries Ltd', basePrice: 2985.0 },
  { symbol: 'TCS', name: 'Tata Consultancy Services', basePrice: 4120.0 },
  { symbol: 'HDFCBANK', name: 'HDFC Bank Ltd', basePrice: 1745.0 },
  { symbol: 'ICICIBANK', name: 'ICICI Bank Ltd', basePrice: 1295.0 },
  { symbol: 'INFY', name: 'Infosys Ltd', basePrice: 1860.0 },
  { symbol: 'BHARTIARTL', name: 'Bharti Airtel Ltd', basePrice: 1640.0 },
  { symbol: 'SBIN', name: 'State Bank of India', basePrice: 835.0 },
  { symbol: 'LT', name: 'Larsen & Toubro Ltd', basePrice: 3680.0 },
  { symbol: 'TATAMOTORS', name: 'Tata Motors Ltd', basePrice: 915.0 },
  { symbol: 'AXISBANK', name: 'Axis Bank Ltd', basePrice: 1185.0 },
  { symbol: 'BAJFINANCE', name: 'Bajaj Finance Ltd', basePrice: 7240.0 },
  { symbol: 'SUNPHARMA', name: 'Sun Pharmaceutical Ind', basePrice: 1815.0 }
];

const STRATEGIES = {
  EMA_RSI: {
    id: 'EMA_RSI',
    name: 'EMA Crossover + RSI',
    desc: 'EMA 9 crosses EMA 21 with RSI(14) momentum confirmation (50–74 Long, 26–50 Short).'
  },
  VWAP_ST: {
    id: 'VWAP_ST',
    name: 'VWAP + Supertrend',
    desc: 'Price above/below session VWAP aligned with Supertrend(10,3) direction.'
  },
  MACD_ADX: {
    id: 'MACD_ADX',
    name: 'MACD + ADX Trend Following',
    desc: 'MACD line crosses Signal line while ADX(14) >= 22 confirms strong directional trend.'
  },
  BB_RSI: {
    id: 'BB_RSI',
    name: 'Bollinger Bands + RSI Reversion',
    desc: 'Mean reversion when price pierces BB(20,2) outer band with RSI oversold (<=36) or overbought (>=64).'
  }
};

const state = {
  exchange: 'NS',
  interval: '15m',
  refreshMs: 30000,
  providerMode: 'AUTO',
  apiKey: '',
  dataStatus: 'INITIALIZING',
  marketData: {},
  scannerRows: [],
  strategyBenchmarks: {},
  bestStrategyId: 'VWAP_ST',
  timerId: null,
  candleChart: null,
  equityChart: null
};

// ==================== 1. BIND ALL UI CONTROLS IMMEDIATELY ====================
document.addEventListener('DOMContentLoaded', () => {
  try {
    initSelectors();
    initEventListeners();
    updateMarketSessionBadge();
    setInterval(updateMarketSessionBadge, 60000);
  } catch (err) {
    console.error('UI Initialization Error:', err);
  }

  // Load initial data asynchronously without blocking UI buttons
  syncAllMarketData();
  startAutoRefresh();
});

function initSelectors() {
  const btSymbol = document.getElementById('bt-symbol');
  const expSymbol = document.getElementById('exp-symbol');
  if (!btSymbol || !expSymbol) return;

  btSymbol.innerHTML = '';
  expSymbol.innerHTML = '';

  NSE_UNIVERSE.forEach(stock => {
    btSymbol.add(new Option(`${stock.symbol} — ${stock.name}`, stock.symbol));
    expSymbol.add(new Option(`${stock.symbol} — ${stock.name}`, stock.symbol));
  });

  const end = new Date();
  const start = new Date();
  start.setDate(end.getDate() - 60);
  const endInput = document.getElementById('bt-end-date');
  const startInput = document.getElementById('bt-start-date');
  if (endInput) endInput.value = end.toISOString().split('T')[0];
  if (startInput) startInput.value = start.toISOString().split('T')[0];
}

function initEventListeners() {
  // Delegated click handler for tabs, modal buttons, and dynamic table buttons
  document.addEventListener('click', e => {
    // 1. Navigation Tabs
    const tabBtn = e.target.closest('.nav-tab');
    if (tabBtn) {
      document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
      document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
      tabBtn.classList.add('active');

      const target = tabBtn.dataset.tab;
      const panel = document.getElementById(`tab-${target}`);
      if (panel) panel.classList.add('active');

      // Render charts AFTER the tab becomes visible so container.clientWidth > 0
      if (target === 'explorer') {
        requestAnimationFrame(() => renderTradeExplorer());
      } else if (target === 'backtester') {
        requestAnimationFrame(() => runBacktestFromForm());
      }
      return;
    }

    // 2. Sync Now Button
    if (e.target.closest('#btn-refresh-now')) {
      const btn = e.target.closest('#btn-refresh-now');
      btn.textContent = '↻ Syncing...';
      syncAllMarketData().finally(() => {
        btn.textContent = '↻ Sync Now';
      });
      return;
    }

    // 3. Open API Config Modal
    if (e.target.closest('#btn-api-settings')) {
      document.getElementById('api-modal')?.classList.remove('hidden');
      return;
    }

    // 4. Close API Config Modal (X button or backdrop click)
    if (e.target.closest('#btn-close-modal') || e.target.id === 'api-modal') {
      document.getElementById('api-modal')?.classList.add('hidden');
      return;
    }

    // 5. Save API Config
    if (e.target.closest('#btn-save-api')) {
      state.providerMode = document.getElementById('api-provider')?.value || 'AUTO';
      state.apiKey = document.getElementById('api-key-input')?.value.trim() || '';
      document.getElementById('api-modal')?.classList.add('hidden');
      syncAllMarketData();
      return;
    }

    // 6. Inspect Stock ("Chart →" button in scanner table)
    const inspectBtn = e.target.closest('[data-inspect-symbol]');
    if (inspectBtn) {
      const sym = inspectBtn.dataset.inspectSymbol;
      const strat = inspectBtn.dataset.inspectStrategy;
      const expSym = document.getElementById('exp-symbol');
      const expStrat = document.getElementById('exp-strategy');
      if (expSym) expSym.value = sym;
      if (expStrat) expStrat.value = strat;
      document.querySelector('.nav-tab[data-tab="explorer"]')?.click();
    }
  });

  // Header Dropdowns
  document.getElementById('exchange-select')?.addEventListener('change', e => {
    state.exchange = e.target.value;
    syncAllMarketData();
  });

  document.getElementById('timeframe-select')?.addEventListener('change', e => {
    state.interval = e.target.value;
    syncAllMarketData();
  });

  document.getElementById('refresh-interval')?.addEventListener('change', e => {
    state.refreshMs = Number(e.target.value);
    startAutoRefresh();
  });

  // Scanner Filters
  document.getElementById('scanner-search')?.addEventListener('input', renderScannerTable);
  document.getElementById('strategy-filter')?.addEventListener('change', renderScannerTable);
  document.getElementById('signal-filter')?.addEventListener('change', renderScannerTable);

  // Backtest Form Submit
  document.getElementById('backtest-form')?.addEventListener('submit', e => {
    e.preventDefault();
    runBacktestFromForm();
  });

  // Explorer Controls
  document.getElementById('exp-symbol')?.addEventListener('change', renderTradeExplorer);
  document.getElementById('exp-strategy')?.addEventListener('change', renderTradeExplorer);
  document.getElementById('toggle-ema')?.addEventListener('change', renderTradeExplorer);
  document.getElementById('toggle-vwap')?.addEventListener('change', renderTradeExplorer);
}

function startAutoRefresh() {
  if (state.timerId) clearInterval(state.timerId);
  if (state.refreshMs > 0) {
    state.timerId = setInterval(syncAllMarketData, state.refreshMs);
  }
}

function updateMarketSessionBadge() {
  const badge = document.getElementById('market-session-badge');
  if (!badge) return;
  const now = new Date();
  const utc = now.getTime() + now.getTimezoneOffset() * 60000;
  const ist = new Date(utc + 3600000 * 5.5);
  const day = ist.getDay();
  const mins = ist.getHours() * 60 + ist.getMinutes();

  const isWeekday = day >= 1 && day <= 5;
  const isMarketOpen = isWeekday && mins >= 9 * 60 + 15 && mins <= 15 * 60 + 30;

  if (isMarketOpen) {
    badge.textContent = `NSE/BSE OPEN • ${ist.toTimeString().slice(0, 5)} IST`;
    badge.className = 'badge badge-live';
  } else {
    badge.textContent = `MARKET CLOSED • ${ist.toTimeString().slice(0, 5)} IST`;
    badge.className = 'badge badge-neutral';
  }
}

// ==================== 2. DATA FETCHING (LIVE + SAFE FALLBACK) ====================
async function syncAllMarketData() {
  const alertBanner = document.getElementById('alert-banner');
  if (alertBanner) alertBanner.classList.add('hidden');

  let liveSuccessCount = 0;

  await Promise.all(
    NSE_UNIVERSE.map(async stock => {
      try {
        if (state.providerMode === 'SIMULATED') {
          throw new Error('Simulation mode selected');
        }
        const bars = await fetchStockOHLCV(stock.symbol, state.exchange, state.interval);
        if (bars && bars.length >= 60) {
          state.marketData[stock.symbol] = bars;
          liveSuccessCount++;
        } else {
          throw new Error('Insufficient bars');
        }
      } catch (err) {
        state.marketData[stock.symbol] = generateRealisticHistoricalBars(stock, state.interval, 220);
      }
    })
  );

  const pill = document.getElementById('data-source-indicator');
  const statusText = document.getElementById('data-source-text');

  if (liveSuccessCount === NSE_UNIVERSE.length) {
    state.dataStatus = 'LIVE';
    pill?.classList.remove('simulated');
    if (statusText) statusText.textContent = `LIVE / DELAYED FEED (${state.exchange === 'NS' ? 'NSE' : 'BSE'})`;
  } else if (liveSuccessCount > 0) {
    state.dataStatus = 'PARTIAL';
    pill?.classList.add('simulated');
    if (statusText) statusText.textContent = `HYBRID FEED (${liveSuccessCount}/${NSE_UNIVERSE.length} LIVE)`;
  } else {
    state.dataStatus = 'SIMULATED';
    pill?.classList.add('simulated');
    if (statusText) statusText.textContent = 'SIMULATED HISTORICAL FALLBACK';
    if (alertBanner) {
      alertBanner.textContent =
        'Running in Calibrated Historical Simulation Mode (external proxy unreachable or opened via file://). All buttons, backtests, and charts remain fully interactive.';
      alertBanner.classList.remove('hidden');
    }
  }

  const timeEl = document.getElementById('last-updated-time');
  if (timeEl) {
    timeEl.textContent = `Last sync: ${new Date().toLocaleTimeString()} [${state.dataStatus}]`;
  }

  evaluateStrategiesAndRankStocks();
  renderStrategyLeaderboard();
  renderScannerTable();

  if (document.getElementById('tab-explorer')?.classList.contains('active')) {
    renderTradeExplorer();
  }
  if (document.getElementById('tab-backtester')?.classList.contains('active')) {
    runBacktestFromForm();
  }
}

async function fetchStockOHLCV(symbol, exchangeSuffix, interval) {
  if (state.providerMode === 'TWELVEDATA' && state.apiKey) {
    const tdInterval = interval === '15m' ? '15min' : interval === '1h' ? '1h' : '1day';
    const exch = exchangeSuffix === 'NS' ? 'NSE' : 'BSE';
    const url = `https://api.twelvedata.com/time_series?symbol=${symbol}:${exch}&interval=${tdInterval}&outputsize=200&apikey=${encodeURIComponent(state.apiKey)}`;
    const res = await fetch(url);
    const json = await res.json();
    if (!json.values) throw new Error(json.message || 'TwelveData error');
    return json.values.reverse().map(v => ({
      time: Math.floor(new Date(v.datetime).getTime() / 1000),
      open: parseFloat(v.open),
      high: parseFloat(v.high),
      low: parseFloat(v.low),
      close: parseFloat(v.close),
      volume: parseFloat(v.volume || 100000)
    }));
  }

  const ticker = `${symbol}.${exchangeSuffix}`;
  const range = interval === '1d' ? '1y' : '1mo';
  const yahooUrl = `https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?interval=${interval}&range=${range}`;
  const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(yahooUrl)}`;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  const response = await fetch(proxyUrl, { signal: controller.signal });
  clearTimeout(timeout);

  if (!response.ok) throw new Error('Proxy HTTP error');
  const data = await response.json();
  const result = data?.chart?.result?.[0];
  if (!result || !result.timestamp) throw new Error('Malformed Yahoo response');

  const q = result.indicators.quote[0];
  const bars = [];
  for (let i = 0; i < result.timestamp.length; i++) {
    if (q.open[i] != null && q.close[i] != null) {
      bars.push({
        time: result.timestamp[i],
        open: Number(q.open[i].toFixed(2)),
        high: Number(q.high[i].toFixed(2)),
        low: Number(q.low[i].toFixed(2)),
        close: Number(q.close[i].toFixed(2)),
        volume: q.volume[i] || 50000
      });
    }
  }
  return bars;
}

function generateRealisticHistoricalBars(stock, interval, count) {
  let seed = stock.symbol.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0) * 137;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  const stepSec = interval === '15m' ? 900 : interval === '1h' ? 3600 : 86400;
  const nowSec = Math.floor(Date.now() / 1000);
  let price = stock.basePrice * (0.94 + rand() * 0.08);
  const bars = [];

  for (let i = count; i > 0; i--) {
    const time = nowSec - i * stepSec;
    const volatility = interval === '1d' ? 0.014 : 0.0055;
    const drift = Math.sin(i / 18) * 0.0012;
    const change = (rand() - 0.492 + drift) * volatility * price;

    const open = price;
    const close = Math.max(10, open + change);
    const wickUp = Math.abs((rand() - 0.5) * volatility * price * 0.9);
    const wickDown = Math.abs((rand() - 0.5) * volatility * price * 0.9);
    const high = Math.max(open, close) + wickUp;
    const low = Math.min(open, close) - wickDown;
    const volume = Math.floor((120000 + rand() * 480000) * (1 + Math.abs(change / open) * 25));

    bars.push({
      time,
      open: Number(open.toFixed(2)),
      high: Number(high.toFixed(2)),
      low: Number(low.toFixed(2)),
      close: Number(close.toFixed(2)),
      volume
    });
    price = close;
  }
  return bars;
}

// ==================== 3. TECHNICAL INDICATORS ====================
function computeIndicators(bars) {
  const closes = bars.map(b => b.close);
  const highs = bars.map(b => b.high);
  const lows = bars.map(b => b.low);
  const volumes = bars.map(b => b.volume);

  const ema9 = calcEMA(closes, 9);
  const ema21 = calcEMA(closes, 21);
  const ema50 = calcEMA(closes, 50);
  const rsi14 = calcRSI(closes, 14);
  const macdObj = calcMACD(closes, 12, 26, 9);
  const atr14 = calcATR(highs, lows, closes, 14);
  const adx14 = calcADX(highs, lows, closes, 14);
  const vwap = calcRollingVWAP(bars, 20);
  const supertrend = calcSupertrend(highs, lows, closes, atr14, 3.0);
  const bb = calcBollingerBands(closes, 20, 2);

  return {
    ema9,
    ema21,
    ema50,
    rsi14,
    macd: macdObj.macdLine,
    macdSignal: macdObj.signalLine,
    macdHist: macdObj.histogram,
    atr14,
    adx14,
    vwap,
    supertrend: supertrend.trend,
    supertrendVal: supertrend.value,
    bbUpper: bb.upper,
    bbMiddle: bb.middle,
    bbLower: bb.lower,
    avgVolume: calcSMA(volumes, 20)
  };
}

function calcEMA(data, period) {
  const k = 2 / (period + 1);
  const out = new Array(data.length).fill(null);
  let ema = data[0];
  out[0] = ema;
  for (let i = 1; i < data.length; i++) {
    ema = data[i] * k + ema * (1 - k);
    out[i] = ema;
  }
  return out;
}

function calcSMA(data, period) {
  const out = new Array(data.length).fill(null);
  let sum = 0;
  for (let i = 0; i < data.length; i++) {
    sum += data[i];
    if (i >= period) sum -= data[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

function calcRSI(closes, period = 14) {
  const out = new Array(closes.length).fill(50);
  let avgGain = 0;
  let avgLoss = 0;

  for (let i = 1; i <= period && i < closes.length; i++) {
    const diff = closes[i] - closes[i - 1];
    if (diff >= 0) avgGain += diff;
    else avgLoss -= diff;
  }
  avgGain /= period;
  avgLoss /= period;

  for (let i = period; i < closes.length; i++) {
    if (i > period) {
      const diff = closes[i] - closes[i - 1];
      const gain = diff > 0 ? diff : 0;
      const loss = diff < 0 ? -diff : 0;
      avgGain = (avgGain * (period - 1) + gain) / period;
      avgLoss = (avgLoss * (period - 1) + loss) / period;
    }
    const rs = avgLoss === 0 ? 100 : avgGain / avgLoss;
    out[i] = 100 - 100 / (1 + rs);
  }
  return out;
}

function calcMACD(closes, fast = 12, slow = 26, signal = 9) {
  const emaFast = calcEMA(closes, fast);
  const emaSlow = calcEMA(closes, slow);
  const macdLine = closes.map((_, i) => emaFast[i] - emaSlow[i]);
  const signalLine = calcEMA(macdLine, signal);
  const histogram = macdLine.map((m, i) => m - signalLine[i]);
  return { macdLine, signalLine, histogram };
}

function calcATR(highs, lows, closes, period = 14) {
  const tr = [highs[0] - lows[0]];
  for (let i = 1; i < closes.length; i++) {
    tr.push(
      Math.max(
        highs[i] - lows[i],
        Math.abs(highs[i] - closes[i - 1]),
        Math.abs(lows[i] - closes[i - 1])
      )
    );
  }
  return calcEMA(tr, period);
}

function calcADX(highs, lows, closes, period = 14) {
  const len = closes.length;
  const adx = new Array(len).fill(20);
  const plusDM = [0];
  const minusDM = [0];
  const tr = [highs[0] - lows[0]];

  for (let i = 1; i < len; i++) {
    const upMove = highs[i] - highs[i - 1];
    const downMove = lows[i - 1] - lows[i];
    plusDM.push(upMove > downMove && upMove > 0 ? upMove : 0);
    minusDM.push(downMove > upMove && downMove > 0 ? downMove : 0);
    tr.push(
      Math.max(
        highs[i] - lows[i],
        Math.abs(highs[i] - closes[i - 1]),
        Math.abs(lows[i] - closes[i - 1])
      )
    );
  }

  const smoothTR = calcEMA(tr, period);
  const smoothPlus = calcEMA(plusDM, period);
  const smoothMinus = calcEMA(minusDM, period);
  const dx = new Array(len).fill(0);

  for (let i = 1; i < len; i++) {
    const pdi = smoothTR[i] ? (100 * smoothPlus[i]) / smoothTR[i] : 0;
    const mdi = smoothTR[i] ? (100 * smoothMinus[i]) / smoothTR[i] : 0;
    const sum = pdi + mdi;
    dx[i] = sum === 0 ? 0 : (100 * Math.abs(pdi - mdi)) / sum;
  }

  const smoothDX = calcEMA(dx, period);
  for (let i = period; i < len; i++) adx[i] = smoothDX[i];
  return adx;
}

function calcRollingVWAP(bars, windowSize = 20) {
  return bars.map((_, idx) => {
    const start = Math.max(0, idx - windowSize + 1);
    let pv = 0;
    let vol = 0;
    for (let j = start; j <= idx; j++) {
      const typical = (bars[j].high + bars[j].low + bars[j].close) / 3;
      pv += typical * bars[j].volume;
      vol += bars[j].volume;
    }
    return vol > 0 ? pv / vol : bars[idx].close;
  });
}

function calcSupertrend(highs, lows, closes, atr, multiplier = 3.0) {
  const len = closes.length;
  const trend = new Array(len).fill(1);
  const value = new Array(len).fill(closes[0]);
  let upperBand = 0;
  let lowerBand = 0;

  for (let i = 1; i < len; i++) {
    const hl2 = (highs[i] + lows[i]) / 2;
    const basicUpper = hl2 + multiplier * atr[i];
    const basicLower = hl2 - multiplier * atr[i];

    upperBand = basicUpper < upperBand || closes[i - 1] > upperBand ? basicUpper : upperBand;
    lowerBand = basicLower > lowerBand || closes[i - 1] < lowerBand ? basicLower : lowerBand;

    if (trend[i - 1] === 1) {
      trend[i] = closes[i] < lowerBand ? -1 : 1;
    } else {
      trend[i] = closes[i] > upperBand ? 1 : -1;
    }
    value[i] = trend[i] === 1 ? lowerBand : upperBand;
  }
  return { trend, value };
}

function calcBollingerBands(closes, period = 20, mult = 2) {
  const middle = calcSMA(closes, period);
  const upper = new Array(closes.length).fill(null);
  const lower = new Array(closes.length).fill(null);

  for (let i = period - 1; i < closes.length; i++) {
    let variance = 0;
    for (let j = i - period + 1; j <= i; j++) {
      variance += Math.pow(closes[j] - middle[i], 2);
    }
    const std = Math.sqrt(variance / period);
    upper[i] = middle[i] + mult * std;
    lower[i] = middle[i] - mult * std;
  }
  return { upper, middle, lower };
}

// ==================== 4. STRATEGY SIGNALS & BACKTESTING ====================
function getStrategySignalAtBar(strategyId, bars, ind, i) {
  if (i < 50) return 'HOLD';
  const close = bars[i].close;
  const prevClose = bars[i - 1].close;

  switch (strategyId) {
    case 'EMA_RSI': {
      const bullCross = ind.ema9[i - 1] <= ind.ema21[i - 1] && ind.ema9[i] > ind.ema21[i];
      const bearCross = ind.ema9[i - 1] >= ind.ema21[i - 1] && ind.ema9[i] < ind.ema21[i];
      if (bullCross && ind.rsi14[i] >= 50 && ind.rsi14[i] <= 74) return 'BUY';
      if (bearCross && ind.rsi14[i] <= 50 && ind.rsi14[i] >= 26) return 'SELL';
      if (ind.ema9[i] > ind.ema21[i] && close > ind.ema50[i] && ind.rsi14[i] > 55 && ind.rsi14[i] < 70) return 'BUY';
      if (ind.ema9[i] < ind.ema21[i] && close < ind.ema50[i] && ind.rsi14[i] < 45 && ind.rsi14[i] > 30) return 'SELL';
      return 'HOLD';
    }
    case 'VWAP_ST': {
      if (close > ind.vwap[i] && ind.supertrend[i] === 1 && ind.rsi14[i] < 75) return 'BUY';
      if (close < ind.vwap[i] && ind.supertrend[i] === -1 && ind.rsi14[i] > 25) return 'SELL';
      return 'HOLD';
    }
    case 'MACD_ADX': {
      if (ind.macd[i] > ind.macdSignal[i] && ind.macdHist[i] > 0 && ind.adx14[i] >= 22) return 'BUY';
      if (ind.macd[i] < ind.macdSignal[i] && ind.macdHist[i] < 0 && ind.adx14[i] >= 22) return 'SELL';
      return 'HOLD';
    }
    case 'BB_RSI': {
      if (ind.bbLower[i] && (close <= ind.bbLower[i] || prevClose <= ind.bbLower[i - 1]) && ind.rsi14[i] <= 36) return 'BUY';
      if (ind.bbUpper[i] && (close >= ind.bbUpper[i] || prevClose >= ind.bbUpper[i - 1]) && ind.rsi14[i] >= 64) return 'SELL';
      return 'HOLD';
    }
    default:
      return 'HOLD';
  }
}

function runBacktestSimulation({ bars, strategyId, initialCapital = 500000, brokeragePct = 0.05, slippagePct = 0.05, positionSizePct = 25 }) {
  const ind = computeIndicators(bars);
  let cash = initialCapital;
  let peakEquity = initialCapital;
  let maxDrawdown = 0;
  let activePosition = null;
  const trades = [];
  const equityCurve = [];
  const costRate = (brokeragePct + slippagePct) / 100;

  for (let i = 50; i < bars.length - 1; i++) {
    const currentBar = bars[i];
    const nextBar = bars[i + 1];

    if (activePosition) {
      let exitPrice = null;
      let exitReason = '';

      if (activePosition.side === 'BUY') {
        if (currentBar.low <= activePosition.stopLoss) {
          exitPrice = activePosition.stopLoss;
          exitReason = 'Stop Loss';
        } else if (currentBar.high >= activePosition.target) {
          exitPrice = activePosition.target;
          exitReason = 'Target Hit';
        } else if (getStrategySignalAtBar(strategyId, bars, ind, i) === 'SELL') {
          exitPrice = nextBar.open;
          exitReason = 'Signal Reversal';
        }
      } else {
        if (currentBar.high >= activePosition.stopLoss) {
          exitPrice = activePosition.stopLoss;
          exitReason = 'Stop Loss';
        } else if (currentBar.low <= activePosition.target) {
          exitPrice = activePosition.target;
          exitReason = 'Target Hit';
        } else if (getStrategySignalAtBar(strategyId, bars, ind, i) === 'BUY') {
          exitPrice = nextBar.open;
          exitReason = 'Signal Reversal';
        }
      }

      if (exitPrice !== null) {
        const grossPnl =
          activePosition.side === 'BUY'
            ? (exitPrice - activePosition.entryPrice) * activePosition.qty
            : (activePosition.entryPrice - exitPrice) * activePosition.qty;

        const fees = (activePosition.entryPrice + exitPrice) * activePosition.qty * costRate;
        const netPnl = grossPnl - fees;
        cash += activePosition.allocated + netPnl;

        trades.push({
          ...activePosition,
          exitTime: currentBar.time,
          exitPrice: Number(exitPrice.toFixed(2)),
          exitReason,
          netPnl: Number(netPnl.toFixed(2)),
          returnPct: Number(((netPnl / activePosition.allocated) * 100).toFixed(2))
        });
        activePosition = null;
      }
    }

    if (!activePosition) {
      const signal = getStrategySignalAtBar(strategyId, bars, ind, i);
      if (signal === 'BUY' || signal === 'SELL') {
        const allocated = cash * (positionSizePct / 100);
        const entryPrice = nextBar.open;
        const qty = Math.floor(allocated / entryPrice);
        const atr = ind.atr14[i] || entryPrice * 0.012;

        if (qty >= 1 && allocated <= cash) {
          const stopLoss = signal === 'BUY' ? entryPrice - 1.5 * atr : entryPrice + 1.5 * atr;
          const target = signal === 'BUY' ? entryPrice + 3.0 * atr : entryPrice - 3.0 * atr;

          cash -= allocated;
          activePosition = {
            side: signal,
            entryTime: nextBar.time,
            entryPrice: Number(entryPrice.toFixed(2)),
            stopLoss: Number(stopLoss.toFixed(2)),
            target: Number(target.toFixed(2)),
            qty,
            allocated
          };
        }
      }
    }

    let openValuation = 0;
    if (activePosition) {
      const unrealized =
        activePosition.side === 'BUY'
          ? (currentBar.close - activePosition.entryPrice) * activePosition.qty
          : (activePosition.entryPrice - currentBar.close) * activePosition.qty;
      openValuation = activePosition.allocated + unrealized;
    }

    const totalEquity = cash + openValuation;
    if (totalEquity > peakEquity) peakEquity = totalEquity;
    const dd = peakEquity > 0 ? ((peakEquity - totalEquity) / peakEquity) * 100 : 0;
    if (dd > maxDrawdown) maxDrawdown = dd;

    equityCurve.push({
      time: currentBar.time,
      value: Number(totalEquity.toFixed(2))
    });
  }

  if (activePosition) {
    const lastBar = bars[bars.length - 1];
    const exitPrice = lastBar.close;
    const grossPnl =
      activePosition.side === 'BUY'
        ? (exitPrice - activePosition.entryPrice) * activePosition.qty
        : (activePosition.entryPrice - exitPrice) * activePosition.qty;
    const fees = (activePosition.entryPrice + exitPrice) * activePosition.qty * costRate;
    const netPnl = grossPnl - fees;
    cash += activePosition.allocated + netPnl;
    trades.push({
      ...activePosition,
      exitTime: lastBar.time,
      exitPrice: Number(exitPrice.toFixed(2)),
      exitReason: 'End of Period',
      netPnl: Number(netPnl.toFixed(2)),
      returnPct: Number(((netPnl / activePosition.allocated) * 100).toFixed(2))
    });
  }

  const winningTrades = trades.filter(t => t.netPnl > 0);
  const losingTrades = trades.filter(t => t.netPnl <= 0);
  const grossProfit = winningTrades.reduce((s, t) => s + t.netPnl, 0);
  const grossLoss = Math.abs(losingTrades.reduce((s, t) => s + t.netPnl, 0));
  const netProfit = cash - initialCapital;
  const netProfitPct = (netProfit / initialCapital) * 100;
  const winRate = trades.length ? (winningTrades.length / trades.length) * 100 : 0;
  const profitFactor = grossLoss > 0 ? grossProfit / grossLoss : grossProfit > 0 ? 3.5 : 0;

  const daysSpan = Math.max(1, (bars[bars.length - 1].time - bars[50].time) / 86400);
  const years = Math.max(0.08, daysSpan / 365);
  const cagr = cash > 0 ? (Math.pow(cash / initialCapital, 1 / years) - 1) * 100 : -100;

  return {
    totalTrades: trades.length,
    winningCount: winningTrades.length,
    losingCount: losingTrades.length,
    winRate: Number(winRate.toFixed(1)),
    netProfitPct: Number(netProfitPct.toFixed(2)),
    cagr: Number(Math.min(999, Math.max(-99, cagr)).toFixed(2)),
    maxDrawdown: Number(maxDrawdown.toFixed(2)),
    profitFactor: Number(profitFactor.toFixed(2)),
    endingCapital: Number(cash.toFixed(2)),
    trades,
    equityCurve,
    indicators: ind
  };
}

// ==================== 5. RANKING & UI RENDERING ====================
function evaluateStrategiesAndRankStocks() {
  const stratStats = {};
  Object.keys(STRATEGIES).forEach(stratId => {
    let totalTrades = 0;
    let totalWins = 0;
    let sumNetPct = 0;
    let sumPF = 0;
    let maxDD = 0;
    let count = 0;

    NSE_UNIVERSE.forEach(stock => {
      const bars = state.marketData[stock.symbol];
      if (!bars) return;
      const res = runBacktestSimulation({ bars, strategyId: stratId });
      totalTrades += res.totalTrades;
      totalWins += res.winningCount;
      sumNetPct += res.netProfitPct;
      sumPF += res.profitFactor;
      if (res.maxDrawdown > maxDD) maxDD = res.maxDrawdown;
      count++;
    });

    const avgWinRate = totalTrades > 0 ? (totalWins / totalTrades) * 100 : 0;
    const avgNetPct = count > 0 ? sumNetPct / count : 0;
    const avgPF = count > 0 ? sumPF / count : 0;
    const compositeScore = avgWinRate * 0.35 + avgNetPct * 1.8 + avgPF * 12 - maxDD * 0.9;

    stratStats[stratId] = {
      id: stratId,
      name: STRATEGIES[stratId].name,
      desc: STRATEGIES[stratId].desc,
      winRate: Number(avgWinRate.toFixed(1)),
      netProfitPct: Number(avgNetPct.toFixed(2)),
      profitFactor: Number(avgPF.toFixed(2)),
      maxDrawdown: Number(maxDD.toFixed(2)),
      compositeScore
    };
  });

  state.strategyBenchmarks = stratStats;
  state.bestStrategyId = Object.values(stratStats).sort((a, b) => b.compositeScore - a.compositeScore)[0].id;

  const scoredStocks = NSE_UNIVERSE.map(stock => {
    const bars = state.marketData[stock.symbol];
    const i = bars.length - 1;
    const ind = computeIndicators(bars);
    const bar = bars[i];
    const prevBar = bars[i - 1];
    const pctChange = ((bar.close - prevBar.close) / prevBar.close) * 100;

    let selectedStrategy = state.bestStrategyId;
    let signal = getStrategySignalAtBar(selectedStrategy, bars, ind, i);

    if (signal === 'HOLD') {
      for (const sId of Object.keys(STRATEGIES)) {
        const s = getStrategySignalAtBar(sId, bars, ind, i);
        if (s !== 'HOLD') {
          selectedStrategy = sId;
          signal = s;
          break;
        }
      }
    }

    let confidence = 42;
    const adxScore = Math.min(20, (ind.adx14[i] / 40) * 20);
    const volRatio = ind.avgVolume[i] ? bar.volume / ind.avgVolume[i] : 1;
    const volScore = Math.min(18, volRatio * 10);
    const emaAlignedBull = ind.ema9[i] > ind.ema21[i] && ind.ema21[i] > ind.ema50[i];
    const emaAlignedBear = ind.ema9[i] < ind.ema21[i] && ind.ema21[i] < ind.ema50[i];
    const trendScore = emaAlignedBull || emaAlignedBear ? 16 : 6;
    const vwapAligned =
      (signal === 'BUY' && bar.close > ind.vwap[i]) ||
      (signal === 'SELL' && bar.close < ind.vwap[i])
        ? 10
        : 3;

    confidence = Math.min(97, Math.max(25, Math.round(confidence + adxScore + volScore + trendScore + vwapAligned - 15)));

    const atr = ind.atr14[i] || bar.close * 0.012;
    const isShort = signal === 'SELL';
    const entry = bar.close;
    const stopLoss = isShort ? entry + 1.5 * atr : entry - 1.5 * atr;
    const target = isShort ? entry - 3.0 * atr : entry + 3.0 * atr;
    const rr = Math.abs((target - entry) / (entry - stopLoss));

    return {
      symbol: stock.symbol,
      name: stock.name,
      ltp: bar.close,
      pctChange,
      signal,
      strategyId: selectedStrategy,
      strategyName: STRATEGIES[selectedStrategy].name,
      confidence,
      rsi: ind.rsi14[i],
      macd: ind.macd[i],
      ema9: ind.ema9[i],
      ema21: ind.ema21[i],
      ema50: ind.ema50[i],
      vwap: ind.vwap[i],
      adx: ind.adx14[i],
      entry,
      target,
      stopLoss,
      rr
    };
  });

  state.scannerRows = scoredStocks.sort((a, b) => b.confidence - a.confidence).slice(0, 10);
}

function renderStrategyLeaderboard() {
  const grid = document.getElementById('strategy-cards-grid');
  if (!grid) return;
  grid.innerHTML = Object.values(state.strategyBenchmarks)
    .map(st => {
      const isBest = st.id === state.bestStrategyId;
      return `
        <div class="strategy-card ${isBest ? 'best-strategy' : ''}">
          ${isBest ? '<span class="best-pill">★ BEST HISTORICAL STRATEGY</span>' : ''}
          <h4>${st.name}</h4>
          <p class="muted" style="font-size:11.5px;">${st.desc}</p>
          <div class="strategy-stats">
            <div class="stat-item"><span>Win Rate</span><strong>${st.winRate}%</strong></div>
            <div class="stat-item"><span>Avg Net Profit</span><strong class="${st.netProfitPct >= 0 ? 'text-bull' : 'text-bear'}">${st.netProfitPct >= 0 ? '+' : ''}${st.netProfitPct}%</strong></div>
            <div class="stat-item"><span>Profit Factor</span><strong>${st.profitFactor}</strong></div>
            <div class="stat-item"><span>Max Drawdown</span><strong class="text-bear">-${st.maxDrawdown}%</strong></div>
          </div>
        </div>
      `;
    })
    .join('');
}

function renderScannerTable() {
  const tbody = document.getElementById('scanner-tbody');
  if (!tbody) return;
  const search = (document.getElementById('scanner-search')?.value || '').trim().toUpperCase();
  const stratFilter = document.getElementById('strategy-filter')?.value || 'ALL';
  const sigFilter = document.getElementById('signal-filter')?.value || 'ALL';

  const filtered = state.scannerRows.filter(row => {
    if (search && !row.symbol.includes(search) && !row.name.toUpperCase().includes(search)) return false;
    if (stratFilter !== 'ALL' && row.strategyId !== stratFilter) return false;
    if (sigFilter !== 'ALL' && row.signal !== sigFilter) return false;
    return true;
  });

  if (!filtered.length) {
    tbody.innerHTML = `<tr><td colspan="16" class="loading-cell">No stocks match the active filter criteria.</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered
    .map((r, idx) => {
      const chgClass = r.pctChange >= 0 ? 'text-bull' : 'text-bear';
      const isTop = idx < 3 && r.confidence >= 70;
      return `
        <tr class="${isTop ? 'top-opportunity' : ''}">
          <td><strong>#${idx + 1}</strong></td>
          <td class="symbol-cell">${r.symbol}<br><span class="muted" style="font-size:10.5px;font-weight:400;">${r.name}</span></td>
          <td>₹${r.ltp.toFixed(2)}</td>
          <td class="${chgClass}">${r.pctChange >= 0 ? '+' : ''}${r.pctChange.toFixed(2)}%</td>
          <td>
            <span class="signal-badge signal-${r.signal}">${r.signal}</span>
            <div class="muted" style="font-size:10.5px;margin-top:2px;">${r.strategyName}</div>
          </td>
          <td>
            <strong>${r.confidence}/100</strong>
            <div class="conf-bar-wrap"><div class="conf-bar-fill" style="width:${r.confidence}%;background:${r.confidence >= 75 ? '#00c853' : '#2f81f7'}"></div></div>
          </td>
          <td>${r.rsi.toFixed(1)}</td>
          <td class="${r.macd >= 0 ? 'text-bull' : 'text-bear'}">${r.macd.toFixed(2)}</td>
          <td>${r.ema9.toFixed(0)} / ${r.ema21.toFixed(0)} / ${r.ema50.toFixed(0)}</td>
          <td>₹${r.vwap.toFixed(2)}</td>
          <td>${r.adx.toFixed(1)}</td>
          <td>₹${r.entry.toFixed(2)}</td>
          <td class="text-bull">₹${r.target.toFixed(2)}</td>
          <td class="text-bear">₹${r.stopLoss.toFixed(2)}</td>
          <td>1 : ${r.rr.toFixed(1)}</td>
          <td><button type="button" class="btn btn-secondary" style="padding:4px 8px;font-size:11px;" data-inspect-symbol="${r.symbol}" data-inspect-strategy="${r.strategyId}">Chart →</button></td>
        </tr>
      `;
    })
    .join('');
}

// ==================== 6. BACKTESTER & CHARTS (WITH SAFE GUARDS) ====================
function runBacktestFromForm() {
  const symbol = document.getElementById('bt-symbol')?.value || 'RELIANCE';
  const strategyId = document.getElementById('bt-strategy')?.value || 'EMA_RSI';
  const startDateStr = document.getElementById('bt-start-date')?.value;
  const endDateStr = document.getElementById('bt-end-date')?.value;
  const initialCapital = parseFloat(document.getElementById('bt-capital')?.value) || 500000;
  const brokeragePct = parseFloat(document.getElementById('bt-brokerage')?.value) || 0.05;
  const slippagePct = parseFloat(document.getElementById('bt-slippage')?.value) || 0.05;
  const positionSizePct = parseFloat(document.getElementById('bt-sizing')?.value) || 25;

  const bars = state.marketData[symbol] || [];
  if (!bars.length) return;

  const startTs = startDateStr ? Math.floor(new Date(startDateStr).getTime() / 1000) : 0;
  const endTs = endDateStr ? Math.floor(new Date(endDateStr).getTime() / 1000) + 86400 : Infinity;

  const filteredBars = bars.filter(b => b.time >= startTs && b.time <= endTs);
  const activeBars = filteredBars.length >= 65 ? filteredBars : bars;

  const result = runBacktestSimulation({
    bars: activeBars,
    strategyId,
    initialCapital,
    brokeragePct,
    slippagePct,
    positionSizePct
  });

  document.getElementById('m-total-trades').textContent = result.totalTrades;
  document.getElementById('m-win-loss').textContent = `${result.winningCount} / ${result.losingCount}`;
  document.getElementById('m-win-rate').textContent = `${result.winRate}%`;

  const netEl = document.getElementById('m-net-profit');
  netEl.textContent = `${result.netProfitPct >= 0 ? '+' : ''}${result.netProfitPct}%`;
  netEl.className = result.netProfitPct >= 0 ? 'text-bull' : 'text-bear';

  document.getElementById('m-cagr').textContent = `${result.cagr}%`;
  document.getElementById('m-max-dd').textContent = `-${result.maxDrawdown}%`;
  document.getElementById('m-profit-factor').textContent = result.profitFactor;
  document.getElementById('m-final-cap').textContent = `₹${result.endingCapital.toLocaleString('en-IN')}`;

  document.getElementById('bt-chart-subtitle').textContent =
    `${symbol} • ${STRATEGIES[strategyId].name} • Brokerage: ${brokeragePct}% | Slippage: ${slippagePct}%`;

  renderEquityCurveChart(result.equityCurve);
}

function renderEquityCurveChart(equityData) {
  const container = document.getElementById('equity-chart-container');
  if (!container) return;
  container.innerHTML = '';

  if (typeof LightweightCharts === 'undefined') {
    container.innerHTML = `<div class="loading-cell" style="padding:40px;text-align:center;">TradingView Chart library unavailable offline. Final Equity: ₹${equityData[equityData.length - 1]?.value.toLocaleString('en-IN') || '--'}</div>`;
    return;
  }

  const width = container.clientWidth || 800;
  const chart = LightweightCharts.createChart(container, {
    width,
    height: 360,
    layout: { background: { color: '#121721' }, textColor: '#8b949e' },
    grid: { vertLines: { color: '#1e2636' }, horzLines: { color: '#1e2636' } },
    timeScale: { timeVisible: true, borderColor: '#263042' },
    rightPriceScale: { borderColor: '#263042' }
  });

  const areaSeries = chart.addAreaSeries({
    lineColor: '#2f81f7',
    topColor: 'rgba(47, 129, 247, 0.35)',
    bottomColor: 'rgba(47, 129, 247, 0.02)',
    lineWidth: 2
  });

  const uniqueData = [];
  let lastT = -1;
  equityData.forEach(pt => {
    if (pt.time > lastT) {
      uniqueData.push(pt);
      lastT = pt.time;
    }
  });

  areaSeries.setData(uniqueData);
  chart.timeScale().fitContent();
  state.equityChart = chart;
}

function renderTradeExplorer() {
  const symbol = document.getElementById('exp-symbol')?.value || 'RELIANCE';
  const strategyId = document.getElementById('exp-strategy')?.value || 'EMA_RSI';
  const showEma = document.getElementById('toggle-ema')?.checked;
  const showVwap = document.getElementById('toggle-vwap')?.checked;

  const bars = state.marketData[symbol] || [];
  if (!bars.length) return;

  const sim = runBacktestSimulation({ bars, strategyId });
  const container = document.getElementById('candlestick-chart-container');
  if (container) {
    container.innerHTML = '';

    if (typeof LightweightCharts === 'undefined') {
      container.innerHTML = `<div class="loading-cell" style="padding:40px;text-align:center;">TradingView Chart CDN blocked/offline. Review executed signals in the table below.</div>`;
    } else {
      const width = container.clientWidth || 900;
      const chart = LightweightCharts.createChart(container, {
        width,
        height: 460,
        layout: { background: { color: '#121721' }, textColor: '#8b949e' },
        grid: { vertLines: { color: '#1e2636' }, horzLines: { color: '#1e2636' } },
        crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
        timeScale: { timeVisible: true, borderColor: '#263042' },
        rightPriceScale: { borderColor: '#263042' }
      });

      const candleSeries = chart.addCandlestickSeries({
        upColor: '#00c853',
        downColor: '#ff3b5c',
        borderVisible: false,
        wickUpColor: '#00c853',
        wickDownColor: '#ff3b5c'
      });

      const cleanBars = [];
      let prevTime = -1;
      bars.forEach(b => {
        if (b.time > prevTime) {
          cleanBars.push(b);
          prevTime = b.time;
        }
      });

      candleSeries.setData(cleanBars);

      const markers = [];
      sim.trades.forEach(t => {
        markers.push({
          time: t.entryTime,
          position: t.side === 'BUY' ? 'belowBar' : 'aboveBar',
          color: t.side === 'BUY' ? '#00c853' : '#ff3b5c',
          shape: t.side === 'BUY' ? 'arrowUp' : 'arrowDown',
          text: `${t.side} @ ₹${t.entryPrice}`
        });
        markers.push({
          time: t.exitTime,
          position: t.side === 'BUY' ? 'aboveBar' : 'belowBar',
          color: t.netPnl >= 0 ? '#39c5cf' : '#f59e0b',
          shape: 'circle',
          text: `EXIT (${t.netPnl >= 0 ? '+' : ''}₹${t.netPnl.toFixed(0)})`
        });
      });

      markers.sort((a, b) => a.time - b.time);
      candleSeries.setMarkers(markers);

      if (showEma) {
        const ema9Series = chart.addLineSeries({ color: '#39c5cf', lineWidth: 1.5, title: 'EMA 9' });
        const ema21Series = chart.addLineSeries({ color: '#f59e0b', lineWidth: 1.5, title: 'EMA 21' });
        ema9Series.setData(cleanBars.map((b, idx) => ({ time: b.time, value: Number(sim.indicators.ema9[idx].toFixed(2)) })));
        ema21Series.setData(cleanBars.map((b, idx) => ({ time: b.time, value: Number(sim.indicators.ema21[idx].toFixed(2)) })));
      }

      if (showVwap) {
        const vwapSeries = chart.addLineSeries({ color: '#a855f7', lineWidth: 1.5, lineStyle: 2, title: 'VWAP' });
        vwapSeries.setData(cleanBars.map((b, idx) => ({ time: b.time, value: Number(sim.indicators.vwap[idx].toFixed(2)) })));
      }

      chart.timeScale().fitContent();
      state.candleChart = chart;
    }
  }

  document.getElementById('exp-trade-summary').textContent =
    `${sim.trades.length} historical trades • Win Rate: ${sim.winRate}% • Net P&L: ${sim.netProfitPct}%`;

  const tbody = document.getElementById('explorer-trades-tbody');
  if (!tbody) return;

  if (!sim.trades.length) {
    tbody.innerHTML = `<tr><td colspan="11" class="loading-cell">No historical signals triggered for ${symbol} under ${STRATEGIES[strategyId].name} in this window.</td></tr>`;
    return;
  }

  tbody.innerHTML = sim.trades
    .slice()
    .reverse()
    .map((t, idx) => {
      const pnlClass = t.netPnl >= 0 ? 'text-bull' : 'text-bear';
      return `
        <tr>
          <td>${sim.trades.length - idx}</td>
          <td><span class="signal-badge signal-${t.side}">${t.side}</span></td>
          <td>${new Date(t.entryTime * 1000).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</td>
          <td>₹${t.entryPrice.toFixed(2)}</td>
          <td class="text-bull">₹${t.target.toFixed(2)}</td>
          <td class="text-bear">₹${t.stopLoss.toFixed(2)}</td>
          <td>${new Date(t.exitTime * 1000).toLocaleString('en-IN', { dateStyle: 'short', timeStyle: 'short' })}</td>
          <td>₹${t.exitPrice.toFixed(2)}</td>
          <td>${t.exitReason}</td>
          <td class="${pnlClass}">${t.netPnl >= 0 ? '+' : ''}₹${t.netPnl.toFixed(2)}</td>
          <td class="${pnlClass}">${t.returnPct >= 0 ? '+' : ''}${t.returnPct}%</td>
        </tr>
      `;
    })
    .join('');
}
