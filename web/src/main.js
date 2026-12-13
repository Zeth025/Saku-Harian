import { menuArtwork } from './ui/menu-art.js';
import { playLaunchIntro } from './ui/launch-intro.js';
import { playSound, soundEnabled, setSound } from './ui/sound.js';
import { installRupiahKeypad } from './ui/rupiah-keypad.js';
import { createPlanningDialogs } from './ui/planning-dialogs.js';
import { rawRecoveryData, restoreConfirmedBackup, storageRecovery } from './lib/storage.js';
import { billReference, monthlyBills } from './lib/planning.js';
import { categoryIcon } from "./ui/category-icons.js";
import { renderApp, NAV } from './ui/render.js';
import { icon } from './ui/icons.js';
import { category, categoriesForType, transactionCategories, expenseCategories, categoryHex, categoryNameKey, CATEGORY_COLORS, CATEGORY_ICON_GROUPS, validCategoryColor, validCategoryIcon, isValidCustomCategory } from './lib/categories.js';
import { esc, money, localDateTime, parseRupiah, download } from './lib/format.js';
import { emptyState, loadState, persist, uid, addTransaction, confirmTransfer, mergeDuplicate, refreshPending, fallbackReviewReason, isNotification } from './lib/ledger.js';
import { monthKey, parseMonth, shiftMonth, spendingIncrease } from './lib/charts.js';
import { budgetSummary, periodKey, periodLabel, setGeneralBudget } from './lib/budgets.js';
import { installNavSwipe } from './ui/nav-swipe.js';
import { installIconFeedback, reduceMotion } from './ui/icon-feedback.js';
import { parseCSV, prepareCSV, exportCSV, CSV_TEMPLATE } from './lib/csv.js';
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
if (!state.storageError && !persist(state)) state.storageError = true;

function render() { root.innerHTML = renderApp(state, ui, appearance, storageRecovery()); }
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
  undoBanner.hidden=false;undoBanner.querySelector('span').textContent=snapshot.added?'Favorit dicatat.':'Transaksi dihapus.';
  undoTimer=setTimeout(clearDeletionUndo,9000);
}
function undoDeletion(){
  if(!deletionUndo||Date.now()>=deletionUndo.expires){clearDeletionUndo();return;}
  const {transaction,related,added}=deletionUndo;
  if(added){
    const current=state.transactions.find(t=>t.id===transaction.id);
    if(!current || JSON.stringify(current)!==JSON.stringify(transaction)){clearDeletionUndo();toast('Catatan sudah berubah. Hapus dari detail transaksi jika diperlukan.');return;}
    const staged={...state,transactions:state.transactions.filter(t=>t.id!==transaction.id).map(t=>t.relatedId===transaction.id?{...t,relatedId:'',reviewReason:fallbackReviewReason(t)}:t)};
    if(!persist(staged))throw new Error('Gagal mengurungkan pencatatan. Coba lagi.');
    state=staged;clearDeletionUndo();render();toast('Pencatatan diurungkan.');return;
  }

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
function syncDialogState() { document.documentElement.classList.toggle('dialog-open', dialog.open); }
function closeDialog() {  transactionDraft=null;pickerReturnDraft=null;pickerOrigin=null;pickerMode='start'; if (dialog.open) dialog.close(); syncDialogState(); }
dialog.addEventListener('close', () => {
  // A queued close event from the previous dialog must not tear down a newly
  // opened picker/scanner if the user reopens it immediately.
  if (!dialog.open) {  dialog.classList.remove('category-screen'); }
  syncDialogState();
});
dialog.addEventListener('cancel', event => {
  const form=dialog.querySelector('form[data-form]')?.dataset.form;
  if(form==='category-picker'){event.preventDefault();backFromCategoryPicker();}
  else if(form==='category-create'){event.preventDefault();categoryPicker();}
  else if(form==='transaction' && !dialog.querySelector('[name=id]')?.value){event.preventDefault();backFromNewTransaction();}
  else {transactionDraft=null;pickerReturnDraft=null;pickerOrigin=null;}
});
function openDialog(title, kicker, body, actions, form = 'none', closeAction = 'close') {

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
    root.querySelectorAll(".nav-item[aria-current=page]").forEach(tab=>tab.classList.add("tab-icon-pop"));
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


function planningCommit(staged, message) {
  if (!persist(staged)) throw new Error('Gagal menyimpan. Data lama tidak diubah.');
  state=staged;render();toast(message);
}
const {billsDialog,editBillDialog,payBillDialog,goalsDialog,goalEditor}=createPlanningDialogs({getState:()=>state,openDialog,field,cancelButton,actionButton});
function beginTransaction() {
  transactionDraft={id:'',type:'expense',amount:'',merchant:'',categoryId:'',date:localDateTime(new Date()),note:''};
  pickerMode='start';pickerReturnDraft=null;pickerOrigin=null;categoryPicker();
}
function transactionDialog(id = '', draft = null) {
  const old = state.transactions.find(t=>t.id===id);
  if (old?.type === 'transfer') { legacyTransferDetail(old); return; }
  if (old?.type === 'adjustment') { adjustmentDetail(old); return; }
  const isEdit=!!old, type=draft?.type || old?.type || 'expense', amount=draft?.amount ?? old?.amount ?? '', date=draft?.date ?? localDateTime(old?.date || new Date());
  const initialCategory = draft?.categoryId || old?.categoryId || '';
  const chosen=initialCategory ? category(initialCategory,state) : null;
  const legacyChoice=chosen && ['other','uncategorized'].includes(chosen.id);
  const chosenName=chosen ? chosen.name : 'Pilih kategori';
  const shownIcon=legacyChoice?'grid':chosen?.icon || 'sparkle';
  const shownColor=legacyChoice?'#DADDE0':chosen?categoryHex(chosen):'#E8B644';
  const typeName=type==='income'?'Pemasukan':'Pengeluaran';
  const body=`${old?.status !== 'confirmed' && old ? `<div class="modal-note">${icon('clock',18)} <p>Catatan ini <b>belum dihitung ke saldo</b>. Konfirmasi hanya setelah transaksi benar-benar terjadi.</p></div>` : ''}
  <input type="hidden" name="id" value="${esc(id)}"><input type="hidden" name="type" value="${esc(type)}"><input type="hidden" name="categoryId" value="${esc(initialCategory)}">
  <div class="form-grid"><div class="field"><span>JENIS</span><div class="transaction-type-display">${typeName}</div></div>${field('NOMINAL (RP)', `<input name="amount" inputmode="numeric" value="${esc(amount)}" placeholder="Contoh: 28000" ${old?.status==='pending' ? '' : 'required'}>`, 'Gunakan rupiah bulat.')}</div>
  ${field('KETERANGAN', `<input name="merchant" maxlength="150" value="${esc(draft?.merchant ?? old?.merchant ?? '')}" placeholder="Contoh: Es teh atau Kopi Tuku" required>`)}
  <div id="category-field"><span class="transaction-category-label">OBJEK TRANSAKSI</span><button class="selected-object" type="button" data-action="open-category-picker" aria-label="Ganti objek transaksi"><span class="selected-object-icon" style="background:${shownColor}">${categoryIcon(shownIcon,23)}</span><span class="selected-object-text"><small>${legacyChoice?'KATEGORI LAMA':typeName.toUpperCase()}</small><strong>${esc(chosenName)}</strong></span><span class="selected-object-change">Ganti ${icon('chevron',16)}</span></button></div>
  ${field('TANGGAL DAN WAKTU', `<input type="datetime-local" name="date" value="${esc(date)}" required>`)}${field('CATATAN (OPSIONAL)', `<input name="note" maxlength="500" value="${esc(draft?.note ?? old?.note ?? '')}" placeholder="Tambahkan catatan">`)}
  ${old ? `<p class="form-help">Sumber: ${esc((old.sources || [old.source]).join(', '))} · Status: ${esc(old.status)}</p>` : ''}`;
  const actions=`${isEdit ? `<button class="button white danger" type="button" data-action="delete-transaction" data-id="${esc(id)}">${icon('trash',17)} Hapus</button>` : ''}${old && old.status !== 'confirmed' ? `<button class="button cream" type="button" data-action="confirm-pending" data-id="${esc(id)}">${isNotification(old)?'Konfirmasi':'Sudah dibayar'}</button>` : ''}${cancelButton}${actionButton(isEdit?'Simpan perubahan':'Simpan transaksi')}`;
  openDialog(isEdit ? 'Detail transaksi' : 'Catat transaksi', 'SATU LANGKAH KECIL', body, actions, 'transaction', isEdit?'close':'transaction-back');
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
function favoriteActions(){
  const rows=(state.favorites||[]).map(f=>`<div class="favorite-row"><button class="button cream" type="button" data-action="use-favorite" data-id="${esc(f.id)}">${esc(f.name)} · ${money(f.amount)}</button><button class="button white" type="button" data-action="edit-favorite" data-id="${esc(f.id)}" aria-label="Ubah ${esc(f.name)}">Ubah</button></div>`).join('');
  return `<section class="favorite-list" aria-label="Transaksi favorit">${rows}<button class="button white" type="button" data-action="edit-favorite">+ Favorit baru</button></section>`;
}
function favoriteEditor(id){
  const favorite=(state.favorites||[]).find(f=>f.id===id);
  const options=['expense','income'].map(type=>`<optgroup label="${type==='expense'?'Pengeluaran':'Pemasukan'}">${transactionCategories(state,type).map(c=>`<option value="${type}:${esc(c.id)}" ${favorite?.type===type&&favorite.categoryId===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}</optgroup>`).join('');
  openDialog(favorite?'Ubah favorit':'Favorit baru','TRANSAKSI FAVORIT',`<input type="hidden" name="id" value="${esc(favorite?.id||'')}">${field('NAMA',`<input name="name" required maxlength="80" value="${esc(favorite?.name||'')}">`)}${field('NOMINAL (RP)',`<input name="amount" inputmode="numeric" required value="${favorite?.amount||''}">`)}${field('KATEGORI',`<select name="categoryId" required>${options}</select>`)}`,`${favorite?`<button type="button" class="button white danger" data-action="delete-favorite" data-id="${esc(id)}">Hapus favorit</button>`:''}<button type="button" class="button white" data-action="favorite-back">Kembali</button>${actionButton('Simpan favorit')}`,'favorite');
}
function postFavorite(id){
  const f=(state.favorites||[]).find(item=>item.id===id);if(!f)return;
  if(!transactionCategories(state,f.type).some(c=>c.id===f.categoryId))throw new Error('Kategori favorit tidak tersedia. Ubah favorit dulu.');
  const staged=JSON.parse(JSON.stringify(state));
  const result=addTransaction(staged,{type:f.type,merchant:f.name,categoryId:f.categoryId,amount:f.amount,date:new Date().toISOString(),source:'manual',status:'confirmed'});
  if(result.kind!=='added')throw new Error('Ada catatan yang cocok. Catat manual untuk memeriksa detailnya.');
  if(!persist(staged))throw new Error('Favorit belum bisa dicatat.');
  state=staged;closeDialog();render();showDeletionUndo({transaction:{...result.transaction},added:true});playSound('saved');
}
function categoryPicker() {
  if(!transactionDraft){closeDialog();return;}
  const type=transactionDraft.type==='income'?'income':'expense', selected=transactionDraft.categoryId;
  const old=state.transactions.find(t=>t.id===transactionDraft.id);
  const lockedExpense=old?.source==='qris_scan' && old.status!=='confirmed';
  const item=c=>`<button class="category-choice" type="button" data-action="pick-category" data-id="${esc(c.id)}" aria-pressed="${selected===c.id}"><span class="category-choice-icon" ${c.custom?`style="background:${categoryHex(c)};color:#11141B"`:''}>${categoryIcon(c.icon,27)}</span><span>${esc(c.id==='transfer-out'?c.short:c.name)}</span></button>`;
  const options=transactionCategories(state,type).map(item).join('');
  dialog.classList.add('category-screen');dialog.setAttribute('aria-label','Pilih objek transaksi');
  dialog.innerHTML=`<form data-form="category-picker" novalidate><header class="picker-screen-head"><div class="picker-title-row"><button type="button" class="picker-back" data-action="category-back">${pickerMode==='form'?'Kembali':'Batalkan'}</button><h2>Tambahkan</h2></div><div class="picker-types" role="group" aria-label="Jenis transaksi"><button type="button" data-action="picker-type" data-value="expense" aria-pressed="${type==='expense'}">Pengeluaran</button><button type="button" data-action="picker-type" data-value="income" aria-pressed="${type==='income'}" ${lockedExpense?'disabled title="QRIS pending tetap pengeluaran"':''}>Pemasukan</button></div></header><div class="picker-screen-content"><div class="form-error" role="alert"></div>${pickerMode==='start'?favoriteActions():''}<div class="category-choice-grid" aria-label="Objek ${type==='income'?'pemasukan':'pengeluaran'}" data-no-swipe>${options}<button class="category-choice category-create-tile" type="button" data-action="create-category" aria-label="Pengaturan: tambah objek"><span class="category-choice-icon">${icon('plus',28)}</span><span>Pengaturan</span></button></div></div></form>`;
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
  const layouts = [['bold','01 / INK'],['compact','02 / MOSS'],['web3','03 / PIXEL']].map(([value,label]) => `<button class="appearance-choice layout-choice" type="button" data-action="appearance-layout" data-value="${value}" aria-label="${label}" aria-pressed="${appearance.layout===value}"><span class="layout-preview layout-preview-${value}" aria-hidden="true"><i></i><b></b><i></i></span><strong>${label}</strong></button>`).join('');
  const modes = [['system','Sistem'],['light','Terang'],['dark','Gelap']].map(([value,label]) => `<button class="appearance-choice" type="button" data-action="appearance-mode" data-value="${value}" aria-pressed="${appearance.mode===value}">${label}</button>`).join('');
  const colors = Object.entries(PALETTES).map(([value,p]) => `<button class="palette-choice" type="button" data-action="appearance-palette" data-value="${value}" aria-pressed="${appearance.palette===value}"><span class="palette-swatch" style="background:${p.color}"></span><span>${p.label}</span><b class="palette-check" aria-hidden="true">✓</b></button>`).join('');
  const body = `<section class="settings-group" aria-labelledby="appearance-title"><div class="settings-heading"><span class="settings-icon">${icon('eye',19)}</span><div><h3 id="appearance-title">Tampilan</h3><p>Sesuaikan suasana aplikasi.</p></div><span class="settings-art">${menuArtwork('settings')}</span></div><p class="settings-label">GAYA TAMPILAN</p><div class="layout-choices" role="group" aria-label="Gaya tampilan">${layouts}</div><p class="settings-label">TEMA</p><div class="appearance-choices" role="group" aria-label="Tema">${modes}</div><p class="settings-label">WARNA AKSEN</p><div class="palette-choices" role="group" aria-label="Warna aksen">${colors}</div></section>
  <section class="settings-group"><div class="settings-heading"><div><h3>Efek suara</h3><p>Bunyi saat transaksi tersimpan dan ilustrasi diketuk.</p></div></div><button type="button" class="button white small" data-action="toggle-sound" aria-pressed="${soundEnabled()}">Efek suara: ${soundEnabled()?'Aktif':'Nonaktif'}</button></section>
  <section class="settings-group" aria-labelledby="updates-title"><div class="settings-heading"><span class="settings-icon">${icon('refresh',19)}</span><div><h3 id="updates-title">Pembaruan aplikasi</h3><p>Versi terpasang: <b>${esc(installedVersion())}</b></p></div></div><div id="update-status" class="update-status" role="status" aria-live="polite"></div><div class="settings-buttons"><button class="button white small" type="button" data-action="check-update">${icon('refresh',16)} Periksa pembaruan</button><button class="button yellow small" type="button" data-action="install-update" hidden>${icon('download',16)} Unduh &amp; pasang</button></div><p class="settings-footnote">Pemeriksaan memerlukan internet. Android meminta konfirmasi sebelum memasang; cadangkan data terlebih dahulu.</p></section>
  <section class="settings-group" aria-labelledby="privacy-title"><div class="settings-heading"><span class="settings-icon">${icon('shield',19)}</span><div><h3 id="privacy-title">Privasi &amp; data</h3><p>Datamu tetap di perangkat.</p></div></div><div class="settings-list"><p><b>Tersimpan secara lokal, belum terenkripsi.</b> Data tidak tersinkron otomatis ke web atau perangkat lain. Uninstall atau hapus data aplikasi dapat menghapus semuanya.</p><p><b>Pembaruan saja memakai internet.</b> Pemeriksaan menghubungi server pembaruan dan tidak mengirim transaksi, akun, atau cadangan. Server dapat melihat alamat IP koneksi.</p><p><b>Transaksi dicatat manual tanpa akun.</b> Data akun dan saldo awal dari versi sebelumnya tetap disimpan dalam cadangan, tetapi menunya disembunyikan. Aplikasi tidak meminta password, PIN, OTP, CVV, atau nomor rekening lengkap.</p><p><b>Cadangkan secara rutin.</b> Simpan JSON di tempat aman. Pulihkan di Saku Harian Android versi ini atau lebih baru; aplikasi web belum mendukung pemulihan JSON.</p></div><div class="settings-buttons data-buttons"><button class="button white small" type="button" data-action="import">${icon('upload',16)} Impor CSV</button><button class="button yellow small" type="button" data-action="backup">${icon('download',16)} Cadangkan JSON</button><button class="button white small" type="button" data-action="restore-json">${icon('upload',16)} Pulihkan JSON</button><button class="button white small" type="button" data-action="clear-all">${icon('trash',16)} Hapus semua data</button></div></section>`;
  openDialog('Setelan','BIKIN PAS UNTUKMU',body,`<button class="button white" type="button" data-action="close">Tutup</button>`);
  renderUpdateStatus();
}

installNavSwipe({root,isDialogOpen:()=>dialog.open,getView:()=>ui.view,views:NAV.map(([id])=>id),setView});
installIconFeedback(dialog);

document.addEventListener('click', async event=>{
  const button=event.target.closest('[data-action]'); if(!button)return;
  const action=button.dataset.action,id=button.dataset.id;
  if(storageRecovery() && !['close','restore-json','export-recovery','retry-storage'].includes(action))return;
  try {
    if(action==='retry-storage'){window.location.reload();return;}
    if(action==='export-recovery'){
      const raw=rawRecoveryData();if(raw===null)throw new Error('Data mentah tidak tersedia.');
      download('saku-harian-data-mentah.txt',raw,'text/plain;charset=utf-8');return;
    }
    if(action==='toggle-sound') {
      setSound(!soundEnabled());
      button.setAttribute('aria-pressed',String(soundEnabled()));
      button.textContent=`Efek suara: ${soundEnabled()?'Aktif':'Nonaktif'}`;
      return;
    }
    if(action==='play-mascot') {
      playSound(id);
      const menuObject=button.querySelector('.menu-art-object');
      const art=menuObject || button.closest('.theme-scene')?.querySelector(id==='forest'?'.moss-bear':'.theme-scene-art');
      if (!art || reduceMotion() || !art.animate) return;
      art.getAnimations?.().forEach(animation=>animation.cancel());
      const frames=id==='stamp' ? ['translateY(0) scale(1)','translateY(4px) scale(1.06,.94)','translateY(-3px) scale(.98,1.02)','translateY(0) scale(1)'] : menuObject ? ['translateY(0) rotate(0)','translateY(-7px) rotate(-5deg)','translateY(-2px) rotate(4deg)','translateY(0) rotate(0)'] : id==='piggy'
        ? ['rotate(4deg)','translateY(-10px) rotate(-9deg)','translateY(-4px) rotate(12deg)','rotate(4deg)']
        : ['scale(1)','scale(1.045) translate(-4px,-5px)','scale(1.018) translate(1px,-1px)','scale(1)'];
      art.animate(frames.map(transform=>({transform})),{duration:280,easing:'ease-in-out'});
      return;
    }
    if(action==='close') closeDialog();
    else if(action==='nav') setView(button.dataset.view);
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
    else if(action==='pick-category'){const type=transactionDraft?.type;if(transactionDraft && transactionCategories(state,type).some(c=>c.id===button.dataset.id))applyPickerSelection(button.dataset.id,type);}
    else if(action==='graph-tab'){if(['charts','reports'].includes(button.dataset.value)){ui.graphTab=button.dataset.value;render();}}
    else if(action==='graph-type'){if(['expense','income'].includes(button.dataset.value)){ui.chartType=button.dataset.value;render();}}
    else if(action==='graph-month'){if(parseMonth(button.dataset.month)){ui.chartMonth=button.dataset.month;render();}}
    else if(action==='graph-shift'){const step=Number(button.dataset.step);if(step===-1||step===1){ui.chartMonth=shiftMonth(ui.chartMonth,step);render();}}
    else if(action==='filter-category'){ui.transactionInsight=null;ui.view='transactions';ui.categoryFilter=button.dataset.category;ui.search='';ui.typeFilter='all';ui.transactionMonth=parseMonth(button.dataset.month)?button.dataset.month:'';render();window.scrollTo({top:0,behavior:'auto'});}
    else if(action==='edit-favorite') favoriteEditor(id);
    else if(action==='favorite-back') beginTransaction();
    else if(action==='use-favorite') postFavorite(id);
    else if(action==='delete-favorite'){
      const staged={...state,favorites:(state.favorites||[]).filter(f=>f.id!==id)};
      if(!persist(staged))throw new Error('Favorit belum bisa dihapus.');
      state=staged;beginTransaction();
    }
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
  if(storageRecovery() && kind!=='restore-json')return;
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
      const selected=value('categoryId');
      const isOriginalLegacyChoice=!!old && old.type===type && old.categoryId===selected;
      if(!categoriesForType(state,type).some(c=>c.id===selected) && !isOriginalLegacyChoice)throw new Error('Kategori tidak valid untuk jenis transaksi ini.');
      // Stage edits, rule changes and possible merges together. If storage is
      // unavailable, keep the form/draft open and leave in-memory data intact.
      const staged=JSON.parse(JSON.stringify(state));
      const stagedOld=staged.transactions.find(t=>t.id===id);
      let message;
      if(stagedOld){
        const categorization={categoryId:selected,confidence:1,via:'kategori terpilih'};
        // Do not erase legacy account references when editing an old record.
        Object.assign(stagedOld,{type,merchant,amount,date:date.toISOString(),note:value('note').slice(0,500),categoryId:categorization.categoryId,confidence:categorization.confidence,categoryVia:categorization.via,updatedAt:new Date().toISOString()});
        if(stagedOld.reviewReason==='category'&&stagedOld.categoryId!=='uncategorized')stagedOld.reviewReason='';
        else if(!stagedOld.reviewReason&&stagedOld.categoryId==='uncategorized'&&stagedOld.status==='confirmed')stagedOld.reviewReason='category';
        message='Perubahan disimpan.';
      }else{
        const result=addTransaction(staged,{type,accountId:'',destinationAccountId:'',merchant,amount,date:date.toISOString(),categoryId:selected,note:value('note').slice(0,500),source:'manual',status:'confirmed'});
        message=result.kind==='merged'?'Digabung dengan catatan yang cocok.':'Transaksi berhasil dicatat.';
      }
      if(!persist(staged))throw new Error('Transaksi belum dapat disimpan. Periksa ruang penyimpanan, lalu coba lagi.');
      staged.storageError=false;state=staged;closeDialog();render();toast(message);playSound('saved');
    }
    else if(kind==='favorite'){
      const id=value('id'),name=value('name').trim(),amount=parseRupiah(value('amount'));
      const [type,categoryId]=value('categoryId').split(':');
      const list=state.favorites||[];
      if(!name || name.length>80 || !Number.isSafeInteger(amount) || amount<1 || amount>9_000_000_000_000 || !transactionCategories(state,type).some(c=>c.id===categoryId))throw new Error('Isi nama, nominal, dan kategori yang valid.');
      if(!id && list.length>=100)throw new Error('Maksimal 100 favorit.');
      const favorite={id:id||uid(),name,amount,type,categoryId};
      const staged={...state,favorites:id?list.map(f=>f.id===id?favorite:f):[...list,favorite]};
      if(!persist(staged))throw new Error('Favorit belum bisa disimpan.');
      state=staged;beginTransaction();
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
// Render and recover the ledger before the decorative, non-interactive intro.
playLaunchIntro({ skip: !!storageRecovery() || reduceMotion() });

function restoreDialog() {
  openDialog('Pulihkan cadangan','IMPOR JSON SAKU HARIAN', `<div class="modal-note">${icon('warning',18)} <p>Semua data aplikasi saat ini akan <b>ditimpa</b>. Simpan cadangan terbaru sebelum melanjutkan.</p></div>${field('FILE CADANGAN JSON',`<input type="file" name="file" accept=".json,application/json" required>`,'Gunakan file JSON dari menu Cadangkan Saku Harian web atau Android. Maksimal 5 MB.')}`,`${cancelButton}${actionButton('Pulihkan data')}`,'restore-json');
}
async function restoreJson(file) {
  if(!(file instanceof File)||!file.size||file.size>5_000_000)throw new Error('Pilih file JSON yang berukuran maksimal 5 MB.');
  let imported;try{imported=validateBackup(JSON.parse((await readTextFile(file)).replace(/^\uFEFF/,'')));}catch(error){throw new Error(error.message||'Cadangan tidak dapat dibaca.');}
  if(!window.confirm('Timpa semua data pada perangkat dengan cadangan ini?'))return;
  imported.demo=false;
  if(!restoreConfirmedBackup(imported))throw new Error('Gagal menyimpan cadangan. Data lama tidak diubah. Buka ulang aplikasi jika penyimpanan berubah.');
  clearDeletionUndo();state=imported;closeDialog();render();toast('Cadangan dipulihkan.');
}
window.handleAndroidBack = () => { const keypad=dialog.querySelector('.rupiah-keypad:not([hidden])');if(dialog.open&&keypad){keypad.querySelector('[data-key=done]').click();return;} const form=dialog.querySelector('form[data-form]')?.dataset.form; if(dialog.open && form==='category-create')categoryPicker();else if(dialog.open && form==='category-picker')backFromCategoryPicker();else if(dialog.open && form==='transaction' && !dialog.querySelector('[name=id]')?.value)backFromNewTransaction();else if(dialog.open)closeDialog();else if(ui.view==='review')setView(ui.reviewReturnView || 'dashboard');else if(ui.view!=='dashboard')setView('dashboard');else window.AndroidBridge?.exitApp(); };

