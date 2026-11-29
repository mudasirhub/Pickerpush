/**
 * Standalone Rapid Catalog Entry Configuration
 * Connects directly to Supabase & Cloudflare endpoints without mixing with Prince Picker app files.
 */
(function (window) {
  const DEFAULTS = {
    supabaseUrl: 'https://jzwpbiqiplsuuukbxhnq.supabase.co',
    supabaseAnonKey: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6Imp6d3BiaXFpcGxzdXV1a2J4aG5xIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ4NjQzNDcsImV4cCI6MjEwMDQ0MDM0N30.-Sxvmx1hsz3P64GKS_77T2iGDTYj5ysMtQZxw1vdtM0',
    cloudflareWorkerUrl: 'https://prince-picker-image-worker.prince-picker.workers.dev',
    cloudflareR2PublicUrl: 'https://pub-f1e8b42c57c64598b4251559ff578b2e.r2.dev',
    targetCatalogGoal: 5000,
  };

  const LS_KEY = 'rc_endpoint_config_v1';

  function loadConfig() {
    let saved = {};
    try {
      const raw = localStorage.getItem(LS_KEY);
      if (raw) saved = JSON.parse(raw) || {};
    } catch (_) { }
    return {
      supabaseUrl: String(saved.supabaseUrl || DEFAULTS.supabaseUrl).replace(/\/+$/, ''),
      supabaseAnonKey: String(saved.supabaseAnonKey || DEFAULTS.supabaseAnonKey).trim(),
      cloudflareWorkerUrl: String(saved.cloudflareWorkerUrl || DEFAULTS.cloudflareWorkerUrl).replace(/\/+$/, ''),
      cloudflareR2PublicUrl: String(saved.cloudflareR2PublicUrl || DEFAULTS.cloudflareR2PublicUrl).replace(/\/+$/, ''),
      targetCatalogGoal: Number(saved.targetCatalogGoal) > 0 ? Number(saved.targetCatalogGoal) : DEFAULTS.targetCatalogGoal,
    };
  }

  function saveConfig(next) {
    const merged = { ...loadConfig(), ...(next || {}) };
    try {
      localStorage.setItem(LS_KEY, JSON.stringify(merged));
    } catch (_) { }
    return loadConfig();
  }

  function resetConfig() {
    try { localStorage.removeItem(LS_KEY); } catch (_) { }
    return loadConfig();
  }

  window.RAPID_CONFIG = {
    DEFAULTS,
    load: loadConfig,
    save: saveConfig,
    reset: resetConfig,
  };
})(window);
