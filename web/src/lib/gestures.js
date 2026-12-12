// Only a deliberate, predominantly horizontal swipe changes a page. Vertical
// scrolling, short drags and long presses remain native interactions.
export function swipeStep(deltaX, deltaY, elapsedMs) {
  if (![deltaX, deltaY, elapsedMs].every(Number.isFinite)) return 0;
  if (elapsedMs < 0 || elapsedMs > 2000 || Math.abs(deltaX) < 70 || Math.abs(deltaX) < Math.abs(deltaY) * 1.4) return 0;
  return deltaX < 0 ? 1 : -1;
}

export function adjacentView(current, views, step) {
  if (!Array.isArray(views) || (step !== 1 && step !== -1)) return null;
  const index = views.indexOf(current);
  if (index < 0) return null;
  return views[index + step] || null; // Stop at either end; do not wrap.
}
