/**
 * Voix audio de l'essai : bruit filtré synthétisé dans des `AudioBuffer` (aucun fichier), en boucle.
 * Chaque voix : source en boucle → filtre biquadratique → panoramique stéréo → gain → bus maître (faible).
 * Le contexte est créé et repris dans le geste « Démarrer » (touche OK), qui le déverrouille.
 */
export interface AudioInfo {
  disponible: boolean;
  etatApresGeste: string | null;
  sampleRate: number | null;
  baseLatency: number | null;
  outputLatency: number | null;
  erreur?: string;
}

type Ctor = new () => AudioContext;

export class AudioBench {
  ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private buffers: AudioBuffer[] = [];
  private voices: { src: AudioBufferSourceNode; nodes: AudioNode[] }[] = [];
  info: AudioInfo = { disponible: false, etatApresGeste: null, sampleRate: null, baseLatency: null, outputLatency: null };
  readonly etats: string[] = [];

  /** À appeler DANS le gestionnaire de la touche OK. Ne lève jamais. */
  unlock(): void {
    const w = window as unknown as { AudioContext?: Ctor; webkitAudioContext?: Ctor };
    const C = w.AudioContext ?? w.webkitAudioContext;
    if (!C) { this.info.erreur = 'AudioContext absent'; return; }
    try {
      const ctx = new C();
      this.ctx = ctx;
      this.info.disponible = true;
      ctx.onstatechange = () => this.etats.push(`${(performance.now() / 1000).toFixed(1)} s : ${ctx.state}`);
      const p = ctx.resume ? ctx.resume() : null;
      if (p) p.catch(e => { this.info.erreur = 'resume : ' + String(e?.message ?? e); });
      // Un son silencieux très court joué dans le geste : déverrouillage sur les moteurs qui l'exigent.
      const b = ctx.createBuffer(1, 1, ctx.sampleRate);
      const s = ctx.createBufferSource(); s.buffer = b; s.connect(ctx.destination); s.start(0);
      this.info.sampleRate = ctx.sampleRate;
      this.info.etatApresGeste = ctx.state;
      const ctxAny = ctx as unknown as { baseLatency?: number; outputLatency?: number };
      this.info.baseLatency = typeof ctxAny.baseLatency === 'number' ? ctxAny.baseLatency : null;
      this.info.outputLatency = typeof ctxAny.outputLatency === 'number' ? ctxAny.outputLatency : null;
      this.master = ctx.createGain();
      this.master.gain.value = 0.12;
      this.master.connect(ctx.destination);
    } catch (e) {
      this.info.erreur = String((e as Error)?.message ?? e);
    }
  }

  /** `outputLatency` n'est souvent connu qu'une fois la sortie ouverte : relu plus tard. */
  refreshLatency(): void {
    const c = this.ctx as unknown as { baseLatency?: number; outputLatency?: number } | null;
    if (!c) return;
    if (typeof c.baseLatency === 'number') this.info.baseLatency = c.baseLatency;
    if (typeof c.outputLatency === 'number') this.info.outputLatency = c.outputLatency;
  }

  private makeBuffers(): void {
    const ctx = this.ctx!;
    const len = Math.round(ctx.sampleRate * 2);
    for (let k = 0; k < 8; k++) {
      const b = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = b.getChannelData(ch);
        let brown = 0, seed = 7919 * (k + 1) + ch * 104729;
        for (let i = 0; i < len; i++) {
          seed = (seed * 1664525 + 1013904223) >>> 0;
          const white = seed / 2147483648 - 1;
          brown = (brown + 0.02 * white) / 1.02;
          d[i] = k % 2 ? white * 0.5 : brown * 3.5; // blanc ou brun selon la voix
        }
        // Fondu de 5 ms aux deux bouts : pas de clic à la reprise de la boucle.
        const f = Math.round(ctx.sampleRate * 0.005);
        for (let i = 0; i < f; i++) { const a = i / f; d[i] *= a; d[len - 1 - i] *= a; }
      }
      this.buffers.push(b);
    }
  }

  /** Lance `n` voix (arrête les précédentes). Lève si l'audio est indisponible. */
  start(n: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) throw new Error(this.info.erreur ?? 'audio non initialisé');
    this.stop();
    if (ctx.state === 'suspended') void ctx.resume().catch(() => undefined);
    if (!this.buffers.length) this.makeBuffers();
    const types: BiquadFilterType[] = ['lowpass', 'bandpass', 'highpass', 'lowpass'];
    const gain = 1 / Math.sqrt(n);
    for (let i = 0; i < n; i++) {
      const src = ctx.createBufferSource();
      src.buffer = this.buffers[i % this.buffers.length];
      src.loop = true;
      const f = ctx.createBiquadFilter();
      f.type = types[i % types.length];
      f.frequency.value = 200 + ((i * 487) % 3800);
      f.Q.value = 0.7 + (i % 5) * 0.4;
      const g = ctx.createGain();
      g.gain.value = gain;
      const nodes: AudioNode[] = [f, g];
      let last: AudioNode = f;
      src.connect(f);
      if (typeof ctx.createStereoPanner === 'function') {
        const p = ctx.createStereoPanner();
        p.pan.value = ((i * 37) % 17) / 8 - 1;
        last.connect(p); last = p; nodes.push(p);
      }
      last.connect(g);
      g.connect(this.master);
      src.start(ctx.currentTime + 0.01, (i * 0.13) % 2);
      this.voices.push({ src, nodes });
    }
  }

  stop(): void {
    for (const v of this.voices) {
      try { v.src.stop(); } catch { /* déjà arrêtée */ }
      v.src.disconnect();
      for (const n of v.nodes) n.disconnect();
    }
    this.voices = [];
  }

  voiceCount(): number { return this.voices.length; }
}
