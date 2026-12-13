const sessionKey = 'saku-entry-motion';
export function playLaunchIntro({ skip = false } = {}) {
  try {
    if (sessionStorage.getItem(sessionKey)) return;
    sessionStorage.setItem(sessionKey, 'seen');
  } catch { /* If session storage is blocked, prefer immediate entry. */ return; }
  if (skip || document.visibilityState === 'hidden') return;
  const intro = document.createElement('div');
  intro.className = 'launch-intro';
  intro.setAttribute('aria-hidden', 'true');
  intro.innerHTML = '<span class="launch-pocket">s<span class="launch-dot"></span></span>';
  const finish = () => {
    clearTimeout(fallback);
    intro.remove();
    document.removeEventListener('visibilitychange', onVisibility);
    window.removeEventListener('pagehide', finish);
  };
  const onVisibility = () => { if (document.hidden) finish(); };
  const fallback = setTimeout(finish, 680);
  intro.addEventListener('animationend', event => { if (event.target === intro) finish(); });
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', finish);
  document.body.append(intro);
}
