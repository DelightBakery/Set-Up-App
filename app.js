/* Gear Check — a packing checklist for film & lighting gear.
 * Everything lives on the device in localStorage. No server.
 */
(() => {
  'use strict';

  // ------------------------------------------------------------------
  // Storage
  // ------------------------------------------------------------------
  const APP_VERSION = '6'; // keep in step with VERSION in sw.js
  const STORAGE_KEY = 'gearcheck.v1';
  const UNCATEGORIZED = 'Uncategorized';

  /** @type {{version:number, items:Array, kits:Array, shoots:Array}} */
  let db = load();

  function emptyDb() {
    return { version: 1, items: [], kits: [], shoots: [] };
  }

  function load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return emptyDb();
      return normalize(JSON.parse(raw));
    } catch (e) {
      console.error('Could not load data', e);
      return emptyDb();
    }
  }

  function normalize(d) {
    const out = emptyDb();
    if (!d || typeof d !== 'object') return out;
    out.items = (Array.isArray(d.items) ? d.items : []).map(i => ({
      id: String(i.id || uid()),
      name: String(i.name || '').trim() || 'Unnamed item',
      category: String(i.category || '').trim() || UNCATEGORIZED,
      qty: toQty(i.qty),
      notes: String(i.notes || ''),
    }));
    const ids = new Set(out.items.map(i => i.id));
    const entries = arr => (Array.isArray(arr) ? arr : [])
      .filter(e => e && ids.has(String(e.itemId)))
      .map(e => {
        const qty = toQty(e.qty);
        return { itemId: String(e.itemId), qty, packed: Math.min(qty, Math.max(0, parseInt(e.packed, 10) || 0)) };
      });
    out.kits = (Array.isArray(d.kits) ? d.kits : []).map(k => ({
      id: String(k.id || uid()),
      name: String(k.name || '').trim() || 'Kit',
      items: entries(k.items).map(({ itemId, qty }) => ({ itemId, qty })),
    }));
    out.shoots = (Array.isArray(d.shoots) ? d.shoots : []).map(s => ({
      id: String(s.id || uid()),
      name: String(s.name || '').trim() || 'Shoot',
      date: String(s.date || ''),
      // Optional last day for multi-day shoots; '' means a single day.
      endDate: s.date && s.endDate && String(s.endDate) > String(s.date) ? String(s.endDate) : '',
      items: entries(s.items),
      created: s.created || Date.now(),
    }));
    return out;
  }

  function save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(db));
    } catch (e) {
      toast('Could not save — storage is full or blocked');
    }
  }

  // Ask the browser not to evict our data (helps on iOS home-screen apps).
  if (navigator.storage && navigator.storage.persist) {
    navigator.storage.persist().catch(() => {});
  }

  // ------------------------------------------------------------------
  // Helpers
  // ------------------------------------------------------------------
  function uid() {
    if (window.crypto && crypto.randomUUID) return crypto.randomUUID();
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function toQty(v) {
    const n = parseInt(String(v ?? '').replace(/[^\d-]/g, ''), 10);
    return Number.isFinite(n) && n > 0 ? Math.min(n, 9999) : 1;
  }
  const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const itemById = id => db.items.find(i => i.id === id);
  const kitById = id => db.kits.find(k => k.id === id);
  const shootById = id => db.shoots.find(s => s.id === id);
  const byName = (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base', numeric: true });
  const catSort = (a, b) => (a === UNCATEGORIZED) - (b === UNCATEGORIZED) || a.localeCompare(b, undefined, { sensitivity: 'base' });

  function categories() {
    return [...new Set(db.items.map(i => i.category))].sort(catSort);
  }

  function todayISO() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  }
  function fmtDate(iso) {
    if (!iso) return 'No date';
    const [y, m, d] = iso.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    if (isNaN(date)) return iso;
    return date.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }

  const parseISO = iso => { const [y, m, d] = String(iso).split('-').map(Number); return new Date(y, m - 1, d); };
  const addDaysISO = (iso, n) => {
    const d = parseISO(iso);
    d.setDate(d.getDate() + n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  };
  /** Number of shoot days, counting both ends. */
  function shootDays(s) {
    if (!s.date || !s.endDate) return 1;
    return Math.round((parseISO(s.endDate) - parseISO(s.date)) / 86400000) + 1;
  }
  const shootLastDay = s => s.endDate || s.date;
  /** "Thu, Nov 12, 2026" or "Thu, Nov 12 – Sat, Nov 14, 2026 (3 days)" */
  function fmtShootDates(s, { days = true } = {}) {
    if (!s.date) return 'No date';
    if (!s.endDate) return fmtDate(s.date);
    const a = parseISO(s.date), b = parseISO(s.endDate);
    if (isNaN(a) || isNaN(b)) return `${s.date} – ${s.endDate}`;
    const sameYear = a.getFullYear() === b.getFullYear();
    const start = a.toLocaleDateString(undefined, sameYear
      ? { weekday: 'short', day: 'numeric', month: 'short' }
      : { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    return `${start} – ${fmtDate(s.endDate)}${days ? ` (${shootDays(s)} days)` : ''}`;
  }
  /** "Day 2 of 3" while a multi-day shoot is under way, else ''. */
  function shootDayLabel(s) {
    if (!s.endDate) return '';
    const today = todayISO();
    if (today < s.date || today > s.endDate) return '';
    return `Day ${Math.round((parseISO(today) - parseISO(s.date)) / 86400000) + 1} of ${shootDays(s)}`;
  }

  function progress(entries) {
    let need = 0, packed = 0;
    for (const e of entries) { need += e.qty; packed += e.packed; }
    return { need, packed, pct: need ? Math.round((packed / need) * 100) : 0, done: need > 0 && packed >= need };
  }

  let toastTimer;
  function toast(msg) {
    const t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.classList.remove('show'), 2200);
  }

  function buzz() {
    if (navigator.vibrate) navigator.vibrate(10);
  }

  // ------------------------------------------------------------------
  // Dialog (bottom sheet)
  // ------------------------------------------------------------------
  const dlg = $('#dlg');
  function openSheet(html, onMount) {
    dlg.innerHTML = `<div class="dlg-inner">${html}</div>`;
    if (!dlg.open) dlg.showModal();
    onMount && onMount(dlg);
  }
  function closeSheet() { if (dlg.open) dlg.close(); }
  dlg.addEventListener('click', e => {
    if (e.target === dlg) closeSheet(); // tap on backdrop
    if (e.target.closest('[data-close]')) closeSheet();
  });

  function confirmSheet(title, message, okLabel, onOk, danger = true) {
    openSheet(`
      <h2>${esc(title)}</h2>
      <p>${esc(message)}</p>
      <div class="btn-row">
        <button class="btn" data-close>Cancel</button>
        <button class="btn ${danger ? 'danger' : 'primary'}" id="okBtn">${esc(okLabel)}</button>
      </div>`, d => {
      $('#okBtn', d).onclick = () => { closeSheet(); onOk(); };
    });
  }

  /** Action menu: list of {label, fn, danger} */
  function menuSheet(title, actions) {
    openSheet(`
      ${title ? `<h2>${esc(title)}</h2>` : ''}
      <div class="card menu"><ul class="list">
        ${actions.map((a, i) => `<li><button class="row ${a.danger ? 'danger' : ''}" data-i="${i}">${esc(a.label)}</button></li>`).join('')}
      </ul></div>
      <div class="btn-row"><button class="btn" data-close>Cancel</button></div>`, d => {
      d.querySelectorAll('[data-i]').forEach(b => b.onclick = () => {
        const a = actions[+b.dataset.i];
        closeSheet();
        a.fn();
      });
    });
  }

  // ------------------------------------------------------------------
  // Router
  // ------------------------------------------------------------------
  const view = $('#view');
  const titleEl = $('#title');
  const backBtn = $('#backBtn');
  const topActions = $('#topActions');
  let backTarget = null;

  backBtn.onclick = () => { if (backTarget) location.hash = backTarget; };

  function setChrome({ title, back = null, tab, actions = '' }) {
    titleEl.textContent = title;
    document.title = title === 'Gear Check' ? title : `${title} · Gear Check`;
    backTarget = back;
    backBtn.hidden = !back;
    topActions.innerHTML = actions;
    document.querySelectorAll('.tabbar a').forEach(a => a.classList.toggle('active', a.dataset.tab === tab));
  }

  function route() {
    closeSheet();
    const parts = location.hash.replace(/^#\/?/, '').split('/').filter(Boolean);
    const [page, id, sub] = parts;
    view.onclick = null;
    view.oninput = null;
    switch (page) {
      case 'shoot': {
        const s = shootById(id);
        if (!s) return go('#/shoots');
        return sub === 'add' ? renderPicker('shoot', s) : renderShoot(s);
      }
      case 'kit': {
        const k = kitById(id);
        if (!k) return go('#/kits');
        return sub === 'add' ? renderPicker('kit', k) : renderKit(k);
      }
      case 'gear': return renderGear();
      case 'kits': return renderKits();
      case 'backup': return renderBackup();
      case 'shoots':
      default: return renderShoots();
    }
  }
  function go(hash) {
    if (location.hash === hash) route(); else location.hash = hash;
  }
  // Re-render current view without resetting scroll position.
  function refresh() {
    const y = window.scrollY;
    route();
    window.scrollTo(0, y);
  }
  window.addEventListener('hashchange', () => { route(); window.scrollTo(0, 0); });

  // ------------------------------------------------------------------
  // Shoots list
  // ------------------------------------------------------------------
  function renderShoots() {
    setChrome({ title: 'Shoots', tab: 'shoots' });
    const today = todayISO();
    const upcoming = db.shoots.filter(s => !s.date || shootLastDay(s) >= today)
      .sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'));
    const past = db.shoots.filter(s => s.date && shootLastDay(s) < today)
      .sort((a, b) => shootLastDay(b).localeCompare(shootLastDay(a)));

    const rowHtml = s => {
      const p = progress(s.items);
      const status = !s.items.length ? '<span class="pill">Empty</span>'
        : p.done ? '<span class="pill done">✓ Packed</span>'
        : `<span class="pill">${p.pct}%</span>`;
      return `<li><a class="row" href="#/shoot/${s.id}">
        <div class="grow">
          <div class="name">${esc(s.name)}</div>
          <div class="sub">${esc(fmtShootDates(s))}${shootDayLabel(s) ? ` · <strong>${shootDayLabel(s)}</strong>` : ''} · ${s.items.length} item${s.items.length === 1 ? '' : 's'}</div>
          ${s.items.length ? `<div class="progress sm ${p.done ? 'done' : ''}"><div style="width:${p.pct}%"></div></div>` : ''}
        </div>${status}<span class="chev">›</span></a></li>`;
    };

    let html = '';
    if (!db.shoots.length) {
      html = `<div class="empty">
        <p><strong>No shoots yet.</strong></p>
        <p>${db.items.length ? 'Create a shoot, then add the gear you need.' : 'Start by adding your gear (or importing a CSV) in the Gear tab, then create a shoot.'}</p>
        ${db.items.length ? '' : '<a class="btn" href="#/gear">Go to Gear</a>'}
      </div>`;
    } else {
      if (upcoming.length) html += `<div class="section-title">Upcoming</div><div class="card"><ul class="list">${upcoming.map(rowHtml).join('')}</ul></div>`;
      if (past.length) html += `<div class="section-title">Past</div><div class="card"><ul class="list">${past.map(rowHtml).join('')}</ul></div>`;
    }
    view.className = 'has-fab';
    view.innerHTML = html + `<button class="fab" id="newShoot">+ New shoot</button>`;
    $('#newShoot').onclick = () => shootForm();
  }

  function shootForm(shoot) {
    const isNew = !shoot;
    openSheet(`
      <h2>${isNew ? 'New shoot' : 'Edit shoot'}</h2>
      <form id="f">
        <label class="field"><span>Name</span><input name="name" required autocomplete="off" placeholder="e.g. Acme interview" value="${esc(shoot?.name || '')}"></label>
        <label class="check-line"><input type="checkbox" id="multiDay" ${shoot?.endDate ? 'checked' : ''}> Multi-day shoot</label>
        <div class="field-row">
          <label class="field"><span id="startLabel">${shoot?.endDate ? 'First day' : 'Date'}</span><input name="date" type="date" required value="${esc(shoot?.date || todayISO())}"></label>
          <label class="field" id="endField" ${shoot?.endDate ? '' : 'hidden'}><span>Last day</span><input name="endDate" type="date" value="${esc(shoot?.endDate || '')}"></label>
        </div>
        <p class="hint" id="daysHint" style="margin-top:-6px !important"></p>
        <div class="btn-row">
          <button type="button" class="btn" data-close>Cancel</button>
          <button class="btn primary">${isNew ? 'Create' : 'Save'}</button>
        </div>
      </form>`, d => {
      const f = $('#f', d);
      const multi = $('#multiDay', d), endField = $('#endField', d), hint = $('#daysHint', d);
      const start = f.elements.date, end = f.elements.endDate;
      const sync = () => {
        endField.hidden = !multi.checked;
        $('#startLabel', d).textContent = multi.checked ? 'First day' : 'Date';
        if (start.value) end.min = start.value;
        // Keep the range sensible: default to a 2-day shoot, never end before it starts.
        if (multi.checked && start.value && (!end.value || end.value <= start.value)) end.value = addDaysISO(start.value, 1);
        const preview = { date: start.value, endDate: multi.checked && end.value > start.value ? end.value : '' };
        hint.textContent = preview.endDate ? fmtShootDates(preview) : '';
        hint.hidden = !preview.endDate;
      };
      multi.onchange = sync;
      start.onchange = sync;
      end.onchange = sync;
      sync();
      const datesFromForm = () => ({
        date: start.value,
        endDate: multi.checked && start.value && end.value > start.value ? end.value : '',
      });
      if (isNew) setTimeout(() => f.elements.name.focus(), 50);
      f.onsubmit = e => {
        e.preventDefault();
        const name = f.elements.name.value.trim();
        if (!name) return;
        if (isNew) {
          const s = { id: uid(), name, ...datesFromForm(), items: [], created: Date.now() };
          db.shoots.push(s);
          save();
          closeSheet();
          go(db.items.length ? `#/shoot/${s.id}/add` : `#/shoot/${s.id}`);
        } else {
          shoot.name = name;
          Object.assign(shoot, datesFromForm());
          save();
          closeSheet();
          refresh();
        }
      };
    });
  }

  // ------------------------------------------------------------------
  // Shoot: packing checklist
  // ------------------------------------------------------------------
  let hidePacked = false;

  function renderShoot(s) {
    setChrome({
      title: s.name, back: '#/shoots', tab: 'shoots',
      actions: `<button class="icon-btn" id="shareBtn" aria-label="Email or share list">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3.5 6.5l8.5 6.5 8.5-6.5"/></svg></button>
        <button class="icon-btn" id="moreBtn" aria-label="More actions">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg></button>`,
    });
    $('#moreBtn').onclick = () => shootMenu(s);
    $('#shareBtn').onclick = () => shareShootSheet(s);

    const p = progress(s.items);
    let html = '';

    if (p.done) {
      html += `<div class="all-done"><strong>✓ Everything is in the car</strong>All ${p.need} piece${p.need === 1 ? '' : 's'} packed. Have a great shoot!</div>`;
    }

    html += `<div class="card summary">
      <div class="big">${p.packed} <span style="font-size:20px;color:var(--muted);font-weight:700">of ${p.need} packed</span></div>
      <div class="meta">${esc(fmtShootDates(s))}${shootDayLabel(s) ? ` · <strong>${shootDayLabel(s)}</strong>` : ''} · ${s.items.length} line item${s.items.length === 1 ? '' : 's'}${p.need ? ` · ${p.need - p.packed} to go` : ''}</div>
      <div class="progress ${p.done ? 'done' : ''}"><div style="width:${p.pct}%"></div></div>
      ${s.items.length ? `<label class="check-line" style="margin-top:8px"><input type="checkbox" id="hidePacked" ${hidePacked ? 'checked' : ''}> Hide packed items</label>` : ''}
    </div>`;

    if (!s.items.length) {
      html += `<div class="empty"><p>No gear on this shoot yet.</p></div>`;
    } else {
      // group by category
      const groups = new Map();
      for (const e of s.items) {
        const it = itemById(e.itemId);
        if (!it) continue;
        if (!groups.has(it.category)) groups.set(it.category, []);
        groups.get(it.category).push({ e, it });
      }
      for (const cat of [...groups.keys()].sort(catSort)) {
        const rows = groups.get(cat).sort((a, b) => byName(a.it, b.it));
        const gp = progress(rows.map(r => r.e));
        const visible = hidePacked ? rows.filter(r => r.e.packed < r.e.qty) : rows;
        html += `<div class="group-head ${gp.done ? 'done' : ''}"><span>${esc(cat)}</span><span>${gp.done ? '✓ ' : ''}${gp.packed}/${gp.need}</span></div>`;
        if (!visible.length) continue;
        html += `<div class="card"><ul class="list">${visible.map(({ e, it }) => packRow(e, it)).join('')}</ul></div>`;
      }
    }

    view.className = 'has-fab';
    view.innerHTML = html + `<button class="fab" id="addGear">+ Add gear</button>`;
    $('#addGear').onclick = () => go(`#/shoot/${s.id}/add`);
    const hp = $('#hidePacked');
    if (hp) hp.onchange = () => { hidePacked = hp.checked; refresh(); };

    view.onclick = ev => {
      const minus = ev.target.closest('[data-minus]');
      const row = ev.target.closest('[data-pack]');
      const id = (minus || row)?.dataset.minus || row?.dataset.pack;
      if (!id) return;
      const e = s.items.find(x => x.itemId === id);
      if (!e) return;
      const wasDone = progress(s.items).done;
      if (minus) {
        e.packed = Math.max(0, e.packed - 1);
      } else {
        // Tap = pack one more. When full, a tap unpacks the line.
        e.packed = e.packed < e.qty ? e.packed + 1 : 0;
      }
      buzz();
      save();
      refresh();
      if (!wasDone && progress(s.items).done) {
        toast('🎬 All packed!');
        if (navigator.vibrate) navigator.vibrate([30, 60, 30]);
      }
    };
  }

  function packRow(e, it) {
    const full = e.packed >= e.qty;
    const partial = e.packed > 0 && !full;
    const pct = Math.round((e.packed / e.qty) * 100);
    const short = e.qty > it.qty ? `<div class="short">Need ${e.qty}, you own ${it.qty}</div>` : '';
    return `<li class="pack-row ${full ? 'packed' : ''}">
      <button class="row" data-pack="${it.id}" aria-label="${esc(it.name)}: ${e.packed} of ${e.qty} packed">
        <span class="box ${partial ? 'partial' : ''}" style="--p:${pct}%"><svg viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg></span>
        <span class="grow">
          <span class="name">${esc(it.name)}</span>
          ${it.notes ? `<div class="notes">${esc(it.notes)}</div>` : ''}
          ${short}
        </span>
        ${e.qty > 1 ? `<span class="count">${e.packed} of ${e.qty}</span>` : ''}
      </button>
      ${e.qty > 1 && e.packed > 0 ? `<button class="minus" data-minus="${it.id}" aria-label="Unpack one">−</button>` : ''}
    </li>`;
  }

  function shootMenu(s) {
    menuSheet(s.name, [
      { label: 'Add or change gear', fn: () => go(`#/shoot/${s.id}/add`) },
      { label: 'Email or share list', fn: () => shareShootSheet(s) },
      { label: 'Edit name & date', fn: () => shootForm(s) },
      { label: 'Reset all checkmarks', fn: () => confirmSheet('Reset checkmarks?', 'Every item on this shoot will be marked as not packed.', 'Reset', () => {
        s.items.forEach(e => { e.packed = 0; });
        save(); refresh(); toast('Checkmarks reset');
      }) },
      { label: 'Duplicate shoot', fn: () => {
        const copy = { id: uid(), name: `${s.name} (copy)`, date: todayISO(), endDate: s.endDate ? addDaysISO(todayISO(), shootDays(s) - 1) : '', items: s.items.map(e => ({ itemId: e.itemId, qty: e.qty, packed: 0 })), created: Date.now() };
        db.shoots.push(copy); save(); toast('Shoot duplicated'); go(`#/shoot/${copy.id}`);
      } },
      { label: 'Save gear as a kit', fn: () => {
        if (!s.items.length) return toast('Add some gear first');
        kitNameForm(name => {
          const k = { id: uid(), name, items: s.items.map(e => ({ itemId: e.itemId, qty: e.qty })) };
          db.kits.push(k); save(); toast(`Kit “${name}” saved`);
        }, s.name);
      } },
      { label: 'Delete shoot', danger: true, fn: () => confirmSheet('Delete shoot?', `“${s.name}” will be removed. Your gear list is not affected.`, 'Delete', () => {
        db.shoots = db.shoots.filter(x => x !== s); save(); go('#/shoots');
      }) },
    ]);
  }


  // ------------------------------------------------------------------
  // Email / share a shoot's list
  // ------------------------------------------------------------------
  const SHARE_PREFS_KEY = 'gearcheck.sharePrefs';
  const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent)
    || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  function loadSharePrefs() {
    try {
      return { format: 'list', notes: true, to: '', ...JSON.parse(localStorage.getItem(SHARE_PREFS_KEY) || '{}') };
    } catch { return { format: 'list', notes: true, to: '' }; }
  }
  function saveSharePrefs(p) {
    try { localStorage.setItem(SHARE_PREFS_KEY, JSON.stringify(p)); } catch { /* ignore */ }
  }

  /** Plain-text version of a shoot, formatted to read well in any email app.
   *  format: 'list' (gear + quantities), 'checklist' (with packed status), 'todo' (only what's left to pack) */
  function shootAsText(s, { format = 'list', notes = true } = {}) {
    const p = progress(s.items);
    const rows = s.items.map(e => ({ e, it: itemById(e.itemId) })).filter(r => r.it)
      .filter(r => format !== 'todo' || r.e.packed < r.e.qty);
    const pieces = rows.reduce((n, r) => n + (format === 'todo' ? r.e.qty - r.e.packed : r.e.qty), 0);

    const lines = [];
    lines.push(format === 'todo' ? `Still to pack: ${s.name}` : `Gear list: ${s.name}`);
    if (s.date) lines.push(fmtShootDates(s));
    if (format === 'checklist') lines.push(`Packed ${p.packed} of ${p.need}${p.done ? ' (all packed)' : ''}`);
    lines.push(`${rows.length} item${rows.length === 1 ? '' : 's'}, ${pieces} piece${pieces === 1 ? '' : 's'}`);

    if (!rows.length) {
      lines.push('', format === 'todo' ? 'Everything is packed.' : 'No gear on this shoot yet.');
      return lines.join('\n');
    }

    const groups = new Map();
    for (const r of rows) {
      if (!groups.has(r.it.category)) groups.set(r.it.category, []);
      groups.get(r.it.category).push(r);
    }
    for (const cat of [...groups.keys()].sort(catSort)) {
      const g = groups.get(cat).sort((a, b) => byName(a.it, b.it));
      lines.push('', cat.toUpperCase());
      for (const { e, it } of g) {
        let line;
        if (format === 'checklist') {
          const full = e.packed >= e.qty;
          line = `${full ? '[x]' : '[ ]'} ${it.name}`;
          if (e.qty > 1) line += ` (${e.packed} of ${e.qty} packed)`;
        } else {
          const n = format === 'todo' ? e.qty - e.packed : e.qty;
          line = `- ${it.name}${n > 1 ? ` x${n}` : ''}`;
        }
        lines.push(line);
        if (notes && it.notes) lines.push(`    Note: ${it.notes.replace(/\s*\n\s*/g, '; ')}`);
      }
    }
    return lines.join('\n');
  }

  async function copyText(text, fallbackEl) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      if (!fallbackEl) return false;
      fallbackEl.focus();
      fallbackEl.select();
      fallbackEl.setSelectionRange(0, text.length);
      try { return document.execCommand('copy'); } catch { return false; }
    }
  }

  function shareShootSheet(s) {
    const prefs = loadSharePrefs();
    const canShare = !!navigator.share;
    const formats = [['list', 'Gear list'], ['checklist', 'With checkmarks'], ['todo', 'Still to pack']];
    openSheet(`
      <h2>Email or share list</h2>
      <div class="chips" style="padding-top:0" id="fmt">
        ${formats.map(([v, l]) => `<button type="button" class="chip ${prefs.format === v ? 'on' : ''}" data-fmt="${v}">${l}</button>`).join('')}
      </div>
      <label class="check-line"><input type="checkbox" id="incNotes" ${prefs.notes ? 'checked' : ''}> Include item notes</label>
      <label class="field"><span>Send to (optional)</span>
        <input id="to" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="name@example.com" value="${esc(prefs.to)}"></label>
      <label class="field"><span>Message: you can edit it before sending</span>
        <textarea id="body" class="mono" rows="12"></textarea></label>
      <div class="stack">
        <button type="button" class="btn primary block" id="gmailBtn">Open in Gmail</button>
        ${IS_IOS ? '<p class="hint">Copies the list and opens a new Gmail email. Tap the message body and choose <strong>Paste</strong>; the line breaks stay intact.</p>' : ''}
        <button type="button" class="btn block" id="mailBtn">Open in Mail</button>
        <div class="btn-row" style="margin-top:10px">
          <button type="button" class="btn" id="copyBtn">Copy text</button>
          ${canShare ? '<button type="button" class="btn" id="shareSys">Share…</button>' : ''}
        </div>
        <button type="button" class="btn block" data-close>Close</button>
      </div>`, d => {
      const body = $('#body', d);
      const to = $('#to', d);
      const subject = () => `${prefs.format === 'todo' ? 'Still to pack' : 'Gear list'}: ${s.name}${s.date ? ` (${fmtShootDates(s, { days: false })})` : ''}`;
      const regen = () => { body.value = shootAsText(s, prefs); };
      regen();

      $('#fmt', d).onclick = ev => {
        const b = ev.target.closest('[data-fmt]');
        if (!b) return;
        prefs.format = b.dataset.fmt;
        d.querySelectorAll('[data-fmt]').forEach(c => c.classList.toggle('on', c === b));
        saveSharePrefs(prefs);
        regen();
      };
      $('#incNotes', d).onchange = ev => { prefs.notes = ev.target.checked; saveSharePrefs(prefs); regen(); };
      to.onchange = () => { prefs.to = to.value.trim(); saveSharePrefs(prefs); };

      const recipientList = () => {
        prefs.to = to.value.trim();
        saveSharePrefs(prefs);
        return prefs.to.split(/[\s,;]+/).filter(Boolean);
      };

      // Gmail web compose: keeps line breaks, prefilled with everything.
      const gmailWebUrl = () => 'https://mail.google.com/mail/?view=cm&fs=1'
        + `&to=${encodeURIComponent(recipientList().join(','))}`
        + `&su=${encodeURIComponent(subject())}`
        + `&body=${encodeURIComponent(body.value)}`;

      $('#gmailBtn', d).onclick = async () => {
        const list = recipientList();
        if (!IS_IOS) {
          window.open(gmailWebUrl(), '_blank', 'noopener');
          return;
        }
        // The Gmail iPhone app drops line breaks from text handed to it by
        // other apps, but pasting keeps them. So copy the list first, then
        // open a new Gmail email with just the recipient and subject filled in.
        const copied = await copyText(body.value, body);
        toast(copied ? 'List copied: paste it into the Gmail message' : 'Copy the text manually, then paste it into Gmail');
        const appUrl = `googlegmail:///co?to=${encodeURIComponent(list.join(','))}&subject=${encodeURIComponent(subject())}`;
        // If the app switch (or iOS's "Open in Gmail?" prompt) takes focus, we left.
        let left = false;
        const onLeave = () => { left = true; };
        const onVis = () => { if (document.visibilityState === 'hidden') left = true; };
        document.addEventListener('visibilitychange', onVis);
        window.addEventListener('blur', onLeave);
        window.addEventListener('pagehide', onLeave);
        setTimeout(() => { location.href = appUrl; }, copied ? 150 : 600);
        // Gmail app not installed? Fall back to Gmail on the web.
        setTimeout(() => {
          document.removeEventListener('visibilitychange', onVis);
          window.removeEventListener('blur', onLeave);
          window.removeEventListener('pagehide', onLeave);
          if (!left && document.visibilityState === 'visible') window.open(gmailWebUrl(), '_blank');
        }, 2500);
      };

      $('#mailBtn', d).onclick = () => {
        const recipients = recipientList().map(a => encodeURIComponent(a).replace(/%40/g, '@')).join(',');
        const enc = v => encodeURIComponent(v.replace(/\r?\n/g, '\r\n'));
        const url = `mailto:${recipients}?subject=${enc(subject())}&body=${enc(body.value)}`;
        if (url.length > 8000) toast('Long list: if Mail cuts it off, use Copy text instead');
        location.href = url;
      };
      $('#copyBtn', d).onclick = async () => {
        toast(await copyText(body.value, body) ? 'Copied: paste it into your email' : 'Select the text and copy it manually');
      };
      const sh = $('#shareSys', d);
      if (sh) sh.onclick = async () => {
        try { await navigator.share({ title: subject(), text: body.value }); }
        catch (e) { if (e && e.name !== 'AbortError') toast('Sharing failed: try Copy text'); }
      };
    });
  }

  // ------------------------------------------------------------------
  // Quick-add picker (for shoots and kits)
  // ------------------------------------------------------------------
  const pickerState = { q: '', cat: '' };

  function renderPicker(type, target) {
    const backHash = `#/${type}/${target.id}`;
    setChrome({
      title: type === 'shoot' ? 'Add gear' : `Add to kit`,
      back: backHash, tab: type === 'shoot' ? 'shoots' : 'kits',
      actions: `<button class="icon-btn" id="doneBtn">Done</button>`,
    });
    $('#doneBtn').onclick = () => go(backHash);

    if (!db.items.length) {
      view.className = '';
      view.innerHTML = `<div class="empty"><p><strong>Your gear list is empty.</strong></p><p>Add items or import a CSV first.</p><a class="btn primary" href="#/gear">Go to Gear</a></div>`;
      return;
    }

    const cats = categories();
    if (pickerState.cat && !cats.includes(pickerState.cat)) pickerState.cat = '';

    const kitsHtml = type === 'shoot' && db.kits.length ? `
      <div class="section-title">Kits — tap to add all</div>
      <div class="chips" style="padding-top:0">${db.kits.slice().sort(byName).map(k => `<button class="chip" data-kit="${k.id}">+ ${esc(k.name)} <span style="opacity:.6">(${k.items.length})</span></button>`).join('')}</div>` : '';

    view.className = '';
    view.innerHTML = `
      <div class="sticky-tools">
        <input class="search" id="q" type="search" placeholder="Search gear…" autocomplete="off" autocorrect="off" spellcheck="false" value="${esc(pickerState.q)}">
        <div class="chips" id="cats">
          <button class="chip ${!pickerState.cat ? 'on' : ''}" data-cat="">All</button>
          <button class="chip ${pickerState.cat === '__in' ? 'on' : ''}" data-cat="__in">Added (<span id="addedCount">${target.items.length}</span>)</button>
          ${cats.map(c => `<button class="chip ${pickerState.cat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
      </div>
      ${kitsHtml}
      <div id="results"></div>`;

    const drawResults = () => {
      const q = pickerState.q.trim().toLowerCase();
      const inTarget = new Map(target.items.map(e => [e.itemId, e]));
      let items = db.items.filter(i =>
        (!q || i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q) || i.notes.toLowerCase().includes(q)) &&
        (!pickerState.cat || (pickerState.cat === '__in' ? inTarget.has(i.id) : i.category === pickerState.cat)));

      const groups = new Map();
      for (const it of items) {
        if (!groups.has(it.category)) groups.set(it.category, []);
        groups.get(it.category).push(it);
      }
      let html = '';
      for (const cat of [...groups.keys()].sort(catSort)) {
        html += `<div class="section-title">${esc(cat)}</div><div class="card"><ul class="list">`;
        for (const it of groups.get(cat).sort(byName)) {
          const e = inTarget.get(it.id);
          html += `<li class="row" style="cursor:default">
            <div class="grow">
              <div class="name">${esc(it.name)}</div>
              <div class="sub">Own ${it.qty}${e && e.qty > it.qty ? ` · <span class="short">over by ${e.qty - it.qty}</span>` : ''}</div>
            </div>
            ${e ? `<div class="stepper">
                <button data-dec="${it.id}" aria-label="One less">−</button>
                <span class="val">${e.qty}</span>
                <button data-inc="${it.id}" aria-label="One more">+</button>
              </div>`
              : `<button class="add-btn" data-inc="${it.id}" aria-label="Add ${esc(it.name)}">+</button>`}
          </li>`;
        }
        html += `</ul></div>`;
      }
      if (!items.length) html = `<div class="empty"><p>No matching gear.</p>${q ? `<button class="btn" id="quickCreate">+ Create “${esc(pickerState.q.trim())}”</button>` : ''}</div>`;
      $('#results').innerHTML = html;
      $('#addedCount').textContent = target.items.length;
      const qc = $('#quickCreate');
      if (qc) qc.onclick = () => itemForm(null, { name: pickerState.q.trim(), category: pickerState.cat && pickerState.cat !== '__in' ? pickerState.cat : '' }, it => {
        changeQty(it.id, +1); pickerState.q = ''; refresh();
      });
    };

    const changeQty = (itemId, delta) => {
      let e = target.items.find(x => x.itemId === itemId);
      if (!e && delta > 0) {
        e = type === 'shoot' ? { itemId, qty: 0, packed: 0 } : { itemId, qty: 0 };
        target.items.push(e);
      }
      if (!e) return;
      e.qty += delta;
      if (e.qty <= 0) target.items = target.items.filter(x => x !== e);
      else if ('packed' in e) e.packed = Math.min(e.packed, e.qty);
      save();
    };

    drawResults();

    const qEl = $('#q');
    qEl.oninput = () => { pickerState.q = qEl.value; drawResults(); };

    view.onclick = ev => {
      const t = ev.target;
      const catBtn = t.closest('[data-cat]');
      if (catBtn) {
        pickerState.cat = catBtn.dataset.cat;
        view.querySelectorAll('#cats .chip').forEach(c => c.classList.toggle('on', c === catBtn));
        return drawResults();
      }
      const inc = t.closest('[data-inc]');
      const dec = t.closest('[data-dec]');
      if (inc || dec) {
        changeQty((inc || dec).dataset.inc || dec.dataset.dec, inc ? 1 : -1);
        buzz();
        return drawResults();
      }
      const kitBtn = t.closest('[data-kit]');
      if (kitBtn) {
        const k = kitById(kitBtn.dataset.kit);
        if (!k) return;
        for (const ke of k.items) changeQty(ke.itemId, ke.qty);
        buzz();
        toast(`Added kit “${k.name}”`);
        return drawResults();
      }
    };
  }

  // ------------------------------------------------------------------
  // Gear (master list)
  // ------------------------------------------------------------------
  const gearState = { q: '', cat: '' };

  function renderGear() {
    setChrome({
      title: 'Gear', tab: 'gear',
      actions: `<button class="icon-btn" id="importBtn">Import</button>`,
    });
    $('#importBtn').onclick = () => csvImportSheet();

    if (!db.items.length) {
      view.className = 'has-fab';
      view.innerHTML = `<div class="empty">
        <p><strong>No gear yet.</strong></p>
        <p>Add items one by one, or import your list from a Google Sheets CSV.</p>
        <div class="stack"><button class="btn primary block" id="imp">Import CSV</button></div>
      </div><button class="fab" id="newItem">+ Add item</button>`;
      $('#imp').onclick = () => csvImportSheet();
      $('#newItem').onclick = () => itemForm();
      return;
    }

    const cats = categories();
    if (gearState.cat && !cats.includes(gearState.cat)) gearState.cat = '';
    const total = db.items.reduce((n, i) => n + i.qty, 0);

    view.className = 'has-fab';
    view.innerHTML = `
      <div class="sticky-tools">
        <input class="search" id="q" type="search" placeholder="Search ${db.items.length} items…" autocomplete="off" value="${esc(gearState.q)}">
        <div class="chips" id="cats">
          <button class="chip ${!gearState.cat ? 'on' : ''}" data-cat="">All</button>
          ${cats.map(c => `<button class="chip ${gearState.cat === c ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>
      </div>
      <div id="results"></div>
      <p class="sub" style="text-align:center;color:var(--muted);font-size:14px">${db.items.length} items · ${total} pieces · ${cats.length} categories</p>
      <button class="fab" id="newItem">+ Add item</button>`;

    const draw = () => {
      const q = gearState.q.trim().toLowerCase();
      const items = db.items.filter(i =>
        (!q || i.name.toLowerCase().includes(q) || i.category.toLowerCase().includes(q) || i.notes.toLowerCase().includes(q)) &&
        (!gearState.cat || i.category === gearState.cat));
      const groups = new Map();
      for (const it of items) {
        if (!groups.has(it.category)) groups.set(it.category, []);
        groups.get(it.category).push(it);
      }
      let html = '';
      for (const cat of [...groups.keys()].sort(catSort)) {
        html += `<div class="section-title"><span>${esc(cat)}</span><span>${groups.get(cat).length}</span></div><div class="card"><ul class="list">`;
        html += groups.get(cat).sort(byName).map(it => `<li><button class="row" data-edit="${it.id}">
          <div class="grow"><div class="name">${esc(it.name)}</div>${it.notes ? `<div class="sub">${esc(it.notes)}</div>` : ''}</div>
          <span class="pill">×${it.qty}</span><span class="chev">›</span></button></li>`).join('');
        html += `</ul></div>`;
      }
      $('#results').innerHTML = html || `<div class="empty"><p>No matching gear.</p></div>`;
    };
    draw();

    const qEl = $('#q');
    qEl.oninput = () => { gearState.q = qEl.value; draw(); };
    $('#newItem').onclick = () => itemForm(null, { category: gearState.cat });
    view.onclick = ev => {
      const catBtn = ev.target.closest('[data-cat]');
      if (catBtn) {
        gearState.cat = catBtn.dataset.cat;
        view.querySelectorAll('#cats .chip').forEach(c => c.classList.toggle('on', c === catBtn));
        return draw();
      }
      const ed = ev.target.closest('[data-edit]');
      if (ed) itemForm(itemById(ed.dataset.edit));
    };
  }

  function itemForm(item, defaults = {}, onCreated) {
    const isNew = !item;
    const v = item || { name: defaults.name || '', category: defaults.category || '', qty: 1, notes: '' };
    const cats = categories();
    openSheet(`
      <h2>${isNew ? 'Add item' : 'Edit item'}</h2>
      <form id="f">
        <label class="field"><span>Name</span><input name="name" required autocomplete="off" placeholder="e.g. C-stand" value="${esc(v.name)}"></label>
        <div class="field-row">
          <label class="field" style="flex:2"><span>Category</span><input name="category" list="catList" autocomplete="off" placeholder="e.g. Grip" value="${esc(v.category === UNCATEGORIZED ? '' : v.category)}"></label>
          <label class="field" style="flex:1"><span>Quantity</span><input name="qty" type="number" inputmode="numeric" min="1" step="1" value="${v.qty}"></label>
        </div>
        <datalist id="catList">${cats.filter(c => c !== UNCATEGORIZED).map(c => `<option value="${esc(c)}">`).join('')}</datalist>
        <label class="field"><span>Notes (optional)</span><textarea name="notes" placeholder="e.g. Pack 2 spare batteries + D-tap cable">${esc(v.notes)}</textarea></label>
        <div class="btn-row">
          <button type="button" class="btn" data-close>Cancel</button>
          <button class="btn primary">${isNew ? 'Add' : 'Save'}</button>
        </div>
        ${isNew ? `<button type="submit" class="btn block" style="margin-top:10px" name="another" value="1">Add &amp; add another</button>`
          : `<button type="button" class="btn danger block" style="margin-top:10px" id="del">Delete item</button>`}
      </form>`, d => {
      const f = $('#f', d);
      if (isNew) setTimeout(() => f.elements.name.focus(), 50);
      f.onsubmit = e => {
        e.preventDefault();
        const name = f.elements.name.value.trim();
        if (!name) return;
        const data = {
          name,
          category: f.category.value.trim() || UNCATEGORIZED,
          qty: toQty(f.qty.value),
          notes: f.notes.value.trim(),
        };
        if (isNew) {
          const it = { id: uid(), ...data };
          db.items.push(it);
          save();
          if (e.submitter && e.submitter.name === 'another') {
            toast(`Added ${name}`);
            itemForm(null, { category: data.category }, onCreated);
            return;
          }
          closeSheet();
          if (onCreated) onCreated(it); else refresh();
        } else {
          Object.assign(item, data);
          save();
          closeSheet();
          refresh();
        }
      };
      const del = $('#del', d);
      if (del) del.onclick = () => {
        const usedIn = db.shoots.filter(s => s.items.some(e => e.itemId === item.id)).length
          + db.kits.filter(k => k.items.some(e => e.itemId === item.id)).length;
        confirmSheet('Delete item?', `“${item.name}” will be removed${usedIn ? ` from your gear list and from ${usedIn} shoot/kit${usedIn === 1 ? '' : 's'}` : ''}.`, 'Delete', () => {
          db.items = db.items.filter(i => i !== item);
          db.shoots.forEach(s => { s.items = s.items.filter(e => e.itemId !== item.id); });
          db.kits.forEach(k => { k.items = k.items.filter(e => e.itemId !== item.id); });
          save();
          refresh();
        });
      };
    });
  }

  // ------------------------------------------------------------------
  // Kits
  // ------------------------------------------------------------------
  function renderKits() {
    setChrome({ title: 'Kits', tab: 'kits' });
    view.className = 'has-fab';
    if (!db.kits.length) {
      view.innerHTML = `<div class="empty">
        <p><strong>No kits yet.</strong></p>
        <p>A kit is a saved group of gear — like an interview setup — that you can add to any shoot in one tap.</p>
      </div><button class="fab" id="newKit">+ New kit</button>`;
    } else {
      view.innerHTML = `<div class="card"><ul class="list">${db.kits.slice().sort(byName).map(k => {
        const pieces = k.items.reduce((n, e) => n + e.qty, 0);
        return `<li><a class="row" href="#/kit/${k.id}"><div class="grow"><div class="name">${esc(k.name)}</div>
          <div class="sub">${k.items.length} item${k.items.length === 1 ? '' : 's'} · ${pieces} piece${pieces === 1 ? '' : 's'}</div></div><span class="chev">›</span></a></li>`;
      }).join('')}</ul></div><button class="fab" id="newKit">+ New kit</button>`;
    }
    $('#newKit').onclick = () => kitNameForm(name => {
      const k = { id: uid(), name, items: [] };
      db.kits.push(k); save(); go(`#/kit/${k.id}/add`);
    });
  }

  function kitNameForm(onSave, initial = '', title = 'New kit') {
    openSheet(`
      <h2>${esc(title)}</h2>
      <form id="f">
        <label class="field"><span>Kit name</span><input name="name" required autocomplete="off" placeholder="e.g. Interview setup" value="${esc(initial)}"></label>
        <div class="btn-row"><button type="button" class="btn" data-close>Cancel</button><button class="btn primary">Save</button></div>
      </form>`, d => {
      const f = $('#f', d);
      setTimeout(() => f.elements.name.focus(), 50);
      f.onsubmit = e => {
        e.preventDefault();
        const name = f.elements.name.value.trim();
        if (!name) return;
        closeSheet();
        onSave(name);
      };
    });
  }

  function renderKit(k) {
    setChrome({
      title: k.name, back: '#/kits', tab: 'kits',
      actions: `<button class="icon-btn" id="moreBtn" aria-label="More actions">
        <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true"><circle cx="5" cy="12" r="2" fill="currentColor"/><circle cx="12" cy="12" r="2" fill="currentColor"/><circle cx="19" cy="12" r="2" fill="currentColor"/></svg></button>`,
    });
    $('#moreBtn').onclick = () => menuSheet(k.name, [
      { label: 'Add or change gear', fn: () => go(`#/kit/${k.id}/add`) },
      { label: 'Rename kit', fn: () => kitNameForm(name => { k.name = name; save(); refresh(); }, k.name, 'Rename kit') },
      { label: 'Delete kit', danger: true, fn: () => confirmSheet('Delete kit?', `“${k.name}” will be removed. Shoots that already used it keep their gear.`, 'Delete', () => {
        db.kits = db.kits.filter(x => x !== k); save(); go('#/kits');
      }) },
    ]);

    view.className = 'has-fab';
    if (!k.items.length) {
      view.innerHTML = `<div class="empty"><p>This kit is empty.</p></div><button class="fab" id="add">+ Add gear</button>`;
    } else {
      const groups = new Map();
      for (const e of k.items) {
        const it = itemById(e.itemId);
        if (!it) continue;
        if (!groups.has(it.category)) groups.set(it.category, []);
        groups.get(it.category).push({ e, it });
      }
      let html = '';
      for (const cat of [...groups.keys()].sort(catSort)) {
        html += `<div class="section-title">${esc(cat)}</div><div class="card"><ul class="list">`;
        html += groups.get(cat).sort((a, b) => byName(a.it, b.it)).map(({ e, it }) =>
          `<li class="row" style="cursor:default"><div class="grow"><div class="name">${esc(it.name)}</div></div><span class="pill">×${e.qty}</span></li>`).join('');
        html += `</ul></div>`;
      }
      const shootsSorted = db.shoots.slice().sort((a, b) => (b.date || '').localeCompare(a.date || ''));
      view.innerHTML = html + (shootsSorted.length ? `<button class="btn block" id="toShoot" style="margin-top:20px">Add this kit to a shoot…</button>` : '')
        + `<button class="fab" id="add">Edit gear</button>`;
      const ts = $('#toShoot');
      if (ts) ts.onclick = () => menuSheet('Add kit to which shoot?', shootsSorted.map(s => ({
        label: `${s.name} — ${fmtShootDates(s, { days: false })}`,
        fn: () => {
          for (const ke of k.items) {
            const e = s.items.find(x => x.itemId === ke.itemId);
            if (e) e.qty += ke.qty; else s.items.push({ itemId: ke.itemId, qty: ke.qty, packed: 0 });
          }
          save(); toast(`Added to ${s.name}`); go(`#/shoot/${s.id}`);
        },
      })));
    }
    $('#add').onclick = () => go(`#/kit/${k.id}/add`);
  }

  // ------------------------------------------------------------------
  // CSV import
  // ------------------------------------------------------------------
  /** RFC 4180-ish parser. Handles quotes, escaped quotes, CRLF, and auto-detects comma/tab/semicolon. */
  function parseCSV(text) {
    text = text.replace(/^﻿/, '');
    const firstLine = text.split(/\r?\n/, 1)[0] || '';
    const counts = { ',': 0, '\t': 0, ';': 0 };
    let inQ = false;
    for (const ch of firstLine) {
      if (ch === '"') inQ = !inQ;
      else if (!inQ && ch in counts) counts[ch]++;
    }
    const delim = Object.keys(counts).sort((a, b) => counts[b] - counts[a])[0] || ',';

    const rows = [];
    let row = [], field = '', quoted = false;
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c === '"') {
          if (text[i + 1] === '"') { field += '"'; i++; } else quoted = false;
        } else field += c;
      } else if (c === '"') quoted = true;
      else if (c === delim) { row.push(field); field = ''; }
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        row.push(field); rows.push(row); row = []; field = '';
      } else field += c;
    }
    if (field !== '' || row.length) { row.push(field); rows.push(row); }
    return rows.map(r => r.map(c => c.trim())).filter(r => r.some(c => c !== ''));
  }

  function guessColumn(headers, words) {
    const h = headers.map(x => x.toLowerCase());
    for (const w of words) {
      const i = h.findIndex(x => x === w);
      if (i >= 0) return i;
    }
    for (const w of words) {
      const i = h.findIndex(x => x.includes(w));
      if (i >= 0) return i;
    }
    return -1;
  }

  function csvImportSheet() {
    openSheet(`
      <h2>Import gear from CSV</h2>
      <p>In Google Sheets choose <strong>File → Download → Comma-separated values (.csv)</strong>, then pick the file here. You can also paste rows copied straight from the sheet.</p>
      <div class="stack">
        <label class="btn primary block">Choose CSV file<input type="file" id="file" accept=".csv,.tsv,.txt,text/csv,text/plain" hidden></label>
        <label class="field" style="margin:14px 0 0"><span>…or paste here</span><textarea id="paste" placeholder="Name, Category, Quantity&#10;C-stand, Grip, 4"></textarea></label>
        <button class="btn block" id="usePaste">Use pasted text</button>
        <button class="btn block" data-close>Cancel</button>
      </div>`, d => {
      $('#file', d).onchange = async ev => {
        const file = ev.target.files[0];
        if (!file) return;
        csvMapSheet(parseCSV(await file.text()));
      };
      $('#usePaste', d).onclick = () => {
        const t = $('#paste', d).value;
        if (!t.trim()) return toast('Paste some rows first');
        csvMapSheet(parseCSV(t));
      };
    });
  }

  function csvMapSheet(rows) {
    if (!rows.length) return toast('That file looks empty');
    const width = Math.max(...rows.map(r => r.length));
    const first = rows[0];
    const nameGuess = guessColumn(first, ['item name', 'name', 'item', 'gear', 'equipment', 'description']);
    const catGuess = guessColumn(first, ['category', 'type', 'group', 'department', 'dept']);
    const qtyGuess = guessColumn(first, ['quantity', 'qty', 'count', 'amount', 'number', '#']);
    const looksLikeHeader = nameGuess >= 0 || catGuess >= 0 || qtyGuess >= 0;

    const state = {
      header: looksLikeHeader,
      name: nameGuess >= 0 ? nameGuess : 0,
      cat: catGuess >= 0 ? catGuess : (width > 1 ? 1 : -1),
      qty: qtyGuess >= 0 ? qtyGuess : (width > 2 ? 2 : -1),
      mode: db.items.length ? 'merge' : 'replace',
    };

    const colLabel = i => {
      const letter = String.fromCharCode(65 + (i % 26));
      return state.header && first[i] ? `${letter}: ${first[i]}` : `Column ${letter}`;
    };
    const opts = (sel, allowNone) =>
      (allowNone ? `<option value="-1" ${sel === -1 ? 'selected' : ''}>— none —</option>` : '') +
      Array.from({ length: width }, (_, i) => `<option value="${i}" ${sel === i ? 'selected' : ''}>${esc(colLabel(i))}</option>`).join('');

    const dataRows = () => (state.header ? rows.slice(1) : rows);
    const mapped = () => dataRows().map(r => ({
      name: (r[state.name] || '').trim(),
      category: state.cat >= 0 ? (r[state.cat] || '').trim() : '',
      qty: state.qty >= 0 ? toQty(r[state.qty]) : 1,
    })).filter(x => x.name);

    const draw = () => {
      const m = mapped();
      openSheet(`
        <h2>Match columns</h2>
        <label class="check-line"><input type="checkbox" id="hdr" ${state.header ? 'checked' : ''}> First row is headers</label>
        <label class="field"><span>Item name</span><select id="cName">${opts(state.name, false)}</select></label>
        <div class="field-row">
          <label class="field"><span>Category</span><select id="cCat">${opts(state.cat, true)}</select></label>
          <label class="field"><span>Quantity</span><select id="cQty">${opts(state.qty, true)}</select></label>
        </div>
        <div class="section-title" style="margin-top:4px">Preview — ${m.length} item${m.length === 1 ? '' : 's'}</div>
        <div class="preview-wrap"><table class="preview"><thead><tr><th>Name</th><th>Category</th><th>Qty</th></tr></thead><tbody>
          ${m.slice(0, 6).map(x => `<tr><td>${esc(x.name)}</td><td>${esc(x.category || UNCATEGORIZED)}</td><td>${x.qty}</td></tr>`).join('')}
          ${m.length > 6 ? `<tr><td colspan="3" style="color:var(--muted)">…and ${m.length - 6} more</td></tr>` : ''}
        </tbody></table></div>
        ${db.items.length ? `
        <label class="field"><span>Your current list has ${db.items.length} items</span>
          <select id="mode">
            <option value="merge" ${state.mode === 'merge' ? 'selected' : ''}>Merge — update items with the same name, add new ones</option>
            <option value="replace" ${state.mode === 'replace' ? 'selected' : ''}>Replace — delete current list first</option>
          </select></label>` : ''}
        <div class="btn-row">
          <button class="btn" data-close>Cancel</button>
          <button class="btn primary" id="go" ${m.length ? '' : 'disabled'}>Import ${m.length}</button>
        </div>`, d => {
        $('#hdr', d).onchange = e => { state.header = e.target.checked; draw(); };
        $('#cName', d).onchange = e => { state.name = +e.target.value; draw(); };
        $('#cCat', d).onchange = e => { state.cat = +e.target.value; draw(); };
        $('#cQty', d).onchange = e => { state.qty = +e.target.value; draw(); };
        const mode = $('#mode', d);
        if (mode) mode.onchange = e => { state.mode = e.target.value; };
        $('#go', d).onclick = () => {
          const doIt = () => {
            const res = importItems(m, state.mode);
            closeSheet();
            toast(`Imported: ${res.added} new, ${res.updated} updated`);
            go('#/gear');
          };
          if (state.mode === 'replace' && db.items.length) {
            confirmSheet('Replace your gear list?', `This deletes your ${db.items.length} current items and removes them from every shoot and kit. Consider exporting a backup first.`, 'Replace', doIt);
          } else doIt();
        };
      });
    };
    draw();
  }

  function importItems(list, mode) {
    let added = 0, updated = 0;
    if (mode === 'replace') {
      db.items = [];
      db.shoots.forEach(s => { s.items = []; });
      db.kits.forEach(k => { k.items = []; });
    }
    const byKey = new Map(db.items.map(i => [i.name.toLowerCase(), i]));
    for (const x of list) {
      const key = x.name.toLowerCase();
      const existing = byKey.get(key);
      const category = x.category || UNCATEGORIZED;
      if (existing) {
        existing.category = x.category ? category : existing.category;
        existing.qty = x.qty;
        updated++;
      } else {
        const it = { id: uid(), name: x.name, category, qty: x.qty, notes: '' };
        db.items.push(it);
        byKey.set(key, it);
        added++;
      }
    }
    save();
    return { added, updated };
  }

  // ------------------------------------------------------------------
  // Backup / export
  // ------------------------------------------------------------------
  async function shareOrDownload(filename, text, mime) {
    const blob = new Blob([text], { type: mime });
    // iOS: the share sheet lets you "Save to Files", AirDrop, email, etc.
    try {
      const file = new File([blob], filename, { type: mime });
      if (navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return;
      }
    } catch (e) {
      if (e && e.name === 'AbortError') return; // user cancelled
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  function csvCell(v) {
    const s = String(v ?? '');
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  }

  function renderBackup() {
    setChrome({ title: 'Backup', tab: 'backup' });
    const last = localStorage.getItem('gearcheck.lastBackup');
    view.className = '';
    view.innerHTML = `
      <div class="note-box">
        <strong>Your data lives only on this device.</strong>
        It's saved in this browser and works offline. Export a backup now and then — and before deleting the app or clearing Safari data.
        ${last ? `<br><br>Last backup: ${esc(new Date(+last).toLocaleString())}` : ''}
      </div>

      <div class="section-title">Backup</div>
      <div class="stack">
        <button class="btn primary block" id="exp">Export backup (.json)</button>
        <label class="btn block">Restore from backup…<input type="file" id="imp" accept=".json,application/json" hidden></label>
      </div>

      <div class="section-title">Gear list</div>
      <div class="stack">
        <button class="btn block" id="impCsv">Import gear from CSV</button>
        <button class="btn block" id="expCsv">Export gear as CSV</button>
      </div>

      <div class="section-title">App</div>
      <button class="btn block" id="updBtn">Check for updates</button>
      <button class="btn block" id="repairBtn" style="margin-top:10px">Repair app</button>
      <p class="hint">Repair clears the app's saved files and reloads a fresh copy. Your gear, kits and shoots are kept.</p>

      <div class="section-title">Danger zone</div>
      <button class="btn danger block" id="wipe">Erase all data</button>

      <p style="text-align:center;color:var(--muted);font-size:14px;margin-top:24px">
        ${db.items.length} items · ${db.kits.length} kits · ${db.shoots.length} shoots<br>
        Gear Check version ${APP_VERSION}
      </p>`;

    $('#repairBtn').onclick = () => confirmSheet('Repair app?', 'This reloads a fresh copy of the app. Your gear, kits and shoots stay on this device.', 'Repair', () => window.gearCheckRepair(), false);
    $('#updBtn').onclick = async () => {
      if (!window.checkForUpdate) return toast('Updates are checked automatically when online');
      toast('Checking…');
      try {
        toast(await window.checkForUpdate() ? 'Update found: reloading…' : `You're on the latest version (${APP_VERSION})`);
      } catch {
        toast("Couldn't check: are you online?");
      }
    };

    $('#exp').onclick = async () => {
      const stamp = todayISO();
      await shareOrDownload(`gear-check-backup-${stamp}.json`, JSON.stringify({ app: 'gear-check', exported: new Date().toISOString(), ...db }, null, 2), 'application/json');
      localStorage.setItem('gearcheck.lastBackup', String(Date.now()));
      refresh();
    };
    $('#imp').onchange = async ev => {
      const file = ev.target.files[0];
      if (!file) return;
      let data;
      try { data = JSON.parse(await file.text()); } catch { return toast('That is not a valid backup file'); }
      if (!data || !Array.isArray(data.items)) return toast('That is not a Gear Check backup');
      const next = normalize(data);
      confirmSheet('Restore backup?', `This replaces everything on this device with ${next.items.length} items, ${next.kits.length} kits and ${next.shoots.length} shoots from the file.`, 'Restore', () => {
        db = next; save(); toast('Backup restored'); go('#/shoots');
      });
      ev.target.value = '';
    };
    $('#impCsv').onclick = () => csvImportSheet();
    $('#expCsv').onclick = () => {
      if (!db.items.length) return toast('No gear to export');
      const lines = [['Item name', 'Category', 'Quantity', 'Notes'].join(',')]
        .concat(db.items.slice().sort((a, b) => catSort(a.category, b.category) || byName(a, b))
          .map(i => [i.name, i.category, i.qty, i.notes].map(csvCell).join(',')));
      shareOrDownload(`gear-list-${todayISO()}.csv`, lines.join('\r\n'), 'text/csv');
    };
    $('#wipe').onclick = () => confirmSheet('Erase everything?', 'All gear, kits and shoots on this device will be deleted. This cannot be undone.', 'Erase all', () => {
      db = emptyDb(); save(); toast('All data erased'); go('#/shoots');
    });
  }

  // ------------------------------------------------------------------
  // Start
  // ------------------------------------------------------------------
  // Keep multiple tabs in sync.
  window.addEventListener('storage', e => { if (e.key === STORAGE_KEY) { db = load(); refresh(); } });

  route();

  // ------------------------------------------------------------------
  // Updates: home-screen apps on iPhone often resume instead of reloading,
  // so check for a new version on launch and whenever the app comes back
  // into view, then reload into it automatically.
  // ------------------------------------------------------------------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    let swReg = null;
    let hasController = !!navigator.serviceWorker.controller;
    let reloading = false;
    const reloadIntoUpdate = () => {
      if (reloading) return;
      // Don't yank a form out from under you; wait until the sheet closes.
      if (dlg.open) { dlg.addEventListener('close', reloadIntoUpdate, { once: true }); return; }
      // Never reload more than once every 15 s, so a browser that reports the
      // update more than once can't trap the app in a reload loop.
      try {
        const last = +sessionStorage.getItem('gearcheck.swReload') || 0;
        if (Date.now() - last < 15000) return;
        sessionStorage.setItem('gearcheck.swReload', String(Date.now()));
      } catch { /* storage blocked: reload anyway, once */ }
      reloading = true;
      location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      // The very first install also fires this; there's nothing to refresh then.
      if (hasController) reloadIntoUpdate(); else hasController = true;
    });
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' })
      .then(reg => { swReg = reg; reg.update().catch(() => {}); })
      .catch(() => {});
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && swReg) swReg.update().catch(() => {});
    });
    window.checkForUpdate = async () => {
      if (!swReg) return false;
      await swReg.update();
      return !!(swReg.installing || swReg.waiting);
    };
  }
})();
