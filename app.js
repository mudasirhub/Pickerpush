/**
 * Rapid Catalog Entry App Logic (Standalone Phone-First Rack Entry)
 */
(function () {
  const LS_QUEUE = 'rc_offline_queue_v1';
  const LS_LOCKS = 'rc_field_locks_v1';
  const LS_RECENT = 'rc_recent_session_v1';
  const LS_PICKER = 'rc_verified_picker_v1';

  const DEFAULT_BRANDS = [
    'Bajaj', 'Hero', 'Honda', 'TVS', 'Yamaha', 'Suzuki', 'Royal Enfield', 'KTM',
    'Bosch', 'NGK', 'Uno Minda', 'Minda', 'Endurance', 'Gabriel', 'Lumax',
    'Castrol', 'Motul', 'Shell', 'Exide', 'Amaron', 'MRF', 'CEAT', 'Generic', 'OEM'
  ];

  const DEFAULT_CATS = [
    'Cable', 'Brake Pad', 'Brake Shoe', 'Brake Disc', 'Clutch Plate', 'Chain Sprocket',
    'Air Filter', 'Oil Filter', 'Fuel Filter', 'Spark Plug', 'Battery', 'Headlight',
    'Taillight', 'Indicator', 'Bulb', 'Horn', 'Mirror', 'Handle Bar', 'Grip', 'Lever',
    'Body Panel', 'Mudguard', 'Exhaust', 'Carburetor', 'Piston', 'Piston Ring',
    'Bearing', 'Oil Seal', 'Gasket', 'Engine Oil', 'Shock Absorber', 'Wheel', 'Tyre', 'Other'
  ];

  const QUICK_PARTS = [
    { label: 'Clutch Cable', cat: 'Cable' },
    { label: 'Throttle Cable', cat: 'Cable' },
    { label: 'Front Brake Pad', cat: 'Brake Pad' },
    { label: 'Rear Brake Shoe', cat: 'Brake Shoe' },
    { label: 'Oil Filter', cat: 'Oil Filter' },
    { label: 'Air Filter', cat: 'Air Filter' },
    { label: 'Spark Plug', cat: 'Spark Plug' },
    { label: 'Chain Sprocket Kit', cat: 'Chain Sprocket' },
    { label: 'Clutch Plate Set', cat: 'Clutch Plate' },
    { label: 'Side Mirror', cat: 'Mirror' },
    { label: 'Indicator', cat: 'Indicator' },
    { label: 'Headlight Bulb', cat: 'Bulb' },
    { label: 'Wheel Bearing', cat: 'Bearing' },
    { label: 'Fork Oil Seal', cat: 'Oil Seal' },
    { label: 'Gasket Kit', cat: 'Gasket' },
    { label: 'Brake Lever', cat: 'Lever' },
    { label: 'Shock Absorber', cat: 'Shock Absorber' },
  ];

  const QUICK_VEHICLES = [
    { label: 'Activa 6G', brand: 'Honda', full: 'Honda Activa 6G' },
    { label: 'Activa 125', brand: 'Honda', full: 'Honda Activa 125 BS6' },
    { label: 'CB Shine 125', brand: 'Honda', full: 'Honda CB Shine 125' },
    { label: 'Dio', brand: 'Honda', full: 'Honda Dio' },
    { label: 'Unicorn 150', brand: 'Honda', full: 'Honda Unicorn 150' },
    { label: 'Splendor Plus', brand: 'Hero', full: 'Hero Splendor Plus' },
    { label: 'HF Deluxe', brand: 'Hero', full: 'Hero HF Deluxe' },
    { label: 'Passion Pro', brand: 'Hero', full: 'Hero Passion Pro' },
    { label: 'Glamour', brand: 'Hero', full: 'Hero Glamour' },
    { label: 'Pulsar 150', brand: 'Bajaj', full: 'Bajaj Pulsar 150' },
    { label: 'Pulsar NS200', brand: 'Bajaj', full: 'Bajaj Pulsar NS 200' },
    { label: 'Platina 100', brand: 'Bajaj', full: 'Bajaj Platina 100' },
    { label: 'Discover 125', brand: 'Bajaj', full: 'Bajaj Discover 125' },
    { label: 'Access 125', brand: 'Suzuki', full: 'Suzuki Access' },
    { label: 'Jupiter', brand: 'TVS', full: 'TVS Jupiter' },
    { label: 'Ntorq 125', brand: 'TVS', full: 'TVS Ntorq' },
    { label: 'Apache', brand: 'TVS', full: 'TVS Apache' },
    { label: 'FZ V3', brand: 'Yamaha', full: 'Yamaha FZ V3' },
    { label: 'Classic 350', brand: 'Royal Enfield', full: 'Royal Enfield Classic 350' },
  ];

  const MAX_IMAGES = 4;

  const state = {
    storageType: 'SHOP',
    locks: { location: true, brand: true, category: true, threshold: true },
    dbProducts: [],
    dbMap: new Map(), // uppercase id/barcode/sku -> product
    existingCodes: new Set(),
    brands: new Set(DEFAULT_BRANDS),
    categories: new Set(DEFAULT_CATS),
    sessionCount: 0,
    recent: [],
    queue: [],
    lastSaved: null,
    editProduct: null,
    matchedDup: null,
    selectedPart: '',
    selectedVeh: null,
    images: [],
    draftFolderId: '',
    scannerStream: null,
    scannerActive: false,
    torchOn: false,
    picker: null,
  };

  const $ = id => document.getElementById(id);

  function toast(msg, type = '') {
    const el = $('toastEl');
    if (!el) return;
    el.textContent = msg;
    el.className = 'toast' + (type ? ' ' + type : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function escapeHtml(s) {
    return String(s || '').replace(/[&<>"']/g, c => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
    }[c]));
  }

  // ── Persistence Helpers ──
  function loadLocalState() {
    try {
      const locks = JSON.parse(localStorage.getItem(LS_LOCKS) || 'null');
      if (locks && typeof locks === 'object') state.locks = { ...state.locks, ...locks };
    } catch (_) { }
    try {
      const q = JSON.parse(localStorage.getItem(LS_QUEUE) || '[]');
      if (Array.isArray(q)) state.queue = q;
    } catch (_) { }
    try {
      const rec = JSON.parse(localStorage.getItem(LS_RECENT) || '[]');
      if (Array.isArray(rec)) state.recent = rec;
    } catch (_) { }
    try {
      const pk = JSON.parse(localStorage.getItem(LS_PICKER) || 'null');
      if (pk && pk.id && pk.name && pk.verified === true) {
        state.picker = pk;
      } else {
        state.picker = null;
        localStorage.removeItem(LS_PICKER);
      }
    } catch (_) {
      state.picker = null;
    }
  }

  function isPickerVerified() {
    return Boolean(state.picker && state.picker.id && state.picker.name && state.picker.verified === true);
  }

  function syncAuthGate() {
    const unlocked = isPickerVerified();
    const gate = $('authGate');
    const shell = $('appShell');
    const settingsBtn = $('settingsBtn');
    const settingsModal = $('settingsModal');
    if (gate) gate.classList.toggle('hidden', unlocked);
    if (shell) shell.classList.toggle('hidden', !unlocked);
    if (settingsBtn) settingsBtn.classList.toggle('hidden', !unlocked);
    if (!unlocked && settingsModal) {
      settingsModal.classList.add('hidden');
      ['cfgSupabaseUrl', 'cfgAnonKey', 'cfgWorkerUrl', 'cfgGoal'].forEach(id => {
        if ($(id)) $(id).value = '';
      });
    }
  }

  function setGateError(msg) {
    const el = $('gateError');
    if (!el) return;
    if (!msg) {
      el.textContent = '';
      el.classList.add('hidden');
    } else {
      el.textContent = msg;
      el.classList.remove('hidden');
    }
  }

  function lockInterface() {
    state.picker = null;
    try { localStorage.removeItem(LS_PICKER); } catch (_) { }
    stopScanner();
    if ($('gatePin')) $('gatePin').value = '';
    setGateError('');
    syncAuthGate();
    updateStatsBar();
    if ($('gateUsername')) $('gateUsername').focus();
    toast('Interface locked');
  }

  function saveLocks() {
    try { localStorage.setItem(LS_LOCKS, JSON.stringify(state.locks)); } catch (_) { }
  }

  function saveQueue() {
    try { localStorage.setItem(LS_QUEUE, JSON.stringify(state.queue)); } catch (_) { }
    renderQueueUI();
    updateStatsBar();
  }

  function saveRecent(item) {
    state.recent.unshift(item);
    state.recent = state.recent.slice(0, 30);
    try { localStorage.setItem(LS_RECENT, JSON.stringify(state.recent)); } catch (_) { }
    renderRecentUI();
  }

  // ── Indexing DB Cache ──
  function indexProductInMemory(p) {
    if (!p || typeof p !== 'object') return;
    const keys = [p.id, p.barcode, p.sku]
      .map(v => String(v || '').trim().toUpperCase())
      .filter(Boolean);
    keys.forEach(k => {
      state.dbMap.set(k, p);
      state.existingCodes.add(k);
    });
    if (p.brand) state.brands.add(String(p.brand).trim());
    if (p.category) state.categories.add(String(p.category).trim());
  }

  function rebuildIndex(products) {
    state.dbProducts = products || [];
    state.dbMap.clear();
    state.existingCodes.clear();
    state.dbProducts.forEach(indexProductInMemory);
    renderDatalists();
    updateStatsBar();
  }

  // ── Stats & UI Sync ──
  function updateStatsBar() {
    const cfg = window.RAPID_CONFIG.load();
    const total = state.dbProducts.length;
    const goal = cfg.targetCatalogGoal || 5000;
    const pct = Math.min(100, Math.round((total / goal) * 100));

    $('statDb').textContent = `DB: ${total.toLocaleString()} / ${goal.toLocaleString()}`;
    $('statSession').textContent = `Session: +${state.sessionCount}`;
    $('goalProgress').style.width = `${pct}%`;

    const qEl = $('statQueue');
    if (state.queue.length > 0) {
      qEl.textContent = `Queue: ${state.queue.length} (Tap to sync)`;
      qEl.classList.remove('hidden');
    } else {
      qEl.classList.add('hidden');
    }

    const online = typeof navigator === 'undefined' || navigator.onLine !== false;
    $('netDot').style.background = online ? '#16a34a' : '#dc2626';
    $('pinLockBtn').textContent = isPickerVerified() ? `🔓 ${state.picker.name} · Lock` : '🔒 Locked';
  }

  async function refreshEndpointsAndCatalog() {
    if (!isPickerVerified()) {
      syncAuthGate();
      return;
    }
    $('statHealth').textContent = 'Syncing DB...';
    $('statHealth').className = 'stat-pill';

    try {
      const [health, catalog] = await Promise.all([
        window.RAPID_API.checkEndpointsHealth(),
        window.RAPID_API.fetchAllProductsPaginated((loaded, total) => {
          $('statDb').textContent = `DB: ${loaded}${total ? ' / ' + total : ''}...`;
        }),
      ]);

      rebuildIndex(catalog.products);

      if (health.supabase) {
        $('statHealth').textContent = health.cloudflare ? 'Supabase + CF Ready' : 'Supabase Connected';
        $('statHealth').className = 'stat-pill ok';
      } else {
        $('statHealth').textContent = `Supabase: ${health.supabaseMsg}`;
        $('statHealth').className = 'stat-pill err';
      }
    } catch (e) {
      $('statHealth').textContent = 'Offline / Check Config';
      $('statHealth').className = 'stat-pill err';
      toast('Could not reach Supabase: ' + e.message, 'err');
    }
  }

  // ── Location Helpers ──
  function getCurrentLocationCode() {
    return window.RAPID_API.formatLocationCode(
      state.storageType,
      $('locRack').value,
      $('locLevel').value,
      $('locBin').value
    );
  }

  function syncLocPreview() {
    $('locPreview').textContent = getCurrentLocationCode();
    $('stShopBtn').classList.toggle('active', state.storageType === 'SHOP');
    $('stWhBtn').classList.toggle('active', state.storageType === 'WAREHOUSE');
  }

  function adjustLoc(part, delta) {
    const map = { rack: 'locRack', level: 'locLevel', bin: 'locBin' };
    const el = $(map[part]);
    if (!el) return;
    const max = Number(el.max) || 200;
    const next = Math.max(1, Math.min(max, (Number(el.value) || 1) + delta));
    el.value = next;
    syncLocPreview();
  }

  function applyLocationCode(locStr) {
    const raw = String(locStr || 'R1L1B1').trim().toUpperCase();
    const isWh = raw.startsWith('W');
    state.storageType = isWh ? 'WAREHOUSE' : 'SHOP';
    const m = raw.match(/R(\d+)L(\d+)B(\d+)/i);
    if (m) {
      $('locRack').value = m[1];
      $('locLevel').value = m[2];
      $('locBin').value = m[3];
    }
    syncLocPreview();
  }

  // ── Locks ──
  function renderLocks() {
    const map = {
      location: 'lockLocBtn',
      brand: 'lockBrandBtn',
      category: 'lockCatBtn',
      threshold: 'lockThreshBtn',
    };
    Object.entries(map).forEach(([key, btnId]) => {
      const btn = $(btnId);
      if (!btn) return;
      const locked = Boolean(state.locks[key]);
      btn.classList.toggle('locked', locked);
      btn.textContent = locked ? '📌 Locked' : 'Unlocked';
    });
  }

  // ── Quick Chips & Datalists ──
  function renderDatalists() {
    const brandList = Array.from(state.brands).sort();
    const catList = Array.from(state.categories).sort();
    $('brandDatalist').innerHTML = brandList.map(b => `<option value="${escapeHtml(b)}">`).join('');
    $('catDatalist').innerHTML = catList.map(c => `<option value="${escapeHtml(c)}">`).join('');
  }

  function renderQuickChips() {
    $('partChips').innerHTML = QUICK_PARTS.map(p =>
      `<button type="button" class="chip${state.selectedPart === p.label ? ' active' : ''}" data-part="${escapeHtml(p.label)}" data-cat="${escapeHtml(p.cat)}">${escapeHtml(p.label)}</button>`
    ).join('');

    $('vehChips').innerHTML = QUICK_VEHICLES.map(v =>
      `<button type="button" class="chip${state.selectedVeh && state.selectedVeh.label === v.label ? ' active' : ''}" data-veh="${escapeHtml(v.label)}">${escapeHtml(v.label)}</button>`
    ).join('');

    const topBrands = ['Bajaj', 'Hero', 'Honda', 'TVS', 'Yamaha', 'Suzuki', 'Royal Enfield', 'Bosch', 'NGK', 'Uno Minda', 'OEM', 'Generic'];
    const curBrand = $('inBrand').value.trim().toLowerCase();
    $('brandQuickChips').innerHTML = topBrands.map(b =>
      `<button type="button" class="chip${curBrand === b.toLowerCase() ? ' active' : ''}" data-brand="${escapeHtml(b)}">${escapeHtml(b)}</button>`
    ).join('');
  }

  function applyQuickNameComposition() {
    const parts = [];
    if (state.selectedPart) parts.push(state.selectedPart);
    if (state.selectedVeh) parts.push(state.selectedVeh.full);
    if (parts.length > 0) {
      $('inName').value = parts.join(' ');
    }
    if (state.selectedVeh) {
      if (!$('inBrand').value.trim() || !state.locks.brand) {
        $('inBrand').value = state.selectedVeh.brand;
      }
      const curCompat = $('inCompat').value.trim();
      if (!curCompat) $('inCompat').value = state.selectedVeh.full;
    }
    renderQuickChips();
  }

  // ── Duplicate Smart Handling ──
  function checkBarcodeDuplicate(rawCode) {
    const clean = String(rawCode || '').trim().toUpperCase();
    if (!clean || state.editProduct) {
      hideDupCard();
      return null;
    }
    const match = state.dbMap.get(clean);
    if (!match) {
      hideDupCard();
      return null;
    }
    state.matchedDup = match;
    $('dupTitle').textContent = `Already exists: ${match.name || clean}`;
    $('dupMeta').textContent = `Loc: ${match.primary_location || match.location || '-'} • MRP: ₹${match.mrp || 0} • Stock: ${match.total_stock ?? match.stock ?? 0}`;
    $('dupCard').classList.remove('hidden');
    return match;
  }

  function hideDupCard() {
    state.matchedDup = null;
    $('dupCard').classList.add('hidden');
  }

  async function addQtyToDuplicate(newBatchMode) {
    if (!isPickerVerified()) { syncAuthGate(); return; }
    const existing = state.matchedDup;
    if (!existing) return;
    const addQty = Math.max(1, Math.round(Number($('inQty').value) || 1));
    const currentLoc = getCurrentLocationCode();
    const currentStorage = state.storageType;
    const typedMrp = Number($('inMrp').value);
    const useMrp = (!isNaN(typedMrp) && typedMrp > 0) ? typedMrp : Number(existing.mrp || 0);

    const existingLocs = Array.isArray(existing.locations) && existing.locations.length > 0
      ? JSON.parse(JSON.stringify(existing.locations))
      : [{
          storage_type: existing.primary_storage || window.RAPID_API.inferStorageType(existing.location),
          location: existing.primary_location || existing.location || currentLoc,
          qty: Number(existing.stock ?? existing.qty ?? 0),
          threshold: Number(existing.threshold ?? 5),
          is_primary: true,
        }];

    const locIdx = existingLocs.findIndex(l => String(l.location || '').trim().toUpperCase() === currentLoc);
    if (locIdx >= 0) {
      existingLocs[locIdx].qty = Math.max(0, Number(existingLocs[locIdx].qty || 0) + addQty);
    } else {
      existingLocs.push({
        storage_type: currentStorage,
        location: currentLoc,
        qty: addQty,
        threshold: Number($('inThresh').value) || 5,
        is_primary: false,
      });
    }

    let batches = Array.isArray(existing.batches) ? JSON.parse(JSON.stringify(existing.batches)) : [];
    const now = new Date().toISOString();
    if (batches.length === 0) {
      batches.push({
        id: window.RAPID_API.genUuid(),
        product_id: String(existing.id),
        sku: String(existing.sku || existing.barcode),
        batch_id: 'B1',
        mrp: Number(existing.mrp || useMrp),
        stock_qty: Number(existing.total_stock ?? existing.stock ?? 0),
        location: existing.primary_location || existing.location || currentLoc,
        created_at: existing.updated_at || now,
        updated_at: now,
      });
    }

    if (newBatchMode) {
      const nextNum = batches.length + 1;
      batches.push({
        id: window.RAPID_API.genUuid(),
        product_id: String(existing.id),
        sku: String(existing.sku || existing.barcode),
        batch_id: `B${nextNum}`,
        mrp: useMrp,
        stock_qty: addQty,
        location: currentLoc,
        created_at: now,
        updated_at: now,
      });
    } else {
      batches[0].stock_qty = Math.max(0, Number(batches[0].stock_qty || 0) + addQty);
      batches[0].updated_at = now;
    }

    const totalStock = batches.reduce((s, b) => s + Math.max(0, Number(b.stock_qty || 0)), 0);
    const payloadInput = {
      ...existing,
      locations: existingLocs,
      batches,
      stock: totalStock,
      mrp: Number(batches[0].mrp || existing.mrp || 0),
    };

    try {
      const saved = await window.RAPID_API.upsertProduct(payloadInput, state.existingCodes);
      indexProductInMemory(saved);
      toast(`✓ Updated ${saved.name} (+${addQty})`, 'ok');
      hideDupCard();
      clearUnlockedFields();
      $('inBarcode').focus();
    } catch (err) {
      if (window.RAPID_API.isNetworkError(err)) {
        queueOfflineItem(payloadInput);
        toast('Offline: Queued update locally', 'warn');
        hideDupCard();
        clearUnlockedFields();
      } else {
        toast('Update failed: ' + err.message, 'err');
      }
    }
  }

  // ── Product Images (Max 4) ──
  function normalizeExistingImages(p) {
    if (!p) return [];
    const raw = Array.isArray(p.images) && p.images.length > 0
      ? p.images
      : (p.image ? [{ id: 'img_primary', url: p.image, mime: 'image/webp' }] : []);
    return raw.slice(0, MAX_IMAGES).map((img, idx) => {
      if (typeof img === 'string') {
        const clean = img.trim();
        return clean && !clean.startsWith('blob:') ? {
          localId: window.RAPID_API.genUuid(),
          id: `img_${idx}`,
          url: clean,
          status: clean.startsWith('data:') ? 'offline' : 'ready',
          uploadedThisDraft: false,
        } : null;
      }
      if (img && typeof img === 'object') {
        const cleanUrl = String(img.url || img.dataUrl || '').trim();
        if (!cleanUrl || cleanUrl.startsWith('blob:')) return null;
        return {
          ...img,
          localId: window.RAPID_API.genUuid(),
          id: img.id || `img_${idx}`,
          url: cleanUrl,
          status: cleanUrl.startsWith('data:') ? 'offline' : 'ready',
          uploadedThisDraft: false,
        };
      }
      return null;
    }).filter(Boolean);
  }

  function renderImagesUI() {
    const count = state.images.length;
    const badge = $('imgCountBadge');
    const camBtn = $('addImgCamBtn');
    const galBtn = $('addImgGalleryBtn');
    const grid = $('imgGrid');

    if (badge) {
      badge.textContent = `${count} / ${MAX_IMAGES}`;
      badge.className = 'stat-pill' + (count >= MAX_IMAGES ? ' ok' : (count > 0 ? ' or' : ''));
    }
    const atLimit = count >= MAX_IMAGES;
    if (camBtn) camBtn.disabled = atLimit;
    if (galBtn) galBtn.disabled = atLimit;

    if (!grid) return;
    if (count === 0) {
      grid.classList.add('hidden');
      grid.innerHTML = '';
      return;
    }

    grid.classList.remove('hidden');
    grid.innerHTML = state.images.map((img, idx) => {
      const src = img.previewUrl || img.url || img.dataUrl || '';
      let statusClass = '';
      let statusText = 'Ready';
      if (img.status === 'uploading') {
        statusText = 'Uploading...';
      } else if (img.status === 'ready') {
        statusClass = ' ok';
        statusText = img.sizeBytes ? `✓ ${Math.max(1, Math.round(img.sizeBytes / 1024))} KB` : '✓ Saved';
      } else if (img.status === 'offline') {
        statusClass = ' warn';
        statusText = 'Pending Sync';
      } else if (img.status === 'error') {
        statusClass = ' err';
        statusText = 'Failed';
      }
      return `
        <div class="img-tile">
          ${src ? `<img src="${escapeHtml(src)}" alt="Product ${idx + 1}" />` : ''}
          ${idx === 0 ? '<span class="img-badge-main">MAIN</span>' : ''}
          <button type="button" class="img-remove-btn" data-img-remove="${escapeHtml(img.localId)}" title="Remove image">✕</button>
          <span class="img-badge-status${statusClass}">${escapeHtml(statusText)}</span>
        </div>
      `;
    }).join('');
  }

  function getDraftProductId() {
    const bc = $('inBarcode').value.trim();
    if (bc) return bc;
    if (state.editProduct && state.editProduct.id) return String(state.editProduct.id);
    if (!state.draftFolderId) state.draftFolderId = `draft_${Date.now().toString(36)}`;
    return state.draftFolderId;
  }

  function handleImageFilesSelected(fileList) {
    const files = Array.from(fileList || []).filter(f => f && f.size > 0);
    if (files.length === 0) return;

    const remaining = MAX_IMAGES - state.images.length;
    if (remaining <= 0) {
      toast(`Maximum ${MAX_IMAGES} images allowed`, 'warn');
      return;
    }

    const toAdd = files.slice(0, remaining);
    if (files.length > remaining) {
      toast(`Max ${MAX_IMAGES} images — added first ${remaining}`, 'warn');
    }

    const prodId = getDraftProductId();
    toAdd.forEach((file) => {
      const slotIndex = state.images.length;
      const localId = window.RAPID_API.genUuid();
      const entry = {
        localId,
        id: `img_${localId}`,
        url: '',
        previewUrl: '',
        status: 'uploading',
        uploadedThisDraft: false,
        promise: null,
      };
      state.images.push(entry);

      const job = (async () => {
        try {
          const opt = await window.RAPID_API.optimizeImageFile(file);
          entry.previewUrl = opt.dataUrl;
          entry.width = opt.width;
          entry.height = opt.height;
          entry.sizeBytes = opt.sizeBytes;
          entry.mime = opt.mime;
          entry.checksum = opt.checksum;
          renderImagesUI();

          const isOnline = typeof navigator === 'undefined' || navigator.onLine !== false;
          if (!isOnline) {
            entry.url = opt.dataUrl;
            entry.dataUrl = opt.dataUrl;
            entry.status = 'offline';
            renderImagesUI();
            return;
          }

          try {
            const uploaded = await window.RAPID_API.uploadImageToWorker(opt.blob, prodId, {
              ...opt,
              imageCount: Math.min(MAX_IMAGES - 1, slotIndex),
            });
            Object.assign(entry, uploaded);
            delete entry.dataUrl;
            entry.status = 'ready';
            entry.uploadedThisDraft = true;
          } catch (uploadErr) {
            if (window.RAPID_API.isNetworkError(uploadErr)) {
              entry.url = opt.dataUrl;
              entry.dataUrl = opt.dataUrl;
              entry.status = 'offline';
            } else {
              entry.status = 'error';
              toast('Image upload error: ' + uploadErr.message, 'err');
            }
          }
          renderImagesUI();
        } catch (optErr) {
          entry.status = 'error';
          toast('Invalid image: ' + optErr.message, 'err');
          renderImagesUI();
        }
      })();

      entry.promise = job;
    });

    renderImagesUI();
  }

  function removeImage(localId, deleteDraftRemote = true) {
    const idx = state.images.findIndex(x => x.localId === localId);
    if (idx === -1) return;
    const [removed] = state.images.splice(idx, 1);
    if (deleteDraftRemote && removed && removed.uploadedThisDraft && removed.storagePath) {
      window.RAPID_API.deleteImageFromWorker(removed.storagePath);
    }
    renderImagesUI();
  }

  function clearImagesState(deleteUnsavedDrafts = false) {
    if (deleteUnsavedDrafts) {
      state.images.forEach(img => {
        if (img.uploadedThisDraft && img.storagePath) {
          window.RAPID_API.deleteImageFromWorker(img.storagePath);
        }
      });
    }
    state.images = [];
    state.draftFolderId = '';
    if ($('imgCamInput')) $('imgCamInput').value = '';
    if ($('imgGalleryInput')) $('imgGalleryInput').value = '';
    renderImagesUI();
  }

  function buildPersistableImages() {
    return state.images
      .filter(img => img.status !== 'error' && (img.url || img.dataUrl))
      .slice(0, MAX_IMAGES)
      .map(img => {
        const out = {
          id: img.id || `img_${img.localId}`,
          url: img.url || img.dataUrl || '',
          storagePath: img.storagePath || '',
          sizeBytes: img.sizeBytes || 0,
          width: img.width || 0,
          height: img.height || 0,
          mime: img.mime || 'image/webp',
          checksum: img.checksum || '',
          createdAt: img.createdAt || new Date().toISOString(),
          version: img.version || 1,
          provider: img.provider || (String(img.url || '').startsWith('data:') ? 'offline-cache' : 'cloudflare-worker-r2'),
        };
        if (String(out.url).startsWith('data:') && img.dataUrl) {
          out.dataUrl = img.dataUrl;
        }
        return out;
      });
  }

  // ── Save & Next Flow ──
  function collectFormInput() {
    const name = $('inName').value.trim();
    const brand = $('inBrand').value.trim();
    const category = $('inCat').value.trim();
    const barcode = $('inBarcode').value.trim();
    const mrp = Number($('inMrp').value || 0);
    const sp = Number($('inSp').value || 0);
    const qtyRaw = $('inQty').value.trim();
    const qty = qtyRaw === '' ? 1 : Number(qtyRaw);
    const threshRaw = $('inThresh').value.trim();
    const threshold = threshRaw === '' ? 5 : Number(threshRaw);
    const fitment_group = $('inFitment').value.trim();
    const compatStr = $('inCompat').value.trim();
    const compatibility = compatStr
      ? compatStr.split(',').map(s => s.trim()).filter(Boolean)
      : [];
    const images = buildPersistableImages();
    const primaryImage = (images[0] && images[0].url) || '';

    return {
      id: state.editProduct ? state.editProduct.id : undefined,
      name,
      brand,
      category,
      barcode,
      sku: barcode,
      location: getCurrentLocationCode(),
      storage_type: state.storageType,
      mrp,
      sp,
      qty,
      stock: qty,
      threshold,
      fitment_group,
      compatibility,
      images,
      image: primaryImage,
    };
  }

  function clearUnlockedFields(forceAll = false) {
    state.editProduct = null;
    state.selectedPart = '';
    state.selectedVeh = null;
    $('editBadge').textContent = '';
    hideDupCard();

    $('inBarcode').value = '';
    $('inName').value = '';
    $('inMrp').value = '';
    $('inSp').value = '';
    $('inQty').value = '';
    $('inFitment').value = '';
    $('inCompat').value = '';

    if (forceAll || !state.locks.brand) $('inBrand').value = '';
    if (forceAll || !state.locks.category) $('inCat').value = '';
    if (forceAll || !state.locks.threshold) $('inThresh').value = '5';

    clearImagesState(forceAll);
    renderQuickChips();
  }

  function queueOfflineItem(input) {
    state.queue.push({
      qid: window.RAPID_API.genUuid(),
      input,
      queuedAt: new Date().toISOString(),
    });
    saveQueue();
  }

  async function saveAndNext() {
    if (!isPickerVerified()) { syncAuthGate(); return; }
    const initialInput = collectFormInput();
    if (!initialInput.name) {
      toast('Enter product name', 'err');
      $('inName').focus();
      return;
    }
    if (initialInput.mrp < 0 || initialInput.sp < 0 || initialInput.qty < 0 || initialInput.threshold < 0) {
      toast('Numbers cannot be negative', 'err');
      return;
    }

    if (!state.editProduct && initialInput.barcode) {
      const dup = checkBarcodeDuplicate(initialInput.barcode);
      if (dup) {
        toast('Duplicate barcode! Use options in yellow box.', 'warn');
        return;
      }
    }

    const btn = $('saveNextBtn');
    btn.disabled = true;

    const pendingUploads = state.images.filter(img => img.status === 'uploading' && img.promise).map(img => img.promise);
    if (pendingUploads.length > 0) {
      btn.textContent = 'Uploading imgs...';
      await Promise.allSettled(pendingUploads);
    }

    const input = collectFormInput();
    btn.textContent = 'Saving...';

    try {
      const saved = await window.RAPID_API.upsertProduct(input, state.existingCodes);
      indexProductInMemory(saved);
      state.lastSaved = saved;
      if (!state.editProduct) state.sessionCount++;

      saveRecent({
        id: saved.id,
        barcode: saved.barcode,
        name: saved.name,
        brand: saved.brand,
        category: saved.category,
        location: saved.primary_location || saved.location,
        mrp: saved.mrp,
        sp: saved.sp,
        stock: saved.total_stock ?? saved.stock ?? input.qty,
        image: saved.image || input.image || '',
        images: Array.isArray(saved.images) && saved.images.length > 0 ? saved.images : input.images,
        savedAt: new Date().toISOString(),
      });

      updateStatsBar();
      toast(`✓ Saved: ${saved.name.slice(0, 26)}`, 'ok');
      clearUnlockedFields(false);
      $('inBarcode').focus();
    } catch (err) {
      if (window.RAPID_API.isNetworkError(err)) {
        const built = window.RAPID_API.buildProductPayload(input, state.existingCodes);
        queueOfflineItem({ ...input, id: built.fullPayload.id, barcode: built.fullPayload.barcode, sku: built.fullPayload.sku });
        indexProductInMemory(built.fullPayload);
        state.lastSaved = built.fullPayload;
        state.sessionCount++;
        updateStatsBar();
        toast('Offline — queued for sync', 'warn');
        clearUnlockedFields(false);
        $('inBarcode').focus();
      } else {
        toast('Save error: ' + err.message, 'err');
      }
    } finally {
      btn.disabled = false;
      btn.textContent = 'Save & Next →';
    }
  }

  async function flushQueue() {
    if (state.queue.length === 0) {
      toast('Queue is empty');
      return;
    }
    $('flushQueueBtn').disabled = true;
    $('flushQueueBtn').textContent = 'Syncing...';

    const remaining = [];
    let synced = 0;
    for (const item of state.queue) {
      try {
        const itemInput = { ...item.input };
        if (Array.isArray(itemInput.images) && itemInput.images.length > 0) {
          const uploadedImgs = [];
          for (let i = 0; i < Math.min(MAX_IMAGES, itemInput.images.length); i++) {
            const img = itemInput.images[i];
            const srcUrl = (img && (img.url || img.dataUrl)) || (typeof img === 'string' ? img : '');
            if (srcUrl && srcUrl.startsWith('data:')) {
              const up = await window.RAPID_API.uploadImageToWorker(srcUrl, itemInput.id || itemInput.barcode || 'sync', {
                width: img.width || 0,
                height: img.height || 0,
                checksum: img.checksum || '',
                mime: img.mime || 'image/webp',
                imageCount: i,
              });
              uploadedImgs.push(up);
            } else if (img) {
              uploadedImgs.push(img);
            }
          }
          itemInput.images = uploadedImgs;
          itemInput.image = (uploadedImgs[0] && uploadedImgs[0].url) || '';
        }
        const saved = await window.RAPID_API.upsertProduct(itemInput, state.existingCodes);
        indexProductInMemory(saved);
        synced++;
      } catch (err) {
        remaining.push(item);
      }
    }
    state.queue = remaining;
    saveQueue();
    $('flushQueueBtn').disabled = false;
    $('flushQueueBtn').textContent = 'Sync Now';
    toast(`Synced ${synced} item(s)${remaining.length ? `, ${remaining.length} left` : ''}`, remaining.length ? 'warn' : 'ok');
  }

  function loadProductToForm(p, asClone = false) {
    if (!p) return;
    switchTab('walk');
    if (asClone) {
      state.editProduct = null;
      $('editBadge').textContent = 'CLONED';
      $('inBarcode').value = '';
      clearImagesState(true);
    } else {
      state.editProduct = p;
      $('editBadge').textContent = 'EDITING';
      $('inBarcode').value = p.barcode || p.sku || p.id || '';
      clearImagesState(true);
      state.images = normalizeExistingImages(p);
      renderImagesUI();
    }
    $('inName').value = p.name || '';
    $('inBrand').value = p.brand || '';
    $('inCat').value = p.category || '';
    $('inMrp').value = p.mrp || '';
    $('inSp').value = p.sp || '';
    $('inQty').value = asClone ? '' : (p.total_stock ?? p.stock ?? p.qty ?? 1);
    $('inThresh').value = p.threshold !== undefined ? p.threshold : 5;
    $('inFitment').value = p.fitment_group || '';
    $('inCompat').value = Array.isArray(p.compatibility) ? p.compatibility.join(', ') : '';
    applyLocationCode(p.primary_location || p.location || 'R1L1B1');
    hideDupCard();
    toast(asClone ? 'Cloned — scan new barcode & set Qty' : 'Loaded for editing');
  }

  // ── Bulk Paste Parser & Uploader ──
  function parseBulkLines(rawText) {
    const lines = String(rawText || '').split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    const defaultLoc = getCurrentLocationCode();
    const defaultBrand = $('inBrand').value.trim();
    const defaultCat = $('inCat').value.trim();
    const defaultThresh = Number($('inThresh').value || 5);

    const parsed = [];
    for (const line of lines) {
      const sep = line.includes('|') ? '|' : (line.includes('\t') ? '\t' : ',');
      const cols = line.split(sep).map(c => c.trim());
      if (!cols[0] || cols[0].toLowerCase() === 'name') continue;
      const loc = (cols[3] || defaultLoc).toUpperCase();
      parsed.push({
        name: cols[0],
        mrp: Math.max(0, Number(cols[1] || 0) || 0),
        qty: Math.max(0, Math.round(Number(cols[2] || 1) || 0)),
        stock: Math.max(0, Math.round(Number(cols[2] || 1) || 0)),
        location: loc,
        storage_type: window.RAPID_API.inferStorageType(loc, state.storageType),
        brand: cols[4] || defaultBrand,
        category: cols[5] || defaultCat,
        barcode: cols[6] || '',
        sp: Math.max(0, Number(cols[7] || 0) || 0),
        threshold: defaultThresh,
      });
    }
    return parsed;
  }

  function renderBulkPreview() {
    const rows = parseBulkLines($('bulkInput').value);
    $('bulkPreviewCount').textContent = `${rows.length} valid row(s) detected`;
    if (rows.length === 0) {
      $('bulkPreviewList').textContent = 'Paste lines above to preview before uploading.';
      return;
    }
    $('bulkPreviewList').innerHTML = rows.slice(0, 20).map((r, i) => `
      <div class="list-item">
        <div>
          <div class="list-name">${i + 1}. ${escapeHtml(r.name)}</div>
          <div class="list-sub">${escapeHtml(r.location)} • ${escapeHtml(r.brand || 'No Brand')} • ${escapeHtml(r.category || 'No Cat')} • ${escapeHtml(r.barcode || 'Auto-BC')}</div>
        </div>
        <div style="text-align:right;font-weight:700;">₹${r.mrp}<br/><span style="color:var(--t3);font-weight:600;">Qty ${r.qty}</span></div>
      </div>
    `).join('');
  }

  async function uploadBulkBatch() {
    if (!isPickerVerified()) { syncAuthGate(); return; }
    const rows = parseBulkLines($('bulkInput').value);
    if (rows.length === 0) {
      toast('No valid lines to upload', 'err');
      return;
    }
    const btn = $('bulkUploadBtn');
    btn.disabled = true;
    btn.textContent = `Uploading 0 / ${rows.length}...`;

    try {
      const saved = await window.RAPID_API.bulkUpsertProducts(rows, state.existingCodes, (done, total) => {
        btn.textContent = `Uploading ${done} / ${total}...`;
      });
      saved.forEach(indexProductInMemory);
      state.sessionCount += saved.length;
      updateStatsBar();
      $('bulkInput').value = '';
      renderBulkPreview();
      toast(`✓ Uploaded ${saved.length} products to Supabase!`, 'ok');
    } catch (err) {
      toast('Bulk upload failed: ' + err.message, 'err');
    } finally {
      btn.disabled = false;
      btn.textContent = 'Upload Batch to Supabase';
    }
  }

  // ── Recent, Queue & Live Search Views ──
  function renderQueueUI() {
    const el = $('queueList');
    if (state.queue.length === 0) {
      el.textContent = 'No pending items.';
      return;
    }
    el.innerHTML = state.queue.map(q => `
      <div class="list-item">
        <div>
          <div class="list-name">${escapeHtml(q.input.name)}</div>
          <div class="list-sub">${escapeHtml(q.input.location)} • Qty ${q.input.qty} • ₹${q.input.mrp}</div>
        </div>
        <span class="stat-pill warn">Queued</span>
      </div>
    `).join('');
  }

  function renderRecentUI() {
    const el = $('recentList');
    if (state.recent.length === 0) {
      el.textContent = 'Nothing saved yet in this session.';
      return;
    }
    el.innerHTML = state.recent.map((r, idx) => {
      const imgCount = Array.isArray(r.images) ? r.images.length : (r.image ? 1 : 0);
      return `
      <div class="list-item">
        <div>
          <div class="list-name">${escapeHtml(r.name)}</div>
          <div class="list-sub">${escapeHtml(r.location)} • ${escapeHtml(r.barcode)} • MRP ₹${r.mrp} • Qty ${r.stock}${imgCount ? ` • 📷 ${imgCount}` : ''}</div>
        </div>
        <div class="row-flex">
          <button type="button" class="mini-btn" data-recent-clone="${idx}">Clone</button>
          <button type="button" class="mini-btn or" data-recent-edit="${idx}">Edit</button>
        </div>
      </div>
    `;
    }).join('');
  }

  function renderDbSearch(query) {
    const q = String(query || '').trim().toLowerCase();
    const container = $('searchDbResults');
    if (!q) {
      container.innerHTML = '';
      return;
    }
    const hits = state.dbProducts.filter(p => {
      const hay = `${p.name || ''} ${p.barcode || ''} ${p.sku || ''} ${p.primary_location || p.location || ''} ${p.brand || ''}`.toLowerCase();
      return hay.includes(q);
    }).slice(0, 20);

    if (hits.length === 0) {
      container.innerHTML = '<div style="font-size:12px;color:var(--t3);">No match in loaded DB.</div>';
      return;
    }

    container.innerHTML = hits.map(p => {
      const key = escapeHtml(p.id || p.barcode || p.sku);
      const imgCount = Array.isArray(p.images) ? p.images.length : (p.image ? 1 : 0);
      return `
        <div class="list-item">
          <div>
            <div class="list-name">${escapeHtml(p.name)}</div>
            <div class="list-sub">${escapeHtml(p.primary_location || p.location || '-')} • ${escapeHtml(p.barcode || p.sku)} • MRP ₹${p.mrp || 0} • Stock ${p.total_stock ?? p.stock ?? 0}${imgCount ? ` • 📷 ${imgCount}` : ''}</div>
          </div>
          <button type="button" class="mini-btn or" data-db-edit="${key}">Edit</button>
        </div>
      `;
    }).join('');
  }

  // ── Camera Barcode Scanner ──
  async function startScanner() {
    $('scannerModal').classList.remove('hidden');
    $('scannerStatus').textContent = 'Starting camera...';
    state.scannerActive = true;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      state.scannerStream = stream;
      const video = $('scannerVideo');
      video.srcObject = stream;
      await video.play();
      $('scannerStatus').textContent = 'Point camera at barcode...';

      let detector = null;
      if ('BarcodeDetector' in window) {
        try {
          detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'qr_code'] });
        } catch (_) { detector = null; }
      }

      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d', { willReadFrequently: true });

      const tick = async () => {
        if (!state.scannerActive) return;
        if (video.readyState >= 2) {
          try {
            if (detector) {
              const codes = await detector.detect(video);
              if (codes && codes.length > 0 && codes[0].rawValue) {
                onBarcodeScanned(codes[0].rawValue);
                return;
              }
            }
            if (typeof window.jsQR === 'function') {
              canvas.width = Math.min(640, video.videoWidth || 640);
              canvas.height = Math.min(480, video.videoHeight || 480);
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const qr = window.jsQR(imgData.data, imgData.width, imgData.height, { inversionAttempts: 'dontInvert' });
              if (qr && qr.data) {
                onBarcodeScanned(qr.data);
                return;
              }
            }
          } catch (_) { }
        }
        if (state.scannerActive) setTimeout(() => requestAnimationFrame(tick), 160);
      };
      requestAnimationFrame(tick);
    } catch (e) {
      $('scannerStatus').textContent = 'Camera unavailable: ' + e.message;
    }
  }

  function stopScanner() {
    state.scannerActive = false;
    state.torchOn = false;
    if (state.scannerStream) {
      state.scannerStream.getTracks().forEach(t => t.stop());
      state.scannerStream = null;
    }
    $('scannerModal').classList.add('hidden');
  }

  function onBarcodeScanned(code) {
    const clean = String(code || '').trim();
    if (!clean) return;
    stopScanner();
    $('inBarcode').value = clean;
    const dup = checkBarcodeDuplicate(clean);
    if (dup) {
      toast('Existing item found — tap + Add Qty or Edit', 'warn');
    } else {
      toast('Scanned: ' + clean, 'ok');
      $('inName').focus();
    }
  }

  async function toggleTorch() {
    if (!state.scannerStream) return;
    const track = state.scannerStream.getVideoTracks()[0];
    if (!track || typeof track.applyConstraints !== 'function') return;
    try {
      state.torchOn = !state.torchOn;
      await track.applyConstraints({ advanced: [{ torch: state.torchOn }] });
    } catch (_) {
      toast('Flash not supported on this device');
    }
  }

  // ── Tabs & Modals ──
  function switchTab(tabName) {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.toggle('active', b.dataset.tab === tabName));
    $('tab-walk').classList.toggle('hidden', tabName !== 'walk');
    $('tab-bulk').classList.toggle('hidden', tabName !== 'bulk');
    $('tab-recent').classList.toggle('hidden', tabName !== 'recent');
    $('bottomBar').classList.toggle('hidden', tabName !== 'walk');
  }

  function openSettings() {
    if (!isPickerVerified()) {
      syncAuthGate();
      return;
    }
    const cfg = window.RAPID_CONFIG.load();
    $('cfgSupabaseUrl').value = cfg.supabaseUrl;
    $('cfgAnonKey').value = cfg.supabaseAnonKey;
    $('cfgWorkerUrl').value = cfg.cloudflareWorkerUrl;
    $('cfgGoal').value = cfg.targetCatalogGoal;
    $('settingsModal').classList.remove('hidden');
  }

  // ── Wire Events ──
  function wireEvents() {
    document.querySelectorAll('.tab-btn').forEach(btn => {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    });

    $('stShopBtn').addEventListener('click', () => { state.storageType = 'SHOP'; syncLocPreview(); });
    $('stWhBtn').addEventListener('click', () => { state.storageType = 'WAREHOUSE'; syncLocPreview(); });

    document.querySelectorAll('[data-adj]').forEach(btn => {
      btn.addEventListener('click', () => {
        const [part, delta] = btn.dataset.adj.split(':');
        adjustLoc(part, Number(delta));
      });
    });

    ['locRack', 'locLevel', 'locBin'].forEach(id => {
      $(id).addEventListener('input', syncLocPreview);
    });

    $('nextBinBtn').addEventListener('click', () => adjustLoc('bin', 1));
    $('nextLevelBtn').addEventListener('click', () => {
      adjustLoc('level', 1);
      $('locBin').value = 1;
      syncLocPreview();
    });

    document.querySelectorAll('[data-lock]').forEach(btn => {
      btn.addEventListener('click', () => {
        const k = btn.dataset.lock;
        state.locks[k] = !state.locks[k];
        saveLocks();
        renderLocks();
      });
    });

    $('inBarcode').addEventListener('input', e => checkBarcodeDuplicate(e.target.value));
    $('inBarcode').addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        e.preventDefault();
        const dup = checkBarcodeDuplicate($('inBarcode').value);
        if (!dup) $('inName').focus();
      }
    });

    $('autoBcBtn').addEventListener('click', () => {
      const code = window.RAPID_API.generateProductCode($('inBrand').value, $('inCat').value, state.existingCodes);
      $('inBarcode').value = code;
      hideDupCard();
      toast('Generated ' + code);
    });

    $('scanCamBtn').addEventListener('click', startScanner);
    $('closeScannerBtn').addEventListener('click', stopScanner);
    $('torchBtn').addEventListener('click', toggleTorch);

    $('dupAddQtyBtn').addEventListener('click', () => addQtyToDuplicate(false));
    $('dupNewBatchBtn').addEventListener('click', () => addQtyToDuplicate(true));
    $('dupEditBtn').addEventListener('click', () => loadProductToForm(state.matchedDup, false));
    $('dupDismissBtn').addEventListener('click', hideDupCard);

    $('toggleChipsBtn').addEventListener('click', () => {
      $('quickChipsWrap').classList.toggle('hidden');
    });

    $('cloneLastBtn').addEventListener('click', () => {
      if (!state.lastSaved) { toast('Save one product first to clone', 'warn'); return; }
      loadProductToForm(state.lastSaved, true);
    });

    $('partChips').addEventListener('click', e => {
      const btn = e.target.closest('[data-part]');
      if (!btn) return;
      state.selectedPart = state.selectedPart === btn.dataset.part ? '' : btn.dataset.part;
      if (btn.dataset.cat) $('inCat').value = btn.dataset.cat;
      applyQuickNameComposition();
    });

    $('vehChips').addEventListener('click', e => {
      const btn = e.target.closest('[data-veh]');
      if (!btn) return;
      const found = QUICK_VEHICLES.find(v => v.label === btn.dataset.veh);
      state.selectedVeh = (state.selectedVeh && found && state.selectedVeh.label === found.label) ? null : found;
      applyQuickNameComposition();
    });

    $('brandQuickChips').addEventListener('click', e => {
      const btn = e.target.closest('[data-brand]');
      if (!btn) return;
      $('inBrand').value = btn.dataset.brand;
      renderQuickChips();
    });

    $('inBrand').addEventListener('input', renderQuickChips);

    $('addImgCamBtn').addEventListener('click', () => {
      if (state.images.length >= MAX_IMAGES) {
        toast(`Maximum ${MAX_IMAGES} images allowed`, 'warn');
        return;
      }
      $('imgCamInput').click();
    });

    $('addImgGalleryBtn').addEventListener('click', () => {
      if (state.images.length >= MAX_IMAGES) {
        toast(`Maximum ${MAX_IMAGES} images allowed`, 'warn');
        return;
      }
      $('imgGalleryInput').click();
    });

    $('imgCamInput').addEventListener('change', e => {
      handleImageFilesSelected(e.target.files);
      e.target.value = '';
    });

    $('imgGalleryInput').addEventListener('change', e => {
      handleImageFilesSelected(e.target.files);
      e.target.value = '';
    });

    $('imgGrid').addEventListener('click', e => {
      const rmBtn = e.target.closest('[data-img-remove]');
      if (!rmBtn) return;
      removeImage(rmBtn.dataset.imgRemove, true);
    });

    $('toggleExtraBtn').addEventListener('click', () => {
      const wrap = $('extraFieldsWrap');
      const hidden = wrap.classList.toggle('hidden');
      $('toggleExtraBtn').textContent = hidden ? 'Show ▾' : 'Hide ▴';
    });

    ['inMrp', 'inSp', 'inQty'].forEach(id => {
      $(id).addEventListener('keydown', e => {
        if (e.key === 'Enter') {
          e.preventDefault();
          saveAndNext();
        }
      });
    });

    $('saveNextBtn').addEventListener('click', saveAndNext);
    $('clearBtn').addEventListener('click', () => { clearUnlockedFields(true); toast('Cleared'); });

    $('refreshBtn').addEventListener('click', refreshEndpointsAndCatalog);
    $('statQueue').addEventListener('click', () => { switchTab('recent'); flushQueue(); });
    $('flushQueueBtn').addEventListener('click', flushQueue);

    $('bulkInput').addEventListener('input', renderBulkPreview);
    $('bulkSampleBtn').addEventListener('click', () => {
      $('bulkInput').value = [
        'Clutch Cable Bajaj Pulsar 150 | 145 | 10 | R1L1B1 | Bajaj | Cable',
        'Front Brake Pad Honda Activa 6G | 220 | 15 | R1L1B2 | Honda | Brake Pad',
        'Air Filter Hero Splendor Plus | 110 | 20 | R1L1B3 | Hero | Air Filter'
      ].join('\n');
      renderBulkPreview();
    });
    $('bulkUploadBtn').addEventListener('click', uploadBulkBatch);

    $('searchDbInput').addEventListener('input', e => renderDbSearch(e.target.value));
    $('searchDbResults').addEventListener('click', e => {
      const btn = e.target.closest('[data-db-edit]');
      if (!btn) return;
      const p = state.dbMap.get(btn.dataset.dbEdit.toUpperCase());
      if (p) loadProductToForm(p, false);
    });

    $('recentList').addEventListener('click', e => {
      const editBtn = e.target.closest('[data-recent-edit]');
      const cloneBtn = e.target.closest('[data-recent-clone]');
      const idx = Number((editBtn || cloneBtn)?.dataset.recentEdit ?? (editBtn || cloneBtn)?.dataset.recentClone);
      if (isNaN(idx) || !state.recent[idx]) return;
      const r = state.recent[idx];
      const full = state.dbMap.get(String(r.id || r.barcode).toUpperCase()) || r;
      loadProductToForm(full, Boolean(cloneBtn));
    });

    $('settingsBtn').addEventListener('click', openSettings);
    $('closeSettingsBtn').addEventListener('click', () => $('settingsModal').classList.add('hidden'));
    $('resetCfgBtn').addEventListener('click', () => {
      if (!isPickerVerified()) { syncAuthGate(); return; }
      window.RAPID_CONFIG.reset();
      openSettings();
      toast('Reset to default endpoints');
    });
    $('saveCfgBtn').addEventListener('click', () => {
      if (!isPickerVerified()) { syncAuthGate(); return; }
      window.RAPID_CONFIG.save({
        supabaseUrl: $('cfgSupabaseUrl').value,
        supabaseAnonKey: $('cfgAnonKey').value,
        cloudflareWorkerUrl: $('cfgWorkerUrl').value,
        targetCatalogGoal: Number($('cfgGoal').value) || 5000,
      });
      $('settingsModal').classList.add('hidden');
      refreshEndpointsAndCatalog();
    });

    $('pinLockBtn').addEventListener('click', lockInterface);

    $('authGateForm').addEventListener('submit', async e => {
      e.preventDefault();
      setGateError('');
      const name = $('gateUsername').value.trim();
      const pin = $('gatePin').value.trim();
      if (!name || !/^\d{4}$/.test(pin)) {
        setGateError('Enter picker username and 4-digit PIN.');
        return;
      }

      const btn = $('gateSubmitBtn');
      btn.disabled = true;
      btn.textContent = 'Verifying...';
      try {
        const res = await window.RAPID_API.verifyPicker(name, pin);
        if (res && res.success && res.picker) {
          state.picker = {
            id: res.picker.id,
            name: res.picker.name || name,
            role: res.picker.role || 'picker',
            verified: true,
            verifiedAt: new Date().toISOString(),
          };
          localStorage.setItem(LS_PICKER, JSON.stringify(state.picker));
          $('gatePin').value = '';
          syncAuthGate();
          updateStatsBar();
          toast(`Welcome, ${state.picker.name}`, 'ok');
          refreshEndpointsAndCatalog();
        } else {
          setGateError((res && res.error) || 'Invalid username or PIN. Access denied.');
        }
      } catch (err) {
        setGateError('Verification failed: ' + (err.message || 'Network error'));
      } finally {
        btn.disabled = false;
        btn.textContent = 'Verify & Unlock →';
      }
    });

    window.addEventListener('online', () => {
      updateStatsBar();
      if (isPickerVerified() && state.queue.length > 0) flushQueue();
    });
    window.addEventListener('offline', updateStatsBar);
  }

  // ── Init ──
  document.addEventListener('DOMContentLoaded', () => {
    loadLocalState();
    syncAuthGate();
    syncLocPreview();
    renderLocks();
    renderDatalists();
    renderQuickChips();
    renderImagesUI();
    renderQueueUI();
    renderRecentUI();
    updateStatsBar();
    wireEvents();
    if (isPickerVerified()) {
      refreshEndpointsAndCatalog();
    } else if ($('gateUsername')) {
      $('gateUsername').focus();
    }
  });
})();
