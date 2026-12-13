import { validateBackup } from "./backup.js";

export const STORAGE_KEY = "saku-harian-v1";
let recovery = null;
let lastRead;

function decode(raw) {
  const data = JSON.parse(raw);
  if (
    data?.version !== 1 ||
    !Array.isArray(data.accounts) ||
    !Array.isArray(data.transactions) ||
    !Array.isArray(data.rules) ||
    !Array.isArray(data.goals) ||
    !data.budgets ||
    typeof data.budgets !== "object" ||
    Array.isArray(data.budgets) ||
    (data.bills !== undefined && !Array.isArray(data.bills)) ||
    (data.favorites !== undefined && !Array.isArray(data.favorites)) ||
    [
      data.accounts,
      data.transactions,
      data.rules,
      data.goals,
      data.bills || [],
      data.favorites || [],
    ].some((rows) =>
      rows.some((row) => !row || typeof row !== "object" || Array.isArray(row)),
    )
  )
    throw new Error("Data tersimpan tidak valid.");
  return data;
}

function preserve(raw) {
  let copied = false;
  try {
    const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(`${STORAGE_KEY}-rusak-${stamp}`, raw);
    copied = true;
  } catch {
    /* The original key stays untouched, and export still uses the raw string. */
  }
  recovery = { kind: "corrupt", raw, copied };
}

export function readSavedLedger() {
  if (recovery) return null;
  let raw;
  try {
    raw = localStorage.getItem(STORAGE_KEY);
  } catch {
    recovery = { kind: "unavailable" };
    return null;
  }
  if (raw === null) {
    lastRead = null;
    return null;
  }
  try {
    const data = decode(raw);
    lastRead = raw;
    return data;
  } catch {
    preserve(raw);
    return null;
  }
}

export function storageRecovery() {
  return recovery ? { kind: recovery.kind, copied: !!recovery.copied } : null;
}
export const rawRecoveryData = () => recovery?.raw ?? null;

function write(state) {
  const { storageError, ...copy } = state;
  const serialized = JSON.stringify(copy);
  localStorage.setItem(STORAGE_KEY, serialized);
  lastRead = serialized;
}

export function persist(state) {
  if (recovery) return false;
  try {
    const current = localStorage.getItem(STORAGE_KEY);
    if (current !== null && current !== lastRead) {
      try {
        decode(current);
      } catch {
        preserve(current);
        return false;
      }
    }
    write(state);
    return true;
  } catch {
    return false;
  }
}

/** The only write allowed during recovery; call after explicit confirmation. */
export function restoreConfirmedBackup(state) {
  try {
    validateBackup(state);
    const current = localStorage.getItem(STORAGE_KEY);
    if (recovery?.kind === "corrupt" && current !== recovery.raw) return false;
    // If we previously could not read, reload first to confirm what is on disk.
    if (recovery?.kind === "unavailable") return false;
    write(state);
    recovery = null;
    return true;
  } catch {
    return false;
  }
}
