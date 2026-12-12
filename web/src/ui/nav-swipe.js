import { adjacentView, swipeStep } from "../lib/gestures.js";
import { reduceMotion } from "./icon-feedback.js";

export function installNavSwipe({
  root,
  isDialogOpen,
  getView,
  views,
  markSwipeHintSeen,
  setView,
}) {
  // Swipe starts only on a bottom navigation tab. Forms, modals, and
  // vertical scroll retain their normal behavior. It stops at the first/last tab.
  let activeSwipe = null;
  let suppressedSwipeClick = null;
  function finishDrag(drag) {
    if (!drag?.tab) return;
    drag.tab.classList.remove("nav-highlight-drag");
    drag.tab.style.removeProperty("--nav-drag-x");
  }
  root.addEventListener(
    "touchstart",
    (event) => {
      finishDrag(activeSwipe);
      activeSwipe = null;
      if (
        isDialogOpen() ||
        event.touches.length !== 1 ||
        !(event.target instanceof Element)
      )
        return;
      const target = event.target;
      if (!target.closest('.mobile-nav .nav-item[data-action="nav"]')) return;
      if (
        document.activeElement?.matches(
          "input, textarea, select, [contenteditable]",
        )
      )
        return;
      const touch = event.touches[0];
      const tab = root.querySelector(
        ".mobile-nav .nav-item[aria-current=page]",
      );
      tab?.classList.remove("nav-highlight-slide");
      activeSwipe = {
        id: touch.identifier,
        x: touch.clientX,
        y: touch.clientY,
        time: Date.now(),
        tab,
        offset: 0,
      };
    },
    { passive: true },
  );
  root.addEventListener(
    "touchmove",
    (event) => {
      const drag = activeSwipe;
      if (!drag) return;
      if (event.touches.length !== 1) {
        finishDrag(drag);
        activeSwipe = null;
        return;
      }
      const touch = event.touches[0],
        dx = touch.clientX - drag.x,
        dy = touch.clientY - drag.y;
      if (Math.abs(dy) > 24 && Math.abs(dy) > Math.abs(dx)) {
        finishDrag(drag);
        activeSwipe = null;
        return;
      }
      if (!drag.tab || reduceMotion() || Math.abs(dx) < Math.abs(dy) * 1.4)
        return;
      const next = adjacentView(getView(), views, dx < 0 ? 1 : -1);
      const nextTab =
        next &&
        root.querySelector(`.mobile-nav .nav-item[data-view="${next}"]`);
      const distance = nextTab ? nextTab.offsetLeft - drag.tab.offsetLeft : 0;
      drag.offset = distance * Math.min(0.92, Math.abs(dx) / 125);
      drag.tab.classList.add("nav-highlight-drag");
      drag.tab.style.setProperty("--nav-drag-x", `${drag.offset}px`);
    },
    { passive: true },
  );
  root.addEventListener(
    "touchend",
    (event) => {
      const start = activeSwipe;
      activeSwipe = null;
      finishDrag(start);
      if (!start || isDialogOpen() || event.touches.length) return;
      const touch = Array.from(event.changedTouches).find(
        (item) => item.identifier === start.id,
      );
      if (!touch) return;
      const dx = touch.clientX - start.x,
        dy = touch.clientY - start.y;
      const step = swipeStep(dx, dy, Date.now() - start.time);
      if (Math.abs(dx) > 14 && Math.abs(dx) > Math.abs(dy) * 1.4)
        suppressedSwipeClick = {
          until: Date.now() + 350,
          startX: start.x,
          startY: start.y,
          endX: touch.clientX,
          endY: touch.clientY,
        };
      const next = adjacentView(getView(), views, step);
      if (next) {
        markSwipeHintSeen();
        setView(next, start.offset);
      }
    },
    { passive: true },
  );
  root.addEventListener(
    "touchcancel",
    () => {
      finishDrag(activeSwipe);
      activeSwipe = null;
    },
    { passive: true },
  );
  document.addEventListener(
    "click",
    (event) => {
      const swipe = suppressedSwipeClick;
      if (!swipe || Date.now() >= swipe.until || event.detail === 0) return;
      const near = (x, y) =>
        Math.abs(event.clientX - x) < 35 && Math.abs(event.clientY - y) < 35;
      if (near(swipe.startX, swipe.startY) || near(swipe.endX, swipe.endY)) {
        suppressedSwipeClick = null;
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    },
    true,
  );
}
