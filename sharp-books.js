// Custom Sharp Books editor (opened from the Settings page)

let sbBooks = [];          // [{ shortCode, fullName }] from the books sheet
let sbConfig = null;       // working copy
let sbSavedJson = '';      // what's in storage, to tell if there are unsaved changes

const $ = (id) => document.getElementById(id);

function sbEl(tag, props, children) {
  const el = document.createElement(tag);
  if (props) Object.entries(props).forEach(([k, v]) => {
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) el.setAttribute(k, v === true ? '' : v);
  });
  (children || []).forEach(c => c && el.appendChild(typeof c === 'string' ? document.createTextNode(c) : c));
  return el;
}

function sbBookName(code) {
  const b = sbBooks.find(x => x.shortCode === code);
  return b ? b.fullName : code;
}

function sbIsExchange(code) { return CNO_SHARP_EXCHANGES.includes(code); }

function sbBlankConfig() {
  return { devigMethod: 'worstcase', sets: [] };
}

const SB_TYPE_ORDER = { all: 0, nonplayer: 1, player: 2 };

// All first, then sports, then leagues (grouped by sport), then anything else
function sbSortKey(key) {
  if (key === 'All') return '0';
  const si = CNO_SHARP_SPORTS.findIndex(s => s.toLowerCase() === key.toLowerCase());
  if (si !== -1) return '1' + si;
  for (let i = 0; i < CNO_SHARP_SPORTS.length; i++) {
    const list = CNO_SHARP_LEAGUES[CNO_SHARP_SPORTS[i]] || [];
    const li = list.findIndex(l => l.toLowerCase() === key.toLowerCase());
    if (li !== -1) return '2' + i + String(li).padStart(2, '0');
  }
  return '3' + key.toLowerCase();
}

function sbNormalize(config) {
  const c = (config && typeof config === 'object') ? JSON.parse(JSON.stringify(config)) : sbBlankConfig();
  if (!CNO_SHARP_DEVIG_METHODS.some(m => m.value === c.devigMethod)) c.devigMethod = 'worstcase';
  c.sets = Array.isArray(c.sets) ? c.sets.filter(s => s && s.key) : [];
  c.sets.forEach(s => {
    if (s.key.toLowerCase() === 'all') s.key = 'All';
    s.marketType = cnoSharpMarketType(s.marketType);
    s.mode = s.mode === 'weighted' ? 'weighted' : 'average';
    s.books = Array.isArray(s.books) ? s.books.filter(b => b && b.code) : [];
    s.market = String(s.market || '').trim(); // '' = all markets
  });
  c.sets.sort((a, b) => sbSortKey(a.key).localeCompare(sbSortKey(b.key)) || (SB_TYPE_ORDER[a.marketType] - SB_TYPE_ORDER[b.marketType])
    || (a.market ? 1 : 0) - (b.market ? 1 : 0) || a.market.localeCompare(b.market));
  return c;
}

// What gets stored: only the fields that matter for each set's mode
function sbClean(config) {
  return {
    devigMethod: config.devigMethod,
    sets: config.sets.map(s => Object.assign({
      key: s.key,
      marketType: s.marketType
    }, String(s.market || '').trim() ? { market: String(s.market).trim() } : {}, {
      mode: s.mode,
      books: s.books.map(b => {
        const out = { code: b.code };
        if (s.mode === 'weighted') out.weight = b.weight;
        if (sbIsExchange(b.code)) out.minLiq = b.minLiq;
        return out;
      })
    }))
  };
}

// ---------- validation ----------

function sbValidateSet(s) {
  const errors = [];
  const bad = new Set(); // "w:CODE" / "l:CODE" inputs to mark red
  if (!s.books.length) errors.push('Choose at least one book, or remove this set.');
  if (s.mode === 'weighted' && s.books.length) {
    s.books.forEach(b => { if (!(b.weight > 0)) bad.add('w:' + b.code); });
    if (bad.size) errors.push('Every chosen book needs a weight above 0%.');
    const total = sbWeightTotal(s);
    if (Math.abs(total - 100) > 0.001) errors.push(`Weights add up to ${sbFmt(total)}%. They must total 100%.`);
  }
  s.books.forEach(b => {
    if (sbIsExchange(b.code) && !(b.minLiq > 0)) {
      bad.add('l:' + b.code);
      errors.push(`Set a minimum liquidity for ${sbBookName(b.code)}.`);
    }
  });
  return { errors, bad };
}

function sbWeightTotal(s) {
  return Math.round(s.books.reduce((t, b) => t + (b.weight > 0 ? b.weight : 0), 0) * 1000) / 1000;
}

function sbFmt(n) { return String(Math.round(n * 100) / 100); }

function sbAllErrors() {
  return sbConfig.sets.reduce((n, s) => n + sbValidateSet(s).errors.length, 0);
}

// ---------- rendering ----------

function sbRender() {
  $('devigMethod').value = sbConfig.devigMethod;
  const wrap = $('sets');
  wrap.textContent = '';
  sbConfig.sets.forEach(s => wrap.appendChild(sbRenderSet(s)));
  if (!sbConfig.sets.length) {
    wrap.appendChild(sbEl('div', { class: 'empty', text: 'No sharp book sets yet. Add one below, or use "Reset to defaults".' }));
  }
  sbRenderAddSelect();
  sbUpdateSaveBar();
}

function sbRenderSet(s) {
  const kind = cnoSharpSetKind(s.key);
  const card = sbEl('div', { class: 'set' });

  const seg = sbEl('div', { class: 'seg' }, ['average', 'weighted'].map(mode =>
    sbEl('button', {
      type: 'button', class: s.mode === mode ? 'on' : '', text: mode === 'average' ? 'Average' : 'Weighted',
      onclick: () => { if (s.mode !== mode) { s.mode = mode; if (mode === 'weighted') sbFillEqualWeights(s); sbRender(); } }
    })));

  card.appendChild(sbEl('div', { class: 'set-head' }, [
    sbEl('span', { class: 'set-name', text: s.key === 'All' ? 'All sports & leagues' : s.key }),
    sbEl('span', { class: 'set-kind', text: kind === 'all' ? 'Fallback' : kind }),
    sbEl('span', { class: 'set-type type-' + s.marketType, text: cnoSharpMarketLabel(s.marketType) }),
    s.market ? sbEl('span', { class: 'set-market', text: s.market, title: 'Only markets matching this' }) : null,
    sbEl('span', { class: 'spacer' }),
    seg,
    sbEl('button', {
      type: 'button', class: 'link', text: 'Remove',
      onclick: () => { sbConfig.sets = sbConfig.sets.filter(x => x !== s); sbRender(); }
    })
  ]));

  const body = sbEl('div', { class: 'set-body' });
  body.appendChild(sbRenderMarketRow(s));

  // Book checkboxes
  const codes = sbBooks.map(b => b.shortCode);
  s.books.forEach(b => { if (!codes.includes(b.code)) codes.push(b.code); }); // books no longer in the sheet stay visible
  const grid = sbEl('div', { class: 'book-grid' });
  codes.forEach(code => {
    const on = s.books.some(b => b.code === code);
    const cb = sbEl('input', { type: 'checkbox' });
    cb.checked = on;
    cb.addEventListener('change', () => {
      if (cb.checked) s.books.push({ code });
      else s.books = s.books.filter(b => b.code !== code);
      sbRender();
    });
    grid.appendChild(sbEl('label', { class: on ? 'on' : '' }, [cb, sbBookName(code) + ' ', sbEl('span', { class: 'code', text: code })]));
  });
  body.appendChild(grid);

  // Chosen books: weights and minimum liquidity
  const v = sbValidateSet(s);
  if (s.books.length) {
    const showWeight = s.mode === 'weighted';
    const showLiq = s.books.some(b => sbIsExchange(b.code));
    const head = sbEl('tr', null, [
      sbEl('th', { text: 'Sharp book' }),
      showWeight ? sbEl('th', { text: 'Weight' }) : null,
      showLiq ? sbEl('th', { text: 'Min. liquidity' }) : null
    ]);
    const tbody = sbEl('tbody');
    s.books.forEach(b => {
      const weightInput = showWeight ? sbNumberInput(b, 'weight', v.bad.has('w:' + b.code), s) : null;
      tbody.appendChild(sbEl('tr', null, [
        sbEl('td', { text: sbBookName(b.code) }),
        showWeight ? sbEl('td', null, [weightInput, sbEl('span', { class: 'unit', text: '%' })]) : null,
        showLiq ? (sbIsExchange(b.code)
          ? sbEl('td', null, [sbEl('span', { class: 'unit', text: '$' }), sbNumberInput(b, 'minLiq', v.bad.has('l:' + b.code), s)])
          : sbEl('td', { class: 'muted', text: '—' })) : null
      ]));
    });
    body.appendChild(sbEl('table', { class: 'chosen' }, [sbEl('thead', null, [head]), tbody]));
  } else {
    body.appendChild(sbEl('div', { class: 'empty', text: 'No books chosen yet.' }));
  }

  const foot = sbEl('div', { class: 'set-foot' });
  body.appendChild(foot);
  card.appendChild(body);
  sbUpdateSetFoot(card, foot, s);
  return card;
}

// "Specific market": a checkbox, then the market (CNO search syntax) and a search button.
// Unchecking clears it (the set then covers all markets).
function sbRenderMarketRow(s) {
  const row = sbEl('div', { class: 'market-row' + (s.market ? '' : ' off') });
  const cb = sbEl('input', { type: 'checkbox' });
  cb.checked = !!s.market || !!s._marketOn;
  const input = sbEl('input', { type: 'text', class: 'market-input', placeholder: 'e.g. "Player Goals" OR "Player Assists"', spellcheck: 'false' });
  input.value = s.market || '';
  input.disabled = !cb.checked;
  const search = sbEl('button', { type: 'button', class: 'market-search', title: 'Search market names', text: '🔍' });
  search.disabled = !cb.checked;
  const msg = sbEl('span', { class: 'market-msg' });
  const check = () => {
    const m = input.value.trim();
    const dup = m && sbSetExists(s.key, s.marketType, m, s);
    msg.textContent = dup ? 'Another set already has this market.' : (cb.checked && !m ? 'Type a market (blank = all markets).' : '');
    input.classList.toggle('bad', !!dup);
  };
  const commit = () => {
    const m = input.value.trim();
    if (m && sbSetExists(s.key, s.marketType, m, s)) { check(); return; }
    s.market = m;
    const head = row.closest('.set') && row.closest('.set').querySelector('.set-head');
    let chip = head && head.querySelector('.set-market');
    if (head && m && !chip) { chip = sbEl('span', { class: 'set-market' }); head.insertBefore(chip, head.querySelector('.spacer')); }
    if (chip) { if (m) chip.textContent = m; else chip.remove(); }
    row.classList.toggle('off', !cb.checked);
    check();
    sbUpdateSaveBar();
  };
  cb.addEventListener('change', () => {
    s._marketOn = cb.checked;
    if (!cb.checked) input.value = '';
    input.disabled = !cb.checked;
    search.disabled = !cb.checked;
    commit();
    if (cb.checked) input.focus();
  });
  input.addEventListener('input', commit);
  search.addEventListener('click', () => sbOpenMarketSearch(s.key, input, commit));
  row.appendChild(sbEl('label', { class: 'market-on' }, [cb, 'Specific market']));
  row.appendChild(input);
  row.appendChild(search);
  row.appendChild(msg);
  check();
  return row;
}

function sbNumberInput(book, field, isBad, set) {
  const input = sbEl('input', { type: 'number', min: '0', step: field === 'weight' ? '0.01' : '1', class: isBad ? 'bad' : '' });
  if (book[field] != null) input.value = book[field];
  input.addEventListener('input', () => {
    book[field] = input.value === '' ? null : cnoSharpNumber(input.value);
    input.classList.toggle('bad', !(book[field] > 0));
    const card = input.closest('.set');
    sbUpdateSetFoot(card, card.querySelector('.set-foot'), set);
    sbUpdateSaveBar();
  });
  return input;
}

function sbUpdateSetFoot(card, foot, s) {
  const v = sbValidateSet(s);
  foot.textContent = '';
  if (s.mode === 'weighted' && s.books.length) {
    const total = sbWeightTotal(s);
    foot.appendChild(sbEl('span', { class: 'total ' + (Math.abs(total - 100) <= 0.001 ? 'ok' : 'bad'), text: `Total: ${sbFmt(total)}%` }));
    foot.appendChild(sbEl('button', { type: 'button', text: 'Split evenly', onclick: () => { sbFillEqualWeights(s, true); sbRender(); } }));
  }
  if (v.errors.length) foot.appendChild(sbEl('span', { class: 'errors', text: v.errors.join(' ') }));
  card.classList.toggle('has-error', v.errors.length > 0);
}

// Equal weights that add up to exactly 100 (the remainder goes to the first book)
function sbFillEqualWeights(s, force) {
  if (!s.books.length) return;
  if (!force && s.books.some(b => b.weight > 0)) return;
  const each = Math.floor(10000 / s.books.length) / 100;
  s.books.forEach(b => { b.weight = each; });
  s.books[0].weight = Math.round((100 - each * (s.books.length - 1)) * 100) / 100;
}

function sbRenderAddSelect() {
  const sel = $('addSet');
  const keep = sel.value;
  sel.textContent = '';
  sel.appendChild(sbEl('option', { value: '', text: 'Sport or league…' }));
  sel.appendChild(sbEl('option', { value: 'All', text: 'All sports & leagues' }));
  const sports = sbEl('optgroup', { label: 'Sports' });
  CNO_SHARP_SPORTS.forEach(sp => sports.appendChild(sbEl('option', { value: sp, text: sp })));
  sel.appendChild(sports);
  CNO_SHARP_SPORTS.forEach(sp => {
    const g = sbEl('optgroup', { label: sp + ' leagues' });
    (CNO_SHARP_LEAGUES[sp] || []).forEach(l => g.appendChild(sbEl('option', { value: l, text: l })));
    sel.appendChild(g);
  });
  sel.value = keep;
  const typeSel = $('addType');
  if (!typeSel.options.length) CNO_SHARP_MARKET_TYPES.forEach(t => typeSel.appendChild(sbEl('option', { value: t.value, text: t.label })));
  sbSyncAddButton();
}

function sbSetExists(key, type, market, except) {
  const m = String(market || '').trim().toLowerCase();
  return sbConfig.sets.some(s => s !== except && s.key.toLowerCase() === String(key).toLowerCase() && s.marketType === type
    && String(s.market || '').trim().toLowerCase() === m);
}

function sbSyncAddButton() {
  const key = $('addSet').value, type = $('addType').value;
  const useMarket = $('addMarketOn').checked;
  const market = useMarket ? $('addMarket').value.trim() : '';
  const exists = key && sbSetExists(key, type, market);
  const needsMarket = useMarket && !market;
  $('addBtn').disabled = !key || exists || needsMarket;
  $('addMsg').textContent = exists ? 'That set already exists.' : (key && needsMarket ? 'Type a market, or uncheck "Specific market".' : '');
  $('addMarketWrap').classList.toggle('off', !useMarket);
  $('addMarket').disabled = !useMarket;
  $('addMarketSearch').disabled = !useMarket || !key;
}

function sbUpdateSaveBar() {
  const json = JSON.stringify(sbClean(sbConfig));
  const dirty = json !== sbSavedJson;
  const errors = sbAllErrors();
  const msg = $('saveMsg');
  $('save').disabled = !dirty || errors > 0;
  $('discard').disabled = !dirty;
  if (errors && dirty) { msg.className = 'msg bad'; msg.textContent = 'Fix the highlighted sets to save.'; }
  else if (dirty) { msg.className = 'msg dirty'; msg.textContent = 'Unsaved changes'; }
  else if (msg.classList.contains('saved')) { /* keep "Saved" showing */ }
  else { msg.className = 'msg'; msg.textContent = errors ? 'Some sets need fixing.' : 'All changes saved.'; }
}

// ---------- actions ----------

function sbSave() {
  if (sbAllErrors()) return;
  const clean = sbClean(sbConfig);
  chrome.storage.local.set({ [CNO_SHARP_CONFIG_KEY]: clean }, () => {
    sbSavedJson = JSON.stringify(clean);
    const msg = $('saveMsg');
    msg.className = 'msg saved';
    msg.textContent = 'Saved!';
    sbUpdateSaveBar();
    setTimeout(() => { if (msg.classList.contains('saved')) { msg.className = 'msg'; sbUpdateSaveBar(); } }, 1800);
  });
}

function sbShowLoadError(text) {
  const n = $('loadNotice');
  n.hidden = !text;
  n.textContent = text || '';
}

function sbInit() {
  const methodSel = $('devigMethod');
  CNO_SHARP_DEVIG_METHODS.forEach(m => methodSel.appendChild(sbEl('option', { value: m.value, text: m.label })));
  methodSel.addEventListener('change', () => { sbConfig.devigMethod = methodSel.value; sbUpdateSaveBar(); });

  $('addSet').addEventListener('change', sbSyncAddButton);
  $('addType').addEventListener('change', sbSyncAddButton);
  $('addMarketOn').addEventListener('change', () => { if (!$('addMarketOn').checked) $('addMarket').value = ''; sbSyncAddButton(); });
  $('addMarket').addEventListener('input', sbSyncAddButton);
  $('addMarketSearch').addEventListener('click', () => {
    const key = $('addSet').value;
    if (key) sbOpenMarketSearch(key, $('addMarket'), sbSyncAddButton);
  });
  $('addBtn').addEventListener('click', () => {
    const key = $('addSet').value, type = $('addType').value;
    const market = $('addMarketOn').checked ? $('addMarket').value.trim() : '';
    if (!key || sbSetExists(key, type, market) || ($('addMarketOn').checked && !market)) return;
    sbConfig.sets.push({ key, marketType: type, market, mode: 'average', books: [] });
    sbConfig = sbNormalize(sbConfig);
    $('addSet').value = '';
    $('addMarketOn').checked = false;
    $('addMarket').value = '';
    sbRender();
  });

  $('save').addEventListener('click', sbSave);
  $('discard').addEventListener('click', () => {
    sbConfig = sbNormalize(JSON.parse(sbSavedJson || 'null'));
    sbRender();
  });

  $('resetDefaults').addEventListener('click', () => {
    if (!confirm('Replace all of your sharp book sets with the defaults? (Nothing is saved until you click Save.)')) return;
    loadSharpDefaults((defaults) => {
      if (!defaults) { sbShowLoadError("Couldn't load the defaults right now. Please try again in a moment."); return; }
      sbShowLoadError('');
      sbConfig = sbNormalize(defaults);
      sbRender();
    });
  });

  window.addEventListener('beforeunload', (e) => {
    if (JSON.stringify(sbClean(sbConfig)) !== sbSavedJson) { e.preventDefault(); e.returnValue = ''; }
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes.customSharpDevig) $('offNotice').hidden = !!changes.customSharpDevig.newValue;
  });

  chrome.storage.local.get({ customSharpDevig: true, [CNO_SHARP_CONFIG_KEY]: null }, (items) => {
    $('offNotice').hidden = !!items.customSharpDevig;
    loadBooksList((books) => {
      sbBooks = books || [];
      const stored = items[CNO_SHARP_CONFIG_KEY];
      if (stored) {
        sbConfig = sbNormalize(stored);
        sbSavedJson = JSON.stringify(sbClean(sbConfig));
        sbRender();
        return;
      }
      // Nothing set up yet: start from the defaults sheet and save them
      loadSharpDefaults((defaults) => {
        if (defaults) {
          sbConfig = sbNormalize(defaults);
          const clean = sbClean(sbConfig);
          chrome.storage.local.set({ [CNO_SHARP_CONFIG_KEY]: clean });
          sbSavedJson = JSON.stringify(clean);
        } else {
          sbShowLoadError("Couldn't load the default sharp books, so you're starting from a blank setup. Use \"Reset to defaults\" to try again.");
          sbConfig = sbNormalize(null);
          sbSavedJson = '';
        }
        sbRender();
      });
    });
  });
}

document.addEventListener('DOMContentLoaded', sbInit);

// ---------- market name search (like the filter panel's 🔍) ----------
// Lists CNO's market names for the set's league or sport (all of them for "All") from the market
// sheets, seen in the last 30 days. Picked names go in as "Name" OR "Name" (exact matches).

const SB_MARKET_SHEETS = {
  sport: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTS09M-p05Qs9ZTzM2VtV5S7g9i9HA3Fw7XqwH_Sv7h8xYwyoixibXoCxPx46Ojxex0l76o5oAEJuWe/pub?gid=0&single=true&output=csv',
  league: 'https://docs.google.com/spreadsheets/d/e/2PACX-1vTS09M-p05Qs9ZTzM2VtV5S7g9i9HA3Fw7XqwH_Sv7h8xYwyoixibXoCxPx46Ojxex0l76o5oAEJuWe/pub?gid=461603785&single=true&output=csv'
};
let sbMarketLists = null; // Promise<{ sport: [{category, market}], league: [...] }>

function sbLoadMarketLists() {
  if (sbMarketLists) return sbMarketLists;
  const cutoff = Date.now() - 30 * 24 * 60 * 60 * 1000;
  const parse = (text) => String(text || '').split(/\r?\n/).slice(1).map(l => parseCsvLine(l)).filter(c => c.length >= 3 && c[0] && c[1])
    .filter(c => { const t = new Date(c[2]).getTime(); return !isFinite(t) || t >= cutoff; })
    .map(c => ({ category: c[0].trim(), market: c[1].trim() }));
  const get = (url) => fetch(url).then(r => (r.ok ? r.text() : '')).catch(() => '');
  sbMarketLists = Promise.all([get(SB_MARKET_SHEETS.sport), get(SB_MARKET_SHEETS.league)])
    .then(([sp, lg]) => ({ sport: parse(sp), league: parse(lg) }));
  return sbMarketLists;
}

function sbOpenMarketSearch(key, targetInput, onChange) {
  const old = document.getElementById('sb-market-modal');
  if (old) old.remove();
  const kind = cnoSharpSetKind(key); // 'all' | 'sport' | 'league'
  const picked = new Set();

  const modal = sbEl('div', { id: 'sb-market-modal', class: 'sb-modal' });
  const box = sbEl('div', { class: 'sb-modal-box' });
  const head = sbEl('div', { class: 'sb-modal-head' }, [
    sbEl('div', null, [
      sbEl('div', { class: 'sb-modal-title', text: '🔍 Market name search' }),
      sbEl('div', { class: 'sb-modal-sub', text: kind === 'all' ? 'All sports' : `Markets for ${key}` })
    ])
  ]);
  const close = () => { modal.remove(); document.removeEventListener('keydown', onKey, true); };
  const x = sbEl('button', { type: 'button', class: 'sb-modal-x', text: '✕', onclick: close });
  head.appendChild(x);
  const search = sbEl('input', { type: 'text', class: 'sb-modal-search', placeholder: 'Type to search markets…' });
  const list = sbEl('div', { class: 'sb-modal-list' }, [sbEl('div', { class: 'empty', text: 'Loading markets…' })]);
  const preview = sbEl('input', { type: 'text', class: 'sb-modal-preview', readonly: true, placeholder: 'Selected markets' });
  const insert = sbEl('button', { type: 'button', class: 'primary', text: 'Insert markets' });
  insert.disabled = true;
  const foot = sbEl('div', { class: 'sb-modal-foot' }, [preview, sbEl('button', { type: 'button', text: 'Cancel', onclick: close }), insert]);
  box.appendChild(head);
  box.appendChild(sbEl('div', { class: 'sb-modal-body' }, [search, list]));
  box.appendChild(foot);
  modal.appendChild(box);
  modal.addEventListener('click', (e) => { if (e.target === modal) close(); });
  const onKey = (e) => { if (e.key === 'Escape') { e.preventDefault(); close(); } };
  document.addEventListener('keydown', onKey, true);
  document.body.appendChild(modal);
  search.focus();

  const syncPreview = () => {
    preview.value = Array.from(picked).map(m => `"${m}"`).join(' OR ');
    insert.disabled = !picked.size;
  };
  insert.addEventListener('click', () => {
    if (!picked.size) return;
    const add = Array.from(picked).map(m => `"${m}"`).join(' OR ');
    const cur = targetInput.value.trim();
    targetInput.value = cur ? `${cur} OR ${add}` : add;
    close();
    if (onChange) onChange();
  });

  let markets = [];
  const render = () => {
    const q = search.value.trim().toLowerCase();
    list.textContent = '';
    const shown = markets.filter(m => !q || m.toLowerCase().includes(q));
    if (!shown.length) { list.appendChild(sbEl('div', { class: 'empty', text: markets.length ? 'No markets match.' : "Couldn't load the market list. You can still type a market." })); return; }
    shown.slice(0, 400).forEach(m => {
      const cb = sbEl('input', { type: 'checkbox' });
      cb.checked = picked.has(m);
      cb.addEventListener('change', () => { if (cb.checked) picked.add(m); else picked.delete(m); syncPreview(); });
      list.appendChild(sbEl('label', { class: 'sb-modal-item' }, [cb, m]));
    });
  };
  search.addEventListener('input', render);
  sbLoadMarketLists().then(({ sport, league }) => {
    const src = kind === 'league' ? league : sport;
    const want = String(key).toLowerCase();
    const rows = kind === 'all' ? src : src.filter(r => r.category.toLowerCase() === want);
    markets = Array.from(new Set(rows.map(r => r.market))).sort((a, b) => a.localeCompare(b));
    render();
  });
}

// ---------- default sets added on an update ----------
// background.js adds new default sets after an update and leaves a note here, with Undo

const SB_ADDED_KEY = 'cno_sharp_defaults_added';

function sbShowAddedNotice() {
  chrome.storage.local.get([SB_ADDED_KEY], (d) => {
    const added = d && d[SB_ADDED_KEY];
    const box = $('addedNotice');
    if (!box) return;
    box.textContent = '';
    box.hidden = !(added && Array.isArray(added.sets) && added.sets.length);
    if (box.hidden) return;
    const n = added.sets.length;
    box.appendChild(sbEl('b', { text: `Added ${n} new default sharp book set${n === 1 ? '' : 's'}${added.version ? ` with version ${added.version}` : ''}` }));
    const acts = sbEl('span', { class: 'acts' });
    acts.appendChild(sbEl('button', { type: 'button', text: 'Undo', onclick: sbUndoAdded }));
    acts.appendChild(sbEl('button', { type: 'button', text: 'Dismiss', onclick: () => chrome.storage.local.remove(SB_ADDED_KEY, sbShowAddedNotice) }));
    box.appendChild(acts);
    box.appendChild(sbEl('ul', null, added.sets.map(s => sbEl('li', { text: cnoSharpSetLabel(s).replace(/ · (Weighted|Average)$/, '') }))));
  });
}

// Takes the added sets back out (only ones still as they were added; edited ones stay)
function sbUndoAdded() {
  chrome.storage.local.get([SB_ADDED_KEY, CNO_SHARP_CONFIG_KEY], (d) => {
    const added = d[SB_ADDED_KEY];
    const stored = d[CNO_SHARP_CONFIG_KEY];
    if (!added || !stored || !Array.isArray(stored.sets)) { chrome.storage.local.remove(SB_ADDED_KEY, sbShowAddedNotice); return; }
    const same = (a, b) => JSON.stringify(sbClean(sbNormalize({ sets: [a] })).sets[0]) === JSON.stringify(sbClean(sbNormalize({ sets: [b] })).sets[0]);
    const next = Object.assign({}, stored, {
      sets: stored.sets.filter(s => !added.sets.some(a => cnoSharpSetId(a) === cnoSharpSetId(s) && same(a, s)))
    });
    chrome.storage.local.set({ [CNO_SHARP_CONFIG_KEY]: next }, () => {
      chrome.storage.local.remove(SB_ADDED_KEY, () => {
        sbConfig = sbNormalize(next);
        sbSavedJson = JSON.stringify(sbClean(sbConfig));
        sbRender();
        sbShowAddedNotice();
      });
    });
  });
}

sbShowAddedNotice();
chrome.storage.onChanged.addListener((changes, area) => { if (area === 'local' && changes[SB_ADDED_KEY]) sbShowAddedNotice(); });
