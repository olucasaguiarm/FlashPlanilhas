const params = new URLSearchParams(window.location.search);
const targetUsername = params.get('user');

let vitrineBets = [];
let vitrineProfile = null;

const STATUS_CONFIG = {
  green:      { emoji: '🟢', label: 'Green',       pillar: 'pill-green' },
  half_green: { emoji: '🟡', label: 'Meio Green',  pillar: 'pill-half_green' },
  red:        { emoji: '🔴', label: 'Red',         pillar: 'pill-red' },
  half_red:   { emoji: '🟠', label: 'Meio Red',    pillar: 'pill-half_red' },
  reembolso:  { emoji: '⚪', label: 'Reembolso',   pillar: 'pill-reembolso' },
  andamento:  { emoji: '🔵', label: 'Andamento',   pillar: 'pill-andamento' },
};

async function initVitrine() {
  if (!targetUsername) {
    document.getElementById('vitrine-name').textContent = "Usuário não encontrado";
    return;
  }

  try {
    // 1. Buscar Profile Público pelo username
    const { data: profile, error: pErr } = await sb
      .from('profiles')
      .select('id, display_name, bankroll, unit_value')
      .eq('username', targetUsername.toLowerCase())
      .single();

    if (pErr || !profile) throw new Error("Tipster não encontrado na base de dados.");
    vitrineProfile = profile;
    document.getElementById('vitrine-name').innerHTML = `Estatísticas de <b>${profile.display_name}</b>`;

    // 2. Buscar Apostas do usuário
    const { data: bets, error: bErr } = await sb
      .from('bets')
      .select('*')
      .eq('user_id', profile.id)
      .order('created_at', { ascending: false });

    if (bErr) throw bErr;
    vitrineBets = bets || [];

    renderVitrine();
  } catch (err) {
    document.getElementById('vitrine-name').textContent = "Erro: " + err.message;
    document.getElementById('bets-tbody').innerHTML = `<tr><td colspan="8">Erro ao carregar os dados.</td></tr>`;
  }
}

function resolveBetPnL(b) {
  if (b.status === 'andamento') return null;
  if (b.lucro_prejuizo !== undefined && b.lucro_prejuizo !== null) return Number(b.lucro_prejuizo);
  return 0; // fallback simplified for vitrine
}

function renderVitrine() {
  // Stats
  const resolved = vitrineBets.filter(b => b.status !== 'andamento' && b.status !== 'reembolso');
  let wins = 0;
  let totalPnL = 0;
  let totalStake = 0;

  vitrineBets.forEach(b => {
    totalStake += Number(b.stake) || 0;
    const pnl = resolveBetPnL(b);
    if (pnl !== null) totalPnL += pnl;
  });

  resolved.forEach(b => {
    if (b.status === 'green' || b.status === 'half_green') wins++;
  });

  const wr = resolved.length ? ((wins / resolved.length) * 100).toFixed(1) : 0;
  const roiValue = totalStake ? ((totalPnL / totalStake) * 100).toFixed(2) : 0;
  const unitValue = vitrineProfile.unit_value || 10;
  const units = (totalPnL / unitValue).toFixed(2);

  const formatBRL = (n) => 'R$ ' + Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2 });
  
  const cards = [
    { label: 'Unidades Lucradas', value: `${totalPnL >= 0 ? '+' : ''}${units} U`, sub: 'Saldo em unidades', cls: totalPnL >= 0 ? 'metric-positive' : 'metric-negative' },
    { label: 'Lucro Total', value: `${totalPnL >= 0 ? '+' : ''}${formatBRL(totalPnL)}`, sub: 'P&L financeiro', cls: totalPnL >= 0 ? 'metric-positive' : 'metric-negative' },
    { label: 'Win Rate', value: `${wr}%`, sub: `De ${resolved.length} apostas resolvidas`, cls: wr >= 50 ? 'metric-positive' : 'metric-negative' },
    { label: 'ROI (Retorno sobre Aposta)', value: `${roiValue}%`, sub: `Sobre o total apostado`, cls: roiValue >= 0 ? 'metric-positive' : 'metric-negative' }
  ];

  document.getElementById('metrics-grid').innerHTML = cards.map(c => `
    <div class="metric-card" style="padding: 16px;">
      <div class="metric-label">${c.label}</div>
      <div class="metric-value ${c.cls}">${c.value}</div>
      <div class="metric-sub">${c.sub}</div>
    </div>
  `).join('');

  // Tabela
  const tbody = document.getElementById('bets-tbody');
  if (!vitrineBets.length) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align: center;">Nenhuma aposta encontrada no histórico.</td></tr>`;
  } else {
    tbody.innerHTML = vitrineBets.map(b => {
      const pnl = resolveBetPnL(b);
      const status = STATUS_CONFIG[b.status] || STATUS_CONFIG.andamento;
      const fData = new Date(b.created_at).toLocaleDateString('pt-BR');
      const odd = Number(b.odd_total || b.odd).toFixed(2);
      
      const pText = b.tipo === 'multipla' 
        ? `<strong>Múltipla</strong> (${b.selecoes?.length || 0} sel)` 
        : `<strong>${b.partida || ''}</strong><br> ${b.mercado||''} • ${b.selecao||''}`;

      const pnlHtml = pnl === null ? '—' : `<span style="font-weight: 600; color: ${pnl>=0?'var(--green)':'var(--red)'}">${pnl>0?'+':''}${formatBRL(pnl)}</span>`;

      return `<tr>
        <td style="white-space:nowrap">${fData}</td>
        <td>${b.casa}</td>
        <td>${b.tipo}</td>
        <td>${pText}</td>
        <td style="color:var(--accent); font-weight:600">${odd}</td>
        <td>${formatBRL(b.stake)}</td>
        <td><span class="status-pill ${status.pillar}">${status.emoji} ${status.label}</span></td>
        <td>${pnlHtml}</td>
      </tr>`;
    }).join('');
  }

  // Gráfico PnL
  const ctx = document.getElementById('chart-pnl')?.getContext('2d');
  if (!ctx) return;
  const resBets = [...vitrineBets].filter(b => b.status !== 'andamento').reverse();
  let cum = 0;
  const labels = [];
  const data = [];
  resBets.forEach((b, i) => {
    cum += resolveBetPnL(b) || 0;
    labels.push(`#${i+1}`);
    data.push(parseFloat(cum.toFixed(2)));
  });
  if (!data.length) { labels.push('Início'); data.push(0); }

  const clr = data[data.length-1] >= 0 ? '#10b981' : '#ef4444';
  const textMuted = getComputedStyle(document.body).getPropertyValue('--text-muted').trim() || '#94a3b8';

  new Chart(ctx, {
    type: 'line',
    data: {
      labels,
      datasets: [{ data, label: 'P&L Acumulado', borderColor: clr, pointBackgroundColor: clr, fill: true, backgroundColor: clr+'20', tension: 0.4 }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { labels: { color: textMuted } } },
      scales: {
        x: { ticks: { color: textMuted }, grid: { display: false } },
        y: { ticks: { color: textMuted }, grid: { color: 'rgba(255,255,255,0.05)' } }
      }
    }
  });

}

document.addEventListener('DOMContentLoaded', initVitrine);
