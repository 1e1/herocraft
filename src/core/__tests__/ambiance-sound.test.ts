/**
 * Jalon A6, partie cœur ([SPEC-SND-001…005], `src/core/ambiance/`) : émetteurs sonores, regroupement, politique de
 * voix, pas selon le sol, lien avec l'atmosphère.
 *
 * Témoins : SND-1 (liste déterministe ; chaque émetteur renvoie à une tuile ou une pose existante ; mutation : un
 * émetteur sans référence échoue), SND-2 (marche de l'écoute à travers la carte aux trois paliers ; mutation : deux
 * priorités inversées échouent), DET-2 (carte et flux de simulation identiques avec et sans calcul du son ; mutation :
 * un tirage dans le flux de simulation échoue), NAV-1 (aucune tuile ni pose modifiée).
 */
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { breathe } from './breathe';
import { MapGenerator } from '../generator/map-generator';
import { REFERENCE_ATMOSPHERES, WEATHER, atmosphereContext, deriveAtmosphere } from '../atmosphere';
import type { AtmosphereState } from '../atmosphere';
import { RandomStream, ambianceStream, simulationStream } from '../math/streams';
import { kitPiece } from '../dressing/kit';
import { GAITS } from '../movement/gait';
import {
  FOOT_MATERIALS, KIND_RULES, MATERIAL_BANK, PIECE_SOUNDS, SCATTER_PRIORITY, SOUND_CATALOG, ScatterScheduler, TREE_PIECES, VOICE_TIERS,
  VoicePolicy, VoiceRequest, VoiceTier, ambianceMix, checkEmitters, checkVoiceFrame, classQuota, emitterSound, emitterVoice,
  footGround, footfallsBetween, footstepSound, isKnownSound, mapEmitters, routeTrack, simulateWalk, stepCadence, stepLength, voiceOptions
} from '../ambiance';
import type { EmitterList, TrackSample } from '../ambiance';
import type { GeneratedMap } from '../types';

vi.setConfig({ testTimeout: 300_000 });

const SEEDS = ['s0', 's1', 's2', 's3', 's4', 's5'];
const TIERS: VoiceTier[] = [8, 16, 32];
const maps: GeneratedMap[] = [];
const states: AtmosphereState[] = [];
const lists: EmitterList[] = [];
const tracks: (TrackSample[] | null)[] = [];

beforeAll(async () => {
  for (const seed of SEEDS) {
    const m = MapGenerator.generate({ seed });
    maps.push(m);
    states.push(deriveAtmosphere(atmosphereContext(m)));
    lists.push(mapEmitters(m, { atmosphere: states[states.length - 1] }));
    tracks.push(routeTrack(m, 0.1));
    await breathe();
  }
}, 600_000);

function fnv(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h >>> 0;
}
const mapChecksum = (m: GeneratedMap) => fnv(JSON.stringify(m, (k, v) => (k === 'generationDurationMs' || k === 'durationMs' ? 0 : v)));
const navPrint = (m: GeneratedMap) => JSON.stringify([m.tiles.map(r => r.map(t => [t.walkable, t.clearance])), m.placements, m.dressingOccupancy]);
const cues = [{ t: 1, dur: 0.6, priority: 5 }, { t: 4, dur: 0.6, priority: 5 }, { t: 4.02, dur: 0.6, priority: 6 }, { t: 4.04, dur: 0.6, priority: 7 }, { t: 4.06, dur: 0.6, priority: 4 }];
const walkOf = (k: number, tier: VoiceTier, extra: Partial<Parameters<typeof simulateWalk>[2]> = {}, list = lists[k]) =>
  simulateWalk(list, tracks[k]!, { tier, state: states[k], stream: ambianceStream(`${SEEDS[k]}:son`), ground: footGround(maps[k]), gameplay: cues, ...extra });

describe('catalogue des sons logiques', () => {
  it('identifiants uniques ; tout son référencé par le module est au catalogue', () => {
    expect(new Set(SOUND_CATALOG.map(s => s.id)).size).toBe(SOUND_CATALOG.length);
    for (const r of Object.values(KIND_RULES)) expect(isKnownSound(r.sound), r.sound).toBe(true);
    for (const b of Object.values(MATERIAL_BANK)) expect(isKnownSound(b), b).toBe(true);
    const night = { night: 1 }, day = { night: 0 };
    for (const l of lists) for (const e of l.emitters) {
      expect(isKnownSound(emitterSound(e, day)), e.sound).toBe(true);
      expect(isKnownSound(emitterSound(e, night)), emitterSound(e, night)).toBe(true);
    }
    for (const bed of ['plains', 'forest', 'highlands', 'swamp']) for (const v of ['day', 'night']) expect(isKnownSound(`bed.${bed}.${v}`)).toBe(true);
    for (const c of ['crater', 'volcano', 'rift']) expect(isKnownSound(`loop.cataclysm.${c}`)).toBe(true);
    for (const m of FOOT_MATERIALS) for (const mix of [{ rain: 0, snow: 0 }, { rain: 1, snow: 0 }, { rain: 0, snow: 1 }]) expect(isKnownSound(footstepSound(m, mix))).toBe(true);
    for (const id of ['evt.fish', 'evt.thunder', 'evt.owl']) expect(isKnownSound(id)).toBe(true);
  });

  it('les pièces qui sonnent existent au manifeste du kit', () => {
    for (const id of [...Object.keys(PIECE_SOUNDS), ...TREE_PIECES]) expect(kitPiece(id), id).toBeDefined();
  });
});

describe('SND-1 — liste d’émetteurs déterministe, sans émetteur orphelin', () => {
  it('même graine, mêmes octets (carte régénérée)', async () => {
    for (const k of [0, 1, 2]) {
      const again = MapGenerator.generate({ seed: SEEDS[k] });
      expect(JSON.stringify(mapEmitters(again, { atmosphere: states[k] }))).toBe(JSON.stringify(lists[k]));
      expect(JSON.stringify(mapEmitters(again))).toBe(JSON.stringify(lists[k])); // état dérivé par défaut
      await breathe();
    }
  });

  it('chaque émetteur renvoie à une tuile ou une pose existante (checkEmitters vide)', () => {
    for (const [k, l] of lists.entries()) {
      expect(checkEmitters(maps[k], l), SEEDS[k]).toEqual([]);
      for (const e of l.emitters) {
        expect(e.refs.length).toBeGreaterThan(0);
        for (const r of e.refs) {
          if (r.type === 'tile') expect(maps[k].tiles[r.y]?.[r.x]).toBeDefined();
          else if (r.type === 'placement') expect(maps[k].placements[r.index].pieceId).toBe(r.pieceId);
          else expect(e.kind).toBe('rain');
        }
      }
    }
  });

  it('mutation : un émetteur sans référence, ou renvoyant à une pose ou une tuile absente, fait échouer le témoin', () => {
    const l = lists[0];
    const strip = { emitters: l.emitters.map((e, i) => (i === 3 ? { ...e, refs: [] } : e)) };
    expect(checkEmitters(maps[0], strip).join()).toMatch(/orphelin/);
    const k = l.emitters.findIndex(e => e.refs.some(r => r.type === 'placement'));
    expect(k).toBeGreaterThanOrEqual(0);
    const ghost = { emitters: l.emitters.map((e, i) => (i === k ? { ...e, refs: [{ type: 'placement' as const, index: maps[0].placements.length, pieceId: 'gen.campfire' }] } : e)) };
    expect(checkEmitters(maps[0], ghost).join()).toMatch(/introuvable/);
    const out = { emitters: l.emitters.map((e, i) => (i === 3 ? { ...e, refs: [{ type: 'tile' as const, x: maps[0].width, y: 0 }] } : e)) };
    expect(checkEmitters(maps[0], out).join()).toMatch(/hors carte/);
  });

  it('regroupement : chaque tuile de rivière dans exactement un tronçon de 12 tuiles au plus ; bien moins d’émetteurs que de sources', () => {
    for (const [k, l] of lists.entries()) {
      const m = maps[k];
      const seen = new Map<string, number>();
      for (const e of l.emitters.filter(x => x.kind === 'river')) {
        expect(e.refs.length).toBeLessThanOrEqual(12);
        for (const r of e.refs) if (r.type === 'tile') seen.set(`${r.x},${r.y}`, (seen.get(`${r.x},${r.y}`) ?? 0) + 1);
      }
      let riverTiles = 0;
      for (const r of m.hydrology.rivers) for (const p of r.tiles) if (m.tiles[p.y][p.x].isRiver) { riverTiles++; expect(seen.get(`${p.x},${p.y}`), `${SEEDS[k]} ${p.x},${p.y}`).toBe(1); }
      expect(seen.size).toBe(riverTiles);
      const rawLoc = Object.entries(l.raw).filter(([kind]) => KIND_RULES[kind as keyof typeof KIND_RULES].layer !== 'bed').reduce((s, [, n]) => s + n, 0);
      const loc = l.emitters.filter(e => e.layer !== 'bed').length;
      expect(loc * 3).toBeLessThan(rawLoc);
      for (const e of l.emitters) if (e.shape !== 'global') expect(e.points.length).toBeGreaterThan(0);
    }
  });
});

describe('SND-2 — politique de voix', () => {
  it('marche de l’écoute départ → objectif → sortie, aux trois paliers : jamais plus de voix que le plafond, aucune priorité coupée par une moindre', async () => {
    for (const k of SEEDS.keys()) {
      expect(tracks[k], SEEDS[k]).not.toBeNull();
      for (const tier of TIERS) {
        for (const radiusScale of [1, 2]) {
          const list = radiusScale === 1 ? lists[k] : mapEmitters(maps[k], { atmosphere: states[k], radiusScale });
          const r = walkOf(k, tier, {}, list);
          expect(r.violations, `${SEEDS[k]} ${tier} ×${radiusScale}`).toEqual([]);
          expect(r.maxVoices).toBeLessThanOrEqual(tier);
          expect(r.footsteps).toBeGreaterThan(10);
        }
      }
      await breathe();
    }
  });

  it('mutation : inverser les priorités de deux genres fait échouer le témoin', () => {
    // On cherche, dans la marche réelle à 8 voix (rayons ×2, forte concurrence), une source coupée B alors qu'une
    // source A de priorité supérieure joue ; on inverse les priorités de leurs deux genres dans la politique.
    const list = mapEmitters(maps[0], { atmosphere: states[0], radiusScale: 2 });
    const kindOf = (r: VoiceRequest) => r.key.split(':')[0];
    let pair: [string, number, string, number] | null = null;
    walkOf(0, 8, {
      onFrame(frame, reqs) {
        if (pair) return;
        const playing = frame.voices.filter(v => v.cls === 'ambiance' && (v.phase === 'on' || v.phase === 'in') && !v.key.includes('#'));
        for (const b of reqs) {
          if (b.cls !== 'ambiance' || b.key.includes('#') || b.gain < 0.02 || playing.some(v => v.key === b.key)) continue;
          const a = playing.find(v => v.priority > b.priority && kindOf(v) !== kindOf(b));
          if (a) { pair = [kindOf(a), a.priority, kindOf(b), b.priority]; return; }
        }
      }
    }, list);
    expect(pair).not.toBeNull();
    const [ka, pa, kb, pb] = pair!;
    const swapped = (r: VoiceRequest) => (kindOf(r) === ka ? pb : kindOf(r) === kb ? pa : r.priority);
    expect(walkOf(0, 8, {}, list).violations).toEqual([]);
    expect(walkOf(0, 8, { policy: { priorityOf: swapped } }, list).violations.length).toBeGreaterThan(0);
  });

  const amb = (n: number, priority = 3, gain = 0.5): VoiceRequest[] =>
    Array.from({ length: n }, (_, i) => ({ key: `amb:${i}`, cls: 'ambiance' as const, priority, gain: gain - i * 0.01, sound: 'loop.river' }));

  it('les pas et les bruitages de jeu passent devant l’ambiance : places réservées, démarrage immédiat', () => {
    for (const tier of TIERS) {
      const o = voiceOptions(tier);
      const p = new VoicePolicy(o);
      p.update(0, amb(40));
      const f1 = p.update(3, amb(40));
      expect(f1.voices.length).toBe(classQuota(o, 'ambiance'));
      const sfx: VoiceRequest[] = [
        ...Array.from({ length: o.quota.gameplay! }, (_, i) => ({ key: `sfx:${i}`, cls: 'gameplay' as const, priority: 5, gain: 0.9, sound: 'sfx' })),
        ...Array.from({ length: o.quota.footstep! }, (_, i) => ({ key: `step:${i}`, cls: 'footstep' as const, priority: 5, gain: 0.6, sound: 'step.dirt' }))
      ];
      const f2 = p.update(3.1, [...amb(40), ...sfx]);
      for (const r of sfx) expect(f2.started, `${tier} ${r.key}`).toContain(r.key);
      expect(f2.voices.length).toBeLessThanOrEqual(o.cap);
      expect(f2.released.filter(k => k.startsWith('amb'))).toEqual([]); // rien de l'ambiance n'a bougé
      expect(checkVoiceFrame(f2, [...amb(40), ...sfx], o)).toEqual([]);
    }
  });

  it('avec emprunt, un bruitage chasse aussitôt l’ambiance qui occupait sa place', () => {
    const o = voiceOptions(8, { borrow: true });
    const p = new VoicePolicy(o);
    p.update(0, amb(20));
    expect(p.update(3, amb(20)).voices.length).toBe(8);
    const sfx: VoiceRequest = { key: 'sfx:0', cls: 'gameplay', priority: 1, gain: 0.9, sound: 'sfx' };
    const f = p.update(3.1, [...amb(20), sfx]);
    expect(f.started).toContain('sfx:0');
    expect(f.voices.length).toBeLessThanOrEqual(8);
    expect(checkVoiceFrame(f, [...amb(20), sfx], o)).toEqual([]);
  });

  it('à priorité égale, un nouveau bruitage vole la voix du plus ancien ; au-delà du quota, jamais l’ambiance', () => {
    const o = voiceOptions(8);
    const p = new VoicePolicy(o);
    const g = (i: number): VoiceRequest => ({ key: `sfx:${i}`, cls: 'gameplay', priority: 5, gain: 0.9, sound: 'sfx' });
    p.update(0, [...amb(10), g(0)]);
    p.update(0.03, [...amb(10), g(0), g(1)]);
    p.update(0.06, [...amb(10), g(0), g(1), g(2)]);
    const f = p.update(0.1, [...amb(10), g(0), g(1), g(2), g(3)]);
    expect(f.started).toContain('sfx:3');
    expect(f.voices.find(v => v.key === 'sfx:0')?.phase ?? 'gone').not.toBe('on');
    expect(f.voices.filter(v => v.cls === 'gameplay' && v.phase === 'on').length).toBe(3);
  });

  it('hystérésis et durée minimale entre égaux ; priorité stricte entre inégaux', () => {
    const o = { ...voiceOptions(8), cap: 1, quota: { footstep: 0, gameplay: 0 } };
    const p = new VoicePolicy(o);
    const A = (gain: number, priority = 3): VoiceRequest => ({ key: 'A', cls: 'ambiance', priority, gain, sound: 'loop.river' });
    const B = (gain: number, priority = 3): VoiceRequest => ({ key: 'B', cls: 'ambiance', priority, gain, sound: 'loop.lake' });
    expect(p.update(0, [A(0.5)]).started).toEqual(['A']);
    expect(p.update(1, [A(0.5), B(0.9)]).released).toEqual([]); // durée minimale : A tient 2 s
    expect(p.update(3, [A(0.5), B(0.58)]).released).toEqual([]); // +16 % < +20 % : A garde sa voix
    expect(p.update(3.5, [A(0.5), B(0.65)]).released).toEqual(['A']); // +30 % : B prend la place
    const p2 = new VoicePolicy(o);
    p2.update(0, [A(0.5)]);
    const f = p2.update(0.1, [A(0.5), B(0.1, 6)]); // B plus prioritaire : A, même jeune, cède (vol rapide)
    expect(f.released).toEqual(['A']);
    expect(f.voices.find(v => v.key === 'A')?.phase).toBe('steal');
  });

  it('fondus : entrée en fadeIn, sortie en fadeOut, la voix qui sort occupe sa place jusqu’au silence', () => {
    const o = { ...voiceOptions(8), cap: 1, quota: { footstep: 0, gameplay: 0 } };
    const p = new VoicePolicy(o);
    const A: VoiceRequest = { key: 'A', cls: 'ambiance', priority: 3, gain: 0.5, sound: 'loop.river' };
    p.update(0, [A]);
    expect(p.update(o.fadeIn / 2, [A]).voices[0].env).toBeCloseTo(0.5, 5);
    expect(p.update(o.fadeIn, [A]).voices[0].phase).toBe('on');
    const f = p.update(5, [{ ...A, gain: 0 }]);
    expect(f.voices[0].phase).toBe('out');
    const B: VoiceRequest = { key: 'B', cls: 'ambiance', priority: 3, gain: 0.5, sound: 'loop.lake' };
    expect(p.update(5.1, [B]).pending).toEqual(['B']); // place encore tenue par A
    expect(p.update(5 + o.fadeOut + 0.01, [B]).started).toEqual(['B']);
  });

  it('paliers du plan : 16 = ambiance 8, pas 2, jeu 6 ; 32 = 18, 4, 10', () => {
    expect([8, 16, 32].map(t => classQuota(voiceOptions(t as VoiceTier), 'ambiance'))).toEqual([4, 8, 18]);
    expect(VOICE_TIERS[16].quota).toEqual({ footstep: 2, gameplay: 6 });
  });
});

describe('DET-2 — le son ne tire que dans le flux d’ambiance', () => {
  function det2Trace(seed: string, step?: (map: GeneratedMap, sim: RandomStream) => void): string {
    const sim = simulationStream(seed);
    const map = MapGenerator.generate({ seed });
    step?.(map, sim);
    return `${mapChecksum(map)}|${Array.from({ length: 8 }, () => sim.next().toFixed(12)).join(',')}`;
  }
  const realStep = (map: GeneratedMap) => {
    const list = mapEmitters(map);
    const track = routeTrack(map, 0.2)!;
    simulateWalk(list, track, { tier: 16, state: deriveAtmosphere(atmosphereContext(map)), stream: ambianceStream(`${map.seed}:son`), ground: footGround(map), gameplay: cues });
  };

  it('carte et flux de simulation identiques avec et sans calcul du son', async () => {
    for (const seed of ['s0', 's1']) {
      expect(det2Trace(seed, realStep), seed).toBe(det2Trace(seed));
      await breathe();
    }
  });

  it('mutation : tirer un nombre du flux de simulation dans le code du son fait échouer le témoin', async () => {
    const mutant = (map: GeneratedMap, sim: RandomStream) => { sim.next(); realStep(map); };
    for (const seed of ['s0', 's1']) {
      expect(det2Trace(seed, mutant)).not.toBe(det2Trace(seed));
      await breathe();
    }
  });

  it('garde structurelle : les ponctuels refusent un flux de simulation ; même flux, mêmes ponctuels', () => {
    expect(() => new ScatterScheduler(simulationStream('s0'))).toThrow(/simulation/);
    const mix = ambianceMix(REFERENCE_ATMOSPHERES.midi, 0);
    const groves = lists[0].emitters.filter(e => e.layer === 'scatter');
    expect(groves.length).toBeGreaterThan(0);
    const run = () => { const s = new ScatterScheduler(ambianceStream('s0:son')); return JSON.stringify([s.events(groves, mix, 0, 30), s.events(groves, mix, 30, 60)]); };
    expect(run()).toBe(run());
    const ev = JSON.parse(run()).flat();
    expect(ev.length).toBeGreaterThan(groves.length); // 4 à 15 s entre deux oiseaux par bosquet
    for (const e of ev) expect(e.t).toBeGreaterThanOrEqual(0);
  });
});

describe('NAV-1 — aucun effet de jeu', () => {
  it('walkable, clearance, poses, occupation et somme de contrôle de la carte inchangés', () => {
    for (const [k, m] of maps.entries()) {
      const nav = navPrint(m), sum = mapChecksum(m);
      const list = mapEmitters(m, { atmosphere: states[k], radiusScale: 2 });
      const ground = footGround(m);
      const track = routeTrack(m, 0.2)!;
      simulateWalk(list, track, { tier: 8, state: states[k], stream: ambianceStream('x'), ground });
      expect(navPrint(m)).toBe(nav);
      expect(mapChecksum(m)).toBe(sum);
    }
  });
});

describe('pas selon le sol', () => {
  it('cadence : un pas par demi-foulée de l’allure jouée', () => {
    const run = GAITS[GAITS.length - 1];
    expect(stepLength(run)).toBeCloseTo((run.natural * run.cycle) / 2, 9);
    expect(stepCadence(3.2)).toBeCloseTo(3.2 / stepLength(run), 9);
    expect(stepCadence(3.2)).toBeGreaterThan(1.8);
    expect(stepCadence(3.2)).toBeLessThan(2.2);
    expect(stepCadence(0)).toBe(0);
    const h = stepLength(run);
    expect(footfallsBetween(0, 10 * h, run).length).toBe(10);
    expect(footfallsBetween(0.5 * h, 1.5 * h, run)).toEqual([h]);
    // le pas tombe à la phase 0 ou 0,5 de l'allure (gaitPhase)
    for (const s of footfallsBetween(0, 20, run)) expect([0, 0.5]).toContain(Math.round(((s / (run.natural * run.cycle)) % 1) * 2) / 2 % 1);
  });

  it('matières : gué, bois, couche dominante ; variantes de temps', () => {
    let fords = 0;
    for (const m of maps) {
      const g = footGround(m);
      for (let y = 0; y + 1 < m.height; y++) for (let x = 0; x + 1 < m.width; x++) {
        const wet = [m.tiles[y][x], m.tiles[y][x + 1], m.tiles[y + 1][x], m.tiles[y + 1][x + 1]].filter(t => t.isWater).length;
        const mat = g.materialAt(x, y);
        if (mat !== 'wood' && wet >= 2) { expect(mat).toBe('ford'); fords++; }
        if (mat === 'ford') expect(wet).toBeGreaterThanOrEqual(2);
      }
      const bridge = m.placements.find(p => kitPiece(p.pieceId)?.tags.includes('crossing'));
      if (bridge) expect(g.materialAt(bridge.x, bridge.y)).toBe('wood');
    }
    expect(fords).toBeGreaterThan(0);
    expect(footstepSound('grass', { rain: 0, snow: 0 })).toBe('step.grass');
    expect(footstepSound('grass', { rain: 0.6, snow: 0 })).toBe('step.grass.wet');
    expect(footstepSound('dirt', { rain: 0.6, snow: 0 })).toBe('step.mud');
    expect(footstepSound('stone', { rain: 0, snow: 0.8 })).toBe('step.snow');
    expect(footstepSound('ford', { rain: 0, snow: 0.8 })).toBe('step.splash');
  });
});

describe('lien avec l’atmosphère', () => {
  const R = REFERENCE_ATMOSPHERES;
  it('la pluie fait monter son lit et baisser les grillons ; sans pluie, pas de lit de pluie', () => {
    const night = R.nuit, wetNight = { ...R.nuit, weather: WEATHER.RAIN, precipitation: 200 } as AtmosphereState;
    expect(ambianceMix(night).kindGain.rain).toBe(0);
    expect(ambianceMix(wetNight).kindGain.rain).toBeGreaterThan(0.5);
    expect(ambianceMix(wetNight).kindGain.bed).toBeLessThan(ambianceMix(night).kindGain.bed * 0.5);
    expect(ambianceMix(R.pluie).kindGain.rain).toBeGreaterThan(0);
    expect(mapEmitters(maps[0], { atmosphere: R.midi }).emitters.some(e => e.kind === 'rain')).toBe(false);
    const rainy = mapEmitters(maps[0], { atmosphere: R.pluie });
    expect(rainy.emitters.filter(e => e.kind === 'rain').map(e => e.refs)).toEqual([[{ type: 'atmosphere', field: 'precipitation' }]]);
    // pluie : grillons couverts davantage que le lit de jour
    const wetDay = { ...R.midi, weather: WEATHER.RAIN, precipitation: 200 } as AtmosphereState;
    expect(ambianceMix(wetNight).kindGain.bed / ambianceMix(night).kindGain.bed).toBeLessThan(ambianceMix(wetDay).kindGain.bed / ambianceMix(R.midi).kindGain.bed);
  });

  it('la nuit change la faune et les lits', () => {
    const bed = lists[0].emitters.find(e => e.kind === 'bed')!;
    const grove = lists[0].emitters.find(e => e.kind === 'grove')!;
    expect(emitterSound(bed, ambianceMix(R.midi))).toMatch(/\.day$/);
    expect(emitterSound(bed, ambianceMix(R.nuit))).toMatch(/\.night$/);
    expect(emitterSound(grove, ambianceMix(R.midi))).toBe('evt.birds');
    expect(emitterSound(grove, ambianceMix(R.nuit))).toBe('evt.owl');
    expect(ambianceMix(R.nuit).scatterRate.grove!).toBeLessThan(ambianceMix(R.midi).scatterRate.grove!);
    expect(grove.priority).toBe(SCATTER_PRIORITY);
  });

  it('le vent module feuillages, roseaux, toiles et lit de vent ; la brume et la neige étouffent', () => {
    const calm = { ...R.midi, windForce: 10 }, gale = { ...R.midi, windForce: 240 };
    for (const k of ['leaves', 'reeds', 'cloth', 'wind'] as const) expect(ambianceMix(gale).kindGain[k], k).toBeGreaterThan(ambianceMix(calm).kindGain[k] * 1.5);
    expect(ambianceMix(calm).kindGain.cloth).toBe(0);
    expect(ambianceMix(R.brume).muffle).toBeGreaterThan(ambianceMix(R.midi).muffle);
    // rafales : même état, même instant, même gain ; le gain varie dans le temps
    const g = [0, 1, 2, 3, 4, 5].map(t => ambianceMix(gale, t).kindGain.leaves);
    expect(new Set(g.map(v => v.toFixed(6))).size).toBeGreaterThan(1);
    expect(ambianceMix(gale, 2.5).kindGain.leaves).toBe(ambianceMix(gale, 2.5).kindGain.leaves);
  });

  it('gain d’un émetteur : nul au-delà du rayon, maximal sur un point d’écoute', () => {
    const mix = ambianceMix(R.midi);
    const river = lists[0].emitters.find(e => e.kind === 'river')!;
    const p = river.points[0];
    expect(emitterVoice(river, p, mix).gain).toBeCloseTo(river.level * mix.kindGain.river, 9);
    expect(emitterVoice(river, { x: p.x + river.radius + 30, y: p.y + river.radius + 30 }, mix).gain).toBe(0);
  });
});
