// EMV merchant-presented QR parsing. QR contents are data only, never navigated to.
const encoder = new TextEncoder();
const decoder = new TextDecoder('utf-8', { fatal: true });
function ascii(bytes) { return String.fromCharCode(...bytes); }
function parseTLV(bytes) {
  let i = 0; const fields = [];
  while (i < bytes.length) {
    if (i + 4 > bytes.length) throw new Error('Struktur QR terpotong.');
    const tag = ascii(bytes.subarray(i, i + 2)); const length = ascii(bytes.subarray(i + 2, i + 4));
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(length)) throw new Error('Struktur QR tidak valid.');
    const end = i + 4 + Number(length);
    if (end > bytes.length) throw new Error('Panjang data QR tidak valid.');
    if (fields.some(f => f.tag === tag)) throw new Error('Tag QR duplikat.');
    const data = bytes.subarray(i + 4, end);
    fields.push({ tag, data, value: decoder.decode(data), start: i, end }); i = end;
  }
  return fields;
}
export function crc16(bytes) {
  let crc = 0xffff;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let i = 0; i < 8; i++) crc = ((crc & 0x8000) ? (crc << 1) ^ 0x1021 : crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}
export function parseQris(input) {
  const text = String(input || '').trim();
  if (!text || text.length > 4096) throw new Error('QR kosong atau terlalu panjang.');
  let fields; const bytes = encoder.encode(text);
  try { fields = parseTLV(bytes); } catch { throw new Error('Bukan QRIS yang valid atau struktur QR rusak.'); }
  const get = tag => fields.find(f => f.tag === tag)?.value;
  const checksum = fields[fields.length - 1];
  if (!checksum || checksum.tag !== '63' || checksum.data.length !== 4 || !/^[0-9A-F]{4}$/i.test(checksum.value)) throw new Error('Checksum CRC QRIS tidak ditemukan.');
  if (crc16(bytes.subarray(0, bytes.length - 4)) !== checksum.value.toUpperCase()) throw new Error('CRC QRIS tidak cocok. QR ditolak.');
  const initiation = get('01') || '11';
  if (get('00') !== '01' || !['11', '12'].includes(initiation) || get('53') !== '360' || get('58') !== 'ID' || !/^\d{4}$/.test(get('52') || '') || !get('59')) throw new Error('QR bukan QRIS IDR yang didukung.');
  const merchantAccounts = fields.filter(f => Number(f.tag) >= 26 && Number(f.tag) <= 51);
  let qrisAccount = null;
  for (const account of merchantAccounts) {
    try {
      const nested = parseTLV(account.data);
      if (nested.some(f => f.tag === '00' && f.value.toUpperCase() === 'ID.CO.QRIS.WWW')) { qrisAccount = nested; break; }
    } catch { /* Other merchant account templates are optional. */ }
  }
  if (!qrisAccount) throw new Error('QR tidak memiliki penanda QRIS.');
  let amount = null;
  if (get('54') !== undefined) {
    const raw = get('54');
    if (!/^\d+(?:\.0{1,2})?$/.test(raw)) throw new Error('Nominal QRIS bukan rupiah bulat.');
    amount = Number(raw.replace(/\.0{1,2}$/, ''));
    if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 9_000_000_000_000) throw new Error('Nominal QRIS tidak valid.');
  }
  let reference = '';
  const additional = fields.find(f => f.tag === '62');
  if (additional) { try { const nested = parseTLV(additional.data); reference = nested.find(f => ['05','01'].includes(f.tag))?.value || ''; } catch { /* optional */ } }
  return { merchant: get('59'), city: get('60') || '', mcc: get('52'), amount, initiation, nmid: qrisAccount.find(f => f.tag === '02')?.value || '', reference };
}
