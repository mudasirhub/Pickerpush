/**
 * Standalone Supabase & Cloudflare Endpoint Client for Rapid Catalog Entry
 * Zero dependencies on Prince Picker internals; uses pure fetch() against PostgREST & Worker APIs.
 */
(function (root) {
  function getCfg() {
    if (root.RAPID_CONFIG && typeof root.RAPID_CONFIG.load === 'function') {
      return root.RAPID_CONFIG.load();
    }
    return {
      supabaseUrl: '',
      supabaseAnonKey: '',
      cloudflareWorkerUrl: '',
    };
  }

  function supabaseHeaders(cfg, extra = {}) {
    return {
      'apikey': cfg.supabaseAnonKey,
      'Authorization': `Bearer ${cfg.supabaseAnonKey}`,
      'Content-Type': 'application/json',
      ...extra,
    };
  }

  function genUuid() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  const VEH_CODES = {
    'honda': 'HO', 'bajaj': 'BA', 'hero': 'HR',
    'tvs': 'TV', 'yamaha': 'YA', 'suzuki': 'SU',
    'royal enfield': 'RE', 'ktm': 'KT', 'kawasaki': 'KW',
    'piaggio': 'PI', 'mahindra': 'MH', 'jawa': 'JW',
    'triumph': 'TR', 'harley-davidson': 'HD', 'ducati': 'DU',
    'bmw': 'BM', 'generic': 'GN', 'universal': 'UN',
  };

  const COMP_CODES = {
    'cable': 'CL', 'brake pad': 'BP', 'brake disc': 'BD',
    'brake drum': 'BD', 'clutch plate': 'CP', 'chain sprocket': 'CS',
    'air filter': 'AF', 'oil filter': 'OF', 'fuel filter': 'FF',
    'spark plug': 'SP', 'battery': 'BT', 'headlight': 'HL',
    'taillight': 'TL', 'indicator': 'IN', 'bulb': 'BL',
    'horn': 'HN', 'mirror': 'MR', 'handle bar': 'HB',
    'grip': 'GR', 'lever': 'LV', 'foot rest': 'FR',
    'body panel': 'PN', 'mudguard': 'MG', 'seat': 'ST',
    'fuel tank': 'FT', 'exhaust': 'EX', 'silencer': 'SL',
    'carburetor': 'CB', 'fuel pump': 'FP', 'piston': 'PS',
    'piston ring': 'PR', 'cylinder': 'CY', 'valve': 'VL',
    'bearing': 'BR', 'oil seal': 'OS', 'gasket': 'GK',
    'coolant': 'CO', 'engine oil': 'EO', 'gear oil': 'GO',
    'brake fluid': 'BF', 'shock absorber': 'SA', 'wheel': 'WL',
    'tyre': 'TY', 'tube': 'TB', 'spoke': 'SK',
    'steering': 'SG', 'other': 'XX',
  };

  function getVehCode(brand) {
    if (!brand) return 'GN';
    const key = String(brand).toLowerCase().trim();
    for (const [k, v] of Object.entries(VEH_CODES)) {
      if (key.includes(k)) return v;
    }
    const clean = String(brand).replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase();
    return clean || 'GN';
  }

  function getCompCode(category) {
    if (!category) return 'XX';
    const key = String(category).toLowerCase().trim();
    for (const [k, v] of Object.entries(COMP_CODES)) {
      if (key.includes(k)) return v;
    }
    const clean = String(category).replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase();
    return clean || 'XX';
  }

  function getDeviceSuffix() {
    try {
      let did = localStorage.getItem('rc_device_id') || '';
      if (!did) {
        did = Math.random().toString(36).slice(2, 4).toUpperCase().padEnd(2, 'X');
        localStorage.setItem('rc_device_id', did);
      }
      return did.slice(0, 4);
    } catch (_) {
      return 'RC';
    }
  }

  function generateProductCode(brand, category, existingSet) {
    const veh = getVehCode(brand);
    const comp = getCompCode(category);
    const dev = getDeviceSuffix();
    let tries = 0;
    let code = '';
    do {
      const ts = (Date.now() + tries).toString().slice(-8);
      code = `PA-${veh}-${comp}-${ts}-${dev}`;
      tries++;
    } while (existingSet && existingSet.has(code.toUpperCase()) && tries < 10);
    return code;
  }

  function formatLocationCode(storageType, rack, level, bin) {
    const r = Math.max(1, Number(rack) || 1);
    const l = Math.max(1, Number(level) || 1);
    const b = Math.max(1, Number(bin) || 1);
    const prefix = String(storageType || 'SHOP').toUpperCase() === 'WAREHOUSE' ? 'W' : '';
    return `${prefix}R${r}L${l}B${b}`;
  }

  function inferStorageType(locationCode, explicitStorage) {
    if (explicitStorage === 'WAREHOUSE' || explicitStorage === 'SHOP') return explicitStorage;
    return String(locationCode || '').trim().toUpperCase().startsWith('W') ? 'WAREHOUSE' : 'SHOP';
  }

  /**
   * Builds a Prince-Picker-compatible product payload + normalized B1 batch row.
   */
  function buildProductPayload(input, existingSet) {
    const now = new Date().toISOString();
    const name = String(input.name || '').trim().slice(0, 200);
    const brand = String(input.brand || '').trim().slice(0, 100);
    const category = String(input.category || '').trim().slice(0, 100);
    const rawBarcode = String(input.barcode || input.sku || '').trim().slice(0, 100);
    const barcode = rawBarcode || generateProductCode(brand, category, existingSet);
    const id = String(input.id || barcode);
    const sku = String(input.sku || barcode);

    const loc = String(input.location || input.primary_location || 'R1L1B1').trim().toUpperCase().slice(0, 64);
    const storageType = inferStorageType(loc, input.storage_type || input.primary_storage);
    const mrp = Math.max(0, Number(input.mrp || 0) || 0);
    const sp = Math.max(0, Number(input.sp || 0) || 0);
    const qty = Math.max(0, Math.round(Number(input.stock ?? input.qty ?? 0) || 0));
    const threshold = Math.max(0, Math.round(Number(input.threshold !== undefined && input.threshold !== '' ? input.threshold : 5) || 0));
    const fitmentGroup = String(input.fitment_group || '').trim().slice(0, 100);
    const intact = Boolean(fitmentGroup || input.intact);
    const compatibility = Array.isArray(input.compatibility) ? input.compatibility : [];

    let locations = Array.isArray(input.locations) && input.locations.length > 0
      ? input.locations
      : [{
          storage_type: storageType,
          location: loc,
          qty: qty,
          threshold: threshold,
          is_primary: true,
        }];

    const shopStock = locations
      .filter(l => (l.storage_type || inferStorageType(l.location)) === 'SHOP')
      .reduce((sum, l) => sum + (Number(l.qty) || 0), 0);
    const totalStock = locations.reduce((sum, l) => sum + (Number(l.qty) || 0), 0);

    let batches = Array.isArray(input.batches) && input.batches.length > 0
      ? input.batches
      : [{
          id: genUuid(),
          product_id: id,
          sku: sku,
          batch_id: 'B1',
          mrp: mrp,
          stock_qty: totalStock,
          location: loc,
          created_at: now,
          updated_at: now,
        }];

    const batchTotal = batches.length > 1
      ? batches.reduce((sum, b) => sum + Math.max(0, Number(b.stock_qty || 0)), 0)
      : totalStock;

    const fullPayload = {
      id,
      sku,
      barcode,
      name,
      brand,
      category,
      location: loc,
      loc,
      primary_storage: storageType,
      primary_location: loc,
      storage_type: storageType,
      locations,
      mrp,
      sp,
      stock: batchTotal,
      total_stock: batchTotal,
      qty: shopStock,
      threshold,
      fitment_group: fitmentGroup,
      intact,
      is_intact: intact,
      compatibility,
      batches,
      images: [],
      image: '',
      updated_at: now,
    };

    const corePayload = {
      id,
      sku,
      barcode,
      name,
      brand,
      category,
      location: loc,
      loc,
      primary_storage: storageType,
      primary_location: loc,
      storage_type: storageType,
      locations,
      stock: batchTotal,
      mrp,
      fitment_group: fitmentGroup,
      intact,
      image: '',
      updated_at: now,
    };

    const legacyPayload = {
      id,
      sku,
      barcode,
      name,
      brand,
      category,
      location: loc,
      stock: batchTotal,
      mrp,
      fitment_group: fitmentGroup,
      intact,
      image: '',
      updated_at: now,
    };

    return {
      fullPayload,
      corePayload,
      legacyPayload,
      batchRow: batches[0],
    };
  }

  function isNetworkError(err) {
    if (!err) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
    const msg = String(err.message || err || '').toLowerCase();
    return msg.includes('failed to fetch') || msg.includes('network') || msg.includes('timeout') || msg.includes('abort');
  }

  async function parseRestError(res) {
    let text = '';
    try { text = await res.text(); } catch (_) { }
    try {
      const json = JSON.parse(text);
      return json.message || json.details || json.hint || json.error || `HTTP ${res.status}`;
    } catch (_) {
      return text || `HTTP ${res.status}`;
    }
  }

  async function verifyPicker(name, pin) {
    const cfg = getCfg();
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/rpc/fn_verify_picker`, {
      method: 'POST',
      headers: supabaseHeaders(cfg),
      body: JSON.stringify({ p_name: String(name || '').trim(), p_pin: String(pin || '').trim() }),
    });
    if (!res.ok) {
      throw new Error(await parseRestError(res));
    }
    return await res.json();
  }

  /**
   * Paginates across ALL products in Supabase (bypasses PostgREST 1,000-row default limit).
   */
  async function fetchAllProductsPaginated(onProgress) {
    const cfg = getCfg();
    const pageSize = 1000;
    let from = 0;
    let all = [];
    let totalCount = null;

    while (true) {
      const to = from + pageSize - 1;
      const selectCols = 'id,sku,barcode,name,brand,category,location,primary_location,storage_type,primary_storage,locations,mrp,sp,stock,total_stock,qty,threshold,fitment_group,intact,compatibility,batches,updated_at';
      const url = `${cfg.supabaseUrl}/rest/v1/products?select=${encodeURIComponent(selectCols)}&order=updated_at.desc`;
      const res = await fetch(url, {
        method: 'GET',
        headers: supabaseHeaders(cfg, {
          'Range-Unit': 'items',
          'Range': `${from}-${to}`,
          'Prefer': 'count=exact',
        }),
      });

      if (!res.ok) {
        // Fallback select '*' in case optional columns don't exist yet on a dev DB
        if (res.status === 400) {
          const fallbackRes = await fetch(`${cfg.supabaseUrl}/rest/v1/products?select=*`, {
            method: 'GET',
            headers: supabaseHeaders(cfg, {
              'Range-Unit': 'items',
              'Range': `${from}-${to}`,
              'Prefer': 'count=exact',
            }),
          });
          if (!fallbackRes.ok) throw new Error(await parseRestError(fallbackRes));
          const rows = await fallbackRes.json();
          const cr = fallbackRes.headers.get('content-range') || '';
          const m = cr.match(/\/(\d+)$/);
          if (m) totalCount = Number(m[1]);
          all = all.concat(rows || []);
          if (typeof onProgress === 'function') onProgress(all.length, totalCount);
          if (!rows || rows.length < pageSize) break;
          from += pageSize;
          continue;
        }
        throw new Error(await parseRestError(res));
      }

      const rows = await res.json();
      const cr = res.headers.get('content-range') || '';
      const m = cr.match(/\/(\d+)$/);
      if (m) totalCount = Number(m[1]);

      all = all.concat(rows || []);
      if (typeof onProgress === 'function') onProgress(all.length, totalCount);
      if (!rows || rows.length < pageSize) break;
      from += pageSize;
    }

    return { products: all, totalCount: totalCount ?? all.length };
  }

  async function postUpsert(table, onConflict, rows, cfg) {
    const res = await fetch(`${cfg.supabaseUrl}/rest/v1/${table}?on_conflict=${encodeURIComponent(onConflict)}`, {
      method: 'POST',
      headers: supabaseHeaders(cfg, {
        'Prefer': 'resolution=merge-duplicates,return=representation',
      }),
      body: JSON.stringify(rows),
    });
    if (!res.ok) {
      const msg = await parseRestError(res);
      const err = new Error(msg);
      err.status = res.status;
      throw err;
    }
    return await res.json();
  }

  async function upsertProduct(input, existingSet) {
    const cfg = getCfg();
    const { fullPayload, corePayload, legacyPayload, batchRow } = buildProductPayload(input, existingSet);
    const fullNoLoc = { ...fullPayload }; delete fullNoLoc.loc;
    const coreNoLoc = { ...corePayload }; delete coreNoLoc.loc;

    const attempts = [
      { payload: fullPayload, conflict: 'id' },
      { payload: fullNoLoc, conflict: 'id' },
      { payload: corePayload, conflict: 'id' },
      { payload: coreNoLoc, conflict: 'id' },
      { payload: legacyPayload, conflict: 'id' },
    ];

    let savedRows = null;
    let lastError = null;

    for (const att of attempts) {
      try {
        savedRows = await postUpsert('products', att.conflict, [att.payload], cfg);
        break;
      } catch (err) {
        lastError = err;
        if (isNetworkError(err)) throw err;
      }
    }

    if (!savedRows) {
      throw lastError || new Error('Product upsert failed');
    }

    const saved = savedRows[0] || fullPayload;

    // Also sync B1 batch row silently if product_batches table exists
    if (batchRow) {
      try {
        await postUpsert('product_batches', 'product_id,batch_id', [{
          id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(String(batchRow.id || '')) ? batchRow.id : genUuid(),
          product_id: String(saved.id || fullPayload.id),
          sku: String(saved.sku || fullPayload.sku),
          batch_id: String(batchRow.batch_id || 'B1'),
          mrp: Number(batchRow.mrp ?? fullPayload.mrp ?? 0),
          stock_qty: Math.max(0, Math.round(Number(batchRow.stock_qty ?? fullPayload.stock ?? 0))),
          location: String(batchRow.location || fullPayload.location || ''),
          created_at: batchRow.created_at || new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }], cfg);
      } catch (_) {
        // Non-blocking if product_batches migration hasn't run on target DB
      }
    }

    return saved;
  }

  async function bulkUpsertProducts(inputs, existingSet, onChunk) {
    const cfg = getCfg();
    const built = inputs.map(item => buildProductPayload(item, existingSet));
    const chunkSize = 200;
    const savedAll = [];

    for (let i = 0; i < built.length; i += chunkSize) {
      const chunk = built.slice(i, i + chunkSize);
      let rows = null;
      const tiers = [
        chunk.map(x => x.fullPayload),
        chunk.map(x => x.corePayload),
        chunk.map(x => x.legacyPayload),
      ];
      let lastErr = null;
      for (const tierRows of tiers) {
        try {
          rows = await postUpsert('products', 'id', tierRows, cfg);
          break;
        } catch (err) {
          lastErr = err;
          if (isNetworkError(err)) throw err;
        }
      }
      if (!rows) throw lastErr || new Error('Bulk upsert failed');
      savedAll.push(...rows);

      // Sync B1 batches for this chunk
      try {
        const batchRows = chunk.map((x, idx) => {
          const s = rows[idx] || x.fullPayload;
          return {
            id: genUuid(),
            product_id: String(s.id || x.fullPayload.id),
            sku: String(s.sku || x.fullPayload.sku),
            batch_id: 'B1',
            mrp: Number(x.fullPayload.mrp || 0),
            stock_qty: Math.max(0, Math.round(Number(x.fullPayload.stock || 0))),
            location: String(x.fullPayload.location || ''),
            created_at: x.fullPayload.updated_at,
            updated_at: x.fullPayload.updated_at,
          };
        });
        await postUpsert('product_batches', 'product_id,batch_id', batchRows, cfg);
      } catch (_) { }

      if (typeof onChunk === 'function') onChunk(savedAll.length, built.length);
    }

    return savedAll;
  }

  async function checkEndpointsHealth() {
    const cfg = getCfg();
    const out = { supabase: false, cloudflare: false, supabaseMsg: '', cloudflareMsg: '' };

    try {
      const res = await fetch(`${cfg.supabaseUrl}/rest/v1/products?select=id&limit=1`, {
        method: 'GET',
        headers: supabaseHeaders(cfg),
      });
      out.supabase = res.ok;
      out.supabaseMsg = res.ok ? 'Connected' : `HTTP ${res.status}`;
    } catch (e) {
      out.supabaseMsg = e.message || 'Unreachable';
    }

    if (cfg.cloudflareWorkerUrl) {
      try {
        const res = await fetch(`${cfg.cloudflareWorkerUrl}/health`, { method: 'GET' });
        out.cloudflare = res.status < 500;
        out.cloudflareMsg = res.ok ? 'Ready' : `HTTP ${res.status}`;
      } catch (e) {
        out.cloudflareMsg = 'Offline / Blocked';
      }
    } else {
      out.cloudflareMsg = 'Not set';
    }

    return out;
  }

  const api = {
    genUuid,
    generateProductCode,
    formatLocationCode,
    inferStorageType,
    buildProductPayload,
    isNetworkError,
    verifyPicker,
    fetchAllProductsPaginated,
    upsertProduct,
    bulkUpsertProducts,
    checkEndpointsHealth,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.RAPID_API = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
