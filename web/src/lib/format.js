export const esc = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const rupiah = new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 });
export const money = value => rupiah.format(Number.isFinite(value) ? value : 0).replace(/\u00a0/g, ' ');
export const shortMoney = value => {
  const n = Number(value) || 0;
  if (Math.abs(n) >= 1000000) return `Rp ${(n / 1000000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
  if (Math.abs(n) >= 1000) return `Rp ${(n / 1000).toLocaleString('id-ID', { maximumFractionDigits: 0 })} rb`;
  return money(n);
};
export function parseRupiah(input) {
  let s = String(input ?? '').trim().replace(/^rp\.?\s*/i, '').replace(/\s/g, '');
  if (!s) return null;
  let negative = false;
  if (/^\(.*\)$/.test(s)) { negative = true; s = s.slice(1, -1); }
  if (s.startsWith('-')) { negative = true; s = s.slice(1); }
  else if (s.startsWith('+')) s = s.slice(1);
  if (!/^\d[\d.,]*$/.test(s)) return null;
  // Only whole rupiah are stored. Decimal cents may only be zero.
  if (/[.,]\d{2}$/.test(s)) {
    if (!/[.,]00$/.test(s)) return null;
    s = s.slice(0, -3);
  }
  if (!/^\d+$/.test(s) && !/^\d{1,3}(?:[.,]\d{3})+$/.test(s)) return null;
  const n = Number(s.replace(/[.,]/g, '')) * (negative ? -1 : 1);
  return Number.isSafeInteger(n) && Math.abs(n) <= 9_000_000_000_000 ? n : null;
}
export function localDateTime(date = new Date()) {
  const d = date instanceof Date ? date : new Date(date);
  if (Number.isNaN(d.valueOf())) return '';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
export function dateLabel(value, options = { day: 'numeric', month: 'short', year: 'numeric' }) {
  const d = new Date(value);
  return Number.isNaN(d.valueOf()) ? 'Tanggal tidak tersedia' : new Intl.DateTimeFormat('id-ID', options).format(d);
}
export function monthLabel(value = new Date()) {
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(value instanceof Date ? value : new Date(value));
}
export function isThisMonth(value, now = new Date()) {
  const d = new Date(value);
  return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
}
export function download(filename, content, type) {
  if (window.AndroidBridge && typeof window.AndroidBridge.saveFile === 'function') { window.AndroidBridge.saveFile(filename, String(content), type.split(';')[0]); return; }
  const url = URL.createObjectURL(new Blob([content], { type }));
  const link = document.createElement('a'); link.href = url; link.download = filename; document.body.appendChild(link); link.click(); link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
