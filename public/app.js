/* ═══════════════════════════════════════════════════
   PLANILHA NEURO — app.js
   Gestão Profissional de Apostas Esportivas
═══════════════════════════════════════════════════ */

// ── ESTADO GLOBAL ─────────────────────────────────
let allBets = [];
let settings = { bankroll: 1000, unitValue: 10 };
let currentBetData = null;  // dados extraídos da IA aguardando save
let modalBetId = null;
let modalStatus = null;
let charts = {};

const STATUS_CONFIG = {
  green:      { emoji: '🟢', label: 'Green',       pillar: 'pill-green',      cls: 'selected-green' },
  half_green: { emoji: '🟡', label: 'Meio Green',   pillar: 'pill-half_green', cls: 'selected-half_green' },
  red:        { emoji: '🔴', label: 'Red',          pillar: 'pill-red',        cls: 'selected-red' },
  half_red:   { emoji: '🟠', label: 'Meio Red',     pillar: 'pill-half_red',   cls: 'selected-half_red' },
  reembolso:  { emoji: '⚪', label: 'Reembolso',    pillar: 'pill-reembolso',  cls: 'selected-reembolso' },
  andamento:  { emoji: '🔵', label: 'Andamento',    pillar: 'pill-andamento',  cls: 'selected-andamento' },
};

const PAGE_META = {
  dashboard: { title: 'Dashboard',       sub: 'Visão geral da sua banca' },
  upload:    { title: 'Nova Aposta',      sub: 'Envie o print e a IA preenche automaticamente' },
  bets:      { title: 'Minhas Apostas',   sub: 'Histórico completo de todas as apostas' },
  analytics: { title: 'Análises',         sub: 'Performance detalhada por categoria' },
  settings:  { title: 'Configurações',    sub: 'Banca, unidades e preferências' },
};

// ── INICIALIZAÇÃO ─────────────────────────────────
async function init() {
  initTheme();
  const session = await checkSession();
  if (!session) {
    window.location.href = 'login.html';
    return;
  }
  await loadData();
  renderAll();
}

// ── TEMA CLARO/ESCURO ─────────────────────────────
function initTheme() {
  const savedTheme = localStorage.getItem('theme');
  if (savedTheme) {
    document.documentElement.setAttribute('data-theme', savedTheme);
    updateThemeIcon(savedTheme);
  }
}

function toggleTheme() {
  const current = document.documentElement.getAttribute('data-theme');
  const next = current === 'light' ? 'dark' : 'light';
  
  if (next === 'light') {
    document.documentElement.setAttribute('data-theme', 'light');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }
  
  localStorage.setItem('theme', next);
  updateThemeIcon(next);
  
  // Re-render charts to update colors if needed
  renderDashboardCharts();
  renderAnalyticsCharts();
}

function updateThemeIcon(theme) {
  const btn = document.getElementById('theme-toggle');
  if (btn) btn.textContent = theme === 'light' ? '🌙' : '☀️';
}


async function loadData() {
  try {
    const session = await checkSession();
    if (!session) {
      window.location.href = 'login.html';
      return;
    }

    // Load profile
    const { data: profile } = await sb
      .from('profiles')
      .select('bankroll, unit_value, display_name, username')
      .eq('id', session.user.id)
      .single();

    if (profile) {
      settings = { bankroll: Number(profile.bankroll), unitValue: Number(profile.unit_value) };
      window.currentUserProfile = profile;
    }

    // Load bets
    const { data: bets, error } = await sb
      .from('bets')
      .select('*')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: false });

    if (error) throw error;
    allBets = bets || [];
  } catch (e) {
    console.error('Erro ao carregar dados:', e);
  }
}

function renderAll() {
  updateTopbarBankroll();
  updateBetsCount();
  renderMetrics();
  renderTipsterGrid();
  renderDashboardCharts();
  renderBetsTable();
  renderAnalyticsCharts();
  updateSettingsForm();
}

// ── NAVEGAÇÃO ─────────────────────────────────────
function navigate(page) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));

  document.getElementById(`page-${page}`)?.classList.add('active');
  document.querySelector(`[data-page="${page}"]`)?.classList.add('active');

  const meta = PAGE_META[page] || {};
  document.getElementById('topbar-title').textContent = meta.title || page;
  document.getElementById('topbar-sub').textContent   = meta.sub   || '';

  if (page === 'dashboard')  renderDashboardCharts();
  if (page === 'analytics')  renderAnalyticsCharts();
}

// ── CÁLCULOS ──────────────────────────────────────
function calcPnL(bet) {
  if (bet.status === 'andamento') return null;
  if (bet.lucro_prejuizo !== undefined && bet.lucro_prejuizo !== null) return Number(bet.lucro_prejuizo);
  const stake = Number(bet.stake) || 0;
  const odd   = Number(bet.odd_total || bet.odd) || 1;
  switch (bet.status) {
    case 'green':      return parseFloat(((odd - 1) * stake).toFixed(2));
    case 'half_green': return parseFloat(((odd - 1) * stake / 2).toFixed(2));
    case 'red':        return -stake;
    case 'half_red':   return parseFloat((-stake / 2).toFixed(2));
    case 'reembolso':  return 0;
    default:           return null;
  }
}

function stakeToUnits(stake) {
  const uv = settings.unitValue || 10;
  return parseFloat((stake / uv).toFixed(2));
}

function getResolvedBets() {
  return allBets.filter(b => b.status !== 'andamento');
}

function totalPnL() {
  return getResolvedBets().reduce((acc, b) => {
    const p = calcPnL(b);
    return acc + (p !== null ? p : 0);
  }, 0);
}

function totalStake() {
  return allBets.reduce((acc, b) => acc + (Number(b.stake) || 0), 0);
}

function winRate() {
  const resolved = getResolvedBets().filter(b => b.status !== 'reembolso');
  if (!resolved.length) return 0;
  const wins = resolved.filter(b => b.status === 'green' || b.status === 'half_green').length;
  return ((wins / resolved.length) * 100).toFixed(1);
}

function roi() {
  const stake = totalStake();
  if (!stake) return 0;
  return ((totalPnL() / stake) * 100).toFixed(2);
}

function yield_() {
  const stake = totalStake();
  if (!stake) return 0;
  return ((totalPnL() / stake) * 100).toFixed(2);
}

function currentStreak() {
  const resolved = allBets.filter(b => b.status !== 'andamento' && b.status !== 'reembolso');
  if (!resolved.length) return { type: null, count: 0 };
  const last  = resolved[0];
  const isWin = last.status === 'green' || last.status === 'half_green';
  let count = 0;
  for (const b of resolved) {
    const w = b.status === 'green' || b.status === 'half_green';
    if (w === isWin) count++; else break;
  }
  return { type: isWin ? 'win' : 'loss', count };
}

function avgOdd() {
  const valid = allBets.filter(b => (b.odd_total || b.odd) > 0);
  if (!valid.length) return 0;
  const sum = valid.reduce((a, b) => a + Number(b.odd_total || b.odd), 0);
  return (sum / valid.length).toFixed(2);
}

// ── TOPBAR ───────────────────────────────────────
function updateTopbarBankroll() {
  const current = settings.bankroll + totalPnL();
  document.getElementById('topbar-bankroll').textContent = formatBRL(current);
}

function updateBetsCount() {
  document.getElementById('bets-count').textContent = allBets.length;
}

// ── MÉTRICAS ─────────────────────────────────────
function renderMetrics() {
  const pnl    = totalPnL();
  const stake  = totalStake();
  const wr     = winRate();
  const roiVal = roi();
  const stk    = getResolvedBets().reduce((a,b)=>a+(Number(b.stake)||0),0);
  const units  = stakeToUnits(Math.abs(pnl));
  const streak = currentStreak();

  const cards = [
    { label: 'Banca Atual',      value: formatBRL(settings.bankroll + pnl), sub: `Inicial: ${formatBRL(settings.bankroll)}`,    icon: '🏦', cls: pnl >= 0 ? 'metric-positive' : 'metric-negative' },
    { label: 'Lucro / Prejuízo', value: (pnl >= 0 ? '+' : '') + formatBRL(pnl), sub: `${(pnl >= 0 ? '+' : '')}${units}U`,           icon: '💰', cls: pnl >= 0 ? 'metric-positive' : 'metric-negative' },
    { label: 'ROI / Yield',      value: `${roiVal}%`,                       sub: `Sobre R$ ${formatNum(stk)} apostados`,         icon: '📊', cls: pnl >= 0 ? 'metric-positive' : 'metric-negative' },
    { label: 'Win Rate',         value: `${wr}%`,                           sub: `De ${getResolvedBets().length} apostas resolvidas`, icon: '🎯', cls: Number(wr)>=50 ? 'metric-positive' : 'metric-negative' },
    { label: 'Total Apostas',    value: allBets.length,                     sub: `${allBets.filter(b=>b.status==='andamento').length} em andamento`, icon: '📋', cls: 'metric-neutral' },
    { label: 'Odd Média',        value: avgOdd(),                           sub: 'Odd média das apostas',                         icon: '🔢', cls: 'metric-accent' },
    { label: 'Total Apostado',   value: formatBRL(stake),                   sub: `${stakeToUnits(stake)}U totais`,                icon: '💸', cls: 'metric-neutral' },
    { label: 'Streaks',          value: streak.count ? `${streak.count} ${streak.type==='win'?'🟢':'🔴'}` : '—', sub: streak.count ? (streak.type==='win'?'sequência de greens':'sequência de reds') : 'Sem streak', icon: '⚡', cls: streak.type==='win'?'metric-positive':streak.type==='loss'?'metric-negative':'metric-neutral' },
  ];

  document.getElementById('metrics-grid').innerHTML = cards.map(c => `
    <div class="metric-card">
      <div class="metric-icon">${c.icon}</div>
      <div class="metric-label">${c.label}</div>
      <div class="metric-value ${c.cls}">${c.value}</div>
      <div class="metric-sub">${c.sub}</div>
    </div>
  `).join('');
}

// ── TIPSTERS DASHBOARD ───────────────────────────
function renderTipsterGrid() {
  const container = document.getElementById('tipsters-grid');
  if (!container) return;
  const tipsters = [
    { id: 'Lucas', img: 'lucas.png' },
    { id: 'Fiorim', img: 'fiorim.jpg' }
  ];

  let html = '';
  tipsters.forEach(t => {
    // Default backward is 'Lucas' for old bets without tipster
    const tBets = allBets.filter(b => (b.tipster || 'Lucas') === t.id); 
    const resolved = tBets.filter(b => b.status !== 'andamento' && b.status !== 'reembolso');
    
    let pnl = 0;
    let wins = 0;
    
    resolved.forEach(b => {
      const betPnl = calcPnL(b);
      pnl += (betPnl || 0);
      if (b.status === 'green' || b.status === 'half_green') wins++;
    });

    const wr = resolved.length ? ((wins / resolved.length) * 100).toFixed(1) : '0.0';
    const units = stakeToUnits(Math.abs(pnl));
    const isPos = pnl >= 0;

    html += `
      <div class="tipster-card">
        <img src="assets/tipsters/${t.img}" class="tipster-avatar" alt="${t.id}" />
        <div class="tipster-name">${t.id}</div>
        <div class="tipster-stat">${tBets.length} apostas • WR ${wr}%</div>
        <div class="tipster-pnl ${isPos ? 'positive' : 'negative'}">
          ${isPos ? '+' : ''}${formatBRL(pnl)} (${isPos ? '+' : '-'}${units}U)
        </div>
      </div>
    `;
  });

  container.innerHTML = html;
}


// ── CHARTS DASHBOARD ─────────────────────────────
function renderDashboardCharts() {
  renderPnLChart();
  renderDistChart();
  renderHouseChart();
  renderMarketChart();
}

function getChartDefaults() {
  return {
    responsive: true, maintainAspectRatio: false,
    plugins: { legend: { labels: { color: '#94a3b8', font: { family: 'Inter', size: 11 } } } },
  };
}

function destroyChart(id) {
  if (charts[id]) { charts[id].destroy(); delete charts[id]; }
}

function renderPnLChart() {
  destroyChart('pnl');
  const ctx = document.getElementById('chart-pnl')?.getContext('2d');
  if (!ctx) return;

  const resolved = [...allBets].filter(b => b.status !== 'andamento').reverse();
  let cum = 0;
  const labels = [];
  const data   = [];

  resolved.forEach((b, i) => {
    const pnl = calcPnL(b) || 0;
    cum += pnl;
    labels.push(`#${i+1}`);
    data.push(parseFloat(cum.toFixed(2)));
  });

  if (!data.length) { labels.push('Início'); data.push(0); }

  const isPos = data[data.length-1] >= 0;
  const color = isPos ? '#10b981' : '#ef4444';

  charts.pnl = new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{
        data, label: 'P&L Acumulado (R$)',
        borderColor: color, borderWidth: 2,
        pointBackgroundColor: color, pointRadius: data.length > 30 ? 0 : 3,
        fill: true,
        backgroundColor: isPos ? 'rgba(16,185,129,0.08)' : 'rgba(239,68,68,0.08)',
        tension: 0.4,
      }]
    },
    options: {
      ...getChartDefaults(),
      scales: {
        x: { ticks: { color: '#475569', font: { size: 10 } }, grid: { color: 'rgba(255,255,255,0.04)' } },
        y: { ticks: { color: '#94a3b8', callback: v => 'R$'+formatNum(v) }, grid: { color: 'rgba(255,255,255,0.05)' } }
      }
    }
  });
}

function renderDistChart() {
  destroyChart('dist');
  const ctx = document.getElementById('chart-dist')?.getContext('2d');
  if (!ctx) return;

  const counts = { green:0, half_green:0, red:0, half_red:0, reembolso:0, andamento:0 };
  allBets.forEach(b => { if (counts[b.status] !== undefined) counts[b.status]++; });

  const entries = Object.entries(counts).filter(([,v]) => v > 0);
  const colorMap = {
    green:'#10b981', half_green:'#84cc16', red:'#ef4444',
    half_red:'#f97316', reembolso:'#6b7280', andamento:'#a78bfa'
  };
  const labelMap = { green:'Green', half_green:'Meio Green', red:'Red', half_red:'Meio Red', reembolso:'Reembolso', andamento:'Andamento' };

  if (!entries.length) {
    ctx.canvas.parentElement.innerHTML = '<div class="empty-state" style="padding:40px"><div class="empty-icon">📊</div><div class="empty-text">Sem dados</div></div>';
    return;
  }

  charts.dist = new Chart(ctx, {
    type: 'doughnut',
    data: {
      labels: entries.map(([k]) => labelMap[k]),
      datasets: [{ data: entries.map(([,v]) => v), backgroundColor: entries.map(([k]) => colorMap[k]), borderWidth: 0, hoverOffset: 6 }]
    },
    options: { ...getChartDefaults(), cutout: '65%' }
  });
}

function renderHouseChart() {
  destroyChart('house');
  const ctx = document.getElementById('chart-house')?.getContext('2d');
  if (!ctx) return;
  const grouped = groupPnL(b => b.casa || 'Outra');
  renderBarChart(ctx, 'house', grouped);
}

function renderMarketChart() {
  destroyChart('market');
  const ctx = document.getElementById('chart-market')?.getContext('2d');
  if (!ctx) return;
  const grouped = groupPnL(b => b.mercado || (b.selecoes?.[0]?.mercado) || 'Outros');
  renderBarChart(ctx, 'market', grouped, 8);
}

function groupPnL(keyFn) {
  const map = {};
  getResolvedBets().forEach(b => {
    const k = keyFn(b);
    if (!map[k]) map[k] = 0;
    map[k] += calcPnL(b) || 0;
  });
  return Object.entries(map)
    .sort(([,a],[,b]) => b - a)
    .map(([k, v]) => ({ label: k, value: parseFloat(v.toFixed(2)) }));
}

function renderBarChart(ctx, id, data, maxLen = 20) {
  if (!data.length) return;
  const sliced = data.slice(0, maxLen);
  const labels = sliced.map(d => d.label.length > 16 ? d.label.slice(0,16)+'…' : d.label);
  const values = sliced.map(d => d.value);
  const colors = values.map(v => v >= 0 ? 'rgba(16,185,129,0.7)' : 'rgba(239,68,68,0.7)');
  const borders = values.map(v => v >= 0 ? '#10b981' : '#ef4444');

  charts[id] = new Chart(ctx, {
    type: 'bar',
    data: { labels, datasets: [{ data: values, backgroundColor: colors, borderColor: borders, borderWidth: 1, borderRadius: 6 }] },
    options: {
      ...getChartDefaults(),
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#475569', font: { size: 10 } }, grid: { display: false } },
        y: { ticks: { color: '#94a3b8', callback: v => 'R$'+formatNum(v) }, grid: { color: 'rgba(255,255,255,0.05)' } }
      }
    }
  });
}

// ── CHARTS ANALYTICS ─────────────────────────────
function renderAnalyticsCharts() {
  renderSportChart();
  renderLeagueChart();
  renderWinRateChart();
  renderOddsChart();
  renderStreakDisplay();
}

function renderSportChart() {
  destroyChart('sport');
  const ctx = document.getElementById('chart-sport')?.getContext('2d');
  if (!ctx) return;
  renderBarChart(ctx, 'sport', groupPnL(b => b.esporte || (b.selecoes?.[0]?.esporte) || 'Outros'));
}

function renderLeagueChart() {
  destroyChart('league');
  const ctx = document.getElementById('chart-league')?.getContext('2d');
  if (!ctx) return;
  renderBarChart(ctx, 'league', groupPnL(b => b.liga || (b.selecoes?.[0]?.liga) || 'Outros'), 6);
}

function renderWinRateChart() {
  destroyChart('winrate');
  const ctx = document.getElementById('chart-winrate')?.getContext('2d');
  if (!ctx) return;

  const houses = [...new Set(allBets.map(b => b.casa || 'Outra'))];
  const data = houses.map(h => {
    const hBets = getResolvedBets().filter(b => (b.casa||'Outra') === h && b.status !== 'reembolso');
    if (!hBets.length) return 0;
    const wins = hBets.filter(b => b.status==='green'||b.status==='half_green').length;
    return parseFloat(((wins/hBets.length)*100).toFixed(1));
  });

  if (!houses.length) return;
  const colors = data.map(v => v >= 50 ? 'rgba(16,185,129,0.7)' : 'rgba(239,68,68,0.7)');

  charts.winrate = new Chart(ctx, {
    type: 'bar',
    data: { labels: houses, datasets: [{ data, backgroundColor: colors, borderRadius: 6 }] },
    options: {
      ...getChartDefaults(),
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#475569', font:{ size:11 } }, grid: { display: false } },
        y: { min: 0, max: 100, ticks: { color: '#94a3b8', callback: v => v+'%' }, grid: { color: 'rgba(255,255,255,0.05)' } }
      }
    }
  });
}

function renderOddsChart() {
  destroyChart('odds');
  const ctx = document.getElementById('chart-odds')?.getContext('2d');
  if (!ctx) return;

  const ranges = [[1,1.5],[1.5,2],[2,2.5],[2.5,3],[3,4],[4,99]];
  const labels = ['1.00-1.49','1.50-1.99','2.00-2.49','2.50-2.99','3.00-3.99','4.00+'];
  const counts = ranges.map(([min,max]) => allBets.filter(b => { const o=Number(b.odd_total||b.odd); return o>=min && o<max; }).length);

  charts.odds = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{ data: counts, backgroundColor: 'rgba(59,130,246,0.6)', borderColor: '#3b82f6', borderWidth: 1, borderRadius: 6 }]
    },
    options: {
      ...getChartDefaults(),
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: '#475569', font:{ size:10 } }, grid: { display: false } },
        y: { ticks: { color: '#94a3b8', stepSize: 1 }, grid: { color: 'rgba(255,255,255,0.05)' } }
      }
    }
  });
}

function renderStreakDisplay() {
  const el = document.getElementById('streak-display');
  if (!el) return;
  const resolved = allBets.filter(b => b.status !== 'andamento' && b.status !== 'reembolso').slice(0, 20);
  if (!resolved.length) {
    el.innerHTML = '<div class="empty-state" style="padding:20px"><div class="empty-icon">⚡</div><div class="empty-text">Sem apostas resolvidas</div></div>';
    return;
  }
  const dots = resolved.map(b => {
    const isW = b.status==='green'||b.status==='half_green';
    const isHf= b.status==='half_green'||b.status==='half_red';
    return `<div title="${STATUS_CONFIG[b.status]?.label}" style="
      width:28px;height:28px;border-radius:50%;display:inline-flex;align-items:center;justify-content:center;
      font-size:13px;margin:3px;cursor:default;
      background:${isW?(isHf?'var(--half-green-bg)':'var(--green-bg)'):(b.status==='half_red'?'var(--half-red-bg)':b.status==='reembolso'?'var(--void-bg)':'var(--red-bg)')};
      border:1px solid ${isW?'var(--green-border)':'var(--red-border)'};
    ">${STATUS_CONFIG[b.status]?.emoji}</div>`;
  }).join('');
  const streak = currentStreak();
  el.innerHTML = `
    <div style="font-size:11px;color:var(--text-muted);margin-bottom:10px">
      Streak atual: <strong style="color:${streak.type==='win'?'var(--green)':'var(--red)'}">${streak.count} ${streak.type==='win'?'greens':'reds'} seguidos</strong>
    </div>
    <div>${dots}</div>
  `;
}

// ── TABELA DE APOSTAS ─────────────────────────────
function renderBetsTable() {
  const tbody   = document.getElementById('bets-tbody');
  const fStatus = document.getElementById('filter-status').value;
  const fCasa   = document.getElementById('filter-casa').value;
  const fTipo    = document.getElementById('filter-tipo').value;
  const fEsporte = document.getElementById('filter-esporte').value;
  const fTipster = document.getElementById('filter-tipster')?.value;

  let bets = [...allBets];
  if (fStatus)  bets = bets.filter(b => b.status === fStatus);
  if (fCasa)    bets = bets.filter(b => b.casa === fCasa);
  if (fTipo)    bets = bets.filter(b => b.tipo === fTipo);
  if (fTipster) bets = bets.filter(b => (b.tipster || 'Lucas') === fTipster);
  if (fEsporte) bets = bets.filter(b => (b.esporte||b.selecoes?.[0]?.esporte) === fEsporte);

  if (!bets.length) {
    tbody.innerHTML = `<tr><td colspan="10"><div class="empty-state"><div class="empty-icon">📋</div><div class="empty-text">Nenhuma aposta encontrada</div><div class="empty-sub">Adicione sua primeira aposta na aba "Nova Aposta"</div></div></td></tr>`;
    return;
  }

  tbody.innerHTML = bets.map(b => {
    const pnl    = calcPnL(b);
    const stake  = Number(b.stake) || 0;
    const odd    = Number(b.odd_total || b.odd) || 0;
    const status = STATUS_CONFIG[b.status] || STATUS_CONFIG.andamento;
    const units  = stakeToUnits(stake);

    const partidaText = b.tipo === 'multipla'
      ? `<div style="font-weight:600">Múltipla (${b.selecoes?.length||0} seleções)</div><div style="font-size:11px;color:var(--text-muted)">${(b.selecoes||[]).map(s=>s.selecao||s.partida).slice(0,2).join(' + ')}</div>`
      : `<div style="font-weight:600">${b.partida||'—'}</div><div style="font-size:11px;color:var(--text-muted)">${b.mercado||''} • ${b.selecao||''}</div>
         <div style="font-size:10px; color:var(--primary); margin-top: 4px;">👤 ${b.tipster || 'Lucas'}</div>`;

    const pnlHtml = pnl === null
      ? '<span style="color:var(--text-muted)">—</span>'
      : `<span class="${pnl>0?'profit-positive':pnl<0?'profit-negative':'profit-zero'}">${pnl>0?'+':''}${formatBRL(pnl)}</span>`;

    return `<tr>
      <td style="font-size:11px;white-space:nowrap">${formatDate(b.data_evento||b.createdAt)}</td>
      <td><span style="font-weight:600">${b.casa||'—'}</span></td>
      <td><span class="review-badge ${b.tipo==='multipla'?'badge-multipla':'badge-simples'}">${b.tipo==='multipla'?'Múltipla':'Simples'}</span></td>
      <td>${partidaText}</td>
      <td style="font-weight:600;color:var(--accent)">${odd.toFixed(2)}</td>
      <td>${formatBRL(stake)}</td>
      <td style="color:var(--text-muted)">${units}U</td>
      <td>${pnlHtml}</td>
      <td><span class="status-pill ${status.pillar}">${status.emoji} ${status.label}</span></td>
      <td><div class="actions-cell">
        <div class="icon-btn" title="Atualizar status" onclick="openModalStatus('${b.id}')">✏️</div>
        <div class="icon-btn del" title="Excluir" onclick="deleteBet('${b.id}')">🗑️</div>
      </div></td>
    </tr>`;
  }).join('');
}

// ── UPLOAD E ANÁLISE IA ───────────────────────────
const dropZone    = document.getElementById('drop-zone');
const fileInput   = document.getElementById('file-input');
const dropPreview = document.getElementById('drop-preview');

dropZone.addEventListener('dragover',  e => { e.preventDefault(); dropZone.classList.add('drag-over'); });
dropZone.addEventListener('dragleave', () => dropZone.classList.remove('drag-over'));
dropZone.addEventListener('drop', e => {
  e.preventDefault(); dropZone.classList.remove('drag-over');
  const file = e.dataTransfer.files[0];
  if (file) processFile(file);
});

async function onFileSelect(e) {
  const file = e.target.files[0];
  if (file) await processFile(file);
}

async function processFile(file) {
  if (!file.type.startsWith('image/')) { showToast('Arquivo inválido. Envie uma imagem.', 'error'); return; }

  // Preview
  const reader = new FileReader();
  reader.onload = e => {
    dropPreview.src = e.target.result;
    dropPreview.style.display = 'block';
  };
  reader.readAsDataURL(file);

  // Loading
  document.getElementById('loading-overlay').classList.add('show');
  document.getElementById('review-card').style.display = 'none';

  try {
    const form = new FormData();
    form.append('image', file);
    const res  = await fetch('/api/analyze', { method: 'POST', body: form });
    const data = await res.json();

    if (!data.success) throw new Error(data.error || 'Erro desconhecido');

    currentBetData = data.data;
    renderReviewCard(data.data);
    showToast('✅ Dados extraídos com sucesso!', 'success');

  } catch (err) {
    showToast('❌ ' + err.message, 'error');
  } finally {
    document.getElementById('loading-overlay').classList.remove('show');
  }
}

function openManualInsert(tipo) {
  document.getElementById('drop-preview').style.display = 'none';
  
  currentBetData = {
    tipo: tipo,
    status: 'andamento'
  };
  
  if (tipo === 'multipla') {
    currentBetData.selecoes = [{}, {}]; // Duas de exemplo
  }
  
  renderReviewCard(currentBetData);
}

// ── REVIEW CARD ───────────────────────────────────
function renderReviewCard(bet) {
  const card  = document.getElementById('review-card');
  const badge = document.getElementById('review-tipo-badge');
  const body  = document.getElementById('review-body');

  badge.textContent = bet.tipo === 'multipla' ? 'Múltipla' : 'Simples';
  badge.className   = `review-badge ${bet.tipo==='multipla'?'badge-multipla':'badge-simples'}`;

  let html = '';

  if (bet.tipo === 'simples') {
    html += `
      <div class="review-grid review-grid-3" style="margin-bottom:12px">
        ${field('Casa', 'casa', bet.casa)}
        ${field('Esporte', 'esporte', bet.esporte)}
        ${field('Liga', 'liga', bet.liga)}
      </div>
      <div class="review-grid" style="margin-bottom:12px">
        ${field('Partida', 'partida', bet.partida)}
        ${field('Mercado', 'mercado', bet.mercado)}
      </div>
      <div class="review-grid" style="margin-bottom:12px">
        ${field('Seleção', 'selecao', bet.selecao)}
        ${field('Data do Evento', 'data_evento', bet.data_evento)}
      </div>
      <div class="review-grid review-grid-3" style="margin-bottom:16px">
        ${field('Odd', 'odd', bet.odd, 'number')}
        ${field('Stake (R$)', 'stake', bet.stake, 'number')}
        ${field('Retorno Pot. (R$)', 'retorno_potencial', bet.retorno_potencial, 'number')}
      </div>`;
  } else {
    html += `
      <div class="review-grid review-grid-3" style="margin-bottom:12px">
        ${field('Casa', 'casa', bet.casa)}
        ${field('Odd Total', 'odd_total', bet.odd_total, 'number')}
        ${field('Stake (R$)', 'stake', bet.stake, 'number')}
      </div>`;
    if (bet.selecoes?.length) {
      html += '<div class="selecoes-list">';
      bet.selecoes.forEach((s, i) => {
        html += `<div class="selecao-item">
          <div class="selecao-num">Seleção ${i+1}</div>
          <div class="review-grid">
            ${field('Partida', `sel_${i}_partida`, s.partida)}
            ${field('Mercado', `sel_${i}_mercado`, s.mercado)}
          </div>
          <div class="review-grid review-grid-3" style="margin-top:8px">
            ${field('Seleção', `sel_${i}_selecao`, s.selecao)}
            ${field('Odd', `sel_${i}_odd`, s.odd, 'number')}
            ${field('Liga', `sel_${i}_liga`, s.liga)}
          </div>
        </div>`;
      });
      html += '</div>';
    }
  }
  body.innerHTML = html;

  // Status pré-selecionado
  const detectedStatus = bet.status || 'andamento';
  selectStatus(detectedStatus);

  card.style.display = 'block';
  card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function field(label, id, value, type = 'text') {
  return `<div class="field-group">
    <label class="field-label">${label}</label>
    <input class="field-input" type="${type}" id="rf-${id}" value="${value ?? ''}" step="0.01" />
  </div>`;
}

let selectedStatus = 'andamento';
function selectStatus(s) {
  selectedStatus = s;
  document.querySelectorAll('#status-options .status-opt').forEach(el => {
    el.className = 'status-opt';
    if (el.dataset.status === s) el.classList.add(`selected-${s}`);
  });
}

function getReviewData() {
  const get = id => document.getElementById(`rf-${id}`)?.value ?? '';
  const tipsterSelect = document.getElementById('review-tipster');
  const tipster = tipsterSelect ? tipsterSelect.value : 'Lucas';
  const bet = { ...currentBetData, status: selectedStatus, tipster };

  if (bet.tipo === 'simples') {
    bet.casa    = get('casa')    || bet.casa;
    bet.esporte = get('esporte') || bet.esporte;
    bet.liga    = get('liga')    || bet.liga;
    bet.partida = get('partida') || bet.partida;
    bet.mercado = get('mercado') || bet.mercado;
    bet.selecao = get('selecao') || bet.selecao;
    bet.odd     = parseFloat(get('odd'))    || bet.odd;
    bet.stake   = parseFloat(get('stake'))  || bet.stake;
    bet.retorno_potencial = parseFloat(get('retorno_potencial')) || bet.retorno_potencial;
    bet.data_evento = get('data_evento') || bet.data_evento;
  } else {
    bet.casa      = get('casa')      || bet.casa;
    bet.odd_total = parseFloat(get('odd_total')) || bet.odd_total;
    bet.stake     = parseFloat(get('stake'))     || bet.stake;
    if (bet.selecoes) {
      bet.selecoes = bet.selecoes.map((s, i) => ({
        ...s,
        partida: get(`sel_${i}_partida`) || s.partida,
        mercado: get(`sel_${i}_mercado`) || s.mercado,
        selecao: get(`sel_${i}_selecao`) || s.selecao,
        odd:     parseFloat(get(`sel_${i}_odd`)) || s.odd,
        liga:    get(`sel_${i}_liga`) || s.liga,
      }));
    }
  }

  // Calcular lucro se status definido
  if (selectedStatus !== 'andamento') bet.lucro_prejuizo = calcPnL(bet);

  return bet;
}

async function saveBet() {
  if (!currentBetData) return;
  const bet = getReviewData();
  try {
    const session = await checkSession();
    if (!session) throw new Error("Não autenticado");

    // Prepara a aposta para o Supabase
    // Remover campos que não estão na tabela bets se for o caso
    const payload = {
      ...bet,
      user_id: session.user.id
    };

    const { data: newBet, error } = await sb
      .from('bets')
      .insert([payload])
      .select()
      .single();

    if (error) throw error;
    
    allBets.unshift(newBet);
    renderAll();
    resetUpload();
    navigate('dashboard');
    showToast('✅ Aposta salva com sucesso!', 'success');
  } catch (e) {
    showToast('❌ Erro ao salvar: ' + e.message, 'error');
  }
}

function resetUpload() {
  currentBetData = null;
  selectedStatus = 'andamento';
  document.getElementById('drop-preview').style.display = 'none';
  document.getElementById('review-card').style.display = 'none';
  document.getElementById('file-input').value = '';
  document.querySelectorAll('#status-options .status-opt').forEach(el => el.className = 'status-opt');
}

// ── MODAL STATUS UPDATE ────────────────────────────
function openModalStatus(id) {
  modalBetId = id;
  modalStatus = null;
  const bet = allBets.find(b => b.id === id);
  if (!bet) return;
  document.querySelectorAll('#modal-status-options .status-opt').forEach(el => el.className = 'status-opt');
  document.getElementById('modal-pnl').value = '';
  if (bet.status) {
    document.querySelector(`#modal-status-options [data-status="${bet.status}"]`)?.classList.add(`selected-${bet.status}`);
    modalStatus = bet.status;
  }
  document.getElementById('modal-status').classList.add('show');
}

function modalSelectStatus(s) {
  modalStatus = s;
  document.querySelectorAll('#modal-status-options .status-opt').forEach(el => {
    el.className = 'status-opt';
    if (el.dataset.status === s) el.classList.add(`selected-${s}`);
  });
}

async function confirmStatusUpdate() {
  if (!modalBetId || !modalStatus) { showToast('Selecione um status', 'error'); return; }
  const bet = allBets.find(b => b.id === modalBetId);
  if (!bet) return;

  const manualPnL = document.getElementById('modal-pnl').value;
  const updatedBet = { ...bet, status: modalStatus };

  if (manualPnL !== '') {
    updatedBet.lucro_prejuizo = parseFloat(manualPnL);
  } else if (modalStatus !== 'andamento') {
    updatedBet.lucro_prejuizo = calcPnL(updatedBet);
  }

  try {
    const { data: refreshedBet, error } = await sb
      .from('bets')
      .update({ 
        status: updatedBet.status, 
        lucro_prejuizo: updatedBet.lucro_prejuizo 
      })
      .eq('id', modalBetId)
      .select()
      .single();

    if (error) throw error;

    const idx = allBets.findIndex(b => b.id === modalBetId);
    if (idx !== -1) allBets[idx] = refreshedBet;
    
    renderAll();
    closeModal();
    showToast(`✅ Status atualizado para ${STATUS_CONFIG[modalStatus].label}!`, 'success');
  } catch (e) {
    showToast('❌ Erro: ' + e.message, 'error');
  }
}

function closeModal() {
  document.getElementById('modal-status').classList.remove('show');
  modalBetId = null; modalStatus = null;
}

// ── DELETE ────────────────────────────────────────
async function deleteBet(id) {
  if (!confirm('Tem certeza que deseja excluir esta aposta?')) return;
  try {
    const { error } = await sb.from('bets').delete().eq('id', id);
    if (error) throw error;
    
    allBets = allBets.filter(b => b.id !== id);
    renderAll();
    showToast('Aposta excluída', 'info');
  } catch (e) {
    showToast('Erro ao excluir: ' + e.message, 'error');
  }
}

// ── SETTINGS ─────────────────────────────────────
function updateSettingsForm() {
  const brEl = document.getElementById('set-bankroll');
  const unEl = document.getElementById('set-unit');
  if (brEl) brEl.value = settings.bankroll;
  if (unEl) unEl.value = settings.unitValue;
}

async function saveSettings() {
  const bankroll  = parseFloat(document.getElementById('set-bankroll').value) || 1000;
  const unitValue = parseFloat(document.getElementById('set-unit').value)    || 10;
  try {
    const session = await checkSession();
    if(!session) return;
    
    const { error } = await sb
      .from('profiles')
      .update({ bankroll, unit_value: unitValue })
      .eq('id', session.user.id);

    if (error) throw error;

    settings.bankroll = bankroll;
    settings.unitValue = unitValue;
    renderAll();

    const fb = document.getElementById('settings-feedback');
    fb.textContent = '✅ Salvo!';
    setTimeout(() => { fb.textContent = ''; }, 2000);
  } catch(e) {
    showToast('Erro ao salvar configurações', 'error');
  }
}

async function confirmClear() {
  if (!confirm('Isso irá apagar TODAS as apostas da nuvem. Confirma?')) return;
  try {
    const session = await checkSession();
    if(!session) return;
    
    const { error } = await sb
      .from('bets')
      .delete()
      .eq('user_id', session.user.id);
      
    if (error) throw error;

    allBets = [];
    renderAll();
    showToast('Dados apagados da nuvem.', 'info');
  } catch(e) {
    showToast('Erro ao apagar dados: ' + e.message, 'error');
  }
}

// ── UTILITIES ─────────────────────────────────────
function formatBRL(n) {
  return 'R$ ' + formatNum(n);
}
function formatNum(n) {
  return Number(n || 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function formatDate(d) {
  if (!d) return '—';
  if (d.match(/^\d{2}\/\d{2}\/\d{4}$/)) return d;
  try { return new Date(d).toLocaleDateString('pt-BR'); } catch { return d; }
}

function showToast(msg, type = 'info') {
  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = msg;
  document.getElementById('toast').appendChild(toast);
  setTimeout(() => toast.remove(), 3500);
}

// ── BOOT ──────────────────────────────────────────
document.addEventListener('DOMContentLoaded', init);
