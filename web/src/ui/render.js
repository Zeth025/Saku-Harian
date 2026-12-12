import { dailyAllowance, monthlyBills } from '../lib/planning.js';
import { categoryIcon } from "./category-icons.js";
import { icon } from './icons.js';
import { hifiScenery, web3Sticker } from './illustrations.js';
import { EXPENSE_CATEGORIES, allCategories, expenseCategories, category, categoryHex } from '../lib/categories.js';
import { esc, money, shortMoney, dateLabel, monthLabel } from '../lib/format.js';
import { totals, categorySpend, reviewItems } from '../lib/ledger.js';
import { monthKey, parseMonth, shiftMonth, monthText, chartBreakdown, percentText, spendingIncrease } from '../lib/charts.js';
import { budgetSummary, periodLabel } from '../lib/budgets.js';
import { groupByLocalDay } from '../lib/daily-groups.js';

export const NAV = [
  ['dashboard', 'house', 'Ringkasan'], ['transactions', 'receipt', 'Transaksi'], ['budgets', 'wallet', 'Anggaran'], ['charts', 'chart-bar', 'Grafik']
];
const tabIcons = Object.freeze(Object.fromEntries(NAV.map(([id, glyph]) => [id, glyph])));
const smallIcon = (name, color, size = 21) => {
  const named=['lime','pink','purple','yellow','cream','green','gray'].includes(color)?color:'';
  const hex=typeof color==='string' && /^#[0-9a-fA-F]{6}$/.test(color)?color:'';
  return `<span class="icon-box ${named}" ${hex?`style="background:${hex};color:#11141B"`:''}>${categoryIcon(name,size)}</span>`;
};
const navButton = ([id, glyph, label], active) => `<button type="button" class="nav-item ${active ? 'active' : ''}" data-action="nav" data-view="${id}" ${active ? 'aria-current="page"' : ''}>${categoryIcon(glyph,22)}<span>${label}</span></button>`;
function transactionAmount(t) {
  if (t.amount === null || t.amount === undefined) return '<span class="tx-amount muted">Belum diisi</span>';
  const sign = t.type === 'income' ? '+' : t.type === 'expense' ? '−' : t.type === 'adjustment' ? (t.direction === 'in' ? '+' : '−') : '';
  return `<span class="tx-amount ${t.type === 'income' ? 'positive' : ''}">${sign} ${money(t.amount)}</span>`;
}
function transactionRow(t, state) {
  const c = category(t.categoryId,state);
  const status = t.status === 'pending' ? '<span class="tiny-badge pink">PENDING</span>' : t.status === 'unmatched' ? '<span class="tiny-badge pink">BELUM COCOK</span>' : t.reviewReason ? '<span class="tiny-badge cream">TINJAU</span>' : '';
  const subtitle = t.type === 'transfer' ? 'Transfer lama · tidak dihitung' : t.type === 'adjustment' ? 'Penyesuaian lama' : c.name;
  return `<button class="transaction-row" data-long-amount="${t.amount !== null && t.amount !== undefined && money(t.amount).length > 14}" data-action="edit-transaction" data-id="${esc(t.id)}" aria-label="Lihat transaksi ${esc(t.merchant)}">
    ${smallIcon(t.type === 'transfer' ? 'transactions' : c.icon, t.type === 'transfer' ? 'gray' : c.color, 20)}
    <span class="tx-main"><strong>${esc(t.merchant)}</strong><small>${esc(subtitle)}</small></span>
    <span class="tx-tail">${transactionAmount(t)}<small>${esc(dateLabel(t.date, {day:'numeric',month:'short'}))} ${status}</small></span>
    <span class="row-chevron">${icon('chevron', 17)}</span>
  </button>`;
}
function emptyBox(title, description, action = '', actionLabel = '') {
  return `<div class="empty-state"><span class="empty-icon">${icon('sparkle', 25)}</span><strong>${title}</strong><p>${description}</p>${action ? `<button class="button small white" data-action="${action}">${actionLabel} ${icon('arrow',16)}</button>` : ''}</div>`;
}
const addEmptyHint = `<span class="empty-hint-mobile">Ketuk <b>+</b> di bawah untuk mulai mencatat.</span><span class="empty-hint-desktop">Klik <b>Tambah</b> di atas untuk mulai mencatat.</span>`;
function sectionHeader(kicker, title, action, label) {
  return `<div class="section-head"><div>${kicker ? `<span class="section-kicker">${kicker}</span>` : ''}<h2>${title}</h2></div>${action ? `<button class="text-button" data-action="${action}">${label} ${icon('arrow',17)}</button>` : ''}</div>`;
}
function budgetMini(state) {
  const month=budgetSummary(state,'month'), year=budgetSummary(state,'year');
  const chosen=month.limit ? month : year.limit ? year : null;
  const ids=Object.keys(state.budgets).filter(id=>state.budgets[id]>0).slice(0,2);
  const general=chosen ? `<div class="mini-budget"><div class="budget-label"><span>Anggaran ${chosen.period==='month'?'bulan ini':'tahun ini'}</span><strong>${Math.round(chosen.percent)}%</strong></div><div class="progress"><span class="yellow" style="width:${Math.min(100,chosen.percent)}%"></span></div><div class="budget-meta">${shortMoney(chosen.spent)} dari ${shortMoney(chosen.limit)}${chosen.remaining<0?' · Melebihi batas':chosen.percent>=80?' · Hampir habis':''}</div></div>` : `<div class="budget-empty">Belum ada anggaran umum untuk periode ini.</div><button class="button white small" data-action="go-budgets">${icon('plus',16)} Atur anggaran</button>`;
  return general+ids.map(id=>{const c=category(id,state),spent=categorySpend(state,id),max=state.budgets[id],pct=Math.round(spent/max*100),color=categoryHex(c);return `<div class="mini-budget"><div class="budget-label"><span><i class="color-dot" style="background:${color}"></i>${esc(c.short)}</span><strong>${pct}%</strong></div><div class="progress"><span style="width:${Math.min(100,pct)}%;background:${color}"></span></div><div class="budget-meta">${shortMoney(spent)} dari ${shortMoney(max)}${pct>=100?' · Melebihi batas':pct>=80?' · Hampir habis':''}</div></div>`;}).join('');
}
function categoryCards(state) {
  return EXPENSE_CATEGORIES.slice(0,4).map(c => {
    const spend = categorySpend(state,c.id); const count = totals(state).monthly.filter(t => t.type === 'expense' && t.categoryId === c.id).length;
    return `<button class="folder-card" data-action="filter-category" data-category="${c.id}"><span class="folder-tab ${c.color}"></span><span class="folder-body"><span class="folder-top">${smallIcon(c.icon,c.color,22)}<span class="folder-meta">${count} transaksi<br>bulan ini</span>${icon('arrow',16,'folder-arrow')}</span><span class="folder-name">${esc(c.short)}</span><span class="folder-amount">${money(spend)}</span></span></button>`;
  }).join('');
}
function demoBanner(state) { return state.demo ? `<div class="demo-banner"><span class="demo-icon">${icon('sparkle',18)}</span><span><b>Ini data contoh.</b> Mulai dari nol sebelum memasukkan data pribadimu.</span><button data-action="clear-demo">Mulai dari nol ${icon('arrow',16)}</button></div>` : ''; }
function dashboard(state) {
  const sum = totals(state), recent = [...state.transactions].sort((a,b) => new Date(b.date)-new Date(a.date)).slice(0,5), review = reviewItems(state).length;
  return `${demoBanner(state)}
  <div class="hero">
    <div class="hero-copy"><div class="eyebrow"><span class="eyebrow-spark">✳</span> KEUANGAN LEBIH TENANG</div><h1>Uang rapi.<br>Hati happy<span class="period">.</span></h1><p>Semua cerita uangmu, di satu tempat. Mulai dari langkah kecil hari ini.</p><div class="hero-note">${icon('shield',16)} Tanpa password, PIN, atau OTP.</div></div>
    <div class="balance-wrap"><span class="balance-tab yellow">RINGKASANMU</span><div class="balance-card card"><div class="balance-top"><div><div class="overline">TOTAL SALDO CATATAN</div><p class="balance-sub">${state.accounts.some(a=>Number(a.openingBalance)) || state.transactions.some(t=>t.type==='adjustment' && t.status==='confirmed') ? 'Termasuk saldo awal/penyesuaian lama · bukan saldo bank' : 'Pemasukan dikurangi pengeluaran · bukan saldo bank'}</p></div><span class="balance-icon">${icon('wallet',24)}</span></div><div class="balance-number">${money(sum.balance)}</div><div class="balance-divider"></div><div class="balance-stats"><div><span class="stat-icon green">${icon('arrow-down-left',16)}</span><span><small>MASUK BULAN INI</small><strong>+ ${money(sum.income)}</strong></span></div><div><span class="stat-icon pink">${icon('arrow-up-right',16)}</span><span><small>KELUAR BULAN INI</small><strong>− ${money(sum.expense)}</strong></span></div></div></div><span class="balance-sticker">${icon('sparkle',20)} <span>GOOD<br>WITH MONEY</span></span></div>
  </div>
  ${review ? `<div class="attention-banner">${icon('warning',20)} <span><b>${review} catatan perlu ditinjau.</b> Cek agar catatanmu tetap rapi.</span><button data-action="nav" data-view="review">Tinjau sekarang ${icon('arrow',16)}</button></div>` : ''}
  ${planningCards(state)}
  <section class="section categories-section">${sectionHeader('BIAR LEBIH KEBACA', 'Ke mana uang pergi?', 'go-budgets', 'Lihat semua')}<div class="category-grid">${categoryCards(state)}</div></section>
  <section class="section dashboard-bottom"><div class="recent-column">${sectionHeader('TERBARU', 'Aktivitas terakhir', 'go-transactions', 'Semua transaksi')}<div class="card transaction-card">${recent.length ? recent.map(t=>transactionRow(t,state)).join('') : emptyBox('Belum ada transaksi', addEmptyHint)}</div></div><div class="budget-column">${sectionHeader('ANGGARAN', 'Jaga anggaran', 'go-budgets', 'Atur')}<div class="card budget-card"><div class="budget-intro"><span class="icon-box yellow">${icon('target',21)}</span><span><b>Pelan-pelan, konsisten.</b><small>Pantau batas pengeluaranmu.</small></span></div>${budgetMini(state)}</div></div></section>`;
}
const plainNumber = value => (Number.isFinite(value) ? value : 0).toLocaleString('id-ID',{maximumFractionDigits:0});
const localMonthMatches = (value, parsed) => {
  const d=new Date(value);
  return !Number.isNaN(d.valueOf()) && d.getFullYear()===parsed.year && d.getMonth()+1===parsed.month;
};
function compactTransactionRow(t,state) {
  const c=category(t.categoryId,state);
  const typeLabel=t.type==='transfer'?'Transfer lama':t.type==='adjustment'?'Penyesuaian lama':'';
  const status=t.status==='pending'?'<span class="tiny-badge pink compact-status">Pending</span>':t.status==='unmatched'?'<span class="tiny-badge pink compact-status">Belum cocok</span>':t.reviewReason?'<span class="tiny-badge cream compact-status">Tinjau</span>':typeLabel?`<span class="compact-type">${typeLabel}</span>`:'';
  const sign=t.type==='income'?'+':t.type==='expense'?'-':t.type==='adjustment'?(t.direction==='in'?'+':'-'):'';
  const amount=t.amount===null || t.amount===undefined?'Belum diisi':`${sign}${plainNumber(t.amount)}`;
  const iconName=t.type==='transfer'?'transactions':t.type==='adjustment'?'wallet':c.icon;
  const color=t.type==='transfer'?'#AEB8C6':categoryHex(c);
  return `<button class="compact-transaction-row" type="button" data-action="edit-transaction" data-id="${esc(t.id)}" aria-label="Lihat transaksi ${esc(t.merchant)}"><span class="compact-transaction-icon" style="background:${color}">${categoryIcon(iconName,20)}</span><span class="compact-tx-name"><strong>${esc(t.merchant)}</strong>${status}</span><b class="compact-amount">${esc(amount)}</b></button>`;
}
// A real monthly category grid, not sample figures. It uses the same confirmed
// expense breakdown as Grafik; unused slots mirror Neo's familiar categories.
function compactCategoryGrid(state, selected) {
  const highlights=chartBreakdown(state.transactions,selected,'expense',state).items.slice(0,4);
  const seen=new Set(highlights.map(item=>item.id));
  for (const c of EXPENSE_CATEGORIES.slice(0,4)) {
    if (highlights.length===4) break;
    if (!seen.has(c.id)) { highlights.push({id:c.id,amount:0,count:0}); seen.add(c.id); }
  }
  const cards=highlights.map(item=>{
    const c=category(item.id,state), name=c.short || c.name;
    return `<button type="button" class="compact-category-card" data-action="filter-category" data-category="${esc(c.id)}" data-month="${esc(selected)}" aria-label="Lihat kategori ${esc(c.name)}, ${esc(monthText(selected))}: ${esc(money(item.amount))}, ${item.count} transaksi terkonfirmasi"><span class="compact-category-top"><span class="compact-category-icon" style="--category-color:${categoryHex(c)}" aria-hidden="true">${categoryIcon(c.icon,20)}</span><span class="compact-category-arrow" aria-hidden="true">${icon('arrow',15)}</span></span><span class="compact-category-name">${esc(name)}</span><strong class="compact-category-amount">${esc(money(item.amount))}</strong><span class="compact-category-count">${item.count} transaksi</span><span class="compact-category-spark" aria-hidden="true">✳</span></button>`;
  }).join('');
  return `<section class="compact-category-section" aria-label="Kategori pengeluaran ${esc(monthText(selected))}"><div class="compact-category-heading"><div><span>SOROTAN BULANAN</span><h2>Ke mana uang pergi?</h2></div><span class="compact-category-badge" aria-hidden="true">✳</span></div><div class="compact-category-grid">${cards}</div><p class="compact-category-note">4 pilihan · pengeluaran terkonfirmasi</p></section>`;
}
function compactDashboard(state, ui, layout = 'compact', palette = 'sun') {
  const selected=parseMonth(ui.dashboardMonth)?ui.dashboardMonth:monthKey(), parsed=parseMonth(selected);
  const reference=new Date(parsed.year,parsed.month-1,1,12);
  // Reuse exactly the ledger's confirmed income/expense calculation. Like the
  // existing report, the monthly balance here is income minus expense, not a bank balance.
  const summary=totals(state,reference), monthlyBalance=summary.income-summary.expense;
  const rows=state.transactions.filter(t=>t && localMonthMatches(t.date,parsed));
  const groups=groupByLocalDay(rows), review=reviewItems(state).length;
  let remaining=50;
  const days=groups.map(group=>{
    const visible=group.transactions.slice(0,remaining); remaining-=visible.length;
    if (!visible.length) return '';
    const date=group.transactions[0].date;
    return `<section class="compact-day" aria-label="${esc(dateLabel(date))}"><div class="compact-day-heading"><span><strong>${esc(dateLabel(date,{day:'numeric',month:'short'}))}</strong><span>${esc(dateLabel(date,{weekday:'long'}))}</span></span>${group.expense?`<b>Pengeluaran: ${plainNumber(group.expense)}</b>`:''}</div>${visible.map(t=>compactTransactionRow(t,state)).join('')}</section>`;
  }).join('');
  const years=new Set(Array.from({length:201},(_,i)=>1900+i));years.add(parsed.year);
  for(const t of state.transactions){const d=new Date(t?.date), y=d.getFullYear();if(Number.isInteger(y)&&y>=1900&&y<=9999)years.add(y);}
  const yearOptions=[...years].sort((a,b)=>a-b).map(year=>`<option value="${year}" ${year===parsed.year?'selected':''}>${year}</option>`).join('');
  const months=['Jan','Feb','Mar','Apr','Mei','Jun','Jul','Agu','Sep','Okt','Nov','Des'];
  const monthOptions=months.map((label,index)=>`<option value="${String(index+1).padStart(2,'0')}" ${index+1===parsed.month?'selected':''}>${label}</option>`).join('');
  const web3=layout==='web3';
  const scene=web3
    ? `<div class="theme-scene web3-scene">${web3Sticker()}<div class="theme-scene-copy"><span>RUANG CERITAMU <i aria-hidden="true">✳</i></span><h1>Catat. Atur.<br>Jalan terus<span>.</span></h1><p>Rencana kecil, langkah besar.</p><div class="scene-ribbon" aria-hidden="true"><b>✳</b> CATAT &amp; BERTUMBUH</div></div></div>`
    : `<div class="theme-scene hifi-scene">${hifiScenery(palette)}<div class="theme-scene-copy"><span>SELAMAT DATANG</span><h1>Langkah kecil,<br>uang lebih rapi.</h1><p>Teman baik untuk ceritamu.</p><div class="scene-ribbon" aria-hidden="true"><b>✿</b> SATU LANGKAH SEHARI</div></div></div>`;
  return `<div class="compact-dashboard ${web3?'web3-dashboard':'hifi-dashboard'}">${scene}
    <section class="compact-summary-header" aria-label="Ringkasan ${esc(monthText(selected))}">
      <div class="compact-card-head"><div><span>CATATAN BULANAN</span><h2>Ringkasanmu</h2></div><div class="compact-period" data-no-swipe><label><span class="sr-only">Pilih bulan ringkasan</span><select data-dashboard-month aria-label="Pilih bulan ringkasan">${monthOptions}</select></label><label><span class="sr-only">Pilih tahun ringkasan</span><select data-dashboard-year aria-label="Pilih tahun ringkasan">${yearOptions}</select></label></div></div>
      <div class="compact-summary-grid"><div class="compact-stat"><span class="compact-stat-icon" aria-hidden="true">${icon('arrow-up-right',14)}</span><span class="compact-stat-label">Pengeluaran</span><strong data-summary-expense>${plainNumber(summary.expense)}</strong></div><div class="compact-stat"><span class="compact-stat-icon" aria-hidden="true">${icon('arrow-down-left',14)}</span><span class="compact-stat-label">Pemasukan</span><strong data-summary-income>${plainNumber(summary.income)}</strong></div><div class="compact-stat"><span class="compact-stat-icon" aria-hidden="true">${icon('wallet',14)}</span><span class="compact-stat-label">Saldo</span><strong data-summary-balance>${plainNumber(monthlyBalance)}</strong></div></div>
    </section>
    <p class="compact-balance-note">Saldo adalah selisih pemasukan dan pengeluaran bulan terpilih, bukan saldo bank; penyesuaian lama tidak termasuk.</p>
    ${demoBanner(state)}${review?`<div class="compact-review">${icon('bell',16)} <span>${review} catatan perlu ditinjau</span><button type="button" data-action="nav" data-view="review">Tinjau ${icon('chevron',15)}</button></div>`:''}
    ${planningCards(state)}
    ${compactCategoryGrid(state,selected)}
    <section class="compact-ledger" aria-label="Transaksi ${esc(monthText(selected))}"><div class="compact-ledger-title"><div><span>CATATAN TERBARU</span><h2>Aktivitasmu</h2></div><small>${esc(monthText(selected))}</small></div>${days || `<p class="compact-empty">Belum ada transaksi bulan ini. ${addEmptyHint}</p>`}${rows.length?`<button type="button" class="compact-see-all" data-action="show-month-transactions">Lihat semua ${icon('arrow',15)}</button>`:''}</section>
  </div>`;
}
// Decorative page identities only: no extra user data, network or controls.
// Hifi gets a little landscape; Web 3 gets a playful sticker stack.
function pageSignature(kind) {
  const glyph = size => categoryIcon(tabIcons[kind] || 'sparkle', size);
  const neo = `<span class="signature-neo">${glyph(31)}</span>`;
  return `<span class="page-signature" aria-hidden="true">${neo}<span class="signature-nature"><svg viewBox="0 0 96 92" width="96" height="92" focusable="false"><rect x="3" y="5" width="90" height="82" rx="28" fill="#e4f0dc"/><circle cx="73" cy="24" r="9" fill="#ffcf70"/><path d="M4 60Q22 36 40 53T92 50v15H4Z" fill="#c0d9b6"/><path d="M3 67Q23 46 44 64T93 59v16q-2 12-18 12H21Q4 85 3 73Z" fill="#92b992"/><path d="M8 72q20-17 39-2t42-2v7q-2 12-16 12H22Q7 85 8 72Z" fill="#628e68"/><path d="M75 73V46m0 8q-8-8-13-3 2 8 13 8m0 3q7-9 13-6-1 8-13 10" fill="none" stroke="#42694a" stroke-width="2.5" stroke-linecap="round"/><circle cx="15" cy="65" r="3" fill="#fff8e4"/><circle cx="15" cy="65" r="1" fill="#e7b45a"/></svg><span class="signature-nature-icon">${glyph(20)}</span></span><span class="signature-web3"><i class="signature-card-back"></i><span class="signature-sticker">${glyph(31)}</span><b class="signature-star">✳</b><i class="signature-dot"></i></span></span>`;
}
function transactionsView(state, ui) {
  const q = (ui.search || '').trim().toLocaleLowerCase('id-ID');
  const selectedMonth=parseMonth(ui.transactionMonth);
  const rows = [...state.transactions].sort((a,b) => new Date(b.date)-new Date(a.date)).filter(t => (!q || `${t.merchant} ${t.note || ''}`.toLocaleLowerCase('id-ID').includes(q)) && (ui.typeFilter === 'all' || t.type === ui.typeFilter) && (ui.categoryFilter === 'all' || (ui.transactionInsight ? category(t.categoryId,state).id : t.categoryId) === ui.categoryFilter) && (!selectedMonth || localMonthMatches(t.date,selectedMonth)) && (!ui.transactionInsight || (t.status==='confirmed' && Number.isSafeInteger(t.amount) && t.amount>0 && (!ui.transactionInsight.through || new Date(t.date).getDate()<=ui.transactionInsight.through))));
  return `<div class="page-intro has-page-signature transactions-intro"><div><span class="section-kicker">CATATAN UANGMU</span><h1>Semua transaksi<span class="period">.</span></h1><p>Pemasukan dan pengeluaran dalam satu daftar.</p></div>${pageSignature('transactions')}</div>
  ${ui.transactionInsight ? `<p class="footnote">Menampilkan pengeluaran terkonfirmasi untuk kategori insight${ui.transactionInsight.through?`, tanggal 1–${ui.transactionInsight.through}`:''}. <button type="button" class="button white small" data-action="clear-insight">Hapus filter insight</button></p>`:''}
  <form class="filters" data-form="filters"><label class="search-control">${icon('search',19)}<input name="search" value="${esc(ui.search || '')}" placeholder="Cari keterangan atau catatan" aria-label="Cari transaksi"></label><label class="select-control"><span class="sr-only">Jenis transaksi</span><select name="type"><option value="all">Semua jenis</option><option value="expense" ${ui.typeFilter==='expense'?'selected':''}>Pengeluaran</option><option value="income" ${ui.typeFilter==='income'?'selected':''}>Pemasukan</option>${state.transactions.some(t=>t.type==='transfer') ? `<option value="transfer" ${ui.typeFilter==='transfer'?'selected':''}>Transfer lama</option>` : ''}</select></label><button class="button white" type="submit">Cari</button>${ui.categoryFilter !== 'all' ? `<button class="button small cream" type="button" data-action="clear-category">${esc(category(ui.categoryFilter,state).short)} ×</button>` : ''}${selectedMonth ? `<button class="button small cream" type="button" data-action="clear-month" aria-label="Hapus filter bulan">${esc(monthText(ui.transactionMonth))} ×</button>` : ''}</form>
  <div class="list-heading"><b>${rows.length} transaksi</b><span>Diurutkan dari yang terbaru</span></div><div class="card transaction-card full-list">${rows.length ? rows.map(t=>transactionRow(t,state)).join('') : emptyBox('Belum ada yang cocok', `Coba kata kunci lain. ${addEmptyHint}`)}</div><p class="footnote">Transfer dan catatan pending tidak dihitung sebagai pemasukan atau pengeluaran.</p>`;
}
function budgetsView(state,ui) {
  const period=ui.budgetPeriod==='year'?'year':'month';
  const budget=budgetSummary(state,period), label=periodLabel(period), pct=Math.round(budget.percent);
  const status=budget.limit ? (budget.remaining<0 ? `Melebihi ${money(-budget.remaining)}` : `Sisa ${money(budget.remaining)}`) : 'Belum ada batas untuk periode ini';
  const configured=allCategories(state).filter(c=>Number.isSafeInteger(state.budgets[c.id]) && state.budgets[c.id]>0);
  let longCategoryValues=false;
  const cards=configured.map(c=>{const max=state.budgets[c.id],spent=categorySpend(state,c.id),p=Math.round(spent/max*100),color=categoryHex(c);if(money(spent).length>14 || money(max).length>14)longCategoryValues=true;return `<article class="folder-card budget-folder"><span class="folder-tab" style="background:${color}"></span><div class="folder-body"><div class="folder-top">${smallIcon(c.icon,c.color,22)}<span class="folder-meta">${p>=100?'BATAS TERCAPAI':p>=80?'HAMPIR HABIS':'BULAN INI'}</span></div><h3>${esc(c.short)}</h3><p class="folder-amount">${money(spent)}</p><div class="progress"><span style="width:${Math.min(p,100)}%;background:${color}"></span></div><div class="budget-card-foot"><small>${p}% dari ${money(max)}</small><button class="mini-action" data-action="set-budget" data-category="${esc(c.id)}">Atur ${icon('arrow',14)}</button></div></div></article>`;}).join('');
  const goals = state.goals.length ? state.goals.map(g => { const p = Math.min(100, Math.round(g.saved/g.target*100)||0); return `<div class="goal-row"><span class="icon-box green">${icon('target',20)}</span><div class="goal-content"><b>${esc(g.name)}</b><small>${money(g.saved)} dari ${money(g.target)}</small><div class="progress"><span class="green" style="width:${p}%"></span></div></div><button class="mini-action" data-action="edit-goal" data-id="${esc(g.id)}">Atur</button></div>`; }).join('') : `<p class="simple-empty">Belum ada target. Mulai dari tujuan yang paling dekat.</p>`;
  return `<div class="page-intro budget-intro-heading has-page-signature"><div><span class="section-kicker">PUNYA RENCANA, LEBIH TENANG</span><h1>Anggaranmu<span class="period">.</span></h1><p>Mulai dari batas keseluruhan. Kategori khusus hanya jika kamu butuh.</p></div>${pageSignature('budgets')}</div>
  <div class="budget-period" role="group" aria-label="Periode anggaran umum" data-no-swipe><button type="button" data-action="budget-period" data-value="month" aria-pressed="${period==='month'}">Bulan ini</button><button type="button" data-action="budget-period" data-value="year" aria-pressed="${period==='year'}">Tahun ini</button></div>
  <section class="card general-budget" aria-label="Anggaran umum ${esc(label)}"><div class="general-budget-head"><div><span class="section-kicker">ANGGARAN UMUM · ${esc(label.toUpperCase())}</span><h2>Seluruh pengeluaran</h2></div><span class="general-budget-icon">${icon('target',23)}</span></div>
    <div class="general-amounts" data-long-amount="${money(budget.spent).length>14 || (budget.limit>0 && money(budget.limit).length>14)}"><div><small>TERPAKAI</small><strong>${money(budget.spent)}</strong></div><div><small>BATAS ${period==='month'?'BULANAN':'TAHUNAN'}</small><strong>${budget.limit?money(budget.limit):'Belum diatur'}</strong></div></div>
    <div class="general-progress"><div class="general-progress-label"><span>${esc(status)}</span><b>${budget.limit?`${pct}%`:'—'}</b></div><div class="progress" role="progressbar" aria-label="Anggaran terpakai" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.min(100,Math.max(0,Math.round(budget.percent)))}"><span class="${budget.remaining<0&&budget.limit?'pink':'yellow'}" style="width:${Math.min(100,Math.max(0,budget.percent))}%"></span></div></div>
    <div class="general-budget-foot"><p>Berlaku untuk ${esc(label)} saja; atur lagi pada periode berikutnya.</p><button class="button yellow small" data-action="set-general-budget" data-period="${period}">${icon(budget.limit?'edit':'plus',16)} ${budget.limit?'Ubah batas':'Atur anggaran umum'}</button></div></section>
  <section class="section budget-optional"><div class="section-head"><div><span class="section-kicker">TAMBAHAN, BILA DIPERLUKAN</span><h2>Anggaran per kategori <small>OPSIONAL</small></h2></div><button class="text-button" data-action="new-budget">Tambah batas ${icon('arrow',17)}</button></div><p class="budget-optional-note">Batas kategori berlaku bulanan, terpisah dari batas umum, dan tidak menggandakan pengeluaran.</p>${cards?`<div class="budget-grid" data-long-amount="${longCategoryValues}">${cards}</div>`:`<div class="card budget-optional-empty"><span>Belum ada batas kategori. Kamu tetap bisa memakai anggaran umum saja.</span><button class="mini-action" data-action="new-budget">${icon('plus',16)} Tambah kategori</button></div>`}</section>
  <section class="section">${sectionHeader('SATU LANGKAH LAGI','Target tabungan','new-goal','Tambah target')}<div class="card goals-card">${goals}</div><p class="footnote">Hanya pengeluaran terkonfirmasi yang masuk anggaran. Transfer antarakun lama, penyesuaian, dan pending tidak dihitung. Target tidak memindahkan uang.</p></section>`;
}
function chartsView(state, ui) {
  const selectedMonth=parseMonth(ui.chartMonth) ? ui.chartMonth : monthKey();
  const selectedType=ui.chartType==='income' ? 'income' : 'expense';
  const label=selectedType==='income' ? 'Pemasukan' : 'Pengeluaran';
  const {total,items}=chartBreakdown(state.transactions,selectedMonth,selectedType,state);
  const insight = selectedType==='expense' ? spendingIncrease(state,selectedMonth) : null;
  const callout=insight?`<button type="button" class="card graph-insight" data-action="open-insight" data-month="${esc(selectedMonth)}"><span>${categoryIcon('chart-bar',23)}</span><span><strong>${esc(insight.name)} naik ${money(insight.delta)}</strong><small>${insight.through ? `Tanggal 1–${insight.through}, dibanding rentang yang sama bulan sebelumnya` : 'Dibanding bulan sebelumnya'} · Lihat transaksi</small></span>${icon('chevron',18)}</button>`:'';
  // A long total needs more space than the donut's center on small screens.
  // This is presentation only: the value and accessible label remain exact.
  const totalText=money(total), longTotal=totalText.length>11;
  const months=[-3,-2,-1,0].map(offset=>shiftMonth(selectedMonth,offset));
  const circumference=2*Math.PI*54;
  let start=0;
  const slices=items.map(item=>{
    const length=item.percent*circumference/100;
    const circle=`<circle cx="80" cy="80" r="54" fill="none" stroke="${item.color}" stroke-width="22" stroke-dasharray="${length.toFixed(3)} ${circumference.toFixed(3)}" stroke-dashoffset="${(-start).toFixed(3)}" transform="rotate(-90 80 80)"></circle>`;
    start+=length; return circle;
  }).join('');
  const legend=items.map(item=>`<div class="graph-legend-row"><i class="graph-dot" style="background:${item.color}"></i><span>${esc(item.name)}</span><b>${percentText(item.percent)}</b></div>`).join('');
  const rows=items.map(item=>`<div class="graph-category" data-long-amount="${money(item.amount).length>14}"><span class="graph-category-icon" style="background:${item.color}">${categoryIcon(item.icon,19)}</span><div class="graph-category-body"><div class="graph-category-top"><b>${esc(item.name)}</b><strong>${money(item.amount)}</strong></div><div class="graph-category-progress"><span class="graph-track"><i style="width:${item.percent.toFixed(3)}%;background:${item.color}"></i></span><small>${percentText(item.percent)}</small></div></div></div>`).join('');
  return `<div class="page-intro graph-intro has-page-signature"><div><span class="section-kicker">CERITA DI BALIK ANGKA</span><h1>Grafik bulanan<span class="period">.</span></h1><p>Lihat pembagian transaksi berdasarkan kategori.</p></div>${pageSignature('charts')}</div>
  <div class="graph-controls" data-no-swipe><div class="graph-toggle" role="group" aria-label="Jenis grafik"><button type="button" data-action="graph-type" data-value="expense" aria-pressed="${selectedType==='expense'}">Pengeluaran</button><button type="button" data-action="graph-type" data-value="income" aria-pressed="${selectedType==='income'}">Pemasukan</button></div><label class="graph-calendar">${icon('calendar',18)}<span aria-hidden="true">${esc(monthText(selectedMonth,'short'))}</span><input type="month" data-graph-month aria-label="Pilih bulan grafik" min="1900-01" max="9999-12" value="${esc(selectedMonth)}"></label></div>
  <div class="graph-months" data-no-swipe aria-label="Navigasi bulan"><button class="graph-month-arrow graph-prev" type="button" data-action="graph-shift" data-step="-1" aria-label="Bulan sebelumnya">${icon('chevron',18)}</button><div class="graph-month-list">${months.map(month=>`<button type="button" class="graph-month ${month===selectedMonth?'active':''}" data-action="graph-month" data-month="${month}" ${month===selectedMonth?'aria-current="date"':''}>${esc(monthText(month,'short'))}</button>`).join('')}</div><button class="graph-month-arrow" type="button" data-action="graph-shift" data-step="1" aria-label="Bulan berikutnya">${icon('chevron',18)}</button></div>
  ${callout}<section class="card graph-card" aria-label="Grafik ${esc(label.toLowerCase())} ${esc(monthText(selectedMonth))}"><div class="graph-summary" data-long-total="${longTotal}"><div class="graph-donut" role="img" aria-label="Total ${esc(label.toLowerCase())} ${esc(monthText(selectedMonth))}: ${esc(totalText)}"><svg viewBox="0 0 160 160" aria-hidden="true"><circle class="graph-donut-track" cx="80" cy="80" r="54" fill="none" stroke-width="22"></circle>${slices}</svg><div class="graph-donut-center"><small>TOTAL ${esc(label.toUpperCase())}</small><strong>${esc(totalText)}</strong></div></div><div class="graph-legend">${legend || '<p class="graph-empty-legend">Belum ada transaksi pada bulan ini.</p>'}</div></div><div class="graph-divider"></div><div class="graph-list-heading">RINCIAN KATEGORI</div><div class="graph-list">${rows || '<div class="graph-empty"><b>Belum ada data.</b><span>Tambahkan transaksi atau pilih bulan lain.</span></div>'}</div></section><p class="footnote">Hanya transaksi terkonfirmasi yang dihitung. Pending, transfer lama, dan penyesuaian tidak masuk grafik.</p>`;
}
function graphPage(state, ui) {
  const selected = ui.graphTab === 'reports' ? 'reports' : 'charts';
  const tabs = `<div class="graph-section-tabs" role="group" aria-label="Tampilan grafik dan laporan" data-no-swipe><button type="button" data-action="graph-tab" data-value="charts" aria-pressed="${selected==='charts'}">Grafik</button><button type="button" data-action="graph-tab" data-value="reports" aria-pressed="${selected==='reports'}">Laporan</button></div>`;
  return tabs + (selected === 'reports' ? reportsView(state) : chartsView(state,ui));
}
function reportBars(state) {
  const days = Array.from({length:7}, (_, i) => { const d = new Date(); d.setHours(0,0,0,0); d.setDate(d.getDate()-(6-i)); const amount=state.transactions.filter(t=>{const td=new Date(t.date); return t.status==='confirmed'&&t.type==='expense'&&td.getFullYear()===d.getFullYear()&&td.getMonth()===d.getMonth()&&td.getDate()===d.getDate()}).reduce((n,t)=>n+t.amount,0); return {d, amount}; });
  const max=Math.max(1,...days.map(x=>x.amount));
  return `<div class="bars" role="img" aria-label="Pengeluaran tujuh hari terakhir">${days.map(({d,amount},i)=>`<div class="bar-group"><span class="bar-value">${amount ? shortMoney(amount) : '—'}</span><div class="bar-track"><div class="bar-fill ${i===6?'pink':'yellow'}" style="height:${Math.max(2,Math.round(amount/max*100))}%" title="${money(amount)}"></div></div><span>${dateLabel(d,{weekday:'short'})}</span></div>`).join('')}</div>`;
}
function reportsView(state) {
  const s=totals(state), top=expenseCategories(state).map(c=>({...c,amount:categorySpend(state,c.id)})).filter(c=>c.amount>0).sort((a,b)=>b.amount-a.amount);
  return `<div class="page-intro"><div><span class="section-kicker">CERITA DI BALIK ANGKA</span><h1>Lihat lebih jelas<span class="period">.</span></h1><p>Ringkasan bulan ${esc(monthLabel())}. Transfer tidak dihitung.</p></div><div class="intro-actions"><button class="button white" data-action="print">${icon('file',18)} Cetak / PDF</button><button class="button yellow" data-action="export">${icon('download',18)} Ekspor CSV</button></div></div><div class="report-stats"><div class="card report-stat"><span>${smallIcon('arrow-down-left','green',20)} PEMASUKAN</span><strong>+ ${money(s.income)}</strong><small>Bulan ini</small></div><div class="card report-stat"><span>${smallIcon('arrow-up-right','pink',20)} PENGELUARAN</span><strong>− ${money(s.expense)}</strong><small>Bulan ini</small></div><div class="card report-stat"><span>${smallIcon('wallet','yellow',20)} SELISIH</span><strong>${money(s.income-s.expense)}</strong><small>Masuk dikurangi keluar</small></div></div><div class="report-grid"><section>${sectionHeader('RITME MINGGU INI','Pengeluaran 7 hari','','')}<div class="card chart-card">${reportBars(state)}</div></section><section>${sectionHeader('PALING SERING','Per kategori','','')}<div class="card report-categories">${top.length ? top.map(c=>`<div class="report-category"><i class="color-dot" style="background:${categoryHex(c)}"></i><span>${esc(c.short)}</span><b>${money(c.amount)}</b></div>`).join('') : '<p class="simple-empty">Belum ada pengeluaran bulan ini.</p>'}</div></section></div><p class="footnote">Ekspor CSV memuat seluruh transaksi, termasuk pending. Cetak untuk menyimpan tampilan sebagai PDF.</p>`;
}
function reviewView(state) {
  const items=reviewItems(state);
  const cards=items.map(t=>{const related=state.transactions.find(x=>x.id===t.relatedId); let message = t.reviewReason==='duplicate'?`Mirip dengan ${related?.merchant || 'catatan lain'}. Gabungkan hanya jika ini transaksi yang sama.`:t.reviewReason==='transfer'?'Dari versi sebelumnya: apakah dua catatan ini benar-benar perpindahan uang milikmu sendiri?':t.reviewReason==='unusual'?'Nominal ini jauh lebih besar dari rata-rata kategori sebelumnya.':t.reviewReason==='category'?'Keterangan belum dikenali. Pilih kategori yang sesuai.':t.reviewReason==='notification'?'Kandidat lama perlu diperiksa. Pastikan jenis, nominal, dan keterangan benar sebelum dihitung.':'QRIS ini belum terkonfirmasi. Isi nominal setelah benar-benar membayar atau hapus catatan.';
    let buttons = t.reviewReason==='duplicate' ? `<button class="button yellow small" data-action="merge-duplicate" data-id="${esc(t.id)}">Gabungkan</button><button class="button white small" data-action="dismiss-review" data-id="${esc(t.id)}">Bukan duplikat</button>` : t.reviewReason==='transfer' ? `<button class="button yellow small" data-action="confirm-transfer" data-id="${esc(t.id)}">Ya, ini transfer</button><button class="button white small" data-action="dismiss-review" data-id="${esc(t.id)}">Bukan transfer</button>` : t.reviewReason==='notification' ? `<button class="button yellow small" data-action="confirm-pending" data-id="${esc(t.id)}">Konfirmasi</button><button class="button white small" data-action="edit-transaction" data-id="${esc(t.id)}">Perbaiki</button><button class="button white small" data-action="delete-transaction" data-id="${esc(t.id)}">Hapus</button>` : ['static','unmatched'].includes(t.reviewReason)||t.status==='unmatched' ? `<button class="button yellow small" data-action="confirm-pending" data-id="${esc(t.id)}">Sudah dibayar</button><button class="button white small" data-action="delete-transaction" data-id="${esc(t.id)}">Hapus catatan</button>` : t.reviewReason==='category' ? `<button class="button yellow small" data-action="edit-transaction" data-id="${esc(t.id)}">Pilih kategori</button>` : `<button class="button yellow small" data-action="dismiss-review" data-id="${esc(t.id)}">Sudah benar</button><button class="button white small" data-action="edit-transaction" data-id="${esc(t.id)}">Perbaiki</button>`;
    return `<article class="card review-card"><div class="review-top"><span class="icon-box pink">${icon('warning',20)}</span><div><h3>${esc(t.merchant)}</h3><p>${esc(({expense:'Pengeluaran',income:'Pemasukan',transfer:'Transfer lama',adjustment:'Penyesuaian lama'})[t.type] || t.type)}<br>${esc(dateLabel(t.date))} · ${t.amount === null ? 'Nominal belum ada' : money(t.amount)}</p></div></div><p>${esc(message)}</p><div class="review-actions">${buttons}</div></article>`;}).join('');
  return `<div class="page-intro"><div><span class="section-kicker">CEK SEBENTAR, LEBIH AKURAT</span><h1>Perlu ditinjau<span class="period">.</span></h1><p>Keputusan yang meragukan tidak akan ditebak untukmu.</p></div></div><div class="review-grid">${cards || emptyBox('Semua beres!', 'Tidak ada catatan yang membutuhkan perhatian saat ini.')}</div><p class="footnote">QRIS tidak melakukan pembayaran; konfirmasi setelah benar-benar membayar. Pengingat diperiksa saat aplikasi dibuka.</p>`;
}
function planningCards(state) {
  if (state.demo) return '';
  const allowance = dailyAllowance(state);
  const bills = monthlyBills(state);
  const upcoming = bills.filter(b => !b.paid && b.days <= 7);
  const overdue = upcoming.filter(b=>b.days<0).length;
  const goal = state.goals.find(g=>g.saved<g.target) ?? state.goals[0];
  const percent = goal ? Math.min(100, Math.floor(goal.saved / goal.target * 100)) : 0;
  return `<section class="planning-digest card" aria-labelledby="planning-title">
    <header class="planning-title"><div><span class="section-kicker">RENCANA UANG</span><h2 id="planning-title">Hari ini</h2></div></header>
    <div class="planning-primary"><div><span>Sisa jatah hari ini</span><strong>${allowance ? money(allowance.daily) : 'Belum diatur'}</strong><small>${allowance ? `Batas ${money(allowance.dailyLimit)}/hari (${allowance.days} hari). Terpakai hari ini ${money(allowance.spentToday)}.${allowance.overToday ? ` Lewat batas ${money(allowance.overToday)}.` : allowance.monthlyCapped ? ` Dibatasi sisa anggaran bulan ini.` : ""}` : 'Atur anggaran bulanan untuk menghitung jatah harian.'}</small></div><button type="button" class="button white small" data-action="set-general-budget" data-period="month">${allowance?'Ubah batas':'Atur anggaran'}</button></div>
    <div class="planning-links">
      <button type="button" class="planning-link" data-action="manage-bills" aria-label="Kelola tagihan"><span class="planning-glyph">${categoryIcon('receipt',20)}</span><span class="planning-link-copy"><strong>Tagihan &amp; Langganan</strong>${upcoming.length ? `<small>${upcoming.length} perlu dicek${overdue ? ` · ${overdue} lewat tempo` : ` · ${esc(upcoming[0].name)}`}</small>` : bills.length ? '' : '<small>Tambah jadwal bulanan</small>'}</span>${icon('chevron',17)}</button>
      <button type="button" class="planning-link" data-action="manage-goals" aria-label="Kelola target"><span class="planning-glyph">${categoryIcon('wallet',20)}</span><span class="planning-link-copy"><strong>Target Nabung</strong><small>${goal?esc(goal.name):'Buat target pertama'}</small>${goal?`<span class="planning-progress" aria-label="Progres ${percent}%"><span style="width:${percent}%"></span></span>`:''}</span>${goal?`<b class="planning-percent">${percent}%</b>`:''}${icon('chevron',17)}</button>
    </div>
  </section>`;
}
export function renderApp(state, ui, appearance = {}, recovery = null) {
  if(recovery) {
    const corrupt=recovery.kind==='corrupt';
    return `<main class="storage-recovery card"><span class="section-kicker">PEMULIHAN DATA</span><h1>${corrupt?'Data belum bisa dibaca':'Penyimpanan tidak bisa diakses'}</h1><p>${corrupt?'Pencatatan dinonaktifkan sementara agar data asli tidak tertimpa.':'Pencatatan dinonaktifkan. Coba buka ulang aplikasi setelah penyimpanan kembali tersedia.'}</p><p>${corrupt?(recovery.copied?'Salinan data mentah tersimpan di perangkat.':'Salinan belum dapat disimpan, tetapi data asli tidak ditimpa.'):''}</p><div class="planning-actions">${corrupt?'<button type="button" class="button white" data-action="export-recovery">Ekspor data mentah</button><button type="button" class="button yellow" data-action="restore-json">Pulihkan cadangan JSON</button>':''}<button type="button" class="button white" data-action="retry-storage">Coba lagi</button></div>${corrupt?'<p class="form-help">Ekspor mentah bukan cadangan siap impor dan bisa berisi data pribadi. Simpan di tempat aman.</p>':''}</main><div id="toast" class="toast" role="status" aria-live="polite"></div>`;
  }
  const count=reviewItems(state).length, title = ui.view==='review' ? 'Tinjau' : NAV.find(n=>n[0]===ui.view)?.[2] || 'Ringkasan';
  const compact = appearance.layout==='compact' || appearance.layout==='web3';
  const content = ({ dashboard:s=>compact?compactDashboard(s,ui,appearance.layout,appearance.palette):dashboard(s), transactions:s=>transactionsView(s,ui), budgets:s=>budgetsView(s,ui), charts:s=>graphPage(s,ui), review:reviewView })[ui.view]?.(state) || dashboard(state);
  const tabs = NAV.map(tab => navButton(tab, ui.view === tab[0]));
  const nav = tabs.join('');
  const fab = `<button type="button" class="mobile-fab" data-action="add-transaction" aria-label="Tambah transaksi" title="Tambah transaksi">${icon('plus',28)}</button>`;
  const mobileNav = tabs.slice(0,2).join('') + fab + tabs.slice(2).join('');
  const pageIndex = NAV.findIndex(item => item[0] === ui.view);
  const swipeHint = !appearance.swipeHintSeen && pageIndex >= 0 ? `<div class="swipe-hint" role="note" data-no-swipe><span class="swipe-hint-icon" aria-hidden="true">↔</span><span>Geser tombol navigasi bawah untuk pindah menu</span><b>${pageIndex+1} / ${NAV.length}</b><button type="button" class="swipe-hint-dismiss" data-action="dismiss-swipe-hint" aria-label="Tutup petunjuk geser">${icon('close',15)}</button></div>` : '';
  const reviewButton = `<button type="button" class="icon-button review-bell" data-action="nav" data-view="review" aria-label="Tinjau" title="Tinjau">${icon('bell',20)}${count ? `<span class="nav-count" aria-hidden="true">${count>99?'99+':count}</span>` : ''}</button>`;
  return `<div class="page-decor decor-pink"></div><div class="page-decor decor-purple"></div><div class="app-frame"><aside class="sidebar"><button class="brand" data-action="nav" data-view="dashboard" aria-label="Saku Harian, ke ringkasan"><span class="brand-mark">s<span>.</span></span><span class="brand-text">saku<span>harian</span><small>UANGMU, CERITAMU.</small></span></button><div class="sidebar-label">MENU UTAMA</div><nav class="side-nav" aria-label="Navigasi utama">${nav}</nav><div class="sidebar-bottom"><div class="privacy-card"><span class="privacy-icon">${icon('shield',20)}</span><b>Privasi dulu.</b><p>Data tersimpan di aplikasi ini, bukan di server.</p><button data-action="settings">Pelajari ${icon('arrow',14)}</button></div><div class="sidebar-caption">Dibuat untuk hari yang lebih rapi <span>✳</span></div></div></aside><div class="workspace"><header class="topbar"><div class="mobile-brand"><span class="brand-mark">s<span>.</span></span><b>saku<span>harian</span></b></div><div class="breadcrumbs"><span>SAKU HARIAN</span><b>/</b><strong>${esc(title.toUpperCase())}</strong></div><div class="top-actions"><span class="today">${icon('calendar',16)} ${esc(dateLabel(new Date(), {day:'numeric',month:'short',year:'numeric'}))}</span>${reviewButton}<button class="icon-button settings-button" data-action="settings" aria-label="Setelan" title="Setelan">${categoryIcon('gear',21)} <span>Setelan</span></button><button class="top-add" data-action="add-transaction">${icon('plus',18)} <span>Tambah</span></button></div></header><main class="content${compact && ui.view==='dashboard'?' compact-dashboard-content':''}" id="main-content">${swipeHint}${state.storageError?'<div class="attention-banner"><b>Penyimpanan browser tidak dapat dibaca. Periksa izin browser sebelum menyimpan data.</b></div>':''}${content}<footer class="app-footer"><span>SAKU HARIAN © ${new Date().getFullYear()}</span><span>Dibuat dengan niat baik, untuk uang yang lebih rapi.</span></footer></main></div></div><nav class="mobile-nav" aria-label="Navigasi seluler">${mobileNav}</nav><div id="toast" class="toast" role="status" aria-live="polite"></div>`;
}
