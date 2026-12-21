/**
 * Identité de l'appareil : navigateur, écran, WebGL, audio, mémoire. Aucune lecture ne doit faire échouer
 * la page : chaque accès est protégé, une valeur absente vaut `null`.
 */
const safe = <T>(f: () => T): T | null => { try { const v = f(); return v === undefined ? null : v; } catch { return null; } };

export interface GlInfo {
  contexte: 'webgl2' | 'webgl' | null;
  version: string | null;
  glsl: string | null;
  vendor: string | null;
  renderer: string | null;
  vendorNonMasque: string | null;
  rendererNonMasque: string | null;
  MAX_TEXTURE_SIZE: number | null;
  MAX_TEXTURE_IMAGE_UNITS: number | null;
  MAX_COMBINED_TEXTURE_IMAGE_UNITS: number | null;
  MAX_ARRAY_TEXTURE_LAYERS: number | null;
  MAX_VERTEX_UNIFORM_VECTORS: number | null;
  MAX_FRAGMENT_UNIFORM_VECTORS: number | null;
  MAX_SAMPLES: number | null;
  MAX_RENDERBUFFER_SIZE: number | null;
  MAX_VIEWPORT_DIMS: number[] | null;
  highpFragment: { precision: number; rangeMin: number; rangeMax: number } | null;
  mediumpFragment: { precision: number; rangeMin: number; rangeMax: number } | null;
  attributsContexteParDefaut: Record<string, unknown> | null;
  compression: { astc: boolean; etc2: boolean; etc1: boolean; s3tc: boolean; pvrtc: boolean; bptc: boolean };
  extensions: string[];
  erreur?: string;
}

/** Lit WebGL sur un canvas jetable (WebGL 2, sinon 1), puis libère le contexte. */
export function readGl(): GlInfo {
  const canvas = document.createElement('canvas');
  canvas.width = 4; canvas.height = 4;
  let gl: WebGLRenderingContext | WebGL2RenderingContext | null = null;
  let contexte: GlInfo['contexte'] = null;
  try { gl = canvas.getContext('webgl2') as WebGL2RenderingContext | null; if (gl) contexte = 'webgl2'; } catch { /* repli */ }
  if (!gl) { try { gl = (canvas.getContext('webgl') ?? canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null; if (gl) contexte = 'webgl'; } catch { /* aucun */ } }
  const empty: GlInfo = {
    contexte: null, version: null, glsl: null, vendor: null, renderer: null, vendorNonMasque: null, rendererNonMasque: null,
    MAX_TEXTURE_SIZE: null, MAX_TEXTURE_IMAGE_UNITS: null, MAX_COMBINED_TEXTURE_IMAGE_UNITS: null, MAX_ARRAY_TEXTURE_LAYERS: null,
    MAX_VERTEX_UNIFORM_VECTORS: null, MAX_FRAGMENT_UNIFORM_VECTORS: null, MAX_SAMPLES: null, MAX_RENDERBUFFER_SIZE: null, MAX_VIEWPORT_DIMS: null,
    highpFragment: null, mediumpFragment: null, attributsContexteParDefaut: null,
    compression: { astc: false, etc2: false, etc1: false, s3tc: false, pvrtc: false, bptc: false }, extensions: []
  };
  if (!gl) return { ...empty, erreur: 'aucun contexte WebGL' };
  const g = gl;
  const p = (name: string) => safe(() => {
    const k = (g as unknown as Record<string, number>)[name];
    if (k === undefined) return null;
    const v = g.getParameter(k);
    return v && typeof v === 'object' && 'length' in v ? Array.from(v as ArrayLike<number>) : v;
  });
  const dbg = safe(() => g.getExtension('WEBGL_debug_renderer_info'));
  const prec = (t: number) => safe(() => { const f = g.getShaderPrecisionFormat(g.FRAGMENT_SHADER, t); return f ? { precision: f.precision, rangeMin: f.rangeMin, rangeMax: f.rangeMax } : null; });
  const ext = safe(() => g.getSupportedExtensions()) ?? [];
  const has = (re: RegExp) => ext.some(e => re.test(e));
  const info: GlInfo = {
    contexte,
    version: p('VERSION'), glsl: p('SHADING_LANGUAGE_VERSION'), vendor: p('VENDOR'), renderer: p('RENDERER'),
    vendorNonMasque: dbg ? safe(() => g.getParameter(dbg.UNMASKED_VENDOR_WEBGL)) : null,
    rendererNonMasque: dbg ? safe(() => g.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : null,
    MAX_TEXTURE_SIZE: p('MAX_TEXTURE_SIZE'), MAX_TEXTURE_IMAGE_UNITS: p('MAX_TEXTURE_IMAGE_UNITS'),
    MAX_COMBINED_TEXTURE_IMAGE_UNITS: p('MAX_COMBINED_TEXTURE_IMAGE_UNITS'),
    MAX_ARRAY_TEXTURE_LAYERS: contexte === 'webgl2' ? p('MAX_ARRAY_TEXTURE_LAYERS') : null,
    MAX_VERTEX_UNIFORM_VECTORS: p('MAX_VERTEX_UNIFORM_VECTORS'), MAX_FRAGMENT_UNIFORM_VECTORS: p('MAX_FRAGMENT_UNIFORM_VECTORS'),
    MAX_SAMPLES: contexte === 'webgl2' ? p('MAX_SAMPLES') : null,
    MAX_RENDERBUFFER_SIZE: p('MAX_RENDERBUFFER_SIZE'), MAX_VIEWPORT_DIMS: p('MAX_VIEWPORT_DIMS'),
    highpFragment: prec(g.HIGH_FLOAT), mediumpFragment: prec(g.MEDIUM_FLOAT),
    attributsContexteParDefaut: safe(() => g.getContextAttributes() as unknown as Record<string, unknown>),
    compression: {
      astc: has(/compressed_texture_astc/), etc2: has(/compressed_texture_etc$/), etc1: has(/compressed_texture_etc1/),
      s3tc: has(/compressed_texture_s3tc/), pvrtc: has(/compressed_texture_pvrtc/), bptc: has(/texture_compression_bptc/)
    },
    extensions: ext.slice().sort()
  };
  safe(() => g.getExtension('WEBGL_lose_context')?.loseContext());
  return info;
}

export interface Memoire {
  performanceMemory: { jsHeapSizeLimit: number; totalJSHeapSize: number; usedJSHeapSize: number } | null;
  /** Fonctions mémoire trouvées sous `webapis` (Samsung) : nom complet → valeur renvoyée. */
  webapis: Record<string, unknown> | null;
}

/** Mémoire lisible maintenant (Chromium : `performance.memory` ; Samsung : `webapis.*.get…Memory…`). */
export function readMemory(): Memoire {
  const pm = safe(() => (performance as unknown as { memory?: Memoire['performanceMemory'] }).memory ?? null);
  let webapis: Record<string, unknown> | null = null;
  const w = safe(() => (window as unknown as { webapis?: Record<string, unknown> }).webapis ?? null);
  if (w) {
    webapis = {};
    for (const ns of safe(() => Object.keys(w)) ?? []) {
      const o = safe(() => w[ns] as Record<string, unknown>);
      if (!o || typeof o !== 'object') continue;
      for (const k of ['getWebAppMemoryUsage', 'getWebAppMemoryLimit', 'getTotalMemory', 'getAvailableMemory']) {
        const f = safe(() => o[k]);
        if (typeof f === 'function') webapis[`${ns}.${k}`] = safe(() => (f as () => unknown).call(o));
      }
    }
  }
  return {
    performanceMemory: pm ? { jsHeapSizeLimit: pm.jsHeapSizeLimit, totalJSHeapSize: pm.totalJSHeapSize, usedJSHeapSize: pm.usedJSHeapSize } : null,
    webapis
  };
}

export interface Appareil {
  agentUtilisateur: string;
  plateforme: string | null;
  langue: string | null;
  innerWidth: number;
  innerHeight: number;
  screen: { width: number; height: number } | null;
  devicePixelRatio: number;
  coeursLogiques: number | null;
  memoireAppareilGo: number | null;
  protocole: string;
  apis: {
    AudioContext: boolean; webkitAudioContext: boolean; AudioWorklet: boolean; OffscreenCanvas: boolean;
    WebAssembly: boolean; webapisSamsung: boolean; tizen: boolean; webOS: boolean; PalmSystem: boolean;
    contexteSecurise: boolean | null; localStorage: boolean;
  };
  webgl: GlInfo;
  memoireAuDepart: Memoire;
}

export function readDevice(): Appareil {
  const w = window as unknown as Record<string, unknown>;
  let ls = false;
  try { localStorage.setItem('tv-bench:sonde', '1'); localStorage.removeItem('tv-bench:sonde'); ls = true; } catch { /* absent */ }
  return {
    agentUtilisateur: navigator.userAgent,
    plateforme: safe(() => navigator.platform),
    langue: safe(() => navigator.language),
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    screen: safe(() => ({ width: screen.width, height: screen.height })),
    devicePixelRatio: window.devicePixelRatio,
    coeursLogiques: safe(() => navigator.hardwareConcurrency),
    memoireAppareilGo: safe(() => (navigator as unknown as { deviceMemory?: number }).deviceMemory ?? null),
    protocole: location.protocol,
    apis: {
      AudioContext: typeof w.AudioContext === 'function',
      webkitAudioContext: typeof w.webkitAudioContext === 'function',
      AudioWorklet: typeof w.AudioWorkletNode === 'function' && !!safe(() => 'audioWorklet' in (w.AudioContext as { prototype: object }).prototype),
      OffscreenCanvas: typeof w.OffscreenCanvas === 'function',
      WebAssembly: typeof w.WebAssembly === 'object' && w.WebAssembly !== null,
      webapisSamsung: typeof w.webapis === 'object' && w.webapis !== null,
      tizen: typeof w.tizen === 'object' && w.tizen !== null,
      webOS: typeof w.webOS === 'object' && w.webOS !== null,
      PalmSystem: typeof w.PalmSystem === 'object' && w.PalmSystem !== null,
      contexteSecurise: safe(() => window.isSecureContext),
      localStorage: ls
    },
    webgl: readGl(),
    memoireAuDepart: readMemory()
  };
}
