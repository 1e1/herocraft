/**
 * Replis pour les Chromium anciens des téléviseurs (cible : 69). Importé en premier par `main.ts`, donc
 * évalué avant Babylon et le cœur. Seulement les API postérieures à Chromium 69 ; chacune n'est posée que
 * si elle manque. La liste vient d'un relevé du paquet construit (`check-compat.mjs`).
 */
/* eslint-disable no-extend-native */
type AnyFn = (...args: any[]) => any;
const define = (target: object, name: string, value: unknown) => {
  if (!(name in target)) Object.defineProperty(target, name, { value, writable: true, configurable: true, enumerable: false });
};

// globalThis : Chromium 71.
if (typeof globalThis === 'undefined') {
  define(Function('return this')() as object, 'globalThis', Function('return this')());
}
const g = Function('return this')() as Record<string, unknown>;

// Object.fromEntries : 73.
define(Object, 'fromEntries', (entries: Iterable<[PropertyKey, unknown]>) => {
  const o: Record<PropertyKey, unknown> = {};
  for (const [k, v] of entries as Iterable<[string, unknown]>) o[k] = v;
  return o;
});

// Object.hasOwn : 93.
define(Object, 'hasOwn', (o: object, k: PropertyKey) => Object.prototype.hasOwnProperty.call(o, k));

// Array.prototype.at, TypedArray.prototype.at : 92 ; String.prototype.at : 92.
function at(this: ArrayLike<unknown>, i: number) {
  const n = Math.trunc(i) || 0;
  const k = n < 0 ? this.length + n : n;
  return k < 0 || k >= this.length ? undefined : this[k];
}
define(Array.prototype, 'at', at);
define(String.prototype, 'at', at);
define(Object.getPrototypeOf(Int8Array.prototype), 'at', at);

// Array.prototype.flat / flatMap : 69 (webOS 5 = Chromium 68). Utilisés par le cœur et par Babylon.
function flatten(arr: unknown[], depth: number, out: unknown[]): unknown[] {
  for (const v of arr) { if (Array.isArray(v) && depth > 0) flatten(v, depth - 1, out); else out.push(v); }
  return out;
}
define(Array.prototype, 'flat', function (this: unknown[], depth?: number) {
  return flatten(this, depth === undefined ? 1 : Number(depth) || 0, []);
});
define(Array.prototype, 'flatMap', function (this: unknown[], f: AnyFn, t?: unknown) {
  return flatten(this.map(f, t), 1, []);
});

// Array.prototype.findLast / findLastIndex : 97.
define(Array.prototype, 'findLast', function (this: unknown[], f: AnyFn, t?: unknown) {
  for (let i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return this[i];
  return undefined;
});
define(Array.prototype, 'findLastIndex', function (this: unknown[], f: AnyFn, t?: unknown) {
  for (let i = this.length - 1; i >= 0; i--) if (f.call(t, this[i], i, this)) return i;
  return -1;
});

// String.prototype.replaceAll : 85 (motif chaîne ou expression régulière globale).
define(String.prototype, 'replaceAll', function (this: string, pattern: string | RegExp, repl: any) {
  if (pattern instanceof RegExp) {
    if (!pattern.global) throw new TypeError('replaceAll exige une expression régulière globale');
    return this.replace(pattern, repl);
  }
  return this.split(pattern).join(typeof repl === 'function' ? String(repl(pattern)) : repl);
});

// Promise.allSettled : 76.
define(Promise, 'allSettled', (ps: Iterable<unknown>) => Promise.all(Array.from(ps, p => Promise.resolve(p).then(
  value => ({ status: 'fulfilled', value }),
  reason => ({ status: 'rejected', reason })
))));

// queueMicrotask : 71.
if (typeof g.queueMicrotask !== 'function') {
  g.queueMicrotask = (cb: () => void) => { Promise.resolve().then(cb).catch(e => setTimeout(() => { throw e; })); };
}

export {};
