import { billReference, monthlyBills } from './lib/planning.js';
import { categoryIcon } from "./ui/category-icons.js";
import jsQR from 'jsqr';
window.jsQR = jsQR;
import { renderApp, NAV } from './ui/render.js';
import { updateHifiScenery } from './ui/illustrations.js';
import { icon } from './ui/icons.js';
import { category, categorize, categoriesForType, transactionCategories, expenseCategories, categoryHex, categoryNameKey, CATEGORY_COLORS, CATEGORY_ICON_GROUPS, validCategoryColor, validCategoryIcon, isValidCustomCategory } from './lib/categories.js';
import { esc, money, localDateTime, parseRupiah, download } from './lib/format.js';
import { emptyState, loadState, persist, uid, addTransaction, learnCategory, reclassifyUncategorized, confirmTransfer, mergeDuplicate, refreshPending, fallbackReviewReason, isNotification } from './lib/ledger.js';
import { monthKey, parseMonth, shiftMonth, spendingIncrease } from './lib/charts.js';
import { budgetSummary, periodKey, periodLabel, setGeneralBudget } from './lib/budgets.js';
import { swipeStep, adjacentView } from './lib/gestures.js';
import { parseCSV, prepareCSV, exportCSV, CSV_TEMPLATE } from './lib/csv.js';
import { parseQris } from './lib/qris.js';
import { validateBackup } from './lib/backup.js';
import { PALETTES, DEFAULT_APPEARANCE, readAppearance, saveAppearance, resolveTheme } from './lib/appearance.js';

const root = document.querySelector('#app');
const dialog = document.querySelector('#modal');
let state = loadState();
let ui = { view:'dashboard', reviewReturnView:'dashboard', search:'', typeFilter:'all', categoryFilter:'all', chartMonth:monthKey(), chartType:'expense', graphTab:'charts', dashboardMonth:monthKey(), transactionMonth:'', transactionInsight:null, budgetPeriod:'month' };
let transactionDraft = null;
let pickerMode = 'start';
let pickerReturnDraft = null;
// Selection of the form we came from, even while the picker changes type tabs.
let pickerOrigin = null;
let importPreview = null;
let scannedQris = null;
let cameraStream = null;
let scanFrame = null;
let scannerBackend = null;
let toastTimer;
let appearance;
try { appearance = readAppearance(window.localStorage); } catch { appearance = {...DEFAULT_APPEARANCE}; }
const systemThemeQuery = window.matchMedia('(prefers-color-scheme: dark)');
function systemThemeIsDark() {
  try {
    const nativeTheme = window.AndroidBridge?.getSystemTheme?.();
    if (nativeTheme === 'dark' || nativeTheme === 'light') return nativeTheme === 'dark';
  } catch { /* The browser fallback is also useful for UI tests. */ }
  return systemThemeQuery.matches;
}
let systemDark = systemThemeIsDark();
let updateState = {phase:'idle', latest:'', message:''};
function applyAppearance() {
  const theme = resolveTheme(appearance.mode, systemDark);
  document.documentElement.dataset.theme = theme;
  document.documentElement.dataset.palette = appearance.palette;
  document.documentElement.dataset.layout = appearance.layout;
  document.documentElement.dataset.density = appearance.layout === 'bold' ? 'neo' : 'compact';
  updateHifiScenery(appearance.palette, root);
  try { window.AndroidBridge?.setSystemBars?.(theme, appearance.palette); } catch { /* browser preview */ }
  dialog.querySelectorAll('[data-action="appearance-mode"]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.value === appearance.mode)));
  dialog.querySelectorAll('[data-action="appearance-palette"]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.value === appearance.palette)));
  dialog.querySelectorAll('[data-action="appearance-layout"]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.value === appearance.layout)));
}
function chooseAppearance(part, value) {
  if (part === 'mode' && ['system','light','dark'].includes(value)) appearance = {...appearance, mode:value};
  else if (part === 'palette' && Object.prototype.hasOwnProperty.call(PALETTES, value)) appearance = {...appearance, palette:value};
  else if (part === 'layout' && ['bold','compact','web3'].includes(value)) appearance = {...appearance, layout:value};
  else return;
  let saved = false;
  try { saved = saveAppearance(window.localStorage, appearance); } catch { /* storage unavailable */ }
  applyAppearance();
  if (part === 'layout') render();
  if (!saved) toast('Tampilan berubah, tetapi pilihan tidak dapat disimpan.');
}
window.sakuSystemThemeChanged = theme => {
  if (theme !== 'dark' && theme !== 'light') return;
  systemDark = theme === 'dark';
  if (appearance.mode === 'system') applyAppearance();
};
const onSystemMediaChange = event => {
  // Android reports its configuration directly: a light native Activity theme can
  // otherwise cause WebView's prefers-color-scheme to disagree with the device.
  if (typeof window.AndroidBridge?.getSystemTheme === 'function') return;
  systemDark = event.matches;
  if (appearance.mode === 'system') applyAppearance();
};
if (systemThemeQuery.addEventListener) systemThemeQuery.addEventListener('change', onSystemMediaChange);
else systemThemeQuery.addListener(onSystemMediaChange);
applyAppearance();
refreshPending(state);
const reclassifiedOnLoad = state.storageError ? 0 : reclassifyUncategorized(state);
if (!state.storageError && !persist(state)) state.storageError = true;

function render() { root.innerHTML = renderApp(state, ui, appearance); }
function save() { state.storageError = !persist(state); render(); }
function toast(message) { const el=document.querySelector('#toast'); if(!el) return; el.textContent=message; el.classList.add('visible'); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove('visible'), 3800); }
let deletionUndo=null, undoTimer;
const undoBanner=document.createElement('div');
undoBanner.className='undo-banner';undoBanner.hidden=true;
undoBanner.innerHTML='<span role="status"></span><button class="button yellow small" type="button" data-action="undo-delete">Urungkan</button>';
document.body.append(undoBanner);
function clearDeletionUndo(){clearTimeout(undoTimer);deletionUndo=null;undoBanner.hidden=true;}
function showDeletionUndo(snapshot){
  clearDeletionUndo();deletionUndo={...snapshot,expires:Date.now()+9000};
  undoBanner.hidden=false;undoBanner.querySelector('span').textContent='Transaksi dihapus.';
  undoTimer=setTimeout(clearDeletionUndo,9000);
}
function undoDeletion(){
  if(!deletionUndo||Date.now()>=deletionUndo.expires){clearDeletionUndo();return;}
  const {transaction,related}=deletionUndo;
  if(state.transactions.some(t=>t.id===transaction.id)){clearDeletionUndo();return;}
  const tx={...transaction};
  if(tx.relatedId&&!state.transactions.some(t=>t.id===tx.relatedId)){tx.relatedId='';tx.reviewReason=fallbackReviewReason(tx);}
  const transactions=state.transactions.map(t=>{
    const previous=related.get(t.id);
    return previous && !t.relatedId && t.reviewReason===previous.after && t.updatedAt===previous.updatedAt ? {...t,relatedId:tx.id,reviewReason:previous.reason} : t;
  });
  transactions.push(tx);
  const staged={...state,transactions};
  if(!persist(staged))throw new Error('Gagal mengurungkan penghapusan. Coba lagi.');
  state=staged;clearDeletionUndo();render();toast('Transaksi dipulihkan.');
}
function stopCamera() { if (scanFrame) cancelAnimationFrame(scanFrame); scanFrame=null; if(cameraStream) cameraStream.getTracks().forEach(t=>t.stop()); cameraStream=null; }
function syncDialogState() { document.documentElement.classList.toggle('dialog-open', dialog.open); }
function closeDialog() { stopCamera(); transactionDraft=null;pickerReturnDraft=null;pickerOrigin=null;pickerMode='start'; if (dialog.open) dialog.close(); syncDialogState(); }
dialog.addEventListener('close', () => {
  // A queued close event from the previous dialog must not tear down a newly
  // opened picker/scanner if the user reopens it immediately.
  if (!dialog.open) { stopCamera(); dialog.classList.remove('category-screen'); }
  syncDialogState();
});
dialog.addEventListener('cancel', event => {
  const form=dialog.querySelector('form[data-form]')?.dataset.form;
  if(form==='category-picker'){event.preventDefault();backFromCategoryPicker();}
  else if(form==='category-create'){event.preventDefault();categoryPicker();}
  else if(form==='transaction' && !dialog.querySelector('[name=id]')?.value){event.preventDefault();backFromNewTransaction();}
  else {transactionDraft=null;pickerReturnDraft=null;pickerOrigin=null;stopCamera();}
});
const rupiahFields = 'input[inputmode="numeric"][name="amount"],input[inputmode="numeric"][name="target"],input[inputmode="numeric"][name="saved"]';
function formatAmountField(input, preserveCaret=false) {
  if (!input.value.trim() || /^rp\.?\s*$/i.test(input.value)) {input.value='';return;}
  const value=parseRupiah(input.value);
  if(value===null||value<0)return; // Preserve invalid text so form validation can explain it.
  const right=preserveCaret ? input.value.slice(input.selectionStart ?? input.value.length).replace(/\D/g,'').length : 0;
  input.value=money(value);
  if(preserveCaret){
    let i=input.value.length,n=right;
    while(i>0&&n){i--;if(/\d/.test(input.value[i]))n--;}
    input.setSelectionRange(i,i);
  }
}
function installRupiahKeypad(form) {
  const fields=[...form.querySelectorAll(rupiahFields)];
  if(!fields.length)return;
  const keypad=document.createElement('section');
  keypad.className='rupiah-keypad';keypad.hidden=true;keypad.setAttribute('aria-label','Keypad rupiah');
  const id='rupiah-keypad';keypad.id=id;
  keypad.innerHTML=`<div class="rupiah-keypad-head"><strong>Keypad rupiah</strong><output aria-live="polite"></output></div><div class="rupiah-keypad-grid">${[1,2,3,4,5,6,7,8,9,'00',0,'backspace'].map(k=>`<button type="button" data-key="${k}" ${k==='backspace'?'aria-label="Hapus satu angka"':''}>${k==='backspace'?'⌫':k}</button>`).join('')}</div><div class="rupiah-keypad-actions"><button type="button" data-key="native" class="button white small">Keyboard HP</button><button type="button" data-key="done" class="button yellow small">Selesai</button></div>`;
  let active=null;
  const update=()=>{keypad.querySelector('output').textContent=active?.value||money(0);};
  const hide=(returnFocus=false)=>{keypad.hidden=true;active?.setAttribute('aria-expanded','false');if(returnFocus)active?.focus({preventScroll:true});};
  function show(input){
    if(active!==input)hide();
    active=input;input.setAttribute('inputmode','none');input.setAttribute('aria-expanded','true');
    (input.closest('.field')||input).after(keypad);keypad.hidden=false;update();
    keypad.scrollIntoView({block:'nearest'});
  }
  for(const input of fields){
    formatAmountField(input);
    input.setAttribute('inputmode','none');input.setAttribute('aria-controls',id);input.setAttribute('aria-expanded','false');
    input.addEventListener('click',()=>{if(input.inputMode!=='numeric')show(input);});
    input.addEventListener('keydown',event=>{
      if(event.key==='ArrowDown'&&!event.altKey){event.preventDefault();show(input);keypad.querySelector('button')?.focus();}
    });
    input.addEventListener('input',event=>{
      if(!event.isComposing)formatAmountField(input,true);
      if(input===active)update();
    });
    input.addEventListener('blur',()=>formatAmountField(input));
  }
  form.addEventListener('focusin',event=>{
    if(active && event.target!==active && !keypad.contains(event.target))hide();
  });
  keypad.addEventListener('click',event=>{
    const key=event.target.closest('button[data-key]')?.dataset.key;
    if(!key||!active)return;
    if(key==='done'){hide(true);return;}
    if(key==='native'){hide();active.setAttribute('inputmode','numeric');active.blur();active.focus();active.setSelectionRange(active.value.length,active.value.length);return;}
    const existing=parseRupiah(active.value);
    const digits=existing===null?'':String(Math.max(0,existing));
    const next=key==='backspace'?digits.slice(0,-1):digits+key;
    if(next && (next.length>16 || Number(next)>9_000_000_000_000))return;
    active.value=next?money(Number(next)):'';
    active.dispatchEvent(new Event('input',{bubbles:true}));update();
  });
}

function openDialog(title, kicker, body, actions, form = 'none', closeAction = 'close') {
  stopCamera();
  dialog.classList.remove('category-screen');
  dialog.setAttribute('aria-label', title);
  dialog.innerHTML=`<form data-form="${esc(form)}" novalidate><div class="modal-head"><div><span class="section-kicker">${kicker}</span><h2>${title}</h2></div><button class="modal-close" type="button" data-action="${esc(closeAction)}" aria-label="${closeAction==='close'?'Tutup':'Kembali'}">${icon('close',20)}</button></div><div class="modal-body"><div class="form-error" role="alert"></div>${body}</div><div class="modal-actions">${actions}</div></form>`;
  installRupiahKeypad(dialog.querySelector('form'));
  if (!dialog.open) dialog.showModal();
  syncDialogState();
  dialog.scrollTop=0;
  setTimeout(()=>dialog.querySelector('input:not([type=hidden]),select,textarea,button')?.focus(), 30);
}
const cancelButton = '<button class="button white" type="button" data-action="close">Batal</button>';
const actionButton = label => `<button class="button yellow" type="submit">${label}</button>`;
function showError(message) { const el=dialog.querySelector('.form-error'); if(el){el.textContent=message;el.classList.add('visible');el.scrollIntoView({block:'nearest'});} }
function field(label, inner, help = '') { return `<label class="field"><span>${label}</span>${inner}${help ? `<small>${help}</small>` : ''}</label>`; }
function readTextFile(file) { return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(String(reader.result||''));reader.onerror=()=>reject(new Error('File tidak dapat dibaca.'));reader.readAsText(file,'utf-8');}); }
function setView(view, swipeOffset = 0) {
  const views = NAV.map(item => item[0]);
  const from = views.indexOf(ui.view), to = views.indexOf(view);
  if (to < 0 && view !== 'review') return;
  // Tinjau is a separate page, not part of the swipe order. Remember its caller.
  if (view === 'review' && from >= 0) ui.reviewReturnView = ui.view;
  const prevTab = root.querySelector('.mobile-nav .nav-item[aria-current=page]');
  const previousRect = prevTab?.getBoundingClientRect();
  ui.view = view;
  // Opening Tinjau temporarily must not discard a transaction search/filter.
  if (view !== 'transactions' && view !== 'review') { ui.categoryFilter='all'; ui.search=''; ui.typeFilter='all'; ui.transactionMonth=''; ui.transactionInsight=null; }
  render();
  if (from >= 0 && to >= 0 && from !== to && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    const nextTab = root.querySelector('.mobile-nav .nav-item[aria-current=page]');
    if (previousRect?.width && nextTab?.offsetWidth) {
      const delta = previousRect.left + swipeOffset - nextTab.getBoundingClientRect().left;
      nextTab.style.setProperty('--nav-highlight-from', `${delta}px`);
      nextTab.classList.add('nav-highlight-slide');
    }
    const content = root.querySelector('.content');
    if (content) {
      const animation = to > from ? 'page-enter-next' : 'page-enter-prev';
      content.classList.add(animation);
      content.addEventListener('animationend', () => content.classList.remove(animation), {once:true});
    }
  }
  window.scrollTo({top:0,behavior:'auto'});
}
function markSwipeHintSeen() {
  if (appearance.swipeHintSeen) return;
  appearance = {...appearance, swipeHintSeen:true};
  try { saveAppearance(window.localStorage, appearance); } catch { /* keep hidden for this session */ }
}

function planningCommit(staged, message) {
  if (!persist(staged)) throw new Error('Gagal menyimpan. Data lama tidak diubah.');
  state=staged;render();toast(message);
}
function billsDialog() {
  const items=monthlyBills(state).map(b => `<li><div><b>${esc(b.name)}</b><small>${money(b.amount)} · ${b.paid?'Sudah dicatat bulan ini':`${b.days<0?'Lewat jatuh tempo · ':''}Jatuh tempo ${b.due.getDate()}`}</small></div><div class="planning-actions">${b.paid?'':`<button type="button" class="button white small" data-action="pay-bill" data-id="${esc(b.id)}">Catat pembayaran</button>`}<button type="button" class="button white small" data-action="edit-bill" data-id="${esc(b.id)}">Edit</button></div></li>`).join('');
  openDialog('Tagihan &amp; Langganan','JADWAL BULANAN',`${items?`<ul class="planning-list">${items}</ul>`:'<p>Belum ada jadwal tagihan.</p>'}<p class="form-help">Tanggal 29–31 mengikuti hari terakhir jika bulan lebih pendek. Pengingat tampil di Ringkasan, bukan notifikasi HP.</p>`,`${cancelButton}<button type="button" class="button yellow" data-action="edit-bill">Tambah tagihan</button>`);
}
function editBillDialog(id) {
  const bill=(state.bills||[]).find(b=>b.id===id);
  const options=expenseCategories(state).map(c=>`<option value="${esc(c.id)}" ${c.id===(bill?.categoryId||'bills')?'selected':''}>${esc(c.name)}</option>`).join('');
  openDialog(bill?'Edit tagihan':'Tambah tagihan','BERULANG SETIAP BULAN',`<input type="hidden" name="id" value="${esc(bill?.id||'')}">${field('Nama',`<input name="name" maxlength="80" value="${esc(bill?.name||'')}" required>`)}${field('Nominal (Rp)',`<input name="amount" inputmode="numeric" value="${bill?.amount||''}" required>`)}${field('Tanggal jatuh tempo (1–31)',`<input name="day" type="number" min="1" max="31" value="${bill?.day||1}" required>`)}${field('Kategori',`<select name="categoryId">${options}</select>`)}`,`${bill?`<button type="button" class="button white danger" data-action="delete-bill" data-id="${esc(bill.id)}">Hapus jadwal</button>`:''}${cancelButton}${actionButton('Simpan jadwal')}`,'plan-bill');
}
function payBillDialog(id) {
  const bill=monthlyBills(state).find(b=>b.id===id && !b.paid);
  if(!bill) return billsDialog();
  openDialog('Catat pembayaran','KONFIRMASI PENGELUARAN',`<p>Catat hanya jika tagihan <b>${esc(bill.name)}</b> bulan ini benar-benar sudah dibayar.</p><input type="hidden" name="id" value="${esc(bill.id)}"><input type="hidden" name="month" value="${periodKey('month')}">${field('Nominal dibayar (Rp)',`<input name="amount" inputmode="numeric" value="${bill.amount}" required>`)}${field('Tanggal pembayaran',`<input type="datetime-local" name="date" value="${localDateTime(new Date())}" required>`)}`,`${cancelButton}${actionButton('Konfirmasi pembayaran')}`,'pay-plan-bill');
}
function goalsDialog() {
  const items=state.goals.map(g=>`<li><div><b>${esc(g.name)}</b><small>${money(g.saved)} / ${money(g.target)}${g.saved>=g.target?' · Tercapai':''}</small><progress aria-label="Progres ${esc(g.name)}" value="${Math.min(g.saved,g.target)}" max="${g.target}"></progress></div><div class="planning-actions"><button type="button" class="button white small" data-action="deposit-goal" data-id="${esc(g.id)}">Catat setoran</button><button type="button" class="button white small" data-action="edit-goal" data-id="${esc(g.id)}">Edit</button></div></li>`).join('');
  openDialog('Target Nabung','PROGRES TABUNGAN',`${items?`<ul class="planning-list">${items}</ul>`:'<p>Belum ada target nabung.</p>'}<p class="form-help">Ini hanya pencatat progres. Setoran tidak membuat transaksi atau memindahkan uang.</p>`,`${cancelButton}<button type="button" class="button yellow" data-action="edit-goal">Tambah target</button>`);
}
function goalEditor(id, deposit=false) {
  const g=state.goals.find(v=>v.id===id);
  if(deposit&&!g) return goalsDialog();
  const fields=deposit?`<p>Setoran untuk <b>${esc(g.name)}</b> hanya menambah progres.</p>${field('Setoran (Rp)','<input name="amount" inputmode="numeric" required>')}`:`${field('Nama target',`<input name="name" maxlength="80" value="${esc(g?.name||'')}" required>`)}${field('Target (Rp)',`<input name="amount" inputmode="numeric" value="${g?.target||''}" required>`)}`;
  openDialog(deposit?'Catat setoran':g?'Edit target':'Tambah target','TARGET NABUNG',`<input type="hidden" name="id" value="${esc(g?.id||'')}">${fields}`,`${g&&!deposit?`<button type="button" class="button white danger" data-action="delete-goal" data-id="${esc(g.id)}">Hapus target</button>`:''}${cancelButton}${actionButton(deposit?'Simpan setoran':'Simpan target')}`,deposit?'deposit-plan-goal':'plan-goal');
}

function beginTransaction() {
  transactionDraft={id:'',type:'expense',amount:'',merchant:'',categoryId:'',date:localDateTime(new Date()),note:''};
  pickerMode='start';pickerReturnDraft=null;pickerOrigin=null;categoryPicker();
}
function transactionDialog(id = '', draft = null) {
  const old = state.transactions.find(t=>t.id===id);
  if (old?.type === 'transfer') { legacyTransferDetail(old); return; }
  if (old?.type === 'adjustment') { adjustmentDetail(old); return; }
  const isEdit=!!old, type=draft?.type || old?.type || 'expense', amount=draft?.amount ?? old?.amount ?? '', date=draft?.date ?? localDateTime(old?.date || new Date());
  const initialCategory = draft?.categoryId || (old?.categoryId === 'uncategorized' && old?.categoryVia === 'perlu ditinjau' && old?.confidence < 0.6 ? 'auto' : old?.categoryId || 'auto');
  const chosen=initialCategory==='auto' ? null : category(initialCategory,state);
  const legacyChoice=chosen && ['other','uncategorized'].includes(chosen.id);
  const chosenName=chosen ? chosen.name : 'Saran otomatis';
  const shownIcon=legacyChoice?'grid':chosen?.icon || 'sparkle';
  const shownColor=legacyChoice?'#DADDE0':chosen?categoryHex(chosen):'#E8B644';
  const typeName=type==='income'?'Pemasukan':'Pengeluaran';
  const body=`${old?.status !== 'confirmed' && old ? `<div class="modal-note">${icon('clock',18)} <p>Catatan ini <b>belum dihitung ke saldo</b>. Konfirmasi hanya setelah transaksi benar-benar terjadi.</p></div>` : ''}
  <input type="hidden" name="id" value="${esc(id)}"><input type="hidden" name="type" value="${esc(type)}"><input type="hidden" name="categoryId" value="${esc(initialCategory)}">
  <div class="form-grid"><div class="field"><span>JENIS</span><div class="transaction-type-display">${typeName}</div></div>${field('NOMINAL (RP)', `<input name="amount" inputmode="numeric" value="${esc(amount)}" placeholder="Contoh: 28000" ${old?.status==='pending' ? '' : 'required'}>`, 'Gunakan rupiah bulat.')}</div>
  ${field('KETERANGAN', `<input name="merchant" maxlength="150" value="${esc(draft?.merchant ?? old?.merchant ?? '')}" placeholder="Contoh: Es teh atau Kopi Tuku" required>`)}
  <div id="category-field"><span class="transaction-category-label">OBJEK TRANSAKSI</span><button class="selected-object" type="button" data-action="open-category-picker" aria-label="Ganti objek transaksi"><span class="selected-object-icon" style="background:${shownColor}">${categoryIcon(shownIcon,23)}</span><span class="selected-object-text"><small>${legacyChoice?'KATEGORI LAMA':typeName.toUpperCase()}</small><strong>${esc(chosenName)}</strong></span><span class="selected-object-change">Ganti ${icon('chevron',16)}</span></button><div class="category-suggestion" id="category-suggestion" role="status" aria-live="polite"><span aria-hidden="true">✳</span><span id="category-suggestion-text"></span></div></div>
  ${field('TANGGAL DAN WAKTU', `<input type="datetime-local" name="date" value="${esc(date)}" required>`)}${field('CATATAN (OPSIONAL)', `<input name="note" maxlength="500" value="${esc(draft?.note ?? old?.note ?? '')}" placeholder="Tambahkan catatan">`)}
  ${old ? `<p class="form-help">Sumber: ${esc((old.sources || [old.source]).join(', '))} · Status: ${esc(old.status)}</p>` : ''}`;
  const actions=`${isEdit ? `<button class="button white danger" type="button" data-action="delete-transaction" data-id="${esc(id)}">${icon('trash',17)} Hapus</button>` : ''}${old && old.status !== 'confirmed' ? `<button class="button cream" type="button" data-action="confirm-pending" data-id="${esc(id)}">${isNotification(old)?'Konfirmasi':'Sudah dibayar'}</button>` : ''}${cancelButton}${actionButton(isEdit?'Simpan perubahan':'Simpan transaksi')}`;
  openDialog(isEdit ? 'Detail transaksi' : 'Catat transaksi', 'SATU LANGKAH KECIL', body, actions, 'transaction', isEdit?'close':'transaction-back');
  const merchantInput=dialog.querySelector('[name=merchant]'), suggestion=dialog.querySelector('#category-suggestion'), suggestionText=dialog.querySelector('#category-suggestion-text');
  const updateSuggestion=()=>{
    const merchant=merchantInput.value.trim();
    if(initialCategory!=='auto') {suggestion.dataset.kind='manual';suggestionText.textContent=`Kategori dipilih: ${chosenName}`;}
    else if(!merchant && type!=='income') {suggestion.dataset.kind='empty';suggestionText.textContent='Ketik keterangan untuk melihat saran otomatis.';}
    else {const result=categorize({merchant,mcc:old?.qrisMcc,type},state.rules,state);suggestion.dataset.kind=result.categoryId==='uncategorized'?'unknown':'match';suggestionText.textContent=result.categoryId==='uncategorized'?'Belum dikenali. Pilih objek sendiri atau tinjau nanti.':`Otomatis: ${category(result.categoryId,state).name}`;}
  };
  merchantInput.addEventListener('input',updateSuggestion);updateSuggestion();
}
function captureTransactionDraft() {
  const form=dialog.querySelector('form[data-form="transaction"]');
  if(!form) throw new Error('Formulir transaksi tidak ditemukan.');
  const data=new FormData(form),get=name=>String(data.get(name) ?? '');
  return {id:get('id'),type:get('type'),amount:get('amount'),merchant:get('merchant'),categoryId:get('categoryId'),date:get('date'),note:get('note')};
}
function restoreTransactionDraft() {
  if(!transactionDraft){closeDialog();return;}
  transactionDialog(transactionDraft.id,transactionDraft);
}
function rememberPickerOrigin() {
  pickerOrigin=transactionDraft ? {type:transactionDraft.type,categoryId:transactionDraft.categoryId} : null;
}
function backFromNewTransaction() {
  transactionDraft=captureTransactionDraft();rememberPickerOrigin();pickerMode='start';pickerReturnDraft=null;categoryPicker();
}
function backFromCategoryPicker() {
  if(pickerMode==='form' && pickerReturnDraft){transactionDraft=pickerReturnDraft;pickerReturnDraft=null;pickerOrigin=null;restoreTransactionDraft();}
  else closeDialog();
}
function applyPickerSelection(id,type=transactionDraft?.type) {
  if(!transactionDraft) return;
  const changed=pickerOrigin && (pickerOrigin.type!==type || pickerOrigin.categoryId!==id);
  // A different object is a fresh, not-yet-saved transaction. Never erase the
  // fields of an existing transaction just because its category is being edited.
  if(changed && !transactionDraft.id) {
    transactionDraft={...transactionDraft,amount:'',merchant:'',date:localDateTime(new Date()),note:''};
  }
  transactionDraft.type=type;transactionDraft.categoryId=id;
  pickerReturnDraft=null;pickerOrigin=null;restoreTransactionDraft();
}
function categoryPicker() {
  if(!transactionDraft){closeDialog();return;}
  const type=transactionDraft.type==='income'?'income':'expense', selected=transactionDraft.categoryId;
  const old=state.transactions.find(t=>t.id===transactionDraft.id);
  const lockedExpense=old?.source==='qris_scan' && old.status!=='confirmed';
  const item=c=>`<button class="category-choice" type="button" data-action="pick-category" data-id="${esc(c.id)}" aria-pressed="${selected===c.id}"><span class="category-choice-icon" ${c.custom?`style="background:${categoryHex(c)};color:#11141B"`:''}>${categoryIcon(c.icon,27)}</span><span>${esc(c.id==='transfer-out'?c.short:c.name)}</span></button>`;
  const options=transactionCategories(state,type).map(item).join('');
  stopCamera();dialog.classList.add('category-screen');dialog.setAttribute('aria-label','Pilih objek transaksi');
  dialog.innerHTML=`<form data-form="category-picker" novalidate><header class="picker-screen-head"><div class="picker-title-row"><button type="button" class="picker-back" data-action="category-back">${pickerMode==='form'?'Kembali':'Batalkan'}</button><h2>Tambahkan</h2><button type="button" class="picker-scan" data-action="scan" aria-label="Scan QRIS" title="Scan QRIS">${icon('scan',22)}</button></div><div class="picker-types" role="group" aria-label="Jenis transaksi"><button type="button" data-action="picker-type" data-value="expense" aria-pressed="${type==='expense'}">Pengeluaran</button><button type="button" data-action="picker-type" data-value="income" aria-pressed="${type==='income'}" ${lockedExpense?'disabled title="QRIS pending tetap pengeluaran"':''}>Pemasukan</button></div></header><div class="picker-screen-content"><div class="form-error" role="alert"></div><div class="category-choice-grid" aria-label="Objek ${type==='income'?'pemasukan':'pengeluaran'}" data-no-swipe>${options}<button class="category-choice category-create-tile" type="button" data-action="create-category" aria-label="Pengaturan: tambah objek"><span class="category-choice-icon">${icon('plus',28)}</span><span>Pengaturan</span></button></div><button class="picker-auto" type="button" data-action="pick-category" data-id="auto">Gunakan saran otomatis</button></div></form>`;
  if(!dialog.open)dialog.showModal();syncDialogState();dialog.scrollTop=0;
}
function choosePickerType(type) {
  if(!transactionDraft || !['expense','income'].includes(type))return;
  const old=state.transactions.find(t=>t.id===transactionDraft.id);
  if(type==='income' && old?.source==='qris_scan' && old.status!=='confirmed')return;
  // Keep the prior ID while browsing tabs so returning to the same object
  // doesn't discard a draft. The choice is applied only when an icon is tapped.
  transactionDraft.type=type;
  categoryPicker();
}
function categoryEditor() {
  if(!transactionDraft){closeDialog();return;}
  const type=transactionDraft.type==='income'?'income':'expense', color='#BD82DA', iconName='sparkle';
  const old=state.transactions.find(t=>t.id===transactionDraft.id), lockedExpense=old?.source==='qris_scan' && old.status!=='confirmed';
  const colors=CATEGORY_COLORS.map(c=>`<button type="button" class="category-color-choice" role="radio" aria-label="${esc(c.label)}" aria-checked="${c.value===color}" data-action="category-color" data-value="${c.value}" style="background:${c.value}"><span aria-hidden="true">✓</span></button>`).join('');
  const groups=CATEGORY_ICON_GROUPS.map(g=>`<section class="custom-icon-section"><h3>${esc(g.label)}</h3><div class="custom-icon-grid">${g.icons.map(([id,label])=>`<button type="button" class="category-icon-choice" role="radio" aria-label="${esc(label)}" aria-checked="${id===iconName}" data-action="category-icon" data-value="${id}">${categoryIcon(id,22)}</button>`).join('')}</div></section>`).join('');
  const body=`<fieldset class="custom-type"><legend>JENIS KATEGORI</legend><label><input type="radio" name="categoryType" value="expense" ${type==='expense'?'checked':''}> Pengeluaran</label><label><input type="radio" name="categoryType" value="income" ${type==='income'?'checked':''} ${lockedExpense?'disabled':''}> Pemasukan</label></fieldset><div class="custom-name-row"><span class="custom-preview" id="custom-preview" style="background:${color}">${categoryIcon(iconName,24)}</span>${field('NAMA KATEGORI',`<input name="name" maxlength="40" placeholder="Misalnya: Hobi merajut" required>`)}</div><input type="hidden" name="color" value="${color}"><input type="hidden" name="icon" value="${iconName}"><h3 class="custom-section-label">PILIH WARNA</h3><div class="custom-colors" role="radiogroup" aria-label="Warna kategori" data-no-swipe>${colors}</div><h3 class="custom-section-label">PILIH IKON</h3><div role="radiogroup" aria-label="Ikon kategori" data-no-swipe>${groups}</div><p class="form-help">Jenis transaksi akan mengikuti jenis kategori yang dipilih.</p>`;
  openDialog('Tambah kategori','BUAT VERSIMU SENDIRI',body,`<button class="button white" type="button" data-action="custom-category-back">Kembali</button>${actionButton('Simpan kategori')}`,'category-create','custom-category-back');
}
function chooseCategoryDesign(part,value) {
  const form=dialog.querySelector('form[data-form="category-create"]');
  if(!form || (part==='color'?!validCategoryColor(value):part==='icon'?!validCategoryIcon(value):true))return;
  form.querySelector(`[name="${part}"]`).value=value;
  form.querySelectorAll(`[data-action="category-${part}"]`).forEach(button=>button.setAttribute('aria-checked',String(button.dataset.value===value)));
  const color=form.querySelector('[name=color]').value, iconName=form.querySelector('[name=icon]').value, preview=form.querySelector('#custom-preview');
  if(validCategoryColor(color) && validCategoryIcon(iconName)){preview.style.background=color;preview.innerHTML=categoryIcon(iconName,24);}
}
function legacyTransferDetail(t) {
  openDialog('Transfer dari versi lama','CATATAN TETAP TERSIMPAN',`<div class="modal-note">${icon('info',18)} <p>Catatan transfer dari versi sebelumnya tetap disimpan, tetapi tidak dihitung sebagai pemasukan atau pengeluaran dan tidak masuk grafik.</p></div><p><b>${esc(t.merchant)}</b><br>${t.amount===null?'Nominal belum tersedia':money(t.amount)}<br>${esc(localDateTime(t.date).replace('T',' '))}</p>`,`<button class="button white danger" type="button" data-action="delete-transaction" data-id="${esc(t.id)}">${icon('trash',17)} Hapus</button><button class="button yellow" type="button" data-action="close">Tutup</button>`);
}
function adjustmentDetail(t) {
  openDialog('Penyesuaian saldo','DETAIL CATATAN',`<div class="modal-note">${icon('info',18)} <p>Penyesuaian ini hanya memengaruhi saldo catatan, bukan saldo bank atau laporan pemasukan dan pengeluaran.</p></div><p><b>${esc(t.merchant)}</b><br>${t.direction==='in'?'+':'−'} ${money(t.amount)}</p>`,`<button class="button white danger" type="button" data-action="delete-transaction" data-id="${esc(t.id)}">${icon('trash',17)} Hapus</button><button class="button yellow" type="button" data-action="close">Tutup</button>`);
}
function generalBudgetDialog(period='month') {
  if(!['month','year'].includes(period))return;
  const budget=budgetSummary(state,period), label=periodLabel(period);
  openDialog('Atur anggaran umum','BATAS PENGELUARAN KESELURUHAN',`<p>Batas ini berlaku untuk <b>${esc(label)}</b>, tanpa perlu memilih kategori.</p><input type="hidden" name="period" value="${period}"><input type="hidden" name="periodKey" value="${esc(budget.key)}">${field(`BATAS ${period==='month'?'BULAN INI':'TAHUN INI'} (RP)`,`<input name="amount" inputmode="numeric" value="${esc(budget.limit || '')}" placeholder="Contoh: 3000000">`,'Isi 0 atau kosongkan untuk menghapus batas periode ini.')}`,`${cancelButton}${actionButton('Simpan anggaran')}`,'general-budget');
}
function budgetDialog(id = 'food') {
  const choices=expenseCategories(state);
  // Preserve and allow clearing an unusual category limit from older backups.
  const legacy=category(id,state);
  if(state.budgets[id]>0 && legacy.id===id && !choices.some(c=>c.id===id))choices.push(legacy);
  const selected=choices.some(c=>c.id===id)?id:choices[0]?.id;
  openDialog('Anggaran kategori','OPSIONAL · BERLAKU BULANAN',`${field('KATEGORI',`<select name="categoryId">${choices.map(c=>`<option value="${esc(c.id)}" ${c.id===selected?'selected':''}>${esc(c.name)}</option>`).join('')}</select>`)}${field('BATAS BULANAN (RP)',`<input name="amount" inputmode="numeric" value="${esc(state.budgets[selected] || '')}" placeholder="Contoh: 1000000">`,'Isi 0 untuk menghapus batas. Anggaran umum tetap terpisah.')}`,`${cancelButton}${actionButton('Simpan anggaran')}`,'budget');
  dialog.querySelector('[name=categoryId]')?.addEventListener('change',e=>{dialog.querySelector('[name=amount]').value=state.budgets[e.target.value]||'';});
}
function goalDialog(id='') {
  const g=state.goals.find(x=>x.id===id);
  openDialog(g?'Atur target':'Target tabungan', 'WUJUDKAN PELAN-PELAN', `<p>Target ini dicatat manual dan tidak mengubah atau memindahkan saldo.</p><input type="hidden" name="id" value="${esc(id)}">${field('NAMA TARGET',`<input name="name" maxlength="80" required placeholder="Contoh: Liburan" value="${esc(g?.name || '')}">`)}<div class="form-grid">${field('TARGET (RP)',`<input name="target" inputmode="numeric" value="${esc(g?.target || '')}" required>`)}${field('TERKUMPUL (RP)',`<input name="saved" inputmode="numeric" value="${esc(g?.saved ?? 0)}" required>`)}</div>`, `${g?`<button class="button white danger" type="button" data-action="delete-goal" data-id="${esc(id)}">${icon('trash',17)} Hapus</button>`:''}${cancelButton}${actionButton('Simpan target')}`, 'goal');
}
function pendingDialog(id) {
  const t=state.transactions.find(x=>x.id===id); if(!t || t.status==='confirmed')return;
  const fromNotification=isNotification(t);
  const typeLabel=({income:'Pemasukan',expense:'Pengeluaran',transfer:'Transfer lama',adjustment:'Penyesuaian lama'})[t.type] || t.type;
  const detail=fromNotification ? 'Kandidat lama bisa keliru. Pastikan jenis, keterangan, dan nominal benar sebelum menyetujui.' : 'Pemindaian QR bukan pembayaran. Konfirmasi hanya jika kamu benar-benar sudah membayar.';
  openDialog('Konfirmasi transaksi','PERIKSA SEBELUM DIHITUNG', `<div class="modal-note">${icon('warning',18)} <p>${detail}<br><b>${esc(typeLabel)}</b><br>Keterangan: <b>${esc(t.merchant)}</b></p></div><input type="hidden" name="id" value="${esc(id)}">${field('NOMINAL (RP)',`<input name="amount" inputmode="numeric" value="${esc(t.amount ?? '')}" required>`)}${field('WAKTU TRANSAKSI',`<input type="datetime-local" name="date" value="${esc(localDateTime(t.date || new Date()))}" required>`)}`,`${cancelButton}${actionButton('Ya, sudah benar')}`,'confirm-pending');
}
function importDialog() {
  openDialog('Impor mutasi CSV','BISA DITINJAU SEBELUM DISIMPAN',`<div class="modal-note">${icon('shield',18)} <p>File dibaca di perangkat. Kolom utama: <b>tanggal, jumlah, jenis, merchant</b>. Kolom akun dari format lama diabaikan; transfer lama dan transaksi yang belum terkonfirmasi dilewati agar tidak salah dihitung.</p></div>${field('FILE CSV',`<input type="file" name="file" accept=".csv,text/csv" required>`,'Maksimal 2 MB atau 5.000 baris; rupiah bulat.')}<button type="button" class="mini-action" data-action="template">${icon('download',15)} Unduh contoh format CSV</button>`,`${cancelButton}${actionButton('Tinjau file')}`,'import');
}
function previewImport(result) {
  importPreview=result;
  const examples=result.valid.slice(0,5).map(t=>`<p><b>${esc(t.merchant)}</b> · ${money(t.amount)}</p>`).join('');
  const errors=result.errors.slice(0,6).map(e=>`<p>${esc(e)}</p>`).join('');
  openDialog('Periksa hasil impor','BELUM ADA DATA YANG DISIMPAN', `<div class="modal-note">${icon('info',18)} <p><b>${result.valid.length} baris siap diimpor.</b> ${result.errors.length} baris dilewati karena tidak valid. Kemungkinan duplikat akan ditinjau, bukan ditebak.</p></div>${examples?`<div class="import-preview">${examples}</div>`:''}${errors?`<div class="import-preview"><b>Baris yang dilewati</b>${errors}${result.errors.length>6?`<p>Dan ${result.errors.length-6} lainnya.</p>`:''}</div>`:''}`, `<button class="button white" type="button" data-action="import">Kembali</button><button class="button yellow" type="button" data-action="commit-import" ${result.valid.length?'':'disabled'}>Impor ${result.valid.length} baris</button>`);
}
function installedVersion() {
  try { return window.AndroidBridge?.getAppVersion?.() || 'Tidak tersedia'; }
  catch { return 'Tidak tersedia'; }
}
function renderUpdateStatus() {
  const status = dialog.querySelector('#update-status');
  const check = dialog.querySelector('[data-action="check-update"]');
  const install = dialog.querySelector('[data-action="install-update"]');
  if (!status || !check || !install) return;
  const labels = {
    idle:'Ketuk periksa untuk mencari versi terbaru.',
    checking:'Sedang memeriksa pembaruan…',
    available:`Versi terbaru <b>${esc(updateState.latest)}</b> tersedia.`,
    current:`Aplikasi sudah terbaru (${esc(updateState.latest)}).`,
    newer:'Versi aplikasi ini lebih baru daripada yang tersedia di server.',
    installing:'Mengunduh dan memeriksa keamanan APK…',
    error:'Pembaruan belum bisa diperiksa.'
  };
  status.innerHTML = `<span>${labels[updateState.phase] || labels.idle}</span>${updateState.message ? `<small>${esc(updateState.message)}</small>` : ''}`;
  status.dataset.phase = updateState.phase;
  check.disabled = updateState.phase === 'checking' || updateState.phase === 'installing';
  install.hidden = !['available','installing'].includes(updateState.phase);
  install.disabled = updateState.phase === 'installing';
}
window.sakuUpdateCheckResult = result => {
  const allowed = ['available','current','newer','error'];
  const phase = allowed.includes(result?.status) ? result.status : 'error';
  updateState = {phase, latest:String(result?.latest || '').slice(0,50), message:String(result?.message || '').slice(0,220)};
  renderUpdateStatus();
};
window.sakuUpdateInstallResult = result => {
  const status = result?.status;
  if (status === 'downloading') updateState = {...updateState, phase:'installing', message:''};
  else if (['permission','installer','error'].includes(status)) updateState = {...updateState, phase:'available', message:String(result?.message || '').slice(0,220)};
  else updateState = {...updateState, phase:'available', message:'Pembaruan belum dapat dipasang. Coba lagi.'};
  renderUpdateStatus();
};
function checkForUpdate() {
  if (typeof window.AndroidBridge?.checkForUpdates !== 'function') {
    updateState = {phase:'error', latest:'', message:'Pemeriksaan pembaruan hanya tersedia di aplikasi Android.'};
    renderUpdateStatus(); return;
  }
  updateState = {phase:'checking', latest:'', message:''}; renderUpdateStatus();
  try { window.AndroidBridge.checkForUpdates(); }
  catch { window.sakuUpdateCheckResult({status:'error',message:'Pemeriksaan tidak dapat dimulai. Coba lagi.'}); }
}
function installUpdate() {
  if (updateState.phase !== 'available' || typeof window.AndroidBridge?.installUpdate !== 'function') return;
  updateState = {...updateState,phase:'installing',message:''}; renderUpdateStatus();
  try { window.AndroidBridge.installUpdate(); }
  catch { window.sakuUpdateInstallResult({status:'error',message:'Pemasangan tidak dapat dimulai. Coba lagi.'}); }
}
function settingsDialog() {
  const layouts = [['bold','Neo'],['compact','Hifi'],['web3','Web 3']].map(([value,label]) => `<button class="appearance-choice layout-choice" type="button" data-action="appearance-layout" data-value="${value}" aria-label="${label}" aria-pressed="${appearance.layout===value}"><span class="layout-preview layout-preview-${value}" aria-hidden="true"><i></i><b></b><i></i></span><strong>${label}</strong></button>`).join('');
  const modes = [['system','Sistem'],['light','Terang'],['dark','Gelap']].map(([value,label]) => `<button class="appearance-choice" type="button" data-action="appearance-mode" data-value="${value}" aria-pressed="${appearance.mode===value}">${label}</button>`).join('');
  const colors = Object.entries(PALETTES).map(([value,p]) => `<button class="palette-choice" type="button" data-action="appearance-palette" data-value="${value}" aria-pressed="${appearance.palette===value}"><span class="palette-swatch" style="background:${p.color}"></span><span>${p.label}</span><b class="palette-check" aria-hidden="true">✓</b></button>`).join('');
  const body = `<section class="settings-group" aria-labelledby="appearance-title"><div class="settings-heading"><span class="settings-icon">${icon('eye',19)}</span><div><h3 id="appearance-title">Tampilan</h3><p>Sesuaikan suasana aplikasi.</p></div></div><p class="settings-label">GAYA TAMPILAN</p><div class="layout-choices" role="group" aria-label="Gaya tampilan">${layouts}</div><p class="settings-label">TEMA</p><div class="appearance-choices" role="group" aria-label="Tema">${modes}</div><p class="settings-label">WARNA AKSEN</p><div class="palette-choices" role="group" aria-label="Warna aksen">${colors}</div></section>
  <section class="settings-group" aria-labelledby="updates-title"><div class="settings-heading"><span class="settings-icon">${icon('refresh',19)}</span><div><h3 id="updates-title">Pembaruan aplikasi</h3><p>Versi terpasang: <b>${esc(installedVersion())}</b></p></div></div><div id="update-status" class="update-status" role="status" aria-live="polite"></div><div class="settings-buttons"><button class="button white small" type="button" data-action="check-update">${icon('refresh',16)} Periksa pembaruan</button><button class="button yellow small" type="button" data-action="install-update" hidden>${icon('download',16)} Unduh &amp; pasang</button></div><p class="settings-footnote">Pemeriksaan memerlukan internet. Android meminta konfirmasi sebelum memasang; cadangkan data terlebih dahulu.</p></section>
  <section class="settings-group" aria-labelledby="privacy-title"><div class="settings-heading"><span class="settings-icon">${icon('shield',19)}</span><div><h3 id="privacy-title">Privasi &amp; data</h3><p>Datamu tetap di perangkat.</p></div></div><div class="settings-list"><p><b>Tersimpan secara lokal, belum terenkripsi.</b> Data tidak tersinkron otomatis ke web atau perangkat lain. Uninstall atau hapus data aplikasi dapat menghapus semuanya.</p><p><b>Pembaruan saja memakai internet.</b> Pemeriksaan menghubungi server pembaruan dan tidak mengirim transaksi, akun, atau cadangan. Server dapat melihat alamat IP koneksi.</p><p><b>Transaksi dicatat manual tanpa akun.</b> Data akun dan saldo awal dari versi sebelumnya tetap disimpan dalam cadangan, tetapi menunya disembunyikan. Aplikasi tidak meminta password, PIN, OTP, CVV, atau nomor rekening lengkap; kamera hanya untuk memindai QRIS.</p><p><b>Cadangkan secara rutin.</b> Simpan JSON di tempat aman. Pulihkan di Saku Harian Android versi ini atau lebih baru; aplikasi web belum mendukung pemulihan JSON.</p></div><div class="settings-buttons data-buttons"><button class="button white small" type="button" data-action="import">${icon('upload',16)} Impor CSV</button><button class="button yellow small" type="button" data-action="backup">${icon('download',16)} Cadangkan JSON</button><button class="button white small" type="button" data-action="restore-json">${icon('upload',16)} Pulihkan JSON</button><button class="button white small" type="button" data-action="clear-all">${icon('trash',16)} Hapus semua data</button></div></section>`;
  openDialog('Setelan','BIKIN PAS UNTUKMU',body,`<button class="button white" type="button" data-action="close">Tutup</button>`);
  renderUpdateStatus();
}

function scanDialog() {
  scannedQris=null;
  openDialog('Scan QRIS','SCAN DULU, BAYAR DI APLIKASI RESMI', `<div class="modal-note">${icon('shield',18)} <p>QR dibaca di perangkat dan tidak dibuka sebagai tautan. Catatan baru berstatus <b>pending</b>; scan tidak melakukan pembayaran.</p></div><video class="scanner-video" id="scanner-video" playsinline muted hidden></video><canvas id="scanner-canvas" hidden></canvas><div class="scanner-actions"><button class="button white small" type="button" data-action="camera">${icon('camera',17)} Nyalakan kamera</button><label class="button white small">${icon('upload',17)} Unggah gambar<input type="file" id="qr-image" accept="image/*" hidden></label></div><p class="form-help">Jika kamera atau pemindai tidak tersedia, tempel payload QRIS di bawah.</p>${field('PAYLOAD QRIS',`<textarea id="qr-payload" placeholder="Tempel data EMV QRIS di sini" maxlength="4096"></textarea>`)}<button type="button" class="mini-action" data-action="parse-qr">Periksa payload ${icon('arrow',15)}</button><div id="qr-result"></div>`, `<button class="button white" type="button" data-action="close">Tutup</button><button class="button yellow" type="button" id="save-qr" data-action="save-qr" disabled>Simpan pending</button>`);
  dialog.querySelector('#qr-image')?.addEventListener('change',async e=>{const file=e.target.files?.[0]; if(file) await readQRImage(file);});
}
async function getScanner() {
  if (scannerBackend) return scannerBackend;
  if ('BarcodeDetector' in window) {
    try { const formats = await window.BarcodeDetector.getSupportedFormats(); if (formats.includes('qr_code')) return scannerBackend = { kind:'native', detector:new window.BarcodeDetector({formats:['qr_code']}) }; } catch { /* fallback bundled locally */ }
  }
  if (window.jsQR) return scannerBackend = { kind:'jsqr' };
  throw new Error('Pemindai QR tidak tersedia pada perangkat ini.');
}

async function decodeElement(element, backend) {
  if(backend.kind==='native') { const hits=await backend.detector.detect(element); return hits[0]?.rawValue || ''; }
  const canvas=dialog.querySelector('#scanner-canvas'); if(!canvas) return '';
  const w=element.videoWidth || element.width, h=element.videoHeight || element.height; if(!w || !h)return '';
  const scale=Math.min(1,2048/Math.max(w,h));canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(element,0,0,canvas.width,canvas.height);const frame=ctx.getImageData(0,0,canvas.width,canvas.height);return window.jsQR(frame.data,frame.width,frame.height,{inversionAttempts:'attemptBoth'})?.data || '';
}
async function startCamera() {
  try {
    if(!navigator.mediaDevices?.getUserMedia)throw new Error('Kamera tidak tersedia. Gunakan HTTPS atau unggah gambar.');
    const backend=await getScanner(); if(!dialog.open || !dialog.querySelector('#scanner-video'))return;
    stopCamera(); cameraStream=await navigator.mediaDevices.getUserMedia({video:{facingMode:{ideal:'environment'}},audio:false});
    const video=dialog.querySelector('#scanner-video'); if(!video){stopCamera();return;}video.hidden=false;video.srcObject=cameraStream;await video.play();
    let busy=false,last=0;
    const tick=async time=>{if(!cameraStream || !dialog.open)return;if(!busy&&time-last>140&&video.readyState>=2){last=time;busy=true;try{const value=await decodeElement(video,backend);if(value){showQris(value);busy=false;return;}}catch{/* retry next frame */}busy=false;}scanFrame=requestAnimationFrame(tick);};
    scanFrame=requestAnimationFrame(tick);
  }catch(error){stopCamera();showError(error.message || 'Tidak bisa mengakses kamera.');}
}
async function readQRImage(file) {
  try {
    if(file.size>10_000_000)throw new Error('Gambar maksimal 10 MB.');
    const backend=await getScanner();let image;
    if('createImageBitmap' in window) image=await createImageBitmap(file);
    else image=await new Promise((resolve,reject)=>{const el=new Image(),url=URL.createObjectURL(file);el.onload=()=>{URL.revokeObjectURL(url);resolve(el);};el.onerror=()=>{URL.revokeObjectURL(url);reject(new Error('Gambar tidak dapat dibaca.'));};el.src=url;});
    const value=await decodeElement(image,backend); image.close?.(); if(!value)throw new Error('Kode QR tidak ditemukan pada gambar.');showQris(value);
  }catch(error){showError(error.message || 'Gambar tidak dapat dibaca.');}
}
function showQris(payload) {
  try {
    const parsed=parseQris(payload); stopCamera(); scannedQris=parsed;
    const holder=dialog.querySelector('#qr-result'); if(!holder)return;
    holder.innerHTML=`<div class="qr-result"><div class="tiny-badge lime">CRC VALID · QRIS</div><dl style="margin-top:12px"><dt>Merchant</dt><dd>${esc(parsed.merchant)}</dd><dt>Kota</dt><dd>${esc(parsed.city||'—')}</dd><dt>MCC</dt><dd>${esc(parsed.mcc)}</dd><dt>Nominal</dt><dd>${parsed.amount===null?'Belum tersedia (QR statis)':money(parsed.amount)}</dd></dl></div>`;
    dialog.querySelector('#save-qr').disabled=false;const err=dialog.querySelector('.form-error');err.classList.remove('visible');
  }catch(error){scannedQris=null;const button=dialog.querySelector('#save-qr');if(button)button.disabled=true;stopCamera();showError(error.message);}
}
// Touch feedback remains cosmetic: it never reads device vibration or adds permissions.
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
document.addEventListener('pointerdown', event => {
  if (reduceMotion() || event.button !== 0 || !(event.target instanceof Element)) return;
  const target = event.target.closest('button, label.button, [role=button]');
  if (!target || target.matches(':disabled')) return;
  const ripple = document.createElement('span');
  ripple.className = 'touch-feedback';
  ripple.setAttribute('aria-hidden', 'true');
  ripple.style.left = `${event.clientX}px`;
  ripple.style.top = `${event.clientY}px`;
  (dialog.open && dialog.contains(target) ? dialog : document.body).appendChild(ripple);
  ripple.addEventListener('animationend', () => ripple.remove(), {once:true});
  setTimeout(() => ripple.remove(), 700);
}, {passive:true});

// Swipe starts only on a bottom navigation tab. Forms, modals, and
// vertical scroll retain their normal behavior. It stops at the first/last tab.
let activeSwipe = null;
let suppressedSwipeClick = null;
function finishDrag(drag){
  if(!drag?.tab)return;
  drag.tab.classList.remove('nav-highlight-drag');
  drag.tab.style.removeProperty('--nav-drag-x');
}
root.addEventListener('touchstart', event => {
  finishDrag(activeSwipe);activeSwipe = null;
  if (dialog.open || event.touches.length !== 1 || !(event.target instanceof Element)) return;
  const target = event.target;
  if (!target.closest('.mobile-nav .nav-item[data-action="nav"]')) return;
  if (document.activeElement?.matches('input, textarea, select, [contenteditable]')) return;
  const touch = event.touches[0];
  const tab = root.querySelector('.mobile-nav .nav-item[aria-current=page]');
  tab?.classList.remove('nav-highlight-slide');
  activeSwipe = {id:touch.identifier, x:touch.clientX, y:touch.clientY, time:Date.now(), tab, offset:0};
}, {passive:true});
root.addEventListener('touchmove', event => {
  const drag=activeSwipe;
  if (!drag) return;
  if (event.touches.length !== 1) {finishDrag(drag);activeSwipe = null;return;}
  const touch=event.touches[0], dx=touch.clientX-drag.x, dy=touch.clientY-drag.y;
  if (Math.abs(dy)>24 && Math.abs(dy)>Math.abs(dx)) {finishDrag(drag);activeSwipe=null;return;}
  if(!drag.tab||reduceMotion()||Math.abs(dx)<Math.abs(dy)*1.4)return;
  const next=adjacentView(ui.view,NAV.map(item=>item[0]),dx<0?1:-1);
  const nextTab=next && root.querySelector(`.mobile-nav .nav-item[data-view="${next}"]`);
  const distance=nextTab ? nextTab.offsetLeft-drag.tab.offsetLeft : 0;
  drag.offset=distance*Math.min(.92,Math.abs(dx)/125);
  drag.tab.classList.add('nav-highlight-drag');
  drag.tab.style.setProperty('--nav-drag-x',`${drag.offset}px`);
}, {passive:true});
root.addEventListener('touchend', event => {
  const start=activeSwipe;activeSwipe=null;finishDrag(start);
  if (!start || dialog.open || event.touches.length) return;
  const touch=Array.from(event.changedTouches).find(item=>item.identifier===start.id);
  if (!touch) return;
  const dx=touch.clientX-start.x, dy=touch.clientY-start.y;
  const step=swipeStep(dx,dy,Date.now()-start.time);
  if(Math.abs(dx)>14 && Math.abs(dx)>Math.abs(dy)*1.4) suppressedSwipeClick={until:Date.now()+350,startX:start.x,startY:start.y,endX:touch.clientX,endY:touch.clientY};
  const next=adjacentView(ui.view,NAV.map(item=>item[0]),step);
  if(next){markSwipeHintSeen();setView(next,start.offset);}
}, {passive:true});
root.addEventListener('touchcancel',()=>{finishDrag(activeSwipe);activeSwipe=null;},{passive:true});
document.addEventListener('click', event => {
  const swipe = suppressedSwipeClick;
  if (!swipe || Date.now() >= swipe.until || event.detail === 0) return;
  const near = (x,y) => Math.abs(event.clientX-x) < 35 && Math.abs(event.clientY-y) < 35;
  if (near(swipe.startX,swipe.startY) || near(swipe.endX,swipe.endY)) {
    suppressedSwipeClick = null;
    event.preventDefault();
    event.stopImmediatePropagation();
  }
}, true);

// Animate click activation only, not touchstart: a swipe or scroll never plays a tap animation.
const runningIconFeedback = new WeakMap();
function animateIconTap(control, preset = 'press') {
  if (reduceMotion()) return;
  const glyph = control.querySelector('svg.icon');
  if (!glyph?.animate) return;
  const frames = {
    press: ['scale(1)', 'scale(.86)', 'scale(1)'],
    gear: ['rotate(0deg)', 'rotate(23deg)', 'rotate(0deg)'],
    bell: ['rotate(0deg)', 'rotate(-12deg)', 'rotate(9deg)', 'rotate(0deg)'],
    category: ['scale(1)', 'scale(1.12)', 'scale(1)']
  };
  runningIconFeedback.get(glyph)?.cancel();
  const animation = glyph.animate(frames[preset].map(transform => ({transform})), {
    duration: preset === 'bell' ? 180 : 155, easing: 'ease-out'
  });
  runningIconFeedback.set(glyph, animation);
}
document.addEventListener('click', event => {
  if (reduceMotion() || event.defaultPrevented || !(event.target instanceof Element)) return;
  const control = event.target.closest('button, label.button, [role=button]');
  if (!control || control.matches(':disabled,[aria-disabled=true]')) return;
  const preset = control.matches('.settings-button') ? 'gear' : control.matches('.review-bell') ? 'bell' :
    control.matches('.category-choice,.category-icon-choice') ? 'category' : 'press';
  animateIconTap(control,preset);

});

document.addEventListener('click', async event=>{
  const button=event.target.closest('[data-action]'); if(!button)return;
  const action=button.dataset.action,id=button.dataset.id;
  try {
    if(action==='close') closeDialog();
    else if(action==='nav') setView(button.dataset.view);
    else if(action==='dismiss-swipe-hint') { markSwipeHintSeen(); render(); }
    else if(action==='go-budgets') setView('budgets');
    else if(action==='go-transactions') setView('transactions');
    else if(action==='show-month-transactions'){ui.search='';ui.typeFilter='all';ui.categoryFilter='all';ui.transactionMonth=parseMonth(ui.dashboardMonth)?ui.dashboardMonth:monthKey();setView('transactions');}
    else if(action==='budget-period'){if(['month','year'].includes(button.dataset.value)){ui.budgetPeriod=button.dataset.value;render();}}
    else if(action==='manage-bills') billsDialog();
    else if(action==='edit-bill') editBillDialog(id);
    else if(action==='pay-bill') payBillDialog(id);
    else if(action==='manage-goals') goalsDialog();
    else if(action==='edit-goal') goalEditor(id);
    else if(action==='deposit-goal') goalEditor(id,true);
    else if(action==='delete-bill'||action==='delete-goal') {
      const isBill=action==='delete-bill', key=isBill?'bills':'goals';
      if(!window.confirm(isBill?'Hapus jadwal? Transaksi yang sudah dicatat tidak ikut terhapus.':'Hapus target beserta progresnya?'))return;
      const staged={...state,[key]:(state[key]||[]).filter(v=>v.id!==id)};
      planningCommit(staged,isBill?'Jadwal dihapus.':'Target dihapus.');
      if(isBill)billsDialog();else goalsDialog();
    }
    else if(action==='set-general-budget') generalBudgetDialog(button.dataset.period);
    else if(action==='open-category-picker'){transactionDraft=captureTransactionDraft();rememberPickerOrigin();pickerReturnDraft={...transactionDraft};pickerMode='form';categoryPicker();}
    else if(action==='category-back') backFromCategoryPicker();
    else if(action==='transaction-back') backFromNewTransaction();
    else if(action==='picker-type') choosePickerType(button.dataset.value);
    else if(action==='custom-category-back') categoryPicker();
    else if(action==='create-category') categoryEditor();
    else if(action==='category-color') chooseCategoryDesign('color',button.dataset.value);
    else if(action==='category-icon') chooseCategoryDesign('icon',button.dataset.value);
    else if(action==='pick-category'){const type=transactionDraft?.type;if(transactionDraft && (button.dataset.id==='auto'||transactionCategories(state,type).some(c=>c.id===button.dataset.id)))applyPickerSelection(button.dataset.id,type);}
    else if(action==='graph-tab'){if(['charts','reports'].includes(button.dataset.value)){ui.graphTab=button.dataset.value;render();}}
    else if(action==='graph-type'){if(['expense','income'].includes(button.dataset.value)){ui.chartType=button.dataset.value;render();}}
    else if(action==='graph-month'){if(parseMonth(button.dataset.month)){ui.chartMonth=button.dataset.month;render();}}
    else if(action==='graph-shift'){const step=Number(button.dataset.step);if(step===-1||step===1){ui.chartMonth=shiftMonth(ui.chartMonth,step);render();}}
    else if(action==='filter-category'){ui.transactionInsight=null;ui.view='transactions';ui.categoryFilter=button.dataset.category;ui.search='';ui.typeFilter='all';ui.transactionMonth=parseMonth(button.dataset.month)?button.dataset.month:'';render();window.scrollTo({top:0,behavior:'auto'});}
    else if(action==='undo-delete') undoDeletion();
    else if(action==='open-insight') {
      const insight=spendingIncrease(state,button.dataset.month);if(!insight)return;
      ui.view='transactions';ui.categoryFilter=insight.id;ui.search='';ui.typeFilter='expense';ui.transactionMonth=insight.selectedMonth;ui.transactionInsight={through:insight.through};render();window.scrollTo(0,0);
    }
    else if(action==='clear-insight') {ui.transactionInsight=null;ui.categoryFilter='all';ui.transactionMonth='';ui.typeFilter='all';ui.search='';render();}
    else if(action==='clear-category'){ui.categoryFilter='all';ui.transactionInsight=null;render();}
    else if(action==='clear-month'){ui.transactionMonth='';render();}
    else if(action==='add-transaction') beginTransaction();
    else if(action==='edit-transaction') { transactionDraft=null;transactionDialog(id); }
    else if(action==='new-budget') budgetDialog();
    else if(action==='set-budget') budgetDialog(button.dataset.category);
    else if(action==='new-goal') goalDialog();
    else if(action==='edit-goal') goalDialog(id);
    else if(action==='confirm-pending') pendingDialog(id);
    else if(action==='import') importDialog();
    else if(action==='template') download('contoh-impor-saku-harian.csv',CSV_TEMPLATE,'text/csv;charset=utf-8');
    else if(action==='export'){download('transaksi-saku-harian.csv',exportCSV(state),'text/csv;charset=utf-8');toast('Pilih lokasi penyimpanan CSV.');}
    else if(action==='backup'){const copy={...state};delete copy.storageError;download('cadangan-saku-harian.json',JSON.stringify(copy,null,2),'application/json;charset=utf-8');toast('Pilih lokasi penyimpanan cadangan.');}
    else if(action==='print') { if(window.AndroidBridge) window.AndroidBridge.printPage(); else window.print(); }
    else if(action==='settings') settingsDialog();
    else if(action==='appearance-layout') chooseAppearance('layout', button.dataset.value);
    else if(action==='appearance-mode') chooseAppearance('mode', button.dataset.value);
    else if(action==='appearance-palette') chooseAppearance('palette', button.dataset.value);
    else if(action==='check-update') checkForUpdate();
    else if(action==='install-update') installUpdate();
    else if(action==='restore-json') restoreDialog();
    else if(action==='scan') { transactionDraft=null;pickerReturnDraft=null;pickerOrigin=null;pickerMode='start';scanDialog(); }
    else if(action==='camera') await startCamera();
    else if(action==='parse-qr') showQris(dialog.querySelector('#qr-payload')?.value || '');
    else if(action==='save-qr'){
      if(!scannedQris)throw new Error('Periksa QRIS terlebih dahulu.');
      const result=addTransaction(state,{accountId:'',date:new Date().toISOString(),type:'expense',amount:scannedQris.amount,merchant:scannedQris.merchant,categoryId:'auto',source:'qris_scan',status:'pending',qrisMcc:scannedQris.mcc,qrisNmid:scannedQris.nmid,externalRef:scannedQris.reference,note:scannedQris.city?`Kota: ${scannedQris.city}`:''});
      closeDialog(); save();toast(result.kind==='merged'?'QRIS digabung dengan catatan yang cocok.':'QRIS dicatat sebagai pending, belum dihitung ke saldo.');
    }
    else if(action==='commit-import'){
      if(!importPreview)throw new Error('Tidak ada hasil impor untuk disimpan.');
      let added=0,merged=0,failed=0;
      for(const t of importPreview.valid){try{const result=addTransaction(state,t);result.kind==='merged'?merged++:added++;}catch{failed++;}}
      importPreview=null;closeDialog();save();toast(`${added} ditambahkan, ${merged} digabung${failed?`, ${failed} gagal`:''}.`);
    }
    else if(action==='delete-transaction'){
      const t=state.transactions.find(x=>x.id===id);if(!t)return;
      if(window.confirm(`Hapus catatan "${t.merchant}" dari perangkat ini?`)){
        const related=new Map();
        const transactions=state.transactions.filter(x=>x.id!==id).map(x=>{
          if(x.relatedId!==id)return x;
          const next={...x,relatedId:''};next.reviewReason=fallbackReviewReason(next);
          related.set(x.id,{reason:x.reviewReason,after:next.reviewReason,updatedAt:x.updatedAt});return next;
        });
        const staged={...state,transactions};
        if(!persist(staged))throw new Error('Gagal menghapus. Data lama tidak diubah.');
        state=staged;closeDialog();render();showDeletionUndo({transaction:t,related});
      }
    }
    else if(action==='delete-goal'){
      if(window.confirm('Hapus target tabungan ini?')){state.goals=state.goals.filter(g=>g.id!==id);closeDialog();save();toast('Target dihapus.');}
    }
    else if(action==='clear-demo'){
      if(window.confirm('Hapus semua data contoh dan data apa pun yang telah ditambahkan dalam mode contoh? Tindakan ini tidak bisa dibatalkan.')){clearDeletionUndo();state=emptyState();save();toast('Data contoh dihapus. Yuk, catat transaksi pertama.');}
    }
    else if(action==='clear-all'){
      if(window.confirm('Hapus semua transaksi, anggaran, aturan, target, dan data lama di aplikasi ini? Tindakan ini tidak bisa dibatalkan.')){clearDeletionUndo();state=emptyState();closeDialog();save();toast('Semua data lokal dihapus.');}
    }
    else if(action==='merge-duplicate'){if(window.confirm('Gabungkan kedua catatan sebagai transaksi yang sama? Bila salah satu sudah dikonfirmasi, hasilnya akan mengikuti status tersebut.')){mergeDuplicate(state,id);save();toast('Catatan duplikat digabung.');}}
    else if(action==='confirm-transfer'){confirmTransfer(state,id);save();toast('Ditandai sebagai transfer lama.');}
    else if(action==='dismiss-review'){
      const t=state.transactions.find(x=>x.id===id);if(t){t.relatedId='';t.reviewReason=fallbackReviewReason(t);t.updatedAt=new Date().toISOString();save();toast(t.reviewReason==='notification'?'Kandidat masih harus dikonfirmasi.':t.reviewReason?'Catatan masih perlu ditinjau.':'Tinjauan selesai.');}
    }
  } catch(error) { if(dialog.open)showError(error.message || 'Terjadi kesalahan.');else toast(error.message || 'Terjadi kesalahan.'); }
});

document.addEventListener('change', event=>{
  const target=event.target;
  if (!(target instanceof HTMLElement)) return;
  if (target.matches('[data-graph-month]')) {
    if (parseMonth(target.value)) { ui.chartMonth=target.value; render(); }
  } else if (target.matches('[data-dashboard-month], [data-dashboard-year]')) {
    const current=parseMonth(ui.dashboardMonth) || parseMonth(monthKey());
    const year=target.matches('[data-dashboard-year]') ? Number(target.value) : current.year;
    const month=target.matches('[data-dashboard-month]') ? Number(target.value) : current.month;
    const value=`${String(year).padStart(4,'0')}-${String(month).padStart(2,'0')}`;
    if (parseMonth(value)) {ui.dashboardMonth=value;render();}
  }
});

document.addEventListener('submit',async event=>{
  const form=event.target.closest('form[data-form]');if(!form)return;event.preventDefault();
  const kind=form.dataset.form, data=new FormData(form), value=name=>String(data.get(name) ?? '').trim();
  try {
    if(kind==='restore-json'){await restoreJson(data.get('file'));return;}
    if(kind==='filters'){ui.search=value('search');ui.typeFilter=value('type')||'all';render();return;}
    if(['plan-bill','pay-plan-bill','plan-goal','deposit-plan-goal'].includes(kind)) {
      const amount=parseRupiah(value('amount')), id=value('id'), name=value('name');
      if(!Number.isSafeInteger(amount)||amount<=0||amount>9_000_000_000_000)throw new Error('Isi nominal rupiah bulat yang valid.');
      const staged=JSON.parse(JSON.stringify(state));
      staged.bills ||= [];
      if(kind==='plan-bill') {
        const day=Number(value('day')), categoryId=value('categoryId');
        if(!name||name.length>80||!Number.isInteger(day)||day<1||day>31||!expenseCategories(staged).some(c=>c.id===categoryId)) throw new Error('Isi nama, kategori, dan tanggal 1–31.');
        if(id && !staged.bills.some(b=>b.id===id))throw new Error('Jadwal tidak ditemukan.');
        if(!id && staged.bills.length>=200) throw new Error('Maksimal 200 jadwal.');
        const bill={id:id||uid(),name,amount,day,categoryId};
        staged.bills=[...staged.bills.filter(b=>b.id!==bill.id),bill];
      } else if(kind==='pay-plan-bill') {
        const now=new Date(), bill=monthlyBills(staged,now).find(b=>b.id===id&&!b.paid), date=new Date(value('date'));
        if(!bill||value('month')!==periodKey('month',now))throw new Error('Tagihan sudah dicatat atau periode berubah. Buka ulang jadwal.');
        if(Number.isNaN(date.valueOf())||date>now)throw new Error('Isi tanggal pembayaran yang valid, tidak di masa depan.');
        const result=addTransaction(staged,{type:'expense',merchant:bill.name,amount,date:date.toISOString(),categoryId:bill.categoryId,externalRef:billReference(bill,now),status:'confirmed',source:'manual'});
        if(result.kind!=='added')throw new Error('Ada catatan yang cocok. Periksa Transaksi agar pembayaran tidak tercatat dua kali.');
      } else {
        const goal=staged.goals.find(g=>g.id===id);
        if(id&&!goal)throw new Error('Target tidak ditemukan.');
        if(kind==='deposit-plan-goal') {
          if(!goal||goal.saved+amount>9_000_000_000_000)throw new Error('Progres melebihi batas nominal.');
          goal.saved+=amount;
        } else {
          if(!name||name.length>80)throw new Error('Isi nama target.');
          if(!goal && staged.goals.length>=500)throw new Error('Maksimal 500 target.');
          if(goal)Object.assign(goal,{name,target:amount});else staged.goals.push({id:uid(),name,target:amount,saved:0});
        }
      }
      planningCommit(staged,kind==='pay-plan-bill'?'Pembayaran dicatat.':'Perubahan disimpan.');
      if(kind.includes('bill'))billsDialog();else goalsDialog();
      return;
    }
    if(kind==='transaction'){
      const id=value('id'),old=state.transactions.find(t=>t.id===id),type=value('type'),merchant=value('merchant'),rawAmount=value('amount'),amount=rawAmount ? parseRupiah(rawAmount) : null,date=new Date(value('date'));
      if(!['income','expense'].includes(type) || (old && !['income','expense'].includes(old.type)))throw new Error('Jenis transaksi tidak valid.');
      if(old && old.source==='qris_scan' && old.status!=='confirmed' && type!=='expense')throw new Error('QRIS pending harus tetap berupa pengeluaran.');
      if(!merchant || merchant.length>150 || Number.isNaN(date.valueOf()))throw new Error('Isi keterangan dan tanggal yang valid.');
      if(!(old && old.status!=='confirmed' && amount===null) && (amount===null || amount<=0))throw new Error('Nominal harus berupa rupiah bulat lebih dari nol.');
      const selected=value('categoryId')||'auto';
      const isOriginalLegacyChoice=!!old && old.type===type && old.categoryId===selected;
      if(selected!=='auto' && !categoriesForType(state,type).some(c=>c.id===selected) && !isOriginalLegacyChoice)throw new Error('Kategori tidak valid untuk jenis transaksi ini.');
      // Stage edits, rule changes and possible merges together. If storage is
      // unavailable, keep the form/draft open and leave in-memory data intact.
      const staged=JSON.parse(JSON.stringify(state));
      const stagedOld=staged.transactions.find(t=>t.id===id);
      let message;
      if(stagedOld){
        const wasCategory=stagedOld.categoryId; const categorization=selected==='auto'?categorize({merchant,mcc:stagedOld.qrisMcc,type},staged.rules,staged):{categoryId:selected,confidence:1,via:'kategori terpilih'};
        // Do not erase legacy account references when editing an old record.
        Object.assign(stagedOld,{type,merchant,amount,date:date.toISOString(),note:value('note').slice(0,500),categoryId:categorization.categoryId,confidence:categorization.confidence,categoryVia:categorization.via,updatedAt:new Date().toISOString()});
        if(selected!=='auto'&&selected!=='uncategorized'&&selected!==wasCategory)learnCategory(staged,merchant,selected);
        if(stagedOld.reviewReason==='category'&&stagedOld.categoryId!=='uncategorized')stagedOld.reviewReason='';
        else if(!stagedOld.reviewReason&&stagedOld.categoryId==='uncategorized'&&stagedOld.status==='confirmed')stagedOld.reviewReason='category';
        message='Perubahan disimpan.';
      }else{
        const suggested = categorize({merchant,type},staged.rules,staged);
        const result=addTransaction(staged,{type,accountId:'',destinationAccountId:'',merchant,amount,date:date.toISOString(),categoryId:selected,note:value('note').slice(0,500),source:'manual',status:'confirmed'});
        if(result.kind==='added' && selected!=='auto' && selected!=='uncategorized' && selected!==suggested.categoryId)learnCategory(staged,merchant,selected);
        message=result.kind==='merged'?'Digabung dengan catatan yang cocok.':'Transaksi berhasil dicatat.';
      }
      if(!persist(staged))throw new Error('Transaksi belum dapat disimpan. Periksa ruang penyimpanan, lalu coba lagi.');
      staged.storageError=false;state=staged;closeDialog();render();toast(message);
    }
    else if(kind==='category-create'){
      if(!transactionDraft)throw new Error('Formulir transaksi tidak ditemukan.');
      const type=value('categoryType'),name=value('name').replace(/\s+/g,' '),color=value('color'),iconName=value('icon');
      const existing=Array.isArray(state.customCategories)?state.customCategories:[];
      const old=state.transactions.find(t=>t.id===transactionDraft.id);
      if(type==='income' && old?.source==='qris_scan' && old.status!=='confirmed')throw new Error('QRIS pending harus tetap berupa pengeluaran.');
      if(existing.length>=200)throw new Error('Maksimal 200 kategori buatan.');
      if(!['expense','income'].includes(type)||!name||name.length>40||!validCategoryColor(color)||!validCategoryIcon(iconName))throw new Error('Isi nama dan pilih jenis, warna, serta ikon yang valid.');
      if(categoriesForType(state,type).some(c=>categoryNameKey(c.name)===categoryNameKey(name)))throw new Error('Nama kategori sudah digunakan untuk jenis ini.');
      const added={id:`custom-${uid()}`,name,type,color,icon:iconName};
      if(!isValidCustomCategory(added) || categoriesForType(state,type).some(c=>c.id===added.id))throw new Error('Kategori tidak dapat dibuat. Coba lagi.');
      const previous=state.customCategories;
      state.customCategories=[...existing,added];
      if(!persist(state)){state.customCategories=previous;throw new Error('Kategori belum dapat disimpan. Periksa ruang penyimpanan.');}
      state.storageError=false;render();
      applyPickerSelection(added.id,type);toast('Kategori disimpan dan dipilih.');
    }
    else if(kind==='general-budget'){
      const period=value('period'),raw=value('amount'),amount=raw?parseRupiah(raw):0;
      if(!['month','year'].includes(period)||periodKey(period)!==value('periodKey'))throw new Error('Periode telah berubah. Buka kembali anggaran.');
      if(amount===null||amount<0)throw new Error('Batas anggaran tidak valid.');
      const previous=state.generalBudgets;
      setGeneralBudget(state,period,amount);
      if(!persist(state)){state.generalBudgets=previous;throw new Error('Anggaran belum dapat disimpan. Periksa ruang penyimpanan.');}
      state.storageError=false;ui.budgetPeriod=period;
      closeDialog();render();toast(amount?'Anggaran umum disimpan.':'Anggaran umum dihapus untuk periode ini.');
    }
    else if(kind==='budget'){
      const id=value('categoryId'),raw=value('amount'),amount=raw?parseRupiah(raw):0;
      if(!(expenseCategories(state).some(c=>c.id===id) || (state.budgets[id]>0 && category(id,state).id===id))||amount===null||amount<0)throw new Error('Batas anggaran tidak valid.');
      const previous=state.budgets;state.budgets={...previous};
      if(amount===0)delete state.budgets[id];else state.budgets[id]=amount;
      if(!persist(state)){state.budgets=previous;throw new Error('Anggaran belum dapat disimpan. Periksa ruang penyimpanan.');}
      state.storageError=false;closeDialog();render();toast(amount?'Anggaran diperbarui.':'Anggaran dihapus.');
    }
    else if(kind==='goal'){
      const id=value('id'),name=value('name'),target=parseRupiah(value('target')),saved=parseRupiah(value('saved')),old=state.goals.find(g=>g.id===id);
      if(!name||target===null||target<=0||saved===null||saved<0)throw new Error('Isi nama, target di atas nol, dan jumlah terkumpul yang valid.');
      if(old)Object.assign(old,{name:name.slice(0,80),target,saved});else state.goals.push({id:uid(),name:name.slice(0,80),target,saved});
      closeDialog();save();toast('Target tabungan disimpan.');
    }
    else if(kind==='confirm-pending'){
      const t=state.transactions.find(x=>x.id===value('id')),amount=parseRupiah(value('amount')),date=new Date(value('date'));
      if(!t||t.status==='confirmed'||amount===null||amount<=0||Number.isNaN(date.valueOf()))throw new Error('Isi nominal dan waktu transaksi yang valid.');
      if(t.type==='transfer'&&(!state.accounts.some(a=>a.id===t.destinationAccountId)||t.destinationAccountId===t.accountId))throw new Error('Akun tujuan transfer tidak valid.');
      Object.assign(t,{amount,date:date.toISOString(),status:'confirmed',reviewReason:t.categoryId==='uncategorized'?'category':'',updatedAt:new Date().toISOString(),sources:[...new Set([...(t.sources||[t.source]),'manual'])]});
      closeDialog();save();toast('Transaksi dikonfirmasi secara manual.');
    }
    else if(kind==='import'){
      const file=data.get('file');if(!(file instanceof File)||!file.size)throw new Error('Pilih file CSV terlebih dahulu.');if(file.size>2_000_000)throw new Error('File CSV maksimal 2 MB.');
      previewImport(prepareCSV(parseCSV(await readTextFile(file)),state));
    }
  }catch(error){if(dialog.open)showError(error.message || 'Data tidak dapat disimpan.');else toast(error.message || 'Data tidak dapat disimpan.');}
});
render();
// Non-blocking cold-entry motion: no extra tap or waiting screen.
if (!reduceMotion()) {
  try {
    if (!sessionStorage.getItem('saku-entry-motion')) {
      sessionStorage.setItem('saku-entry-motion','seen');
      root.querySelector('.brand-mark')?.animate([{transform:'scale(.85)',opacity:.7},{transform:'scale(1)',opacity:1}],{duration:360,easing:'ease-out'});
      root.querySelector('.mobile-brand .brand-mark')?.animate([{transform:'scale(.85)',opacity:.7},{transform:'scale(1)',opacity:1}],{duration:360,easing:'ease-out'});
      root.querySelector('.content')?.animate([{transform:'translateY(7px)',opacity:.85},{transform:'translateY(0)',opacity:1}],{duration:320,easing:'ease-out'});
    }
  } catch { /* Storage restrictions do not block app entry. */ }
}
if (reclassifiedOnLoad && !state.storageError) toast(`${reclassifiedOnLoad} kategori transaksi lama diperbarui otomatis.`);

function restoreDialog() {
  openDialog('Pulihkan cadangan','IMPOR JSON SAKU HARIAN', `<div class="modal-note">${icon('warning',18)} <p>Semua data aplikasi saat ini akan <b>ditimpa</b>. Simpan cadangan terbaru sebelum melanjutkan.</p></div>${field('FILE CADANGAN JSON',`<input type="file" name="file" accept=".json,application/json" required>`,'Gunakan file JSON dari menu Cadangkan Saku Harian web atau Android. Maksimal 5 MB.')}`,`${cancelButton}${actionButton('Pulihkan data')}`,'restore-json');
}
async function restoreJson(file) {
  if(!(file instanceof File)||!file.size||file.size>5_000_000)throw new Error('Pilih file JSON yang berukuran maksimal 5 MB.');
  let imported;try{imported=validateBackup(JSON.parse((await readTextFile(file)).replace(/^\uFEFF/,'')));}catch(error){throw new Error(error.message||'Cadangan tidak dapat dibaca.');}
  if(!window.confirm('Timpa semua data pada perangkat dengan cadangan ini?'))return;
  imported.demo=false;
  const reclassified = reclassifyUncategorized(imported);
  if(!persist(imported))throw new Error('Gagal menyimpan cadangan. Data lama tidak diubah.');
  clearDeletionUndo();state=imported;closeDialog();render();toast(reclassified ? `Cadangan dipulihkan; ${reclassified} kategori lama diperbarui.` : 'Cadangan dipulihkan.');
}
window.handleAndroidBack = () => { const keypad=dialog.querySelector('.rupiah-keypad:not([hidden])');if(dialog.open&&keypad){keypad.querySelector('[data-key=done]').click();return;} const form=dialog.querySelector('form[data-form]')?.dataset.form; if(dialog.open && form==='category-create')categoryPicker();else if(dialog.open && form==='category-picker')backFromCategoryPicker();else if(dialog.open && form==='transaction' && !dialog.querySelector('[name=id]')?.value)backFromNewTransaction();else if(dialog.open)closeDialog();else if(ui.view==='review')setView(ui.reviewReturnView || 'dashboard');else if(ui.view!=='dashboard')setView('dashboard');else window.AndroidBridge?.exitApp(); };

