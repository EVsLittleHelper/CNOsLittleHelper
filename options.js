// Load saved settings
document.addEventListener('DOMContentLoaded', () => {
  chrome.storage.local.get({
    enableFilterModernization: true,
    enablePctBadges: true,
    enableInjuryBadges: true,
    enableMlbWeather: true,
    enableApRankings: true,
    hideShareLinkPane: false,
    hideReadmePane: false,
    hideUnusedExtraColumn: false,
    hideUnwantedGameBooks: false,
    modernizeGameTable: true,
    modernizeMainTables: true,
    mainTableDensity: 'standard',
    customSharpDevig: true,
    excludePlayerUndersDefault: false,
    hideEvSlipWhenEmpty: false,
    slipDefaultSource: 'cno',
    deviggerChoice: 'cno',
    nslOpenMode: 'simple',
    nslOpenEntry: 'table',
    layoutMode: 'auto',
    phoneHomeRedirect: true,
    phoneCardMenuBtn: false,
    discordChannelUrl: '',
    discordOpenOnDesktop: false,
    discordPingNames: false,
    gameAvgColumn: false,
    dateDaysColor: true,
    booksColor: true,
    booksColorLevel: 3,
    deskCalc: true
  }, (items) => {
    document.getElementById('enableFilterModernization').checked = items.enableFilterModernization;
    document.getElementById('enablePctBadges').checked = items.enablePctBadges;
    document.getElementById('enableInjuryBadges').checked = items.enableInjuryBadges;
    document.getElementById('enableMlbWeather').checked = items.enableMlbWeather;
    document.getElementById('enableApRankings').checked = items.enableApRankings;
    document.getElementById('hideShareLinkPane').checked = items.hideShareLinkPane;
    document.getElementById('hideReadmePane').checked = items.hideReadmePane;
    document.getElementById('hideUnusedExtraColumn').checked = items.hideUnusedExtraColumn;
    document.getElementById('hideUnwantedGameBooks').checked = items.hideUnwantedGameBooks;
    document.getElementById('modernizeGameTable').checked = items.modernizeGameTable;
    document.getElementById('modernizeMainTables').checked = items.modernizeMainTables;
    document.getElementById('mainTableDensity').value = items.mainTableDensity || 'standard';
    document.getElementById('customSharpDevig').checked = items.customSharpDevig;
    document.getElementById('excludePlayerUndersDefault').checked = items.excludePlayerUndersDefault;
    document.getElementById('hideEvSlipWhenEmpty').checked = items.hideEvSlipWhenEmpty;
    document.getElementById('slipDefaultSource').value = items.slipDefaultSource === 'sharp' ? 'sharp' : 'cno';
    document.getElementById('deviggerChoice').value = items.deviggerChoice === 'nsl' ? 'nsl' : 'cno';
    document.getElementById('nslOpenMode').value = items.nslOpenMode === 'adv' ? 'adv' : 'simple';
    document.getElementById('nslOpenEntry').value = items.nslOpenEntry === 'text' ? 'text' : 'table';
    document.getElementById('layoutMode').value = items.layoutMode || 'auto';
    document.getElementById('phoneHomeRedirect').checked = items.phoneHomeRedirect !== false;
    document.getElementById('phoneCardMenuBtn').checked = !!items.phoneCardMenuBtn;
    document.getElementById('discordChannelUrl').value = items.discordChannelUrl || '';
    document.getElementById('discordOpenOnDesktop').checked = !!items.discordOpenOnDesktop;
    document.getElementById('discordPingNames').checked = !!items.discordPingNames;
    document.getElementById('gameAvgColumn').checked = !!items.gameAvgColumn;
    document.getElementById('dateDaysColor').checked = items.dateDaysColor !== false;
    document.getElementById('booksColor').checked = items.booksColor !== false;
    document.getElementById('booksColorLevel').value = String(items.booksColorLevel);
    document.getElementById('deskCalc').checked = items.deskCalc !== false;
    syncDensityEnabled();
  });

  // Bind change listeners to auto-save settings
  const checkboxes = document.querySelectorAll('input[type="checkbox"]');
  checkboxes.forEach(cb => {
    cb.addEventListener('change', saveOptions);
  });

  // Row spacing: only usable while "Restyle Results Tables" is on
  const densitySelect = document.getElementById('mainTableDensity');
  densitySelect.addEventListener('click', (e) => e.stopPropagation()); // it sits inside the setting's <label>
  densitySelect.addEventListener('change', saveOptions);
  document.getElementById('layoutMode').addEventListener('change', saveOptions);
  document.getElementById('slipDefaultSource').addEventListener('change', saveOptions);
  document.getElementById('deviggerChoice').addEventListener('change', saveOptions);
  document.getElementById('nslOpenMode').addEventListener('change', saveOptions);
  document.getElementById('nslOpenEntry').addEventListener('change', saveOptions);
  document.getElementById('discordChannelUrl').addEventListener('change', saveOptions);
  document.getElementById('modernizeMainTables').addEventListener('change', syncDensityEnabled);

  // Check GitHub for a newer release every time the options page opens
  checkForUpdates();

  // Bind popup viewers
  document.getElementById('viewChangeLog').addEventListener('click', () => {
    openTextFileModal('📋 Change Log', 'CNOsLittleHelperChangeLog.txt');
  });

  document.getElementById('viewRoadMap').addEventListener('click', () => {
    openTextFileModal('🗺️ Roadmap', 'CNOsLittleHelperRoadMap.txt');
  });

  document.getElementById('editDiscordPings').addEventListener('click', (e) => {
    // Inside the setting's <label>: don't toggle the switch
    e.preventDefault();
    e.stopPropagation();
    openDiscordPingsModal();
  });

  document.getElementById('specifyShownBooks').addEventListener('click', (e) => {
    // The link sits inside the setting's <label>; don't let the click toggle the checkbox
    e.preventDefault();
    e.stopPropagation();
    openShownBooksModal();
  });

  // Backup / restore and import / export open in their own tab (on a phone: this tab, ← comes back)
  document.getElementById('openBackup').addEventListener('click', () => lhOpenExtPage('transfer.html'));
  document.getElementById('openShare').addEventListener('click', () => lhOpenExtPage('transfer.html#share'));

  // Sharp books editor opens in its own tab (it's too big for a popup)
  document.getElementById('setupSharpBooks').addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    lhOpenExtPage('sharp-books.html');
  });

  document.getElementById('openDevigPlus').addEventListener('click', () => lhOpenExtPage('devig-plus.html'));

  document.getElementById('requestFeature').addEventListener('click', () => openFeedbackEmail('feature'));
  document.getElementById('reportBug').addEventListener('click', () => openFeedbackEmail('bug'));
  document.getElementById('sendProblemReport').addEventListener('click', cnoSendProblemReportFromSettings);
});

function saveOptions() {
  const settings = {
    enableFilterModernization: document.getElementById('enableFilterModernization').checked,
    enablePctBadges: document.getElementById('enablePctBadges').checked,
    enableInjuryBadges: document.getElementById('enableInjuryBadges').checked,
    enableMlbWeather: document.getElementById('enableMlbWeather').checked,
    enableApRankings: document.getElementById('enableApRankings').checked,
    hideShareLinkPane: document.getElementById('hideShareLinkPane').checked,
    hideReadmePane: document.getElementById('hideReadmePane').checked,
    hideUnusedExtraColumn: document.getElementById('hideUnusedExtraColumn').checked,
    hideUnwantedGameBooks: document.getElementById('hideUnwantedGameBooks').checked,
    modernizeGameTable: document.getElementById('modernizeGameTable').checked,
    modernizeMainTables: document.getElementById('modernizeMainTables').checked,
    mainTableDensity: document.getElementById('mainTableDensity').value,
    customSharpDevig: document.getElementById('customSharpDevig').checked,
    excludePlayerUndersDefault: document.getElementById('excludePlayerUndersDefault').checked,
    hideEvSlipWhenEmpty: document.getElementById('hideEvSlipWhenEmpty').checked,
    slipDefaultSource: document.getElementById('slipDefaultSource').value,
    deviggerChoice: document.getElementById('deviggerChoice').value,
    nslOpenMode: document.getElementById('nslOpenMode').value,
    nslOpenEntry: document.getElementById('nslOpenEntry').value,
    layoutMode: document.getElementById('layoutMode').value,
    phoneHomeRedirect: document.getElementById('phoneHomeRedirect').checked,
    phoneCardMenuBtn: document.getElementById('phoneCardMenuBtn').checked,
    discordChannelUrl: document.getElementById('discordChannelUrl').value.trim(),
    discordOpenOnDesktop: document.getElementById('discordOpenOnDesktop').checked,
    discordPingNames: document.getElementById('discordPingNames').checked,
    gameAvgColumn: document.getElementById('gameAvgColumn').checked,
    dateDaysColor: document.getElementById('dateDaysColor').checked,
    booksColor: document.getElementById('booksColor').checked,
    booksColorLevel: (() => { const n = parseInt(document.getElementById('booksColorLevel').value, 10); return n >= 1 && n <= 99 ? n : 3; })(),
    deskCalc: document.getElementById('deskCalc').checked
  };
  document.getElementById('booksColorLevel').value = String(settings.booksColorLevel);

  chrome.storage.local.set(settings, () => {
    const status = document.getElementById('status');
    status.textContent = 'Settings saved!';
    setTimeout(() => {
      status.textContent = '';
    }, 1500);
  });
}

function openTextFileModal(title, filename) {
  const existing = document.getElementById('cno-text-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'cno-text-modal';
  modal.className = 'cno-modal';

  const content = document.createElement('div');
  content.className = 'cno-modal-content';

  const header = document.createElement('div');
  header.className = 'cno-modal-header';
  header.innerHTML = `
    <h3>${title}</h3>
    <button class="cno-modal-close" id="cno-text-modal-close">✕</button>
  `;

  const body = document.createElement('div');
  body.className = 'cno-modal-body';
  body.textContent = 'Loading...';

  content.appendChild(header);
  content.appendChild(body);
  modal.appendChild(content);
  document.body.appendChild(modal);

  const closeModal = () => modal.remove();
  header.querySelector('#cno-text-modal-close').addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });

  window.addEventListener('keydown', function escListener(e) {
    if (e.key === 'Escape') {
      closeModal();
      window.removeEventListener('keydown', escListener);
    }
  });

  // Fetch local extension file
  const fileUrl = chrome.runtime.getURL(filename);
  fetch(fileUrl)
    .then(res => {
      if (!res.ok) throw new Error('File not found');
      return res.text();
    })
    .then(text => {
      body.textContent = text;
    })
    .catch(err => {
      body.textContent = `Unable to load ${filename}: ${err.message}`;
    });
}

// ====================================================
// UPDATE CHECK
// ====================================================

function checkForUpdates() {
  const statusText = document.getElementById('cno-version-status-text');
  const instructions = document.getElementById('cno-update-instructions');
  const githubLink = document.getElementById('cno-github-link');
  const currentVersion = chrome.runtime.getManifest().version;

  instructions.style.display = 'none';

  if (typeof CNO_IS_FIREFOX_BUILD !== 'undefined' && CNO_IS_FIREFOX_BUILD) {
    statusText.textContent = `Installed: v${currentVersion}. Updates are delivered automatically through Firefox Add-ons.`;
    return;
  }

  statusText.textContent = 'Checking for updates...';

  chrome.runtime.sendMessage({ type: 'cno-check-update' }, (result) => {
    if (chrome.runtime.lastError || !result || !result.ok) {
      statusText.textContent = `Installed: v${currentVersion}. Couldn't check for updates right now.`;
      return;
    }

    if (result.releasePageUrl) githubLink.href = result.releasePageUrl;

    if (result.updateAvailable) {
      statusText.innerHTML = '';
      const strong = document.createElement('strong');
      strong.textContent = `Update available: v${result.latestVersion}`;
      statusText.appendChild(strong);
      statusText.appendChild(document.createTextNode(` (installed: v${currentVersion})`));

      document.getElementById('cno-download-zip-btn').href = result.downloadUrl || result.releasePageUrl;
      document.getElementById('cno-view-release-notes').href = result.releasePageUrl;
      instructions.style.display = 'block';
    } else {
      statusText.textContent = `You're up to date (v${currentVersion}).`;
    }
  });
}

// ====================================================
// FEEDBACK (opens the Google Form in a new tab)
// ====================================================

const FEEDBACK_FORM_URLS = {
  bug: 'https://docs.google.com/forms/d/e/1FAIpQLSc3fx8DLCU2kTbFORhZIILXpiWOTJ682rasmEbRidXuiDmFsw/viewform',
  feature: 'https://docs.google.com/forms/d/e/1FAIpQLSelyD9hbcT1CJWHP-o371uIMOyRBs9S72BVTs761_PB7sqMVA/viewform?usp=publish-editor'
};

// Problem report from Settings: this page's own checks plus the last report from a CNO page
function cnoSendProblemReportFromSettings() {
  const go = (last) => {
    let text = cnoDiagReport();
    if (last && last.report) {
      const mins = Math.max(0, Math.round((Date.now() - (last.at || 0)) / 60000));
      text += `\n\nLast report from a CNO page (${mins} min ago):\n${last.report}`;
    } else text += "\n\nNo report from a CNO page yet (the extension may not have run there; open a CNO page for 15 seconds, then send this again).";
    if (text.length > 1900) text = text.slice(0, 1900) + '\n(cut short)';
    cnoDiagSend(text);
  };
  cnoDiagPingBg().then(() => {
    try { chrome.storage.local.get([CNO_DIAG_KEY], (d) => go(d && d[CNO_DIAG_KEY])); }
    catch (e) { let l = null; try { l = JSON.parse(localStorage.getItem(CNO_DIAG_KEY) || 'null'); } catch (e2) { /* ignore */ } go(l); }
  });
}

function openFeedbackEmail(kind) {
  window.open(FEEDBACK_FORM_URLS[kind] || FEEDBACK_FORM_URLS.feature, '_blank', 'noopener,noreferrer');
}

// ====================================================
// DISCORD PING NAMES POPUP
// One box per sportsbook; "Fill" copies a preset (CNO / NoLiver, from the book sheet) into every
// box, asking first when that would replace names already typed. Saves as you type.
// ====================================================

function openDiscordPingsModal() {
  const existing = document.getElementById('cno-pings-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'cno-pings-modal';
  modal.className = 'cno-modal';
  const content = document.createElement('div');
  content.className = 'cno-modal-content';
  content.style.width = '480px';

  const header = document.createElement('div');
  header.className = 'cno-modal-header';
  const h3 = document.createElement('h3');
  h3.textContent = 'Discord Ping Names';
  const closeBtn = document.createElement('button');
  closeBtn.className = 'cno-modal-close';
  closeBtn.type = 'button';
  closeBtn.textContent = '✕';
  header.append(h3, closeBtn);

  const toolbar = document.createElement('div');
  toolbar.style.cssText = 'display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:10px 16px; border-bottom:1px solid #e2e8f0; background:#ffffff; font-size:0.85rem; color:#334155;';
  const lbl = document.createElement('span');
  lbl.textContent = 'Fill from preset:';
  const preset = document.createElement('select');
  preset.className = 'setting-select';
  [['cno', 'CNO'], ['noliver', 'NoLiver']].forEach(([v, t]) => { const o = document.createElement('option'); o.value = v; o.textContent = t; preset.appendChild(o); });
  const fill = document.createElement('button');
  fill.type = 'button'; fill.className = 'setting-button'; fill.textContent = 'Fill';
  const clear = document.createElement('button');
  clear.type = 'button'; clear.className = 'setting-button'; clear.textContent = 'Clear all';
  toolbar.append(lbl, preset, fill, clear);

  const body = document.createElement('div');
  body.className = 'cno-modal-body';
  body.style.cssText = 'font-family: inherit; white-space: normal; padding: 6px 10px 10px;';
  body.textContent = 'Loading books...';

  const footer = document.createElement('div');
  footer.style.cssText = 'padding:8px 16px; font-size:0.76rem; color:#64748b; background:#f8fafc; border-top:1px solid #e2e8f0;';
  footer.textContent = 'Used when "Use Discord ping names" is on. Leave a box empty to keep the book\'s name. Changes save automatically.';
  // Role IDs: needed for pings with a space in the name (pasted text pings only up to the space)
  const idTip = document.createElement('div');
  idTip.style.marginTop = '5px';
  idTip.textContent = 'Two-word pings (like "@Betrivers Promos") need the role\'s ID instead of its name: paste the ID in the box. To get it in Discord: Settings → Advanced → turn on Developer Mode, then right-click the role (in the server\'s roles, or its ping in a message) → Copy Role ID. It only works in that role\'s own server.';
  footer.appendChild(idTip);

  content.append(header, toolbar, body, footer);
  modal.appendChild(content);
  document.body.appendChild(modal);

  const closeModal = () => { modal.remove(); window.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') closeModal(); };
  header.querySelector('.cno-modal-close').addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  window.addEventListener('keydown', onKey);

  // A short note under the toolbar (e.g. the sheet couldn't be read)
  const note = document.createElement('div');
  note.style.cssText = 'display:none; padding:8px 16px; font-size:0.8rem; line-height:1.4; color:#92400e; background:#fffbeb; border-bottom:1px solid #fde68a;';
  content.insertBefore(note, body);
  const showNote = (text, withAllow) => {
    note.textContent = text;
    note.style.display = 'block';
    if (withAllow) {
      const allow = document.createElement('button');
      allow.type = 'button'; allow.className = 'setting-button'; allow.textContent = 'Allow access';
      allow.style.marginLeft = '8px';
      allow.addEventListener('click', () => {
        try {
          chrome.permissions.request({ origins: [CNO_BOOKS_SHEET_ORIGIN, CNO_SHEETS_CONTENT_ORIGIN] }, (ok) => { if (ok) { closeModal(); openDiscordPingsModal(); } });
        } catch (e) { /* ignore */ }
      });
      note.appendChild(allow);
    }
  };

  loadBooksList((books, info) => {
    if (!books.length) { body.textContent = "Couldn't load the book list right now. Please try again later."; return; }
    const hasPresets = books.some(b => b.pings && (b.pings.cno || b.pings.noliver));
    if (!(info && info.fresh) && !hasPresets) {
      // Couldn't read the sheet (and the saved copy is from before the presets): usually the
      // browser hasn't been allowed to read it yet
      const origins = [CNO_BOOKS_SHEET_ORIGIN, CNO_SHEETS_CONTENT_ORIGIN];
      const check = (cb) => { try { chrome.permissions.contains({ origins }, cb); } catch (e) { cb(true); } };
      const why = info && info.why ? ` (${info.why})` : '';
      check((granted) => showNote(granted
        ? `The presets aren't available: the book sheet couldn't be read on this device${why}. Open any CrazyNinjaOdds page, wait a few seconds, then open this window again (CNO pages can read the sheet for the extension).`
        : `The presets come from the book sheet, which this browser needs your OK to read (Google sends it from googleusercontent.com)${why}.`, !granted));
    }
    chrome.storage.local.get({ discordPings: {} }, (data) => {
      const pings = Object.assign({}, data.discordPings || {});
      let saveT = null;
      const save = () => {
        clearTimeout(saveT);
        saveT = setTimeout(() => {
          const clean = {};
          Object.keys(pings).forEach(k => { const v = String(pings[k] || '').trim(); if (v) clean[k] = v.slice(0, 100); });
          chrome.storage.local.set({ discordPings: clean }, () => {
            const status = document.getElementById('status');
            if (status) { status.textContent = 'Settings saved!'; setTimeout(() => { status.textContent = ''; }, 1500); }
          });
        }, 300);
      };
      body.textContent = '';
      const inputs = [];
      books.forEach(book => {
        const row = document.createElement('div');
        row.style.cssText = 'display:flex; align-items:center; gap:9px; padding:4px 8px; font-size:0.88rem; color:#0f172a;';
        const name = document.createElement('span');
        name.textContent = book.fullName;
        name.style.cssText = 'flex:1; min-width:0;';
        const code = document.createElement('span');
        code.textContent = book.shortCode;
        code.style.cssText = 'font-size:0.72rem; color:#94a3b8; font-weight:600; width:34px;';
        const inp = document.createElement('input');
        inp.type = 'text';
        inp.className = 'setting-select';
        inp.style.cssText = 'width:170px; min-width:0;';
        inp.placeholder = book.fullName;
        inp.maxLength = 100;
        inp.value = pings[book.shortCode] || '';
        inp.addEventListener('input', () => { pings[book.shortCode] = inp.value; save(); });
        row.append(name, code, inp);
        body.appendChild(row);
        inputs.push({ book, inp });
      });
      fill.addEventListener('click', () => {
        const key = preset.value;
        if (!inputs.some(x => x.book.pings && x.book.pings[key])) {
          showNote(`The ${preset.options[preset.selectedIndex].text} preset has no names in the book sheet on this device yet. Nothing was changed.`, false);
          return;
        }
        const hasAny = inputs.some(x => x.inp.value.trim());
        if (hasAny && !confirm(`Replace the ping names in every box with the ${preset.options[preset.selectedIndex].text} preset?`)) return;
        inputs.forEach(x => { const v = (x.book.pings && x.book.pings[key]) || ''; x.inp.value = v; pings[x.book.shortCode] = v; });
        save();
      });
      clear.addEventListener('click', () => {
        if (!inputs.some(x => x.inp.value.trim())) return;
        if (!confirm('Clear every ping name?')) return;
        inputs.forEach(x => { x.inp.value = ''; pings[x.book.shortCode] = ''; });
        save();
      });
    });
  });
}

// ====================================================
// "SPECIFY SHOWN BOOKS" POPUP (game odds tables)
// ====================================================

function openShownBooksModal() {
  const existing = document.getElementById('cno-books-modal');
  if (existing) existing.remove();

  const modal = document.createElement('div');
  modal.id = 'cno-books-modal';
  modal.className = 'cno-modal';

  const content = document.createElement('div');
  content.className = 'cno-modal-content';
  content.style.width = '440px';

  const header = document.createElement('div');
  header.className = 'cno-modal-header';
  header.innerHTML = `<h3>📚 Shown Books on Game Pages</h3><button class="cno-modal-close" type="button">✕</button>`;

  const toolbar = document.createElement('div');
  toolbar.style.cssText = 'display:flex; gap:6px; padding:10px 16px; border-bottom:1px solid #e2e8f0; background:#ffffff;';

  const body = document.createElement('div');
  body.className = 'cno-modal-body';
  body.style.cssText = 'font-family: inherit; white-space: normal; padding: 6px 10px 10px;';
  body.textContent = 'Loading books...';

  const footer = document.createElement('div');
  footer.style.cssText = 'padding:8px 16px; font-size:0.76rem; color:#64748b; background:#f8fafc; border-top:1px solid #e2e8f0;';
  footer.textContent = 'Unchecked books are hidden on game pages when "Hide unwanted books" is on. Changes save automatically.';

  content.appendChild(header);
  content.appendChild(toolbar);
  content.appendChild(body);
  content.appendChild(footer);
  modal.appendChild(content);
  document.body.appendChild(modal);

  const closeModal = () => { modal.remove(); window.removeEventListener('keydown', onKey); };
  const onKey = (e) => { if (e.key === 'Escape') closeModal(); };
  header.querySelector('.cno-modal-close').addEventListener('click', closeModal);
  modal.addEventListener('click', (e) => { if (e.target === modal) closeModal(); });
  window.addEventListener('keydown', onKey);

  loadBooksList((books) => {
    if (!books.length) {
      body.textContent = "Couldn't load the book list right now. Please try again later.";
      return;
    }

    chrome.storage.local.get({ [CNO_GAME_BOOK_VIS_KEY]: {} }, (data) => {
      let visibility = data[CNO_GAME_BOOK_VIS_KEY] || {};
      const save = () => {
        chrome.storage.local.set({ [CNO_GAME_BOOK_VIS_KEY]: visibility }, () => {
          const status = document.getElementById('status');
          if (status) {
            status.textContent = 'Settings saved!';
            setTimeout(() => { status.textContent = ''; }, 1500);
          }
        });
      };

      body.innerHTML = '';
      const checks = [];
      books.forEach(book => {
        const row = document.createElement('label');
        row.style.cssText = 'display:flex; align-items:center; gap:9px; padding:6px 8px; border-radius:5px; cursor:pointer; font-size:0.88rem; color:#0f172a;';
        row.addEventListener('mouseover', () => row.style.background = '#f0f9ff');
        row.addEventListener('mouseout', () => row.style.background = 'none');

        const cb = document.createElement('input');
        cb.type = 'checkbox';
        cb.checked = isBookShown(book, visibility);
        cb.style.cssText = 'width:15px; height:15px; margin:0; accent-color:#0284c7; cursor:pointer;';
        cb.addEventListener('change', () => { visibility[book.shortCode] = cb.checked; save(); });

        const name = document.createElement('span');
        name.textContent = book.fullName;
        name.style.flex = '1';
        const code = document.createElement('span');
        code.textContent = book.shortCode;
        code.style.cssText = 'font-size:0.72rem; color:#94a3b8; font-weight:600;';

        row.appendChild(cb);
        row.appendChild(name);
        row.appendChild(code);
        body.appendChild(row);
        checks.push({ cb, book });
      });

      const makeBtn = (text, onClick) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = text;
        b.style.cssText = 'flex:1; padding:5px 8px; font-size:0.78rem; font-weight:700; color:#0369a1; background:#ffffff; border:1px solid #cbd5e1; border-radius:5px; cursor:pointer;';
        b.addEventListener('click', onClick);
        return b;
      };
      toolbar.appendChild(makeBtn('Select all', () => {
        checks.forEach(({ cb, book }) => { cb.checked = true; visibility[book.shortCode] = true; });
        save();
      }));
      toolbar.appendChild(makeBtn('Select none', () => {
        checks.forEach(({ cb, book }) => { cb.checked = false; visibility[book.shortCode] = false; });
        save();
      }));
      toolbar.appendChild(makeBtn('Reset to defaults', () => {
        visibility = {};
        checks.forEach(({ cb, book }) => { cb.checked = book.showByDefault; });
        save();
      }));
    });
  });
}

function syncDensityEnabled() {
  const on = document.getElementById('modernizeMainTables').checked;
  document.getElementById('mainTableDensity').disabled = !on;
}


document.addEventListener('DOMContentLoaded', () => {
  ['booksColorLevel'].forEach(id => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('click', (e) => e.stopPropagation()); // inside the setting's <label>
    el.addEventListener('change', saveOptions);
  });
  // Opened at a section (e.g. options.html#devig from the devigger's "settings" link)
  const id = decodeURIComponent(location.hash.slice(1));
  const sec = id && document.getElementById(id);
  if (sec) setTimeout(() => sec.scrollIntoView({ block: 'start' }), 150);
});
