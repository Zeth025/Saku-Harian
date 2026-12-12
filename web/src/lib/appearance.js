export const APPEARANCE_KEY = 'saku-appearance-v1';
export const PALETTES = Object.freeze({
  sun: { label:'Kuning', color:'#FFD21E' },
  sky: { label:'Biru', color:'#8BD3F9' },
  mint: { label:'Mint', color:'#8CE0B5' }
});
export const DEFAULT_APPEARANCE = Object.freeze({mode:'system',palette:'sun',swipeHintSeen:false,layout:'bold'});

export function normalizeAppearance(value) {
  const mode = ['system','light','dark'].includes(value?.mode) ? value.mode : DEFAULT_APPEARANCE.mode;
  const palette = Object.prototype.hasOwnProperty.call(PALETTES,value?.palette) ? value.palette : DEFAULT_APPEARANCE.palette;
  // Keep versi awal's stored values: Bold → Neo and Ringkas → Hifi.
  const layout = ['compact','web3'].includes(value?.layout) ? value.layout : 'bold';
  return {mode,palette,swipeHintSeen:value?.swipeHintSeen === true,layout};
}
export function readAppearance(storage) {
  try { return normalizeAppearance(JSON.parse(storage.getItem(APPEARANCE_KEY) || 'null')); }
  catch { return {...DEFAULT_APPEARANCE}; }
}
export function saveAppearance(storage, value) {
  try { storage.setItem(APPEARANCE_KEY,JSON.stringify(normalizeAppearance(value))); return true; }
  catch { return false; }
}
export function resolveTheme(mode, systemDark) {
  return mode === 'dark' || (mode === 'system' && !!systemDark) ? 'dark' : 'light';
}
