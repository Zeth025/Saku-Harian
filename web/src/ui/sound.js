const key = 'saku-sound-enabled-v1';
const patterns = {
  stamp: [[173, 0, .09]],
  saved: [[523, 0, .10], [784, .08, .18]],
  forest: [[440, 0, .14], [587, .09, .22]],
  piggy: [[660, 0, .08], [990, .065, .19]],
};
let context;
let enabled = true;
try { enabled = localStorage.getItem(key) !== 'off'; } catch { /* storage unavailable */ }
export function soundEnabled() { return enabled; }
export function setSound(enabledNext) {
  enabled = enabledNext;
  try { localStorage.setItem(key, enabled ? 'on' : 'off'); } catch { /* session only */ }
}
export function playSound(name) {
  if (!enabled || !patterns[name]) return;
  const Context = window.AudioContext || window.webkitAudioContext;
  if (!Context) return;
  try {
    context ||= new Context();
    void context.resume().then(() => {
      if (!enabled) return;
      const start = context.currentTime + .015;
      for (const [frequency, offset, length] of patterns[name]) {
        const osc = context.createOscillator(), gain = context.createGain(), t = start + offset;
        osc.type = name === 'forest' ? 'sine' : 'triangle';
        osc.frequency.value = frequency;
        gain.gain.setValueAtTime(.001,t);
        gain.gain.exponentialRampToValueAtTime(.085,t+.012);
        gain.gain.exponentialRampToValueAtTime(.001,t+length);
        osc.connect(gain).connect(context.destination);
        osc.onended = () => { osc.disconnect(); gain.disconnect(); };
        osc.start(t); osc.stop(t + length);
      }
    }).catch(() => {});
  } catch { /* audio is optional */ }
}
