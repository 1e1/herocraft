/**
 * [SPEC-SND-003] Politique de voix (jalon A6, partie cœur) : simulation pure de ce que le client audio jouera.
 *
 * À chaque mise à jour, l'appelant donne la liste des demandes (une par émetteur audible, par pas, par bruitage de
 * jeu) avec leur gain à l'écoute ; la politique décide quelles demandes ont une voix et à quel gain.
 *
 * Rang d'une demande : classe (jeu > pas > ambiance), puis priorité entière, puis gain. **SND-2** : jamais plus de
 * voix que le plafond ; une demande n'est jamais privée de voix au profit d'une demande de classe ou de priorité
 * inférieure. Pas et bruitages : à priorité égale, le plus récent vole la voix du plus ancien de sa classe. Ambiance,
 * contre le pompage, et seulement à classe et priorité ÉGALES : hystérésis (un rival doit dépasser le
 * gain d'une voix en place de `hysteresis`), durée minimale (`minHold` : une voix récente ne cède pas à un égal),
 * seuil d'audibilité à deux niveaux (entrée à `floor`, sortie à `floor / 2`). Fondus : entrée `fadeIn`, sortie
 * `fadeOut` ; une voix évincée par une demande de rang supérieur sort en `stealFade` ; pas et bruitages démarrent
 * sans fondu. Une voix en fondu de sortie occupe encore sa place : une ambiance qui l'attend est « en attente » au plus
 * le temps de ce fondu ; un pas ou un bruitage la vole aussitôt (arrêt immédiat, rampe courte côté client).
 *
 * Paliers (plan, § 5.2 ; chapitre 11, § c) : `VOICE_TIERS`. Les quotas plafonnent les pas et les bruitages ; le reste
 * des voix va à l'ambiance. Par défaut ces places sont RÉSERVÉES (`borrow: false`) : un pas ou un bruitage a toujours
 * sa place sans rien couper, et l'ambiance ne bascule jamais à cause d'eux (mesure : emprunter les places libres fait
 * pomper l'ambiance à chaque pas, sonde A6). Avec `borrow: true`, l'ambiance prend les places libres du jeu et un pas
 * ou un bruitage l'en chasse (il passe devant elle).
 */

export type VoiceClass = 'gameplay' | 'footstep' | 'ambiance';
export const CLASS_RANK: Readonly<Record<VoiceClass, number>> = Object.freeze({ ambiance: 0, footstep: 1, gameplay: 2 });

export interface VoiceRequest {
  /** Clé stable de la source (identifiant d'émetteur, `step:<héros>`, `sfx:<n>`…). */
  key: string;
  cls: VoiceClass;
  priority: number;
  /** Gain à l'écoute, 0..1, avant enveloppe. */
  gain: number;
  sound: string;
}

export type VoicePhase = 'in' | 'on' | 'out' | 'steal';

export interface Voice extends VoiceRequest {
  phase: VoicePhase;
  /** Enveloppe de fondu 0..1 ; gain joué = `env × gain`. */
  env: number;
  /** Date de (re)démarrage. */
  startedAt: number;
}

export interface VoicePolicyOptions {
  cap: number;
  /** Plafond par classe (pas, jeu) ; l'ambiance a le reste du plafond (ou tout le plafond avec `borrow`). */
  quota: Partial<Record<Exclude<VoiceClass, 'ambiance'>, number>>;
  /** L'ambiance peut-elle occuper les places de jeu inoccupées (et en être chassée) ? Défaut : non. */
  borrow: boolean;
  hysteresis: number;
  minHold: number;
  fadeIn: number;
  fadeOut: number;
  stealFade: number;
  /** Fondu de sortie d'un pas ou d'un bruitage terminé. */
  eventFade: number;
  floor: number;
  /** Priorité vue par la politique (défaut : `priority`) ; ne sert qu'aux tests de mutation. */
  priorityOf?: (r: VoiceRequest) => number;
}

export type VoiceTier = 8 | 16 | 32;
/** Paliers du plan : 16 sur téléviseur (ambiance 8, pas 2, jeu 6), 32 sur ordinateur (18, 4, 10), 8 en repli. */
export const VOICE_TIERS: Readonly<Record<VoiceTier, Pick<VoicePolicyOptions, 'cap' | 'quota'>>> = Object.freeze({
  8: { cap: 8, quota: { footstep: 1, gameplay: 3 } },
  16: { cap: 16, quota: { footstep: 2, gameplay: 6 } },
  32: { cap: 32, quota: { footstep: 4, gameplay: 10 } }
});

export const DEFAULT_VOICE_OPTIONS: Readonly<Omit<VoicePolicyOptions, 'cap' | 'quota'>> = Object.freeze({
  hysteresis: 0.2,
  minHold: 2,
  fadeIn: 0.5,
  fadeOut: 0.8,
  stealFade: 0.05,
  eventFade: 0.03,
  floor: 0.02,
  borrow: false
});

/** Nombre de voix permis à une classe : son quota ; pour l'ambiance, le plafond moins les quotas (sans `borrow`). */
export function classQuota(o: Pick<VoicePolicyOptions, 'cap' | 'quota' | 'borrow'>, cls: VoiceClass): number {
  if (cls !== 'ambiance') return o.quota[cls] ?? Infinity;
  return o.borrow ? o.cap : Math.max(0, o.cap - (o.quota.footstep ?? 0) - (o.quota.gameplay ?? 0));
}

export const voiceOptions = (tier: VoiceTier, over: Partial<VoicePolicyOptions> = {}): VoicePolicyOptions => ({ ...DEFAULT_VOICE_OPTIONS, ...VOICE_TIERS[tier], ...over });

export interface VoiceFrame {
  t: number;
  voices: Voice[];
  /** Clés démarrées ou relancées pendant cette mise à jour. */
  started: string[];
  /** Clés dont la voix s'est éteinte (fin de fondu) pendant cette mise à jour. */
  stopped: string[];
  /** Clés mises en fondu de sortie pendant cette mise à jour. */
  released: string[];
  /** Demandes retenues mais qui attendent la fin d'un fondu de sortie. */
  pending: string[];
}

/** Rang (classe, priorité) comparé : > 0 si a passe devant b. */
const rankCmp = (ca: VoiceClass, pa: number, cb: VoiceClass, pb: number) => CLASS_RANK[ca] - CLASS_RANK[cb] || pa - pb;

export class VoicePolicy {
  readonly options: VoicePolicyOptions;
  private readonly voices = new Map<string, Voice>();
  private t = 0;

  constructor(options: VoicePolicyOptions) {
    this.options = options;
  }

  private prio(r: VoiceRequest): number {
    return this.options.priorityOf ? this.options.priorityOf(r) : r.priority;
  }

  /** Avance l'horloge à `t` (secondes) et applique la politique aux demandes du moment. */
  update(t: number, requests: readonly VoiceRequest[]): VoiceFrame {
    const o = this.options;
    const dt = Math.max(0, t - this.t);
    this.t = t;
    const started: string[] = [], stopped: string[] = [], released: string[] = [], pending: string[] = [];

    // 1. Enveloppes.
    for (const [k, v] of this.voices) {
      if (v.phase === 'in') { v.env = v.cls === 'ambiance' ? Math.min(1, v.env + dt / o.fadeIn) : 1; if (v.env >= 1) v.phase = 'on'; }
      else if (v.phase === 'out' || v.phase === 'steal') {
        const fade = v.phase === 'steal' ? o.stealFade : v.cls === 'ambiance' ? o.fadeOut : o.eventFade;
        v.env -= dt / fade;
        if (v.env <= 0) { this.voices.delete(k); stopped.push(k); }
      }
    }

    // 2. Candidats audibles (seuil à deux niveaux), rangés.
    const active = (v: Voice | undefined) => v !== undefined && (v.phase === 'in' || v.phase === 'on');
    const cands = requests.filter(r => {
      const v = this.voices.get(r.key);
      return r.gain >= (active(v) ? o.floor / 2 : o.floor);
    });
    const eff = (r: VoiceRequest) => {
      const v = this.voices.get(r.key);
      // pas et bruitages, à priorité égale : le plus récent passe devant (il vole la voix la plus ancienne)
      if (r.cls !== 'ambiance') return active(v) ? -(t - v!.startedAt) : Infinity;
      if (!active(v)) return r.gain;
      return t - v!.startedAt < o.minHold ? Infinity : r.gain * (1 + o.hysteresis);
    };
    const sorted = cands.map(r => ({ r, p: this.prio(r), e: eff(r) }))
      .sort((a, b) => rankCmp(b.r.cls, b.p, a.r.cls, a.p) || b.e - a.e || (a.r.key < b.r.key ? -1 : a.r.key > b.r.key ? 1 : 0));

    // 3. Ensemble voulu : les meilleurs, dans les quotas de classe, jusqu'au plafond.
    const want = new Map<string, { r: VoiceRequest; p: number }>();
    const perClass: Record<VoiceClass, number> = { gameplay: 0, footstep: 0, ambiance: 0 };
    for (const { r, p } of sorted) {
      if (want.size >= o.cap) break;
      if (perClass[r.cls] >= classQuota(o, r.cls)) continue;
      perClass[r.cls]++;
      want.set(r.key, { r, p });
    }

    // 4. Sorties : voix actives hors de l'ensemble voulu.
    const waiting = [...want.values()].filter(w => !active(this.voices.get(w.r.key)));
    for (const [k, v] of this.voices) {
      if (!active(v) || want.has(k)) continue;
      const stillAsked = cands.some(r => r.key === k);
      const outranked = stillAsked && waiting.some(w => rankCmp(w.r.cls, w.p, v.cls, this.prio(v)) > 0);
      v.phase = outranked ? 'steal' : 'out';
      released.push(k);
    }

    // 5. Entrées : relance d'une voix en sortie, ou place libre ; sinon attente (et accélération d'une sortie moins bien rangée).
    for (const { r, p } of [...want.values()]) {
      const v = this.voices.get(r.key);
      if (active(v)) { Object.assign(v!, { gain: r.gain, priority: r.priority, sound: r.sound }); continue; }
      if (v) { // en fondu de sortie : on le relance là où il en est
        Object.assign(v, { gain: r.gain, priority: r.priority, sound: r.sound, phase: 'in' as VoicePhase, startedAt: t });
        started.push(r.key);
        continue;
      }
      if (this.voices.size < o.cap) {
        const instant = r.cls !== 'ambiance';
        this.voices.set(r.key, { ...r, phase: instant ? 'on' : 'in', env: instant ? 1 : 0, startedAt: t });
        started.push(r.key);
        continue;
      }
      // Plus de place : les places sont tenues par des voix en fondu de sortie (l'ensemble voulu tient sous le plafond).
      // Un pas ou un bruitage ne doit pas attendre : il prend tout de suite la place de la sortie la moins bien rangée
      // (arrêt immédiat, le client applique une rampe de quelques millisecondes). Une ambiance attend la fin du fondu,
      // accéléré si elle passe devant la voix qui sort.
      const leaving = [...this.voices.values()].filter(x => x.phase === 'out' || x.phase === 'steal')
        .sort((a, b) => rankCmp(a.cls, this.prio(a), b.cls, this.prio(b)) || a.env - b.env);
      if (r.cls !== 'ambiance' && leaving.length) {
        this.voices.delete(leaving[0].key);
        stopped.push(leaving[0].key);
        this.voices.set(r.key, { ...r, phase: 'on', env: 1, startedAt: t });
        started.push(r.key);
        continue;
      }
      pending.push(r.key);
      const slow = leaving.find(x => x.phase === 'out' && rankCmp(r.cls, p, x.cls, this.prio(x)) > 0);
      if (slow) slow.phase = 'steal';
    }
    // gains des voix en sortie : dernier gain demandé
    for (const r of cands) { const v = this.voices.get(r.key); if (v && !active(v)) v.gain = r.gain; }

    return { t, voices: [...this.voices.values()].map(v => ({ ...v })), started, stopped, released, pending };
  }
}

/**
 * SND-2, vérifié de l'extérieur sur une image de la politique : plafond tenu, quotas tenus, et aucune demande audible
 * sans voix (hors attente) alors qu'une voix active de rang (classe, priorité DÉCLARÉE) inférieur joue — dans la
 * même classe quand le quota de sa classe est plein. Rend la liste des violations (vide si tout tient).
 */
export function checkVoiceFrame(frame: VoiceFrame, requests: readonly VoiceRequest[], o: Pick<VoicePolicyOptions, 'cap' | 'quota' | 'floor' | 'borrow'>): string[] {
  const errors: string[] = [];
  if (frame.voices.length > o.cap) errors.push(`t=${frame.t.toFixed(2)} : ${frame.voices.length} voix > plafond ${o.cap}`);
  const playing = frame.voices.filter(v => v.phase === 'in' || v.phase === 'on');
  for (const cls of ['footstep', 'gameplay', 'ambiance'] as const) {
    const n = playing.filter(v => v.cls === cls).length;
    if (n > classQuota(o, cls)) errors.push(`t=${frame.t.toFixed(2)} : ${n} voix « ${cls} » > quota`);
  }
  const byKey = new Map(frame.voices.map(v => [v.key, v]));
  const pending = new Set(frame.pending);
  for (const r of requests) {
    if (r.gain < o.floor) continue;
    const v = byKey.get(r.key);
    if ((v && (v.phase === 'in' || v.phase === 'on')) || pending.has(r.key)) continue;
    const held = playing.filter(x => x.cls === r.cls).length + requests.filter(q => q.cls === r.cls && pending.has(q.key)).length;
    const quotaFull = held >= classQuota(o, r.cls);
    for (const x of playing) {
      if (quotaFull && x.cls !== r.cls) continue;
      if (rankCmp(r.cls, r.priority, x.cls, x.priority) > 0) errors.push(`t=${frame.t.toFixed(2)} : ${r.key} (${r.cls}, ${r.priority}) coupée alors que ${x.key} (${x.cls}, ${x.priority}) joue`);
    }
  }
  return errors;
}
