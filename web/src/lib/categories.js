import { esc } from './format.js';

// IDs of the original categories are deliberately unchanged: old transactions,
// budgets and learned rules continue to refer to exactly the same categories.
export const CATEGORIES = [
  { id:'food', name:'Makanan & Minuman', short:'Makan & minum', color:'lime', icon:'coffee', type:'expense', mcc:['5811','5812','5813','5814'], chartColor:'#58C8AA' },
  { id:'transport', name:'Transportasi', short:'Transportasi', color:'pink', icon:'bus', type:'expense', mcc:['4111','4121','4131','4789'], chartColor:'#68C3DC' },
  { id:'shopping', name:'Belanja', short:'Belanja', color:'purple', icon:'bag', type:'expense', mcc:['5311','5399','5411','5499'], chartColor:'#F0C453' },
  { id:'bills', name:'Tagihan', short:'Tagihan', color:'yellow', icon:'receipt', type:'expense', mcc:['4814','4899','4900'], chartColor:'#A993E0' },
  { id:'fun', name:'Hiburan', short:'Hiburan', color:'cream', icon:'gamepad', type:'expense', mcc:['7832','7922','7996','7999'], chartColor:'#F08EA5' },
  { id:'income', name:'Pemasukan', short:'Pemasukan', color:'green', icon:'arrow-down-left', type:'income', mcc:[], chartColor:'#70C7A5' },
  { id:'other', name:'Lainnya', short:'Lainnya', color:'gray', icon:'dots', type:'both', mcc:[], chartColor:'#AEB8C6' },
  { id:'uncategorized', name:'Belum dikategorikan', short:'Belum dikategorikan', color:'gray', icon:'help', type:'both', mcc:[], chartColor:'#D6A2B8' },
  { id:'food-only', name:'Makanan', short:'Makanan', color:'#E7B447', icon:'utensils', type:'expense', mcc:[] },
  { id:'drinks', name:'Minuman', short:'Minuman', color:'#73C5D3', icon:'cup', type:'expense', mcc:[] },
  { id:'snacks', name:'Makanan ringan', short:'Makanan ringan', color:'#F3A876', icon:'popcorn', type:'expense', mcc:[] },
  { id:'vegetables', name:'Sayur-mayur', short:'Sayur-mayur', color:'#8FCA88', icon:'carrot', type:'expense', mcc:[] },
  { id:'fruit', name:'Buah', short:'Buah', color:'#EEAAB2', icon:'fruit', type:'expense', mcc:[] },
  { id:'books', name:'Buku', short:'Buku', color:'#B9A2E8', icon:'book', type:'expense', mcc:[] },
  { id:'phone', name:'Telepon', short:'Telepon', color:'#8DB8E7', icon:'phone', type:'expense', mcc:[] },
  { id:'education', name:'Pendidikan', short:'Pendidikan', color:'#B9A2E8', icon:'graduation', type:'expense', mcc:[] },
  { id:'beauty', name:'Kecantikan', short:'Kecantikan', color:'#F09BB5', icon:'scissors', type:'expense', mcc:[] },
  { id:'sports', name:'Olahraga', short:'Olahraga', color:'#A9CB6D', icon:'runner', type:'expense', mcc:[] },
  { id:'social', name:'Sosial', short:'Sosial', color:'#E6B192', icon:'people', type:'expense', mcc:[] },
  { id:'clothes', name:'Pakaian', short:'Pakaian', color:'#F0A4BB', icon:'shirt', type:'expense', mcc:[] },
  { id:'vehicle', name:'Mobil', short:'Mobil', color:'#87B9E3', icon:'car', type:'expense', mcc:[] },
  { id:'smoking', name:'Rokok', short:'Rokok', color:'#B9B6AB', icon:'cigarette', type:'expense', mcc:[] },
  { id:'electronics', name:'Elektronik', short:'Elektronik', color:'#84C3C4', icon:'monitor', type:'expense', mcc:[] },
  { id:'travel', name:'Bepergian', short:'Bepergian', color:'#88B8E5', icon:'plane', type:'expense', mcc:[] },
  { id:'health', name:'Kesehatan', short:'Kesehatan', color:'#EF9CA1', icon:'heart-pulse', type:'expense', mcc:[] },
  { id:'pets', name:'Peliharaan', short:'Peliharaan', color:'#F2C08B', icon:'paw', type:'expense', mcc:[] },
  { id:'repairs', name:'Perbaikan', short:'Perbaikan', color:'#B0C3C9', icon:'wrench', type:'expense', mcc:[] },
  { id:'housing', name:'Perumahan', short:'Perumahan', color:'#E6BC76', icon:'house', type:'expense', mcc:[] },
  { id:'home', name:'Rumah', short:'Rumah', color:'#D9B99A', icon:'sofa', type:'expense', mcc:[] },
  { id:'gifts', name:'Hadiah', short:'Hadiah', color:'#EEA9C3', icon:'gift', type:'expense', mcc:[] },
  { id:'donation', name:'Donasi', short:'Donasi', color:'#A5D6BB', icon:'heart', type:'expense', mcc:[] },
  { id:'lottery', name:'Lotre', short:'Lotre', color:'#C9B5E5', icon:'dice', type:'expense', mcc:[] },
  { id:'children', name:'Anak-anak', short:'Anak-anak', color:'#EDBD8C', icon:'smile', type:'expense', mcc:[] },
  { id:'transfer-out', name:'Transfer ke orang lain', short:'Transfer keluar', color:'#D9C76A', icon:'bank', type:'expense', mcc:[] },
  { id:'salary', name:'Gaji', short:'Gaji', color:'#8BD8B6', icon:'briefcase', type:'income', mcc:[] },
  { id:'business', name:'Usaha', short:'Usaha', color:'#A6D6B2', icon:'shop', type:'income', mcc:[] },
  { id:'bonus', name:'Bonus', short:'Bonus', color:'#EAC66B', icon:'sparkle', type:'income', mcc:[] },
  { id:'gift-in', name:'Hadiah diterima', short:'Hadiah diterima', color:'#EFAAC4', icon:'gift', type:'income', mcc:[] },
  { id:'refund', name:'Pengembalian dana', short:'Pengembalian', color:'#91CBD6', icon:'refresh', type:'income', mcc:[] },
  { id:'investment-in', name:'Hasil investasi', short:'Hasil investasi', color:'#A8D2A4', icon:'chart', type:'income', mcc:[] }
];
export const EXPENSE_CATEGORIES = CATEGORIES.filter(c => c.type!=='income' && c.id!=='uncategorized');

// Colors and icon names are whitelisted: no SVG, URL or CSS supplied by a user
// or a restored backup is ever interpreted as code.
export const CATEGORY_COLORS = Object.freeze([
  {value:'#FF6B70',label:'Merah'},{value:'#EF806E',label:'Koral'},{value:'#D79788',label:'Terakota'},{value:'#FF8B30',label:'Oranye'},
  {value:'#FFBE86',label:'Persik'},{value:'#E8B644',label:'Emas'},{value:'#D6BE32',label:'Kuning'},{value:'#92C42D',label:'Hijau muda'},
  {value:'#42C96B',label:'Hijau'},{value:'#27C6A0',label:'Mint'},{value:'#69C3C9',label:'Toska'},{value:'#53ABD6',label:'Biru muda'},
  {value:'#588CF9',label:'Biru'},{value:'#9993F1',label:'Lavender'},{value:'#BD82DA',label:'Ungu'},{value:'#F4779B',label:'Merah muda'}
]);
export const CATEGORY_ICON_GROUPS = Object.freeze([
  {label:'Makanan & rumah', icons:[['utensils','Makanan'],['coffee','Kopi'],['cup','Minuman'],['popcorn','Camilan'],['carrot','Sayur'],['fruit','Buah'],['house','Rumah'],['sofa','Perabot'],['paw','Peliharaan']]},
  {label:'Aktivitas & belanja', icons:[['bag','Belanja'],['book','Buku'],['gamepad','Hiburan'],['graduation','Pendidikan'],['runner','Olahraga'],['shirt','Pakaian'],['scissors','Kecantikan'],['music','Musik'],['ticket','Tiket'],['camera','Kamera']]},
  {label:'Perjalanan & kesehatan', icons:[['bus','Transportasi'],['car','Mobil'],['plane','Pesawat'],['wrench','Perbaikan'],['heart-pulse','Kesehatan'],['heart','Donasi'],['smile','Anak-anak'],['people','Sosial']]},
  {label:'Uang & lainnya', icons:[['bank','Transfer'],['wallet','Dompet'],['receipt','Tagihan'],['phone','Telepon'],['monitor','Elektronik'],['gift','Hadiah'],['briefcase','Pekerjaan'],['shop','Usaha'],['chart','Investasi'],['dice','Lotre'],['sparkle','Bintang'],['dots','Lainnya']]}
]);
export const CATEGORY_ICON_IDS = Object.freeze(CATEGORY_ICON_GROUPS.flatMap(group=>group.icons.map(([id])=>id)));
const colorSet=new Set(CATEGORY_COLORS.map(c=>c.value));
const iconSet=new Set(CATEGORY_ICON_IDS);
const builtinIds=new Set(CATEGORIES.map(c=>c.id));
export const normalizeMerchant = value => String(value || '').toLocaleLowerCase('id-ID').normalize('NFKD').replace(/[^a-z0-9]+/g, ' ').trim().replace(/\s+/g, ' ');
export const categoryNameKey = value => String(value || '').normalize('NFKC').trim().replace(/\s+/g,' ').toLocaleLowerCase('id-ID');
export function isValidCustomCategory(c) {
  return !!c && typeof c==='object' && /^custom-[A-Za-z0-9-]{1,90}$/.test(c.id||'') && !builtinIds.has(c.id) &&
    typeof c.name==='string' && c.name.trim().length>0 && c.name.length<=40 &&
    ['expense','income'].includes(c.type) && colorSet.has(c.color) && iconSet.has(c.icon);
}
export function allCategories(stateOrCustom) {
  const input=Array.isArray(stateOrCustom)?stateOrCustom:stateOrCustom?.customCategories;
  const custom=Array.isArray(input)?input.filter(isValidCustomCategory).map(c=>({id:c.id,name:c.name,short:c.name,type:c.type,color:c.color,icon:c.icon,mcc:[],custom:true})) : [];
  // versi awal allowed a user-created expense called “Buah”. Keep its name and ID
  // intact, including in existing CSV exports/imports, when adding the built-in.
  const expenseNames=new Set(custom.filter(c=>c.type==='expense').map(c=>categoryNameKey(c.name)));
  let builtins=CATEGORIES;
  if(expenseNames.has(categoryNameKey('Buah'))) {
    let name='Buah (bawaan)',suffix=2;
    while(expenseNames.has(categoryNameKey(name))) name=`Buah (bawaan ${suffix++})`;
    builtins=CATEGORIES.map(c=>c.id==='fruit'?{...c,name,short:name}:c);
  }
  return [...builtins,...custom];
}
export const category = (id, stateOrCustom) => allCategories(stateOrCustom).find(c=>c.id===id) || CATEGORIES.find(c=>c.id==='uncategorized');
export const categorySupportsType = (c,type) => !!c && (c.type==='both' || c.type===type);
export const categoriesForType = (state,type) => allCategories(state).filter(c=>categorySupportsType(c,type));
export const expenseCategories = state => categoriesForType(state,'expense').filter(c=>c.id!=='uncategorized');
// Hide these two choices in the transaction picker only. Their stable IDs remain
// valid for old entries, backups, budgets, imports, and automatic review.
const PICKER_HIDDEN_IDS=new Set(['other','uncategorized']);
const EXPENSE_PICKER_ORDER=['transfer-out','books','shopping','food-only','phone','fun','education','beauty','sports','social','transport','clothes','vehicle','drinks','smoking','electronics','travel','health','pets','repairs','housing','home','gifts','donation','lottery','snacks','children','vegetables','fruit','food','bills'];
export function transactionCategories(state,type) {
  if (!['expense','income'].includes(type)) return [];
  const choices=categoriesForType(state,type);
  const ownFruit=type==='expense' ? choices.find(c=>c.custom && categoryNameKey(c.name)===categoryNameKey('Buah')) : null;
  const order=new Map((type==='expense'?EXPENSE_PICKER_ORDER:[]).map((id,i)=>[id,i]));
  const position=c=>ownFruit && c.id===ownFruit.id ? order.get('fruit') : order.get(c.id)??1000;
  return choices.filter(c=>!PICKER_HIDDEN_IDS.has(c.id) && !(ownFruit && c.id==='fruit'))
    .map((c,index)=>({c,index})).sort((a,b)=>position(a.c)-position(b.c)||a.index-b.index).map(x=>x.c);
}
export function categoryHex(c) {
  const safeHex=typeof c?.color==='string' && /^#[0-9A-Fa-f]{6}$/.test(c.color) ? c.color : '';
  const chartHex=typeof c?.chartColor==='string' && /^#[0-9A-Fa-f]{6}$/.test(c.chartColor) ? c.chartColor : '';
  return chartHex || safeHex || ({lime:'#58C8AA',pink:'#F08EA5',purple:'#A993E0',yellow:'#F0C453',cream:'#E6BC76',green:'#70C7A5',gray:'#AEB8C6'})[c?.color] || '#AEB8C6';
}
export const validCategoryColor = value => colorSet.has(value);
export const validCategoryIcon = value => iconSet.has(value);

// Kata kunci lokal adalah saran, bukan inferensi AI. Aturan pengguna dan MCC
// tetap lebih utama; batas kata mencegah "teh" cocok di tengah kata lain.
const MERCHANTS = [
  [/\b(kopi|coffee|teh|tea|esteh|boba|jus|juice|minuman|restoran|warung|mcdonald|mcd|starbucks|bakery|cafe|makan|makanan|food|tuku|kfc|nasi|bakso|mie|mi ayam|soto|sate|ayam|bebek|gorengan|roti|pizza|burger|sarapan|jajan|jajanan|es krim|air mineral)\b/i, 'food'],
  [/\b(grabcar|grab bike|gojek|goride|gocar|parkir|taksi|transport|kereta|pertamina|bensin|tol)\b/i, 'transport'],
  [/\b(tokopedia|shopee|indomaret|alfamart|super indo|supermarket|mart|belanja|lazada)\b/i, 'shopping'],
  [/\b(pln|listrik|internet|indihome|telkom|air pdam|pdam|pulsa|tagihan|wifi)\b/i, 'bills'],
  [/\b(netflix|spotify|bioskop|cinema|game|hiburan)\b/i, 'fun']
];
export function categorize({ merchant = '', mcc = '', type = 'expense' }, rules = [], stateOrCustom) {
  const key = normalizeMerchant(merchant);
  const all=allCategories(stateOrCustom);
  const rule = rules.find(r => r.pattern === key && all.some(c=>c.id===r.categoryId && categorySupportsType(c,type)));
  if (key && rule) return { categoryId: rule.categoryId, confidence: 1, via: 'aturan pengguna' };
  if (type === 'income') return { categoryId: 'income', confidence: 0.95, via: 'jenis' };
  const mccCategory = CATEGORIES.find(c => c.mcc.includes(String(mcc)));
  if (mccCategory) return { categoryId: mccCategory.id, confidence: 0.94, via: 'MCC' };
  const known = MERCHANTS.find(([pattern]) => pattern.test(key));
  if (known) return { categoryId: known[1], confidence: 0.82, via: 'merchant' };
  return { categoryId: 'uncategorized', confidence: 0.3, via: 'perlu ditinjau' };
}
export function categoryOptions(selected = '', {includeAuto=false, includeIncome=true, state, type, keepSelected=false}={}) {
  let list=type ? categoriesForType(state,type) : allCategories(state).filter(c=>includeIncome || c.type!=='income');
  if(keepSelected && selected && !list.some(c=>c.id===selected)) {const old=allCategories(state).find(c=>c.id===selected);if(old)list=[...list,old];}
  return `${includeAuto ? `<option value="auto" ${selected==='auto'?'selected':''}>Otomatis (disarankan)</option>` : ''}${list.map(c=>`<option value="${esc(c.id)}" ${selected===c.id?'selected':''}>${esc(c.name)}</option>`).join('')}`;
}
