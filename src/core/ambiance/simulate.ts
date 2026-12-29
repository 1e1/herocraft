/**
 * [SPEC-SND-003] Simulation pure d'une écoute qui se déplace (la cible de la caméra suit le héros) : émetteurs de la
 * carte, ponctuels tirés dans le flux d'ambiance, pas du héros à la cadence de son allure, bruitages de jeu donnés,
 * politique de voix à un palier. Sert aux témoins (SND-2) et à la sonde (coupures, pompage). Ne modifie rien.
 */
import type { AtmosphereState } from '../atmosphere';
import type { RandomStream } from '../math/streams';
import { DEFAULT_PARAMS, HERO_BASE_SPEED, sampleAt, simulatePath } from '../movement/movement-model';
import { terrainOf } from '../movement/terrain';
import { AStarPathfinder } from '../navigation/pathfinding';
import { NavSkeletonBuilder } from '../navigation/nav-skeleton';
import { ReachabilityGuard } from '../navigation/reachability';
import type { GeneratedMap, Point } from '../types';
import { SCATTER_PRIORITY } from './emitters';
import type { EmitterList, SoundEmitter } from './emitters';
import { footfallsBetween, footstepGait, footstepSound, FootGround, FootMaterial } from './footsteps';
import { ScatterScheduler, ambianceMix, emitterVoice } from './mix';
import { VoicePolicy, VoicePolicyOptions, VoiceRequest, VoiceTier, checkVoiceFrame, voiceOptions } from './voices';
import type { VoiceFrame } from './voices';

/** Position du héros (ancre 2×2 fractionnaire), distance parcourue et vitesse, à intervalles réguliers. */
export interface TrackSample { t: number; x: number; y: number; s: number; v: number }

/** Bruitage de jeu simulé : de `t` à `t + dur`. */
export interface GameplayCue { t: number; dur: number; priority: number }

/** Priorité d'un pas dans sa classe, durée de son événement (s) et gain à pleine vitesse. */
export const FOOTSTEP = Object.freeze({ priority: 5, dur: 0.25, gain: 0.6 });

export interface WalkOptions {
  tier: VoiceTier;
  /** Surcharges de la politique (mutation, hystérésis coupée…). */
  policy?: Partial<VoicePolicyOptions>;
  state: AtmosphereState;
  /** Flux d'ambiance des ponctuels. */
  stream: RandomStream;
  ground: FootGround;
  gameplay?: readonly GameplayCue[];
  /** Observateur de chaque mise à jour (témoins, page d'écoute). */
  onFrame?: (frame: VoiceFrame, requests: readonly VoiceRequest[]) => void;
}

export interface WalkResult {
  ticks: number;
  duration: number;
  maxVoices: number;
  /** Violations de SND-2 relevées à chaque mise à jour (`checkVoiceFrame`). */
  violations: string[];
  /** Moyenne, sur les mises à jour, du nombre de sources d'ambiance audibles (gain ≥ seuil). */
  audibleMean: number;
  /** Part des sources d'ambiance audibles sans voix (moyenne sur le temps), et part du gain audible perdu. */
  cutShare: number;
  cutGainShare: number;
  /** Démarrages et sorties de voix de lits et de boucles (hors ponctuels et événements), par minute. */
  switchesPerMinute: number;
  /**
   * Le pompage : bascules décidées par la politique alors que la source reste audible (sortie d'une source encore
   * audible, retour d'une source qui l'était restée), par minute. Les entrées et sorties de portée n'y sont pas.
   */
  policySwitchesPerMinute: number;
  /** Bruitages de jeu qui n'ont pas eu de voix dès leur première mise à jour. */
  gameplayLate: number;
  gameplayTotal: number;
  footsteps: number;
  materials: Partial<Record<FootMaterial, number>>;
}

export function simulateWalk(list: EmitterList, track: readonly TrackSample[], o: WalkOptions): WalkResult {
  const opts = voiceOptions(o.tier, o.policy);
  const policy = new VoicePolicy(opts);
  const scatter = new ScatterScheduler(o.stream);
  const looped = list.emitters.filter(e => e.layer !== 'scatter');
  const scattered = list.emitters.filter(e => e.layer === 'scatter');
  const byId = new Map(list.emitters.map(e => [e.id, e]));
  const steps: { key: string; t: number; sound: string; gain: number }[] = [];
  const events: { key: string; t: number; dur: number; sound: string; gain: number; emitter: SoundEmitter | null }[] = [];
  const res: WalkResult = { ticks: 0, duration: 0, maxVoices: 0, violations: [], audibleMean: 0, cutShare: 0, cutGainShare: 0, switchesPerMinute: 0, policySwitchesPerMinute: 0, gameplayLate: 0, gameplayTotal: 0, footsteps: 0, materials: {} };
  let switches = 0, policySwitches = 0, cutSum = 0, cutGainSum = 0, gainTicks = 0;
  const gameplaySeen = new Set<number>();
  const evicted = new Set<string>();
  let nEvt = 0;
  for (let i = 0; i < track.length; i++) {
    const smp = track[i];
    const t = smp.t;
    const prevT = i > 0 ? track[i - 1].t : t;
    const at = { x: smp.x + 0.5, y: smp.y + 0.5 };
    const mix = ambianceMix(o.state, t);
    const reqs: VoiceRequest[] = [];
    // lits et boucles
    for (const e of looped) {
      const v = emitterVoice(e, at, mix);
      if (v.gain > 0) reqs.push({ key: e.id, cls: 'ambiance', priority: e.priority, gain: v.gain, sound: v.sound });
    }
    // ponctuels des émetteurs audibles
    const audibleScatter = scattered.filter(e => emitterVoice(e, at, mix).gain >= opts.floor);
    for (const ev of scatter.events(audibleScatter, mix, prevT, i > 0 ? t : t + 1e-9)) {
      const e = ev.emitterId ? byId.get(ev.emitterId)! : null;
      events.push({ key: `${ev.emitterId ?? 'thunder'}#${nEvt++}`, t: ev.t, dur: ev.dur, sound: ev.sound, gain: 10 ** (ev.gainDb / 20), emitter: e });
    }
    for (const ev of events) {
      if (ev.t > t || ev.t + ev.dur < t) continue;
      const g = ev.emitter ? emitterVoice(ev.emitter, at, mix).gain : 0.6;
      reqs.push({ key: ev.key, cls: 'ambiance', priority: SCATTER_PRIORITY, gain: Math.min(1, g * ev.gain), sound: ev.sound });
    }
    // pas
    if (i > 0) {
      const g = footstepGait(smp.v);
      if (g) for (const s of footfallsBetween(track[i - 1].s, smp.s, g)) {
        const f = (s - track[i - 1].s) / Math.max(1e-9, smp.s - track[i - 1].s);
        const m = o.ground.materialAt(smp.x, smp.y);
        res.materials[m] = (res.materials[m] ?? 0) + 1;
        res.footsteps++;
        steps.push({ key: `step:0:${res.footsteps}`, t: prevT + f * (t - prevT), sound: footstepSound(m, mix), gain: FOOTSTEP.gain * Math.min(1, smp.v / HERO_BASE_SPEED) });
      }
    }
    for (const st of steps) if (st.t <= t && t - st.t < FOOTSTEP.dur) reqs.push({ key: st.key, cls: 'footstep', priority: FOOTSTEP.priority, gain: st.gain * (1 - 0.5 * (t - st.t) / FOOTSTEP.dur), sound: st.sound });
    // bruitages de jeu
    (o.gameplay ?? []).forEach((c, k) => { if (c.t <= t && t < c.t + c.dur) reqs.push({ key: `sfx:${k}`, cls: 'gameplay', priority: c.priority, gain: 0.9, sound: 'sfx.test' }); });

    const frame = policy.update(t, reqs);
    o.onFrame?.(frame, reqs);
    res.violations.push(...checkVoiceFrame(frame, reqs, opts));
    res.maxVoices = Math.max(res.maxVoices, frame.voices.length);
    const live = new Set(frame.voices.filter(v => v.phase === 'in' || v.phase === 'on').map(v => v.key));
    const audibleNow = new Set(reqs.filter(r => r.gain >= opts.floor / 2).map(r => r.key));
    for (const k of frame.started) { const e = byId.get(k); if (e && e.layer !== 'scatter') { switches++; if (evicted.has(k)) { policySwitches++; evicted.delete(k); } } }
    for (const k of frame.released) { const e = byId.get(k); if (e && e.layer !== 'scatter') { switches++; if (audibleNow.has(k)) { policySwitches++; evicted.add(k); } } }
    for (const k of evicted) if (!audibleNow.has(k)) evicted.delete(k);
    (o.gameplay ?? []).forEach((c, k) => {
      if (c.t <= t && t < c.t + c.dur && !gameplaySeen.has(k)) { gameplaySeen.add(k); res.gameplayTotal++; if (!live.has(`sfx:${k}`)) res.gameplayLate++; }
    });
    const amb = reqs.filter(r => r.cls === 'ambiance' && r.gain >= opts.floor);
    if (amb.length) {
      const lost = amb.filter(r => !live.has(r.key));
      cutSum += lost.length / amb.length;
      cutGainSum += lost.reduce((s, r) => s + r.gain, 0) / amb.reduce((s, r) => s + r.gain, 0);
      gainTicks++;
    }
    res.audibleMean += amb.length;
    res.ticks++;
    // ménage : événements finis
    for (let k = steps.length - 1; k >= 0; k--) if (t - steps[k].t > FOOTSTEP.dur) steps.splice(k, 1);
    for (let k = events.length - 1; k >= 0; k--) if (events[k].t + events[k].dur < t) events.splice(k, 1);
  }
  res.duration = track.length ? track[track.length - 1].t - track[0].t : 0;
  res.audibleMean /= Math.max(1, res.ticks);
  res.cutShare = cutSum / Math.max(1, gainTicks);
  res.cutGainShare = cutGainSum / Math.max(1, gainTicks);
  res.switchesPerMinute = res.duration > 0 ? (switches * 60) / res.duration : 0;
  res.policySwitchesPerMinute = res.duration > 0 ? (policySwitches * 60) / res.duration : 0;
  return res;
}

/**
 * Trajet type d'une carte : départ → abord de l'objectif le plus proche → sortie est (puis ouest si l'est manque), au
 * modèle de déplacement (`[SPEC-MOV-001]`), échantillonné toutes les `tick` secondes. `null` si un tronçon manque.
 */
export function routeTrack(map: GeneratedMap, tick = 0.1): TrackSample[] | null {
  const W = map.width;
  const cl = map.tiles.map(r => r.map(t => t.clearance));
  const elev = map.tiles.map(r => r.map(t => t.elevation));
  const ford = map.tiles.map(r => r.map(t => t.isShallowWater));
  const dist = NavSkeletonBuilder.distances(cl, map.heroSpawn);
  const approaches = ReachabilityGuard.objectiveApproaches(map.objective, 2, map.width, map.height)
    .filter(g => dist[g.y * W + g.x] >= 0)
    .sort((p, q) => dist[p.y * W + p.x] - dist[q.y * W + q.x] || (p.y * W + p.x) - (q.y * W + q.x));
  const exit = map.exits.find(e => e.direction === 'EAST') ?? map.exits[0];
  if (!approaches.length || !exit) return null;
  const stops: Point[] = [map.heroSpawn, approaches[0], exit.anchor];
  const terrain = terrainOf(map);
  const out: TrackSample[] = [];
  let t0 = 0, s0 = 0;
  for (let k = 0; k + 1 < stops.length; k++) {
    const a = stops[k], b = stops[k + 1];
    const res = AStarPathfinder.findPath(a.x, a.y, b.x, b.y, cl, elev, ford);
    if (!res.found) return null;
    if (res.path.length < 2) continue;
    const sim = simulatePath(res.path, terrain, DEFAULT_PARAMS);
    const start = out.length ? tick : 0;
    for (let t = start; t <= sim.duration + 1e-9; t += tick) {
      const p = sampleAt(sim, t);
      out.push({ t: t0 + t, x: p.x, y: p.y, s: s0 + p.s, v: p.v });
    }
    t0 += sim.duration;
    s0 += sim.length;
  }
  // pas réguliers : on rééchantillonne sur une grille de `tick` (les jonctions de tronçons ne tombent pas pile)
  return out.map((p, i) => ({ ...p, t: i * tick }));
}
