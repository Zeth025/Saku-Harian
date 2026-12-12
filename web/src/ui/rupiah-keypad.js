import { money, parseRupiah } from "../lib/format.js";

const rupiahFields =
  'input[inputmode="numeric"][name="amount"],input[inputmode="numeric"][name="target"],input[inputmode="numeric"][name="saved"]';
function formatAmountField(input, preserveCaret = false) {
  if (!input.value.trim() || /^rp\.?\s*$/i.test(input.value)) {
    input.value = "";
    return;
  }
  const value = parseRupiah(input.value);
  if (value === null || value < 0) return; // Preserve invalid text so form validation can explain it.
  const right = preserveCaret
    ? input.value
        .slice(input.selectionStart ?? input.value.length)
        .replace(/\D/g, "").length
    : 0;
  input.value = money(value);
  if (preserveCaret) {
    let i = input.value.length,
      n = right;
    while (i > 0 && n) {
      i--;
      if (/\d/.test(input.value[i])) n--;
    }
    input.setSelectionRange(i, i);
  }
}
export function installRupiahKeypad(form) {
  const fields = [...form.querySelectorAll(rupiahFields)];
  if (!fields.length) return;
  const keypad = document.createElement("section");
  keypad.className = "rupiah-keypad";
  keypad.hidden = true;
  keypad.setAttribute("aria-label", "Keypad rupiah");
  const id = "rupiah-keypad";
  keypad.id = id;
  keypad.innerHTML = `<div class="rupiah-keypad-head"><strong>Keypad rupiah</strong><output aria-live="polite"></output></div><div class="rupiah-keypad-grid">${[1, 2, 3, 4, 5, 6, 7, 8, 9, "00", 0, "backspace"].map((k) => `<button type="button" data-key="${k}" ${k === "backspace" ? 'aria-label="Hapus satu angka"' : ""}>${k === "backspace" ? "⌫" : k}</button>`).join("")}</div><div class="rupiah-keypad-actions"><button type="button" data-key="native" class="button white small">Keyboard HP</button><button type="button" data-key="done" class="button yellow small">Selesai</button></div>`;
  let active = null;
  const update = () => {
    keypad.querySelector("output").textContent = active?.value || money(0);
  };
  const hide = (returnFocus = false) => {
    keypad.hidden = true;
    active?.setAttribute("aria-expanded", "false");
    if (returnFocus) active?.focus({ preventScroll: true });
  };
  function show(input) {
    if (active !== input) hide();
    active = input;
    input.setAttribute("inputmode", "none");
    input.setAttribute("aria-expanded", "true");
    (input.closest(".field") || input).after(keypad);
    keypad.hidden = false;
    update();
    keypad.scrollIntoView({ block: "nearest" });
  }
  for (const input of fields) {
    formatAmountField(input);
    input.setAttribute("inputmode", "none");
    input.setAttribute("aria-controls", id);
    input.setAttribute("aria-expanded", "false");
    input.addEventListener("click", () => {
      if (input.inputMode !== "numeric") show(input);
    });
    input.addEventListener("keydown", (event) => {
      if (event.key === "ArrowDown" && !event.altKey) {
        event.preventDefault();
        show(input);
        keypad.querySelector("button")?.focus();
      }
    });
    input.addEventListener("input", (event) => {
      if (!event.isComposing) formatAmountField(input, true);
      if (input === active) update();
    });
    input.addEventListener("blur", () => formatAmountField(input));
  }
  form.addEventListener("focusin", (event) => {
    if (active && event.target !== active && !keypad.contains(event.target))
      hide();
  });
  keypad.addEventListener("click", (event) => {
    const key = event.target.closest("button[data-key]")?.dataset.key;
    if (!key || !active) return;
    if (key === "done") {
      hide(true);
      return;
    }
    if (key === "native") {
      hide();
      active.setAttribute("inputmode", "numeric");
      active.blur();
      active.focus();
      active.setSelectionRange(active.value.length, active.value.length);
      return;
    }
    const existing = parseRupiah(active.value);
    const digits = existing === null ? "" : String(Math.max(0, existing));
    const next = key === "backspace" ? digits.slice(0, -1) : digits + key;
    if (next && (next.length > 16 || Number(next) > 9_000_000_000_000)) return;
    active.value = next ? money(Number(next)) : "";
    active.dispatchEvent(new Event("input", { bubbles: true }));
    update();
  });
}
