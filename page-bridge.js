// ====================================================
// PAGE BRIDGE (runs in the page itself, not with the other scripts)
// The extension's scripts can't see CNO's own page code, so they never heard when CNO starts and
// finishes getting new results (the phone's loading bar, "Updating…", closing the filter sheet,
// knowing CNO has answered). This tiny script listens to CNO's ASP.NET request manager and passes
// it on as two events on the document: "lh-cno-begin" and "lh-cno-end". It also reads the book sheet
// for the extension when asked (see the top of the script).
// ====================================================
(function () {
  // The extension asks (window message "lh-books-fetch") and this page reads the published book
  // sheet for it; only this one fixed address, and the reply goes back the same way.
  const BOOKS_URL = 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTS09M-p05Qs9ZTzM2VtV5S7g9i9HA3Fw7XqwH_Sv7h8xYwyoixibXoCxPx46Ojxex0l76o5oAEJuWe/pub?gid=83233817&single=true&output=csv';
  window.addEventListener('message', (ev) => {
    const d = ev && ev.data;
    if (ev.source !== window || !d || d.source !== 'lh-ext' || d.type !== 'lh-books-fetch') return;
    const reply = (m) => { try { window.postMessage(Object.assign({ source: 'lh-bridge', type: 'lh-books-text' }, m), location.origin); } catch (e) { /* ignore */ } };
    fetch(BOOKS_URL, { cache: 'no-store', credentials: 'omit' })
      .then(r => { if (!r.ok) throw new Error('the sheet answered ' + r.status); return r.text(); })
      .then(text => reply({ ok: true, text: text }), e => reply({ ok: false, error: String(e && e.message || e) }));
  });
  let hooked = false;
  // For the extension's problem report: this script ran (and later, hooked CNO's updates)
  try { document.documentElement.setAttribute('data-lh-bridge', 'ran'); } catch (e) { /* ignore */ }
  const fire = (name) => {
    try { document.dispatchEvent(new CustomEvent(name)); } catch (e) { /* ignore */ }
  };
  const hook = () => {
    if (hooked) return true;
    try {
      if (typeof Sys === 'undefined' || !Sys.WebForms || !Sys.WebForms.PageRequestManager) return false;
      const prm = Sys.WebForms.PageRequestManager.getInstance();
      if (!prm) return false;
      prm.add_beginRequest(() => fire('lh-cno-begin'));
      prm.add_endRequest(() => fire('lh-cno-end'));
      hooked = true;
      try { document.documentElement.setAttribute('data-lh-bridge', 'hooked'); } catch (e) { /* ignore */ }
      return true;
    } catch (e) { return false; }
  };
  if (hook()) return;
  // CNO's scripts load with the page: try until they're there (stop after a minute)
  let tries = 0;
  const t = setInterval(() => { if (hook() || ++tries > 300) clearInterval(t); }, 200);
  document.addEventListener('DOMContentLoaded', hook);
  window.addEventListener('load', hook);
})();
