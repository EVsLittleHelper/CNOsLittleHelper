// ====================================================
// PAGE BRIDGE (runs in the page itself, not with the other scripts)
// The extension's scripts can't see CNO's own page code, so they never heard when CNO starts and
// finishes getting new results (the phone's loading bar, "Updating…", closing the filter sheet,
// knowing CNO has answered). This tiny script listens to CNO's ASP.NET request manager and passes
// it on as two events on the document: "lh-cno-begin" and "lh-cno-end". Nothing else.
// ====================================================
(function () {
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
