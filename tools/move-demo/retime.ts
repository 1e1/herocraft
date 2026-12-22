/**
 * MAQUETTE mouvement — rejoue une timeline de la maquette caméra (S1 à S4, construites à 110 ms par pas) avec le
 * modèle de déplacement : chaque course d'un héros est re-simulée, les pauses sont gardées telles quelles.
 */
import type { GeneratedMap } from '../../src/core/types';
import { DT, Timeline } from '../camera-demo/scenarios';
import { MovementParams, Pt, sampleAt, simulatePath } from '../../src/core/movement/movement-model';
import { terrainOf } from './time-astar';

/** Rejoue une timeline de la maquette caméra avec le modèle : chaque course d'un héros est re-simulée. */
export function retime(map: GeneratedMap, tl: Timeline, p: MovementParams | null): Timeline {
  if (!p) return tl;
  const terrain = terrainOf(map);
  const F = tl.frames;
  const out: Timeline['frames'] = [];
  const heading = F[0].pos.map(() => undefined as number | undefined);
  let i = 0;
  const moving = (f: number) => f > 0 && F[f].pos.some((q, h) => q.x !== F[f - 1].pos[h].x || q.y !== F[f - 1].pos[h].y);
  while (i < F.length) {
    if (!moving(i)) { out.push({ pos: F[i].pos.map(q => ({ ...q })), active: F[i].active }); i++; continue; }
    // course : images consécutives où le même héros bouge
    const h = F[i].pos.findIndex((q, k) => q.x !== F[i - 1].pos[k].x || q.y !== F[i - 1].pos[k].y);
    let j = i; while (j < F.length && moving(j)) j++;
    const anchors: Pt[] = [];
    for (let f = i - 1; f < j; f++) {
      const a = { x: Math.round(F[f].pos[h].x), y: Math.round(F[f].pos[h].y) };
      const last = anchors[anchors.length - 1];
      if (!last || last.x !== a.x || last.y !== a.y) anchors.push(a);
    }
    const end = F[j - 1].pos[h];
    if (Math.abs(end.x - anchors[anchors.length - 1].x) > 1e-9 || Math.abs(end.y - anchors[anchors.length - 1].y) > 1e-9) anchors.push({ ...end });
    // `out` a déjà l'image i-1 ; l'ancienne course est remplacée par la nouvelle, de durée différente
    out.pop();
    const sim = simulatePath(anchors, terrain, p, 1 / 120, heading[h]);
    heading[h] = sim.samples[sim.samples.length - 1].heading;
    const base = F[i - 1].pos.map(q => ({ ...q }));
    for (let t = 0; t <= sim.duration + 1e-9; t += DT) {
      const s = sampleAt(sim, t);
      out.push({ pos: base.map((q, k) => (k === h ? { x: s.x, y: s.y } : { ...q })), active: F[i].active });
    }
    const fin = base.map((q, k) => (k === h ? { ...end } : q));
    out.push({ pos: fin, active: F[j - 1].active });
    i = j;
  }
  return { ...tl, frames: out };
}

