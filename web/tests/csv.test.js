import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCSV, prepareCSV, exportCSV } from '../src/lib/csv.js';
import { parseRupiah } from '../src/lib/format.js';

test('rupiah terpisah ribuan tanpa pecahan',()=>{assert.equal(parseRupiah('Rp 1.250.000'),1250000);assert.equal(parseRupiah('1250000.00'),1250000);assert.equal(parseRupiah('23,50'),null);});
test('parser CSV mendukung kutip/koma dan tidak memerlukan akun',()=>{
  const rows=parseCSV('tanggal,jenis,jumlah,merchant\n2026-12-03 10:30,pengeluaran,28000,"Kopi, Tuku"');
  const parsed=prepareCSV(rows);assert.equal(parsed.valid.length,1);assert.equal(parsed.valid[0].merchant,'Kopi, Tuku');assert.equal(parsed.valid[0].amount,28000);assert.equal(parsed.valid[0].accountId,'');
});
test('akun lama diabaikan, sedangkan tanggal salah, transfer dan status belum dikonfirmasi dilewati',()=>{
  const csv='tanggal,jenis,jumlah,merchant,akun,status\n2026-02-30,pengeluaran,10000,Toko,BCA,confirmed\n2026-02-20,pengeluaran,10000,Toko,Unknown,confirmed\n2026-02-20,transfer,10000,Transfer,BCA,confirmed\n2026-02-20,pengeluaran,20000,Kopi,BCA,pending';
  const result=prepareCSV(parseCSV(csv));assert.equal(result.valid.length,1);assert.equal(result.valid[0].accountId,'');assert.equal(result.errors.length,3);assert.match(result.errors.join(' '),/transfer lama/);assert.match(result.errors.join(' '),/belum terkonfirmasi/);
});
test('ekspor melindungi spreadsheet dan hanya transaksi terkonfirmasi yang diimpor ulang',()=>{
  const row={date:'2026-04-04T10:00:00Z',type:'expense',amount:100,merchant:'=HYPERLINK("https://evil.invalid")',accountId:'a',categoryId:'food',status:'confirmed',source:'manual'};
  const out=exportCSV({accounts:[{id:'a'}],transactions:[row,{...row,merchant:'QR belum dibayar',status:'pending'}]});
  assert.match(out,/"'=HYPERLINK/);assert.doesNotMatch(out,/akun_tujuan/);
  const recovered=prepareCSV(parseCSV(out));assert.equal(recovered.valid.length,1);assert.equal(recovered.errors.length,1);assert.equal(recovered.valid[0].status,'confirmed');
});
