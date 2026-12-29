/**
 * Camada de Analytics Consent-Gated e Sem Dados Pessoais (Privacy by Design).
 * - Respeita o consentimento LGPD existente no portal (localStorage: tc_lgpd_accepted).
 * - Nunca carrega scripts de terceiros nem faz chamadas de rede externas.
 * - Integra de forma passiva com window.gtag / window.dataLayer apenas se já estiverem autorizados e presentes.
 * - Bloqueia estritamente qualquer campo fora da allowlist (zero PII, zero valores financeiros/campos livres).
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.RaioXAnalytics = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const CONSENT_KEY = 'tc_lgpd_accepted';
  const UTM_STORAGE_KEY = 'tc_raiox_utm';
  const UTM_KEYS = Object.freeze([
    'utm_source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'utm_term'
  ]);

  const ALLOWED_EVENTS = Object.freeze([
    'calculator_started',
    'calculator_completed',
    'result_shared',
    'diagnostic_cta_clicked',
    'lead_confirmed'
  ]);

  const ALLOWED_PROPERTIES = Object.freeze({
    calculator_started: Object.freeze(['page', 'frequency_mode', 'has_category']),
    calculator_completed: Object.freeze(['page', 'frequency_mode', 'category_bucket', 'reduction_bucket']),
    result_shared: Object.freeze(['page', 'method', 'show_values']),
    diagnostic_cta_clicked: Object.freeze(['page', 'cta', 'channel']),
    lead_confirmed: Object.freeze(['page', 'channel', 'confirmed_by_backend'])
  });

  const ALLOWED_VALUES = Object.freeze({
    frequency_mode: Object.freeze(['daily', 'weekly']),
    category_bucket: Object.freeze(['financeiro', 'compras', 'rh', 'atendimento', 'ti', 'outros', 'nao_informado']),
    reduction_bucket: Object.freeze(['0', '25', '50', '75', '100', 'custom']),
    method: Object.freeze(['download_png', 'native_share', 'copy_link']),
    cta: Object.freeze(['primary_diagnostic', 'secondary_understand', 'email_alternative']),
    channel: Object.freeze(['whatsapp', 'email'])
  });

  function sanitizeUtmValue(raw) {
    if (typeof raw !== 'string') return '';
    return raw.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 64);
  }

  function extractUtmsFromSearch(search) {
    const out = {};
    if (typeof search !== 'string' || !search) return out;
    let params;
    try {
      params = new URLSearchParams(search.startsWith('?') ? search : `?${search}`);
    } catch (e) {
      return out;
    }
    UTM_KEYS.forEach((key) => {
      const value = sanitizeUtmValue(params.get(key) || '');
      if (value) out[key] = value;
    });
    return out;
  }

  function toReductionBucket(pct) {
    const num = Number(pct);
    if (!Number.isFinite(num)) return 'custom';
    if (num === 0 || num === 25 || num === 50 || num === 75 || num === 100) {
      return String(num);
    }
    return 'custom';
  }

  function sanitizePayload(eventName, rawPayload, utms) {
    if (!ALLOWED_EVENTS.includes(eventName)) {
      return null;
    }
    const allowedKeys = ALLOWED_PROPERTIES[eventName] || [];
    const safe = { page: '/raio-x-retrabalho' };
    const source = rawPayload && typeof rawPayload === 'object' ? rawPayload : {};

    allowedKeys.forEach((key) => {
      if (key === 'page') return;
      if (!(key in source)) return;
      const val = source[key];

      if (typeof val === 'boolean') {
        safe[key] = val;
        return;
      }
      if (typeof val === 'string') {
        const enumList = ALLOWED_VALUES[key];
        if (enumList && enumList.includes(val)) {
          safe[key] = val;
        }
      }
    });

    // Preserva somente UTMs sanitizadas (sem URL completa, sem dados pessoais)
    if (utms && typeof utms === 'object') {
      UTM_KEYS.forEach((utmKey) => {
        const cleaned = sanitizeUtmValue(utms[utmKey] || '');
        if (cleaned) {
          safe[utmKey] = cleaned;
        }
      });
    }

    return safe;
  }

  function createTracker(deps) {
    const env = deps && typeof deps === 'object'
      ? deps
      : (typeof window !== 'undefined' ? window : {});

    const getStorage = (name) => {
      try {
        return env[name] || null;
      } catch (e) {
        return null;
      }
    };

    const firedOnce = new Set();
    let lastCompletedSignature = '';
    let memoryUtms = extractUtmsFromSearch(env.location ? env.location.search : '');

    function hasConsent() {
      const ls = getStorage('localStorage');
      if (!ls || typeof ls.getItem !== 'function') return false;
      try {
        return ls.getItem(CONSENT_KEY) === 'true';
      } catch (e) {
        return false;
      }
    }

    function syncUtmsWithSession() {
      const ss = getStorage('sessionStorage');
      if (!hasConsent() || !ss) return;
      try {
        if (Object.keys(memoryUtms).length > 0) {
          ss.setItem(UTM_STORAGE_KEY, JSON.stringify(memoryUtms));
        } else {
          const saved = ss.getItem(UTM_STORAGE_KEY);
          if (saved) {
            const parsed = JSON.parse(saved);
            if (parsed && typeof parsed === 'object') {
              const cleaned = {};
              UTM_KEYS.forEach((k) => {
                const v = sanitizeUtmValue(parsed[k] || '');
                if (v) cleaned[k] = v;
              });
              memoryUtms = cleaned;
            }
          }
        }
      } catch (e) {
        // Ignora indisponibilidade de sessionStorage sem quebrar UX
      }
    }

    function getUtms() {
      if (hasConsent()) {
        syncUtmsWithSession();
      }
      return { ...memoryUtms };
    }

    function track(eventName, rawPayload, options) {
      // lead_confirmed só pode ser emitido quando houver confirmação real de envio (ex.: backend futuro)
      if (eventName === 'lead_confirmed' && !(rawPayload && rawPayload.confirmed_by_backend === true)) {
        return { sent: false, reason: 'requires_real_confirmation', event: eventName };
      }

      const payload = sanitizePayload(eventName, rawPayload, getUtms());
      if (!payload) {
        return { sent: false, reason: 'event_not_allowed', event: eventName };
      }

      if (options && options.onceKey) {
        if (firedOnce.has(options.onceKey)) {
          return { sent: false, reason: 'deduplicated', event: eventName };
        }
      }

      if (eventName === 'calculator_completed') {
        const sig = `${payload.frequency_mode}|${payload.category_bucket || 'nao_informado'}|${payload.reduction_bucket || 'custom'}`;
        if (options && options.dedupeSameSignature && sig === lastCompletedSignature) {
          return { sent: false, reason: 'deduplicated', event: eventName };
        }
        lastCompletedSignature = sig;
      }

      if (!hasConsent()) {
        return { sent: false, reason: 'no_consent', event: eventName };
      }

      if (options && options.onceKey) {
        firedOnce.add(options.onceKey);
      }

      // 1. Integração passiva com gtag/dataLayer caso já estejam carregados e autorizados no site
      if (typeof env.gtag === 'function') {
        try {
          env.gtag('event', eventName, payload);
        } catch (e) {}
      } else if (Array.isArray(env.dataLayer)) {
        try {
          env.dataLayer.push({ event: eventName, ...payload });
        } catch (e) {}
      }

      // 2. Evento local para observabilidade/testes sem tráfego externo
      if (typeof env.dispatchEvent === 'function' && typeof env.CustomEvent === 'function') {
        try {
          env.dispatchEvent(new env.CustomEvent('tcai:analytics', {
            detail: { event: eventName, payload, timestamp: Date.now() }
          }));
        } catch (e) {}
      }

      return { sent: true, event: eventName, payload };
    }

    function onConsentGranted() {
      syncUtmsWithSession();
    }

    return {
      hasConsent,
      getUtms,
      track,
      onConsentGranted,
      toReductionBucket
    };
  }

  return {
    CONSENT_KEY,
    UTM_KEYS,
    ALLOWED_EVENTS,
    ALLOWED_PROPERTIES,
    extractUtmsFromSearch,
    sanitizeUtmValue,
    sanitizePayload,
    toReductionBucket,
    createTracker
  };
});
