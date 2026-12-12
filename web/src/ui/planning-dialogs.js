import { monthlyBills } from "../lib/planning.js";
import { periodKey } from "../lib/budgets.js";
import { expenseCategories } from "../lib/categories.js";
import { esc, money, localDateTime } from "../lib/format.js";

export function createPlanningDialogs({
  getState,
  openDialog,
  field,
  cancelButton,
  actionButton,
}) {
  function billsDialog() {
    const state = getState();
    const items = monthlyBills(state)
      .map(
        (b) =>
          `<li><div><b>${esc(b.name)}</b><small>${money(b.amount)} · ${b.paid ? "Sudah dicatat bulan ini" : `${b.days < 0 ? "Lewat jatuh tempo · " : ""}Jatuh tempo ${b.due.getDate()}`}</small></div><div class="planning-actions">${b.paid ? "" : `<button type="button" class="button white small" data-action="pay-bill" data-id="${esc(b.id)}">Catat pembayaran</button>`}<button type="button" class="button white small" data-action="edit-bill" data-id="${esc(b.id)}">Edit</button></div></li>`,
      )
      .join("");
    openDialog(
      "Tagihan &amp; Langganan",
      "JADWAL BULANAN",
      `${items ? `<ul class="planning-list">${items}</ul>` : "<p>Belum ada jadwal tagihan.</p>"}<p class="form-help">Tanggal 29–31 mengikuti hari terakhir jika bulan lebih pendek. Pengingat tampil di Ringkasan, bukan notifikasi HP.</p>`,
      `${cancelButton}<button type="button" class="button yellow" data-action="edit-bill">Tambah tagihan</button>`,
    );
  }
  function editBillDialog(id) {
    const state = getState();
    const bill = (state.bills || []).find((b) => b.id === id);
    const options = expenseCategories(state)
      .map(
        (c) =>
          `<option value="${esc(c.id)}" ${c.id === (bill?.categoryId || "bills") ? "selected" : ""}>${esc(c.name)}</option>`,
      )
      .join("");
    openDialog(
      bill ? "Edit tagihan" : "Tambah tagihan",
      "BERULANG SETIAP BULAN",
      `<input type="hidden" name="id" value="${esc(bill?.id || "")}">${field("Nama", `<input name="name" maxlength="80" value="${esc(bill?.name || "")}" required>`)}${field("Nominal (Rp)", `<input name="amount" inputmode="numeric" value="${bill?.amount || ""}" required>`)}${field("Tanggal jatuh tempo (1–31)", `<input name="day" type="number" min="1" max="31" value="${bill?.day || 1}" required>`)}${field("Kategori", `<select name="categoryId">${options}</select>`)}`,
      `${bill ? `<button type="button" class="button white danger" data-action="delete-bill" data-id="${esc(bill.id)}">Hapus jadwal</button>` : ""}${cancelButton}${actionButton("Simpan jadwal")}`,
      "plan-bill",
    );
  }
  function payBillDialog(id) {
    const state = getState();
    const bill = monthlyBills(state).find((b) => b.id === id && !b.paid);
    if (!bill) return billsDialog();
    openDialog(
      "Catat pembayaran",
      "KONFIRMASI PENGELUARAN",
      `<p>Catat hanya jika tagihan <b>${esc(bill.name)}</b> bulan ini benar-benar sudah dibayar.</p><input type="hidden" name="id" value="${esc(bill.id)}"><input type="hidden" name="month" value="${periodKey("month")}">${field("Nominal dibayar (Rp)", `<input name="amount" inputmode="numeric" value="${bill.amount}" required>`)}${field("Tanggal pembayaran", `<input type="datetime-local" name="date" value="${localDateTime(new Date())}" required>`)}`,
      `${cancelButton}${actionButton("Konfirmasi pembayaran")}`,
      "pay-plan-bill",
    );
  }
  function goalsDialog() {
    const state = getState();
    const items = state.goals
      .map(
        (g) =>
          `<li><div><b>${esc(g.name)}</b><small>${money(g.saved)} / ${money(g.target)}${g.saved >= g.target ? " · Tercapai" : ""}</small><progress aria-label="Progres ${esc(g.name)}" value="${Math.min(g.saved, g.target)}" max="${g.target}"></progress></div><div class="planning-actions"><button type="button" class="button white small" data-action="deposit-goal" data-id="${esc(g.id)}">Catat setoran</button><button type="button" class="button white small" data-action="edit-goal" data-id="${esc(g.id)}">Edit</button></div></li>`,
      )
      .join("");
    openDialog(
      "Target Nabung",
      "PROGRES TABUNGAN",
      `${items ? `<ul class="planning-list">${items}</ul>` : "<p>Belum ada target nabung.</p>"}<p class="form-help">Ini hanya pencatat progres. Setoran tidak membuat transaksi atau memindahkan uang.</p>`,
      `${cancelButton}<button type="button" class="button yellow" data-action="edit-goal">Tambah target</button>`,
    );
  }
  function goalEditor(id, deposit = false) {
    const state = getState();
    const g = state.goals.find((v) => v.id === id);
    if (deposit && !g) return goalsDialog();
    const fields = deposit
      ? `<p>Setoran untuk <b>${esc(g.name)}</b> hanya menambah progres.</p>${field("Setoran (Rp)", '<input name="amount" inputmode="numeric" required>')}`
      : `${field("Nama target", `<input name="name" maxlength="80" value="${esc(g?.name || "")}" required>`)}${field("Target (Rp)", `<input name="amount" inputmode="numeric" value="${g?.target || ""}" required>`)}`;
    openDialog(
      deposit ? "Catat setoran" : g ? "Edit target" : "Tambah target",
      "TARGET NABUNG",
      `<input type="hidden" name="id" value="${esc(g?.id || "")}">${fields}`,
      `${g && !deposit ? `<button type="button" class="button white danger" data-action="delete-goal" data-id="${esc(g.id)}">Hapus target</button>` : ""}${cancelButton}${actionButton(deposit ? "Simpan setoran" : "Simpan target")}`,
      deposit ? "deposit-plan-goal" : "plan-goal",
    );
  }

  return {
    billsDialog,
    editBillDialog,
    payBillDialog,
    goalsDialog,
    goalEditor,
  };
}
