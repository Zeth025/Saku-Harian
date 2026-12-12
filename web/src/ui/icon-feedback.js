// Touch feedback remains cosmetic: it never reads device vibration or adds permissions.
export const reduceMotion = () =>
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;
export function installIconFeedback(dialog) {
  document.addEventListener(
    "pointerdown",
    (event) => {
      if (
        reduceMotion() ||
        event.button !== 0 ||
        !(event.target instanceof Element)
      )
        return;
      const target = event.target.closest(
        "button, label.button, [role=button]",
      );
      if (!target || target.matches(":disabled")) return;
      const ripple = document.createElement("span");
      ripple.className = "touch-feedback";
      ripple.setAttribute("aria-hidden", "true");
      ripple.style.left = `${event.clientX}px`;
      ripple.style.top = `${event.clientY}px`;
      (dialog.open && dialog.contains(target)
        ? dialog
        : document.body
      ).appendChild(ripple);
      ripple.addEventListener("animationend", () => ripple.remove(), {
        once: true,
      });
      setTimeout(() => ripple.remove(), 700);
    },
    { passive: true },
  );

  // Animate click activation only, not touchstart: a swipe or scroll never plays a tap animation.
  const runningIconFeedback = new WeakMap();
  function animateIconTap(control, preset = "press") {
    if (reduceMotion()) return;
    const glyph = control.querySelector("svg.icon");
    if (!glyph?.animate) return;
    const frames = {
      press: ["scale(1)", "scale(.86)", "scale(1)"],
      gear: ["rotate(0deg)", "rotate(23deg)", "rotate(0deg)"],
      bell: ["rotate(0deg)", "rotate(-12deg)", "rotate(9deg)", "rotate(0deg)"],
      category: ["scale(1)", "scale(1.12)", "scale(1)"],
    };
    runningIconFeedback.get(glyph)?.cancel();
    const animation = glyph.animate(
      frames[preset].map((transform) => ({ transform })),
      {
        duration: preset === "bell" ? 180 : 155,
        easing: "ease-out",
      },
    );
    runningIconFeedback.set(glyph, animation);
  }
  document.addEventListener("click", (event) => {
    if (
      reduceMotion() ||
      event.defaultPrevented ||
      !(event.target instanceof Element)
    )
      return;
    const control = event.target.closest("button, label.button, [role=button]");
    if (!control || control.matches(":disabled,[aria-disabled=true]")) return;
    const preset = control.matches(".settings-button")
      ? "gear"
      : control.matches(".review-bell")
        ? "bell"
        : control.matches(".category-choice,.category-icon-choice")
          ? "category"
          : "press";
    animateIconTap(control, preset);
  });
}
