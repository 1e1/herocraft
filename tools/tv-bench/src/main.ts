/**
 * A0 — page d'essai sur téléviseur. Accueil (OK = démarrer et déverrouiller l'audio), puis paliers de charge
 * croissante enchaînés sans intervention, puis récapitulatif photographiable et JSON complet.
 *
 * Paramètres d'URL (mise au point seulement ; l'essai qui compte se lance sans) :
 *   mesure=10   durée de mesure d'un palier, en secondes
 *   chauffe=2   mise en régime avant la mesure, en secondes
 *   paliers=P0,P3,P14   sous-ensemble de paliers
 * État exposé dans `window.__tvbench` (lu par `apercu.mjs`).
 */
import './polyfills';
import { readDevice, readMemory, type Appareil, type Memoire } from './device';
import { measure, verdict, verdictLitteral, type FrameStats } from './measure';
import { Rig, type Cfg, type Feature, type RigContext } from './scene-rig';
import { AudioBench, type AudioInfo } from './audio';
import { MapGenerator } from '../../../src/core/generator/map-generator';

// ---------- fetch sur file:// (application empaquetée) : Chromium refuse fetch, XHR passe ----------
if (location.protocol === 'file:') {
  const orig = window.fetch.bind(window);
  window.fetch = ((input: RequestInfo, init?: RequestInit) => {
    const url = new URL(typeof input === 'string' ? input : (input as Request).url, document.baseURI);
    if (url.protocol !== 'file:') return orig(input, init);
    return new Promise<Response>((resolve, reject) => {
      const x = new XMLHttpRequest();
      x.open('GET', url.href);
      x.responseType = 'arraybuffer';
      x.onload = () => resolve(new Response(x.response, { status: x.status || 200 }));
      x.onerror = () => reject(new TypeError('lecture file:// impossible : ' + url.href));
      x.send();
    });
  }) as typeof window.fetch;
}

// ---------- paliers ----------
type StageType = 'visuel' | 'audio' | 'generation';
interface StageDef {
  id: string;
  libelle: string;
  type: StageType;
  cfg?: Cfg;
  /** Carte à charger (défaut s42) ; `null` = aucune carte (P0). */
  seed?: string | null;
  /** Anticrénelage demandé à la création du contexte (défaut : oui, comme l'application). */
  aa?: boolean;
  voix?: number;
  calque?: boolean;
  factice?: boolean;
}
const SEED = 's42';
const P3: Cfg = { terrain: true, kit: true, heros: true };
const FULL: Cfg = { ...P3, eau: true, solLourd: true, majTextures: true, particules: 2000, pluie: true, bloom: true };
const ALL: StageDef[] = [
  { id: 'P0', libelle: 'canvas vide', type: 'visuel', cfg: {}, seed: null },
  { id: 'P1', libelle: 'terrain seul', type: 'visuel', cfg: { terrain: true } },
  { id: 'P2', libelle: '+ kit (habillage et semis)', type: 'visuel', cfg: { terrain: true, kit: true } },
  { id: 'P3', libelle: '+ 4 héros animés', type: 'visuel', cfg: P3 },
  { id: 'P4', libelle: '+ eau FACTICE', type: 'visuel', cfg: { ...P3, eau: true }, factice: true },
  { id: 'P5', libelle: '+ sol lourd FACTICE (5 textures, toon)', type: 'visuel', cfg: { ...P3, eau: true, solLourd: true }, factice: true },
  { id: 'P6', libelle: '+ textures de données réécrites (10 et 15 /s)', type: 'visuel', cfg: { ...P3, eau: true, solLourd: true, majTextures: true }, factice: true },
  { id: 'P7', libelle: '+ 100 particules', type: 'visuel', cfg: { ...FULL, particules: 100, pluie: false, bloom: false } },
  { id: 'P8', libelle: '+ 500 particules', type: 'visuel', cfg: { ...FULL, particules: 500, pluie: false, bloom: false } },
  { id: 'P9', libelle: '+ 2 000 particules', type: 'visuel', cfg: { ...FULL, pluie: false, bloom: false } },
  { id: 'P10', libelle: '+ 2 400 quads de pluie FACTICE', type: 'visuel', cfg: { ...FULL, bloom: false }, factice: true },
  { id: 'P11', libelle: '+ bloom (post-traitement)', type: 'visuel', cfg: FULL },
  { id: 'P12', libelle: 'scène P3, échelle de rendu 1,5', type: 'visuel', cfg: { ...P3, echelle: 1.5 } },
  { id: 'P13a', libelle: 'scène P3, anticrénelage coupé', type: 'visuel', cfg: P3, aa: false },
  { id: 'P13b', libelle: 'scène P3, anticrénelage demandé', type: 'visuel', cfg: P3, aa: true },
  { id: 'P14', libelle: 'scène P3 + 8 voix audio', type: 'audio', cfg: P3, voix: 8 },
  { id: 'P15', libelle: 'scène P3 + 16 voix audio', type: 'audio', cfg: P3, voix: 16 },
  { id: 'P16', libelle: 'scène P3 + 32 voix audio', type: 'audio', cfg: P3, voix: 32 },
  { id: 'P17', libelle: 'scène P3 + calque HTML plein écran', type: 'visuel', cfg: P3, calque: true },
  { id: 'P18', libelle: 'génération de carte ×10', type: 'generation' },
  { id: 'P11-s1', libelle: 'scène complète (P11), graine s1', type: 'visuel', cfg: FULL, seed: 's1' },
  { id: 'P11-s10', libelle: 'scène complète (P11), graine s10', type: 'visuel', cfg: FULL, seed: 's10' }
];

const q = new URLSearchParams(location.search);
const num = (k: string, d: number) => { const v = Number(q.get(k)); return q.has(k) && isFinite(v) && v >= 0 ? v : d; };
const CHAUFFE_MS = num('chauffe', 2) * 1000;
const MESURE_MS = num('mesure', 10) * 1000;
const only = q.get('paliers')?.split(',').map(s => s.trim()).filter(Boolean);
const STAGES = only ? ALL.filter(s => only.indexOf(s.id) >= 0) : ALL;

// ---------- résultat ----------
interface StageResult {
  id: string;
  libelle: string;
  type: StageType;
  graine: string | null;
  statut: 'ok' | 'ÉCHEC' | 'interrompu';
  erreur?: string;
  mesure?: FrameStats;
  verdict?: 'tient' | 'ne tient pas';
  verdictLitteral?: 'tient' | 'ne tient pas';
  contexte?: RigContext;
  details?: Record<string, unknown>;
  memoire: Memoire;
  dureeTotaleMs: number;
}
interface Result {
  outil: 'herocraft tv-bench';
  version: 1;
  idEssai: string;
  debut: string;
  fin: string | null;
  etat: 'en cours' | 'terminé' | 'interrompu';
  palierEnCours: string | null;
  parametres: { chauffeMs: number; mesureMs: number; graine: string; paliers: string[] };
  regle: Record<string, unknown>;
  appareil: Appareil | null;
  audio: (AudioInfo & { changementsEtat: string[] }) | null;
  paliers: StageResult[];
  essaiPrecedent: { idEssai: string; etat: string; palierEnCours: string | null; paliersFaits: number } | null;
  erreurs: string[];
  envoi: string | null;
}

const KEY = 'tv-bench:dernier';
const $ = (id: string) => document.getElementById(id)!;
const state = { etat: 'accueil', palier: null as string | null, phase: null as string | null, resultat: null as Result | null };
(window as unknown as { __tvbench: typeof state }).__tvbench = state;
const errors: string[] = [];
window.addEventListener('error', e => { if (errors.length < 50) errors.push(`erreur : ${e.message} (${e.filename}:${e.lineno})`); });
window.addEventListener('unhandledrejection', e => { if (errors.length < 50) errors.push(`promesse rejetée : ${String((e.reason as Error)?.message ?? e.reason)}`); });

const store = (r: Result) => { try { localStorage.setItem(KEY, JSON.stringify(r)); } catch { /* plein ou absent */ } };
const readPrevious = (): Result | null => { try { const s = localStorage.getItem(KEY); return s ? JSON.parse(s) as Result : null; } catch { return null; } };

/** Envoi au serveur d'origine (`serve.mjs`), jamais ailleurs. Renvoie un compte rendu lisible. */
async function post(r: Result): Promise<string> {
  if (location.protocol !== 'http:' && location.protocol !== 'https:') return 'non envoyé (page hors serveur)';
  try {
    const res = await fetch('resultats', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(r) });
    if (!res.ok) return `non envoyé (serveur : ${res.status})`;
    const j = await res.json().catch(() => null) as { fichier?: string } | null;
    return `envoyé au serveur${j?.fichier ? ' : ' + j.fichier : ''}`;
  } catch (e) {
    return 'non envoyé (' + String((e as Error)?.message ?? e) + ')';
  }
}

// ---------- écran ----------
const hud = $('hud');
const setHud = (html: string) => { hud.innerHTML = html; };
const esc = (s: unknown) => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' } as Record<string, string>)[c]);

let abort = false;
let started = false;
const audio = new AudioBench();

function estimatedMinutes(): number {
  const n = STAGES.filter(s => s.type !== 'generation').length;
  return Math.max(1, Math.round((n * (CHAUFFE_MS + MESURE_MS) + 60000) / 60000));
}

function home(): void {
  $('duree').textContent = String(estimatedMinutes());
  const prev = readPrevious();
  if (prev && prev.etat === 'en cours') {
    $('avertissement').textContent = `Attention : l'essai précédent s'est arrêté sans finir, pendant le palier ${prev.palierEnCours ?? '?'} (${prev.paliers.length} paliers faits). Notez-le dans la grille.`;
  }
  const btn = $('demarrer') as HTMLButtonElement;
  btn.focus();
  btn.addEventListener('click', () => start());
  document.addEventListener('keydown', e => {
    const k = e.keyCode;
    if (!started && (k === 13 || e.key === 'Enter')) { e.preventDefault(); start(); return; }
    if (started && state.etat === 'en cours' && (k === 10009 || k === 461 || k === 27 || k === 8)) { e.preventDefault(); abort = true; }
    if (state.etat === 'fin' && (k === 38 || k === 40)) { e.preventDefault(); $('recap').scrollTop += k === 40 ? 300 : -300; }
  });
}

function start(): void {
  if (started) return;
  started = true;
  audio.unlock(); // dans le geste : c'est lui qui déverrouille l'audio
  $('accueil').classList.add('cache');
  hud.classList.remove('cache');
  void run();
}

// ---------- déroulé ----------
const frame = () => new Promise<void>(r => requestAnimationFrame(() => r()));
const host = $('scene');
let rig: Rig | null = null;

async function ensureRig(aa: boolean): Promise<Rig> {
  if (rig && rig.antialiasDemande === aa) return rig;
  if (rig) { rig.dispose(); rig = null; await frame(); }
  rig = await Rig.create(host, aa);
  return rig;
}

async function ensureBoard(r: Rig, seed: string): Promise<void> {
  if (r.seed === seed) return;
  setHud(`<div class="titre">Chargement de la carte ${esc(seed)}…</div>`);
  await r.loadBoard(seed);
}

function snapPeriod(medianMs: number): number {
  if (medianMs >= 15.5 && medianMs <= 17.8) return 1000 / 60;
  if (medianMs >= 19 && medianMs <= 21) return 20;
  return 1000 / 60;
}

async function run(): Promise<void> {
  state.etat = 'en cours';
  const prev = readPrevious();
  const result: Result = {
    outil: 'herocraft tv-bench', version: 1,
    idEssai: new Date().toISOString().replace(/[:.]/g, '-'),
    debut: new Date().toISOString(), fin: null, etat: 'en cours', palierEnCours: null,
    parametres: { chauffeMs: CHAUFFE_MS, mesureMs: MESURE_MS, graine: SEED, paliers: STAGES.map(s => s.id) },
    regle: {
      ecrite: 'tient si médiane ≤ 15 ms, p95 ≤ 20 ms et moins de 1 % des images au-delà de 33 ms (chapitre 12, Cours b)',
      appliquee: 'même règle, seuils de médiane et de p95 relevés au moins à 1,05 et 1,2 fois la période de rafraîchissement mesurée en P0 (écarts requestAnimationFrame : jamais sous 16,7 ms à 60 Hz)',
      periodeRafraichissementMs: null
    },
    appareil: null, audio: null, paliers: [],
    essaiPrecedent: prev ? { idEssai: prev.idEssai, etat: prev.etat, palierEnCours: prev.palierEnCours, paliersFaits: prev.paliers ? prev.paliers.length : 0 } : null,
    erreurs: errors, envoi: null
  };
  state.resultat = result;
  try { result.appareil = readDevice(); } catch (e) { errors.push('identité : ' + String((e as Error)?.message ?? e)); }
  result.audio = { ...audio.info, changementsEtat: audio.etats };
  store(result);

  let period: number | null = null;
  for (let i = 0; i < STAGES.length && !abort; i++) {
    const def = STAGES[i];
    const t0 = performance.now();
    result.palierEnCours = def.id;
    state.palier = def.id;
    state.phase = 'préparation';
    store(result);
    const seed = def.seed === undefined ? SEED : def.seed;
    const entry: StageResult = { id: def.id, libelle: def.libelle, type: def.type, graine: def.type === 'generation' ? null : seed, statut: 'ok', memoire: { performanceMemory: null, webapis: null }, dureeTotaleMs: 0 };
    const title = (phase: string) => `<div class="titre">${esc(def.id)} — ${esc(def.libelle).replace('FACTICE', '<span class="factice">FACTICE</span>')}</div>`
      + `<div>${seed ? 'Graine ' + esc(seed) + ' · ' : ''}palier ${i + 1} / ${STAGES.length}</div><div>${phase}</div>`;
    const tick = (phase: string, rest: number, ips: number) => {
      state.phase = phase;
      setHud(title(`${phase} : ${rest} s · ${ips.toFixed(0)} i/s`) + '<div style="font-size:0.85rem;opacity:0.8">Retour : arrêter l\'essai</div>');
    };
    try {
      if (def.type === 'generation') {
        entry.details = await generation(t => setHud(title(t)));
      } else {
        setHud(title('préparation…'));
        const r = await ensureRig(def.aa !== false);
        if (seed) await ensureBoard(r, seed);
        setHud(title('préparation…'));
        const skipped = r.configure(def.cfg ?? {});
        await r.waitShaders();
        if (def.calque) $('calque').classList.remove('cache');
        const details: Record<string, unknown> = {};
        if (skipped.length) details.chargesSautees = skipped.map(f => `${f} (échec antérieur : ${r.broken.get(f as Feature)})`);
        let a0: { ctx: number; wall: number; state: string } | null = null;
        if (def.type === 'audio') {
          audio.start(def.voix!);
          const c = audio.ctx!;
          a0 = { ctx: c.currentTime, wall: performance.now(), state: c.state };
        }
        r.uploads = { sol: 0, lumiere: 0 };
        const stats = await measure({ chauffeMs: CHAUFFE_MS, mesureMs: MESURE_MS, probe: r.probe, onTick: tick, stop: () => abort });
        if (def.type === 'audio' && a0) {
          const c = audio.ctx!;
          audio.refreshLatency();
          const wall = (performance.now() - a0.wall) / 1000;
          details.voixDemandees = def.voix;
          details.voixActives = audio.voiceCount();
          details.etatAudioDebut = a0.state;
          details.etatAudioFin = c.state;
          details.horlogeAudioSurHorlogeMurale = wall > 0 ? Math.round(1000 * (c.currentTime - a0.ctx) / wall) / 1000 : null;
          audio.stop();
        }
        if (def.cfg?.majTextures) details.reecrituresParSeconde = { sol216x120: r.uploads.sol / ((CHAUFFE_MS + MESURE_MS) / 1000), lumiere108x60: r.uploads.lumiere / ((CHAUFFE_MS + MESURE_MS) / 1000) };
        Object.assign(details, r.extrasInfo());
        entry.contexte = r.context();
        entry.details = details;
        entry.mesure = stats;
        if (def.id === 'P0' && stats.images > 0) {
          period = snapPeriod(stats.medianeMs);
          result.regle.periodeRafraichissementMs = Math.round(period * 100) / 100;
        }
        entry.verdict = verdict(stats, period) ? 'tient' : 'ne tient pas';
        entry.verdictLitteral = verdictLitteral(stats) ? 'tient' : 'ne tient pas';
        if (abort) entry.statut = 'interrompu';
      }
    } catch (e) {
      entry.statut = 'ÉCHEC';
      entry.erreur = String((e as Error)?.message ?? e).slice(0, 500);
      try { audio.stop(); } catch { /* rien */ }
    } finally {
      $('calque').classList.add('cache');
    }
    entry.memoire = readMemory();
    entry.dureeTotaleMs = Math.round(performance.now() - t0);
    result.paliers.push(entry);
    result.audio = { ...audio.info, changementsEtat: audio.etats };
    store(result);
    void post(result); // résultat partiel : si le téléviseur fige, le PC garde ce qui est fait
  }
  if (rig) { try { rig.configure(P3); } catch { /* affichage seulement */ } }
  result.palierEnCours = null;
  result.etat = abort ? 'interrompu' : 'terminé';
  result.fin = new Date().toISOString();
  store(result);
  result.envoi = await post(result);
  store(result);
  state.etat = 'fin';
  showRecap(result);
}

async function generation(show: (t: string) => void): Promise<Record<string, unknown>> {
  if (rig) rig.configure({});
  const seeds = ['s1', 's2', 's3', 's4', 's5', 's6', 's7', 's8', 's9', 's10'];
  const ms: number[] = [], internes: number[] = [];
  for (let i = 0; i < seeds.length && !abort; i++) {
    show(`génération ${i + 1} / ${seeds.length}…`);
    await frame(); await frame();
    const t = performance.now();
    const m = MapGenerator.generate({ seed: seeds[i] });
    ms.push(Math.round((performance.now() - t) * 10) / 10);
    internes.push(Math.round(m.generationDurationMs * 10) / 10);
  }
  const mean = ms.reduce((a, b) => a + b, 0) / Math.max(1, ms.length);
  return { graines: seeds.slice(0, ms.length), dureesMs: ms, dureesInternesMs: internes, moyenneMs: Math.round(mean * 10) / 10, maxMs: Math.max(...ms) };
}

// ---------- récapitulatif ----------
function localStamp(iso: string): string {
  const d = new Date(iso), z = (n: number) => (n < 10 ? '0' : '') + n;
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())} ${z(d.getHours())}:${z(d.getMinutes())} (heure de l'appareil)`;
}

function fmt(v: number | null | undefined, d = 1): string {
  if (v === null || v === undefined || !isFinite(v)) return '—';
  return v.toFixed(d).replace('.', ',');
}

function showRecap(r: Result): void {
  hud.classList.add('cache');
  const a = r.appareil;
  const gl = a?.webgl;
  const ctx = r.paliers.find(p => p.contexte)?.contexte;
  const aaOn = r.paliers.find(p => p.id === 'P13b')?.contexte;
  const mem = r.paliers.length ? r.paliers[r.paliers.length - 1].memoire : null;
  const memTxt = mem?.webapis && Object.keys(mem.webapis).length ? Object.keys(mem.webapis).map(k => `${k} = ${JSON.stringify(mem.webapis![k])}`).join(' ; ')
    : mem?.performanceMemory ? `tas JS ${(mem.performanceMemory.usedJSHeapSize / 1048576).toFixed(0)} / ${(mem.performanceMemory.jsHeapSizeLimit / 1048576).toFixed(0)} Mo` : 'non exposée';
  const au = r.audio;
  const lines = [
    `<b>Navigateur</b> ${esc(a?.agentUtilisateur ?? '?')}`,
    `<b>Écran</b> ${a?.innerWidth}×${a?.innerHeight}, dpr ${a?.devicePixelRatio}, canvas ${ctx ? ctx.canvas.width + '×' + ctx.canvas.height : '?'} · <b>rafraîchissement</b> ${r.regle.periodeRafraichissementMs ? fmt(1000 / (r.regle.periodeRafraichissementMs as number), 0) + ' Hz' : '?'}`,
    `<b>WebGL</b> ${esc(gl?.contexte ?? 'aucun')} · ${esc(gl?.rendererNonMasque || gl?.renderer || '?')} · texture max ${gl?.MAX_TEXTURE_SIZE ?? '?'} · highp fragment ${gl?.highpFragment && gl.highpFragment.precision > 0 ? 'oui' : 'non'} · ASTC ${gl?.compression.astc ? 'oui' : 'non'} ETC2 ${gl?.compression.etc2 ? 'oui' : 'non'} S3TC ${gl?.compression.s3tc ? 'oui' : 'non'} · anticrénelage accordé ${aaOn ? (aaOn.antialiasAccorde ? 'oui (' + aaOn.samples + ' éch.)' : 'non') : '?'}`,
    `<b>Audio</b> ${au?.disponible ? `${au.sampleRate} Hz, état après OK : ${esc(au.etatApresGeste)}, latence base ${fmt(au.baseLatency != null ? au.baseLatency * 1000 : null)} ms / sortie ${fmt(au.outputLatency != null ? au.outputLatency * 1000 : null)} ms` : 'indisponible ' + esc(au?.erreur ?? '')} · AudioWorklet ${a?.apis.AudioWorklet ? 'oui' : 'non'} · WebAssembly ${a?.apis.WebAssembly ? 'oui' : 'non'} · OffscreenCanvas ${a?.apis.OffscreenCanvas ? 'oui' : 'non'}`,
    `<b>Mémoire</b> ${esc(memTxt)} · <b>Essai</b> ${esc(r.etat)}, ${esc(r.envoi ?? '')}${r.essaiPrecedent && r.essaiPrecedent.etat === 'en cours' ? ` · <b>essai précédent arrêté pendant ${esc(r.essaiPrecedent.palierEnCours)}</b>` : ''}`
  ];
  const rows = r.paliers.map(p => {
    const m = p.mesure;
    if (p.type === 'generation' && p.statut === 'ok') {
      const d = p.details as { moyenneMs: number; maxMs: number };
      return `<tr><td class="g">${esc(p.id)}</td><td class="g">${esc(p.libelle)}</td><td colspan="9" class="g">moyenne ${fmt(d.moyenneMs)} ms, max ${fmt(d.maxMs)} ms (repère du plan : 36 ms)</td><td class="g">—</td></tr>`;
    }
    if (p.statut === 'ÉCHEC' || !m) {
      return `<tr><td class="g">${esc(p.id)}</td><td class="g">${esc(p.libelle)}</td><td colspan="9" class="g echec">ÉCHEC : ${esc((p.erreur ?? '').slice(0, 110))}</td><td class="g netient">ÉCHEC</td></tr>`;
    }
    const extra = p.type === 'audio' ? ` <span style="color:#9fc3ff">[audio ${esc(p.details?.etatAudioFin ?? '?')}]</span>` : '';
    const v = p.statut === 'interrompu' ? '<td class="g">interrompu</td>' : `<td class="g ${p.verdict === 'tient' ? 'tient' : 'netient'}">${p.verdict === 'tient' ? 'tient' : 'NE TIENT PAS'}</td>`;
    return `<tr><td class="g">${esc(p.id)}</td><td class="g">${esc(p.libelle)}${extra}</td><td>${fmt(m.ipsMoyennes)}</td><td>${fmt(m.medianeMs)}</td><td>${fmt(m.p95Ms)}</td>`
      + `<td>${fmt(m.pctAuDela20)}</td><td>${fmt(m.pctAuDela33)}</td><td>${fmt(m.drawCallsMoy, 0)}</td><td>${m.triangles == null ? '—' : Math.round(m.triangles).toLocaleString('fr-FR')}</td>`
      + `<td>${fmt(m.cpuRenduMedianeMs)}</td><td>${fmt(m.maxMs, 0)}</td>${v}</tr>`;
  });
  $('recap-contenu').innerHTML =
    `<h2>Résultat de l'essai — ${esc(localStamp(r.debut))}</h2>`
    + `<div class="ident">${lines.join('<br>')}</div>`
    + `<table><tr><th class="g">Palier</th><th class="g">Contenu</th><th>i/s moy.</th><th>médiane ms</th><th>p95 ms</th><th>&gt;20 ms %</th><th>&gt;33 ms %</th><th>draw calls</th><th>triangles</th><th>CPU rendu ms</th><th>max ms</th><th class="g">Verdict</th></tr>${rows.join('')}</table>`
    + `<div class="note">Tient : médiane ≤ 15 ms (relevée à la période d'écran mesurée en P0), p95 ≤ 20 ms, moins de 1 % d'images au-delà de 33 ms. Les paliers FACTICES approchent un coût futur, pas un rendu réel. Flèche bas : JSON complet.</div>`
    + `<pre>${esc(JSON.stringify(r, null, 1))}</pre>`;
  $('recap').classList.remove('cache');
}

home();
