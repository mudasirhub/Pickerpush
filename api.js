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

    const rawImagesList = Array.isArray(input.images) && input.images.length > 0
      ? input.images
      : (input.image ? [{ id: 'img_primary', url: input.image, mime: 'image/webp' }] : []);

    const imagesList = rawImagesList.slice(0, 4).map(img => {
      if (typeof img === 'string') {
        return img.startsWith('blob:') ? '' : img.trim();
      }
      if (img && typeof img === 'object') {
        const u = typeof img.url === 'string' ? img.url.trim() : '';
        if (u.startsWith('blob:')) {
          const fallback = (img.dataUrl && !img.dataUrl.startsWith('blob:')) ? img.dataUrl : '';
          return { ...img, url: fallback };
        }
        if (u && /^https?:\/\//i.test(u) && img.dataUrl) {
          const copy = { ...img };
          delete copy.dataUrl;
          return copy;
        }
        return img;
      }
      return null;
    }).filter(img => {
      if (!img) return false;
      if (typeof img === 'string') return img.length > 0;
      if (typeof img === 'object') return Boolean(img.url || img.dataUrl);
      return false;
    });

    let primaryImage = (imagesList[0] && (imagesList[0].url || (typeof imagesList[0] === 'string' ? imagesList[0] : ''))) ||
      (typeof input.image === 'string' ? input.image.trim() : '');
    if (typeof primaryImage === 'string' && primaryImage.startsWith('blob:')) primaryImage = '';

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
      images: imagesList,
      image: primaryImage,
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
      image: primaryImage,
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
      image: primaryImage,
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
      const selectCols = 'id,sku,barcode,name,brand,category,location,primary_location,storage_type,primary_storage,locations,mrp,sp,stock,total_stock,qty,threshold,fitment_group,intact,compatibility,batches,image,images,updated_at';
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

  function dataUrlToBlob(dataUrl, mimeHint) {
    const arr = String(dataUrl || '').split(',');
    const mime = mimeHint || (arr[0].match(/:(.*?);/) || [])[1] || 'image/webp';
    const bstr = atob(arr[1] || '');
    let n = bstr.length;
    const u8arr = new Uint8Array(n);
    while (n--) u8arr[n] = bstr.charCodeAt(n);
    return new Blob([u8arr], { type: mime });
  }

  async function sha256Hex(blob) {
    try {
      if (typeof crypto !== 'undefined' && crypto.subtle && blob && typeof blob.arrayBuffer === 'function') {
        const buf = await blob.arrayBuffer();
        const hashBuf = await crypto.subtle.digest('SHA-256', buf);
        return Array.from(new Uint8Array(hashBuf)).map(b => b.toString(16).padStart(2, '0')).join('');
      }
    } catch (_) { }
    return '';
  }

  function loadImageFromFile(fileOrBlob) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      const objUrl = URL.createObjectURL(fileOrBlob);
      img.onload = () => {
        URL.revokeObjectURL(objUrl);
        resolve(img);
      };
      img.onerror = () => {
        URL.revokeObjectURL(objUrl);
        reject(new Error('Could not decode image file'));
      };
      img.src = objUrl;
    });
  }

  /**
   * Optimizes an image file to WebP (or JPEG fallback) <= 700 KB, max 1400px, stripping EXIF.
   */
  async function optimizeImageFile(file) {
    if (!file || !(file instanceof Blob)) {
      throw new Error('Invalid image file');
    }
    const maxDim = 1400;
    const targetMaxBytes = 700 * 1024;
    const img = await loadImageFromFile(file);
    const origW = img.naturalWidth || img.width;
    const origH = img.naturalHeight || img.height;
    if (!origW || !origH) {
      throw new Error('Invalid image dimensions');
    }

    let targetW = origW;
    let targetH = origH;
    if (origW > maxDim || origH > maxDim) {
      const ratio = origW >= origH ? maxDim / origW : maxDim / origH;
      targetW = Math.round(origW * ratio);
      targetH = Math.round(origH * ratio);
    }

    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let mime = 'image/webp';
    try {
      if (canvas.toDataURL('image/webp').indexOf('data:image/webp') !== 0) mime = 'image/jpeg';
    } catch (_) {
      mime = 'image/jpeg';
    }

    let w = targetW;
    let h = targetH;
    let quality = 0.85;
    let blob = null;
    let dataUrl = '';

    for (let i = 0; i < 20; i++) {
      canvas.width = w;
      canvas.height = h;
      ctx.clearRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      dataUrl = canvas.toDataURL(mime, quality);
      blob = dataUrlToBlob(dataUrl, mime);
      if (blob.size <= targetMaxBytes) break;
      if (quality > 0.70) {
        quality = Math.max(0.70, quality - 0.05);
      } else {
        w = Math.floor(w * 0.95);
        h = Math.floor(h * 0.95);
        if (w < 100 || h < 100) break;
      }
    }

    const checksum = await sha256Hex(blob);
    return {
      blob,
      dataUrl,
      width: w,
      height: h,
      sizeBytes: blob.size,
      mime,
      checksum,
    };
  }

  function resolveWorkerUploadUrl(cfg) {
    const raw = String((cfg && cfg.cloudflareWorkerUrl) || '').trim().replace(/\/+$/, '');
    if (!raw) return '';
    return raw.endsWith('/upload') ? raw : `${raw}/upload`;
  }

  function resolveWorkerDeleteUrl(cfg) {
    const raw = String((cfg && cfg.cloudflareWorkerUrl) || '').trim().replace(/\/+$/, '').replace(/\/upload$/i, '');
    return raw ? `${raw}/delete` : '';
  }

  /**
   * Uploads an optimized image Blob (or dataUrl) to Cloudflare R2 via the image worker.
   */
  async function uploadImageToWorker(blobOrDataUrl, productId, meta = {}) {
    const cfg = getCfg();
    const uploadUrl = resolveWorkerUploadUrl(cfg);
    if (!uploadUrl) {
      throw new Error('Cloudflare Worker URL is not configured');
    }

    let blob = blobOrDataUrl;
    if (typeof blobOrDataUrl === 'string' && blobOrDataUrl.startsWith('data:')) {
      blob = dataUrlToBlob(blobOrDataUrl);
    }
    if (!(blob instanceof Blob)) {
      throw new Error('Invalid image blob');
    }

    const mime = blob.type || meta.mime || 'image/webp';
    const ext = mime === 'image/jpeg' ? 'jpg' : (mime === 'image/png' ? 'png' : 'webp');
    const cleanProdId = String(productId || 'draft').replace(/[^a-zA-Z0-9_-]/g, '_') || 'draft';
    const uuid = genUuid();
    const width = Number(meta.width) || 0;
    const height = Number(meta.height) || 0;
    const checksum = String(meta.checksum || '');
    const imageCount = Math.min(3, Math.max(0, Number(meta.imageCount) || 0));

    const retryDelays = [1000, 2500];
    let lastErr = null;

    for (let attempt = 0; attempt <= retryDelays.length; attempt++) {
      try {
        const fd = new FormData();
        fd.append('file', blob, `${uuid}.${ext}`);
        fd.append('productId', cleanProdId);
        fd.append('checksum', checksum);
        fd.append('width', String(width));
        fd.append('height', String(height));

        const res = await fetch(uploadUrl, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${cfg.supabaseAnonKey}`,
            'X-Product-ID': cleanProdId,
            'X-Checksum': checksum,
            'X-Image-Width': String(width),
            'X-Image-Height': String(height),
            'X-Image-Count': String(imageCount),
          },
          body: fd,
        });

        if (res.ok) {
          const data = await res.json();
          if (data && data.success && data.url) {
            return {
              id: data.id || `img_${uuid}`,
              url: data.url,
              storagePath: data.storagePath || `products/${cleanProdId}/${uuid}.${ext}`,
              sizeBytes: data.sizeBytes || blob.size,
              width: data.width || width,
              height: data.height || height,
              mime: data.mime || mime,
              checksum: data.checksum || checksum,
              createdAt: data.createdAt || new Date().toISOString(),
              version: data.version || 1,
              uploaded: true,
              remote: true,
              provider: 'cloudflare-worker-r2',
            };
          }
          throw new Error(data?.error || 'Worker returned invalid response');
        }

        const msg = await parseRestError(res);
        lastErr = new Error(msg);
        if (res.status >= 400 && res.status < 500 && res.status !== 429 && res.status !== 408) {
          throw lastErr;
        }
      } catch (err) {
        lastErr = err;
        if (err && err.message && !isNetworkError(err) && attempt >= retryDelays.length) break;
      }

      if (attempt < retryDelays.length) {
        await new Promise(r => setTimeout(r, retryDelays[attempt]));
      }
    }

    throw lastErr || new Error('Image upload failed');
  }

  async function deleteImageFromWorker(urlOrPath) {
    if (!urlOrPath) return false;
    const cfg = getCfg();
    const deleteBase = resolveWorkerDeleteUrl(cfg);
    if (!deleteBase) return false;

    try {
      let storagePath = String(urlOrPath).trim();
      if (/^https?:\/\//i.test(storagePath)) {
        storagePath = new URL(storagePath).pathname;
      }
      storagePath = storagePath.replace(/\/+/g, '/').replace(/^\/+/, '');
      if (!storagePath.startsWith('products/')) return false;

      const res = await fetch(`${deleteBase}?path=${encodeURIComponent(storagePath)}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${cfg.supabaseAnonKey}`,
        },
      });
      return res.ok;
    } catch (_) {
      return false;
    }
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
    optimizeImageFile,
    uploadImageToWorker,
    deleteImageFromWorker,
    dataUrlToBlob,
    checkEndpointsHealth,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.RAPID_API = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
