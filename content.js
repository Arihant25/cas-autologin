// Waits for the CAS login form to be prefilled, then submits it.
(async () => {
  const MAX_WAIT_MS = 6000;
  const COOLDOWN_MS = 20000; // don't retry in a loop if the login fails
  const KEY = 'casAutologinLastAttempt';

  const form = document.getElementById('fm1');
  const user = form?.querySelector('#username');
  const pass = form?.querySelector('#password');
  if (!form || !user || !pass) return;

  // Bail out if CAS is showing a login error, or we tried very recently.
  if (document.querySelector('#loginErrorsPanel, .alert-danger, .banner-danger, .errors')) return;
  const last = Number(sessionStorage.getItem(KEY) || 0);
  if (Date.now() - last < COOLDOWN_MS) return;

  const isAutofilled = (el) => {
    for (const sel of [':autofill', ':-webkit-autofill']) {
      try { if (el.matches(sel)) return true; } catch {}
    }
    return false;
  };
  const hasValue = (el) => el.value.trim() !== '';
  const ready = (el) => hasValue(el) || isAutofilled(el);

  // Chrome starts a CSS animation on autofilled inputs; listening for it tells
  // us the instant autofill happens instead of waiting for the next poll.
  const style = document.createElement('style');
  style.textContent =
    '@keyframes casAutofillStart{from{}to{}}' +
    'input:-webkit-autofill{animation-name:casAutofillStart;animation-duration:1ms}';
  document.documentElement.appendChild(style);

  const enabledP = chrome.storage.local.get('enabled').then((r) => r.enabled !== false);

  let done = false;
  let userActed = false;
  const cleanup = () => {
    done = true;
    clearInterval(poll);
    clearTimeout(giveUp);
    document.removeEventListener('animationstart', check, true);
    form.removeEventListener('input', check, true);
    style.remove();
  };
  const stop = () => { userActed = true; cleanup(); };
  document.addEventListener('keydown', stop, { capture: true, once: true });
  document.addEventListener('mousedown', stop, { capture: true, once: true });

  async function check() {
    if (done || userActed || !(ready(user) && ready(pass))) return;
    cleanup();
    if (!(await enabledP)) return;
    sessionStorage.setItem(KEY, String(Date.now()));

    if (hasValue(user) && hasValue(pass)) {
      // Values are readable (e.g. filled by a password-manager extension): submit directly.
      const btn = form.querySelector('button[type="submit"], input[type="submit"]');
      form.requestSubmit(btn || undefined);
      return;
    }

    // Chrome's own autofill hides values from page JS until a real user gesture,
    // so a scripted submit would post an empty password. Ask the background worker
    // to send a trusted click on the password field + an Enter keypress.
    const r = pass.getBoundingClientRect();
    chrome.runtime.sendMessage({ type: 'pressEnter', x: r.left + r.width / 2, y: r.top + r.height / 2 });
  }

  document.addEventListener('animationstart', check, true);
  form.addEventListener('input', check, true);
  const poll = setInterval(check, 25); // fallback for fillers that fire no events
  const giveUp = setTimeout(cleanup, MAX_WAIT_MS);
  check();
})();
