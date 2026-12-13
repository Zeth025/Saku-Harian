import { parseRupiah, localDateTime } from './format.js';
import { allCategories, categoriesForType, normalizeMerchant, categoryNameKey } from './categories.js';
export function parseCSV(text) {
  text = String(text || '').replace(/^\uFEFF/, '');
  if (text.length > 2_000_000) throw new Error('File CSV maksimal 2 MB.');
  const first = text.split(/\r?\n/, 1)[0] || '';
  const delimiter = (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ';' : ',';
  const rows = []; let row = [], cell = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') { if (inQuotes && text[i + 1] === '"') { cell += '"'; i++; } else inQuotes = !inQuotes; }
    else if (ch === delimiter && !inQuotes) { row.push(cell); cell = ''; }
    else if ((ch === '\n' || ch === '\r') && !inQuotes) {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); if (row.some(v => v.trim())) rows.push(row); row = []; cell = '';
      if (rows.length > 5001) throw new Error('Maksimal 5.000 baris per impor.');
    } else cell += ch;
  }
  if (inQuotes) throw new Error('Ada tanda kutip CSV yang belum ditutup.');
  row.push(cell); if (row.some(v => v.trim())) rows.push(row);
  if (rows.length < 2) throw new Error('CSV harus memiliki header dan minimal satu baris transaksi.');
  const headers = rows[0].map(h => normalizeMerchant(h).replace(/ /g, '_'));
  if (new Set(headers).size !== headers.length) throw new Error('Header CSV duplikat.');
  if (!headers.some(h => ['tanggal', 'date', 'tanggal_waktu'].includes(h)) || !headers.some(h => ['jumlah', 'amount', 'nominal'].includes(h))) throw new Error('Header wajib memiliki kolom tanggal dan jumlah.');
  return rows.slice(1).map((cells, index) => ({ line: index + 2, data: Object.fromEntries(headers.map((h, i) => [h, (cells[i] || '').trim()])) }));
}
function parseDate(text) {
  const s = String(text || '').trim();
  let y, mo, day, hour = 12, minute = 0;
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{2})(?::\d{2})?)?$/);
  if (m) [, y, mo, day, hour = 12, minute = 0] = m;
  else { m = s.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})(?:\s+(\d{1,2}):(\d{2}))?$/); if (!m) return null; [, day, mo, y, hour = 12, minute = 0] = m; }
  [y, mo, day, hour, minute] = [y, mo, day, hour, minute].map(Number);
  const d = new Date(y, mo - 1, day, hour, minute);
  if (d.getFullYear() !== y || d.getMonth() !== mo - 1 || d.getDate() !== day || d.getHours() !== hour || d.getMinutes() !== minute) return null;
  return d.toISOString();
}
const pick = (row, ...keys) => keys.map(k => row[k]).find(x => x !== undefined && x !== '') || '';
export function prepareCSV(rows, state) {
  const valid = []; const errors = [];
  for (const { line, data } of rows) {
    const date = parseDate(pick(data, 'tanggal', 'date', 'tanggal_waktu'));
    const signed = parseRupiah(pick(data, 'jumlah', 'amount', 'nominal'));
    const label = pick(data, 'jenis', 'type').toLowerCase();
    const type = ['income', 'pemasukan', 'masuk', 'kredit'].includes(label) ? 'income' : ['expense', 'pengeluaran', 'keluar', 'debit'].includes(label) ? 'expense' : ['transfer'].includes(label) ? 'transfer' : (!label && signed !== null ? (signed < 0 ? 'expense' : 'income') : '');
    const merchant = pick(data, 'merchant', 'nama_merchant', 'keterangan', 'description', 'deskripsi');
    const status = pick(data, 'status').toLowerCase();
    const categoryText = pick(data, 'kategori', 'category');
    const choices = categoriesForType(state,type);
    // First match exact Unicode names/IDs; fallback normalization must be unique.
    // An empty field must not accidentally match a symbol-only custom name.
    const exact = text => text && choices.find(c => c.id===text || categoryNameKey(c.name)===categoryNameKey(text));
    const unescaped = /^'[\s]*[=+\-@]/.test(categoryText) ? categoryText.slice(1) : categoryText;
    const normalized = normalizeMerchant(unescaped);
    const approximate = normalized ? choices.filter(c => normalizeMerchant(c.name)===normalized || normalizeMerchant(c.id)===normalized) : [];
    const cat = exact(categoryText) || exact(unescaped) || (approximate.length===1 ? approximate[0] : null);
    // A transfer cannot be represented faithfully without two accounts. Keep it
    // out of imports instead of guessing whether it is income or expense.
    const error = !date ? 'tanggal tidak valid' : signed === null || signed === 0 ? 'jumlah tidak valid' : !type ? 'jenis tidak dikenali' : type === 'transfer' ? 'transfer lama tidak dapat diimpor dalam mode manual' : status && !['confirmed', 'terkonfirmasi', 'selesai'].includes(status) ? 'status belum terkonfirmasi; baris tidak diimpor' : !merchant ? 'merchant/keterangan kosong' : '';
    if (error) { errors.push(`Baris ${line}: ${error}`); continue; }
    // Legacy account columns, if supplied, are ignored; no selection is required.
    valid.push({ accountId:'', destinationAccountId:'', date, type, amount:Math.abs(signed), merchant:merchant.slice(0,150), categoryId:cat?.id || 'uncategorized', externalRef:pick(data,'referensi','reference','id_transaksi').slice(0,100), note:pick(data,'catatan','note').slice(0,500), source:'import', status:'confirmed' });
  }
  return { valid, errors };
}

function csvCell(value) {
  let s = String(value ?? '');
  // Prevent spreadsheet formula execution for untrusted text.
  if (/^[\s\u0000-\u001f]*[=+\-@]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}
export function exportCSV(state) {
  const header = ['tanggal', 'jenis', 'jumlah', 'merchant', 'kategori', 'status', 'sumber', 'referensi', 'catatan'];
  const lines = [header.map(csvCell).join(',')];
  for (const t of [...state.transactions].sort((a,b) => new Date(b.date) - new Date(a.date))) {
    const cat = allCategories(state).find(c => c.id === t.categoryId)?.name || ''; 
    lines.push([localDateTime(t.date).replace('T',' '), t.type, t.amount ?? '', t.merchant, cat, t.status, (t.sources || [t.source]).join(' + '), t.externalRef || '', t.note || ''].map(csvCell).join(','));
  }
  return '\uFEFF' + lines.join('\r\n');
}
export const CSV_TEMPLATE = '\uFEFFtanggal,jenis,jumlah,merchant,kategori,referensi,catatan\r\n2026-01-15 08:30,pengeluaran,28000,Kopi Tuku,Makanan & Minuman,contoh-001,Contoh baris\r\n';
