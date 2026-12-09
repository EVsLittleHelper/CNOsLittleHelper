// ====================================================
// EXTENSION PAGES ON A PHONE (Settings, Custom Sharp Books, Backup & sharing)
// In the phone layout (the same Auto / Phone / Desktop setting as on CNO): a bar at the top with
// ← (back to where you came from) and the page's name, the page filling the screen, and on
// Settings the sections as collapsible panels (Phone layout open). Desktop is unchanged.
// ====================================================
(function () {
  const html = document.documentElement;
  html.classList.add('lh-phone-wait'); // hidden for the moment it takes to read the setting
  const done = () => html.classList.remove('lh-phone-wait');
  setTimeout(done, 1500);

  // The other extension pages: in the same tab on a phone (← comes back), a new tab on desktop
  window.lhOpenExtPage = (path) => {
    const url = chrome.runtime.getURL(path);
    if (html.classList.contains('lh-phone')) location.href = url;
    else chrome.tabs.create({ url });
  };

  function bar() {
    const b = document.createElement('div');
    b.id = 'lh-ext-bar';
    const back = document.createElement('button');
    back.type = 'button';
    back.setAttribute('aria-label', 'Back');
    back.innerHTML = '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
    back.addEventListener('click', () => {
      if (history.length > 1) history.back();
      else location.href = 'https://crazyninjaodds.com/site/tools/positive-ev.aspx';
    });
    b.appendChild(back);
    const t = document.createElement('div');
    t.className = 'lh-ext-title';
    t.textContent = document.body.dataset.phoneTitle || document.title;
    b.appendChild(t);
    document.body.insertBefore(b, document.body.firstChild);
  }

  // Settings: each section folds up; Phone layout (or the one in the address) starts open
  function accordion() {
    // On a phone, Phone layout comes first (on desktop it sits lower down)
    const lay = document.getElementById('layout');
    const first = document.querySelector('.opt-section');
    if (lay && first && first !== lay) first.parentNode.insertBefore(lay, first);
    const sections = Array.from(document.querySelectorAll('.opt-section'));
    if (!sections.length) return;
    const hashId = decodeURIComponent(location.hash.slice(1));
    const target = hashId ? document.getElementById(hashId) : null;
    const openSec = (target && (target.classList.contains('opt-section') ? target : target.closest('.opt-section'))) || document.getElementById('layout');
    sections.forEach(sec => {
      const t = sec.querySelector(':scope > .sec-title');
      if (!t) return;
      const n = sec.querySelectorAll('input.switch').length;
      if (n) {
        const c = document.createElement('span');
        c.className = 'lh-sec-count';
        c.textContent = String(n);
        t.appendChild(c);
      }
      if (sec !== openSec) sec.classList.add('lh-collapsed');
      t.setAttribute('role', 'button');
      t.addEventListener('click', () => sec.classList.toggle('lh-collapsed'));
    });
    if (target && target !== openSec) setTimeout(() => target.scrollIntoView({ block: 'start' }), 50);
  }

  try {
    chrome.storage.local.get({ layoutMode: 'auto' }, (d) => {
      if (typeof userSettings !== 'undefined') userSettings.layoutMode = d.layoutMode;
      if (typeof cnoIsPhoneLayout === 'function' && cnoIsPhoneLayout()) {
        html.classList.add('lh-phone');
        bar();
        accordion();
      }
      done();
    });
  } catch (e) { done(); }
})();
