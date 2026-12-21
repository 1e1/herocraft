/**
 * Relevé des temps d'image : écarts entre rappels successifs de `requestAnimationFrame` (cadence réellement
 * affichée), plus le temps CPU de `scene.render` quand une scène tourne.
 *
 * Un minuteur borne chaque phase : si le navigateur cesse de produire des images, la mesure se termine quand
 * même (zéro image = palier qui ne tient pas), la page n'attend jamais indéfiniment.
 */
export interface FrameStats {
  images: number;
  dureeMs: number;
  ipsMoyennes: number;
  medianeMs: number;
  p95Ms: number;
  maxMs: number;
  /** Part des images (en %) dont l'écart dépasse 20 ms, puis 33 ms. */
  pctAuDela20: number;
  pctAuDela33: number;
  drawCallsMoy: number | null;
  drawCallsMax: number | null;
  triangles: number | null;
  /** Temps CPU de `scene.render` (début → fin d'image du moteur), médiane et 95e centile. */
  cpuRenduMedianeMs: number | null;
  cpuRenduP95Ms: number | null;
}

export interface Probe {
  /** Draw calls de la dernière image. */
  drawCalls(): number;
  triangles(): number;
  /** Temps CPU des images rendues depuis le dernier appel (vidé à chaque lecture). */
  takeCpuTimes(): number[];
}

const quantile = (sorted: number[], q: number) => sorted.length ? sorted[Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1))] : NaN;
const round = (v: number, d = 2) => Math.round(v * 10 ** d) / 10 ** d;

export function summarize(deltas: number[], dc: number[], tris: number | null, cpu: number[]): FrameStats {
  const s = deltas.slice().sort((a, b) => a - b);
  const sum = deltas.reduce((a, b) => a + b, 0);
  const c = cpu.slice().sort((a, b) => a - b);
  return {
    images: deltas.length,
    dureeMs: round(sum, 0),
    ipsMoyennes: deltas.length ? round(1000 * deltas.length / sum, 1) : 0,
    medianeMs: round(quantile(s, 0.5)),
    p95Ms: round(quantile(s, 0.95)),
    maxMs: round(s.length ? s[s.length - 1] : NaN),
    pctAuDela20: deltas.length ? round(100 * deltas.filter(d => d > 20).length / deltas.length) : 100,
    pctAuDela33: deltas.length ? round(100 * deltas.filter(d => d > 33).length / deltas.length) : 100,
    drawCallsMoy: dc.length ? round(dc.reduce((a, b) => a + b, 0) / dc.length, 1) : null,
    drawCallsMax: dc.length ? Math.max(...dc) : null,
    triangles: tris,
    cpuRenduMedianeMs: c.length ? round(quantile(c, 0.5)) : null,
    cpuRenduP95Ms: c.length ? round(quantile(c, 0.95)) : null
  };
}

export interface MeasureOptions {
  chauffeMs: number;
  mesureMs: number;
  probe: Probe | null;
  /** Appelé environ 4 fois par seconde : phase, secondes restantes, i/s instantanées. */
  onTick?: (phase: 'mise en régime' | 'mesure', restantS: number, ips: number) => void;
  /** Arrêt anticipé (touche Retour). */
  stop?: () => boolean;
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

export async function measure(o: MeasureOptions): Promise<FrameStats> {
  let phase: 'mise en régime' | 'mesure' = 'mise en régime';
  const deltas: number[] = [];
  const dc: number[] = [];
  let last = -1;
  let recent: number[] = [];
  let running = true;
  const loop = (t: number) => {
    if (!running) return;
    if (last >= 0) {
      const d = t - last;
      recent.push(d);
      if (phase === 'mesure') {
        deltas.push(d);
        if (o.probe) dc.push(o.probe.drawCalls());
      }
    }
    last = t;
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);

  const run = async (ms: number) => {
    const end = performance.now() + ms;
    while (performance.now() < end) {
      if (o.stop?.()) return;
      await sleep(Math.min(250, Math.max(0, end - performance.now())));
      const r = recent; recent = [];
      const ips = r.length ? 1000 * r.length / r.reduce((a, b) => a + b, 0) : 0;
      o.onTick?.(phase, Math.max(0, Math.ceil((end - performance.now()) / 1000)), ips);
    }
  };
  await run(o.chauffeMs);
  o.probe?.takeCpuTimes();
  phase = 'mesure';
  await run(o.mesureMs);
  running = false;
  const tris = o.probe ? o.probe.triangles() : null;
  return summarize(deltas, dc, tris, o.probe ? o.probe.takeCpuTimes() : []);
}

/** Règle du plan, telle qu'écrite (chapitre 12, Cours b) : médiane ≤ 15 ms, p95 ≤ 20 ms, < 1 % au-delà de 33 ms. */
export function verdictLitteral(s: FrameStats): boolean {
  return s.images > 0 && s.medianeMs <= 15 && s.p95Ms <= 20 && s.pctAuDela33 < 1;
}

/**
 * Règle appliquée : la même, mais la médiane et le p95 sont bornés au moins par la période de rafraîchissement
 * mesurée en P0. Les écarts entre `requestAnimationFrame` ne descendent jamais sous cette période (16,7 ms à
 * 60 Hz) : « médiane ≤ 15 ms » y serait toujours faux, même pour un canvas vide.
 */
export function verdict(s: FrameStats, periodeMs: number | null): boolean {
  const p = periodeMs && isFinite(periodeMs) ? periodeMs : 1000 / 60;
  return s.images > 0 && s.medianeMs <= Math.max(15, p * 1.05) && s.p95Ms <= Math.max(20, p * 1.2) && s.pctAuDela33 < 1;
}
