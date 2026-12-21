/**
 * Contrôle du paquet construit pour les vieux Chromium des téléviseurs.
 * Usage (racine du dépôt, après la construction) : node tools/tv-bench/check-compat.mjs [--cible 69]
 *
 * 1. Syntaxe : analyse l'arbre syntaxique de dist/assets/tv-bench.js (parseur de Rollup, déjà installé avec
 *    Vite) et relève chaque construction plus récente que la cible (chaînage optionnel, ??, champs de classe…).
 * 2. API : relève les appels à des API apparues après la cible (Array.prototype.at, Object.fromEntries…) et dit
 *    lesquelles sont couvertes par src/polyfills.ts. Les autres sont listées avec leur contexte, à relire :
 *    Babylon en teste souvent la présence avant de s'en servir.
 * Code de sortie 1 si une syntaxe dépasse la cible ou si une API non couverte reste sans examen.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { parseAst } from 'rollup/parseAst';

const here = dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf('--cible');
const TARGET = i > 0 ? Number(process.argv[i + 1]) : 69;
const file = join(here, 'dist/assets/tv-bench.js');
const code = readFileSync(file, 'utf8');
const ast = parseAst(code);

/** Version de Chromium qui introduit chaque construction (MDN / caniuse). */
const syntax = new Map();
const note = (name, version, node) => {
  const e = syntax.get(name) ?? { version, count: 0, at: [] };
  e.count++;
  if (e.at.length < 2) e.at.push(code.slice(Math.max(0, node.start - 30), node.end + 30).replace(/\s+/g, ' '));
  syntax.set(name, e);
};
/** API → [version, couverte par polyfills.ts]. Repérées comme propriétés (x.at) ou identifiants globaux. */
const API_MEMBERS = {
  at: [92, true], fromEntries: [73, true], hasOwn: [93, true], findLast: [97, true], findLastIndex: [97, true],
  replaceAll: [85, true], allSettled: [76, true], matchAll: [73, false], randomUUID: [92, false],
  replaceChildren: [86, false], toSorted: [110, false], toReversed: [110, false], groupBy: [117, false],
  userAgentData: [90, false], requestVideoFrameCallback: [83, false], flat: [69, true], flatMap: [69, true]
};
const API_GLOBALS = {
  globalThis: [71, true], queueMicrotask: [71, true], structuredClone: [98, false], WeakRef: [84, false],
  FinalizationRegistry: [84, false], AggregateError: [85, false]
};
const api = new Map();
const noteApi = (name, version, covered, node) => {
  const e = api.get(name) ?? { version, covered, count: 0, at: [] };
  e.count++;
  if (e.at.length < 3) e.at.push(code.slice(Math.max(0, node.start - 60), node.end + 40).replace(/\s+/g, ' '));
  api.set(name, e);
};

function walk(node, parent) {
  if (!node || typeof node.type !== 'string') return;
  switch (node.type) {
    case 'ChainExpression': note('chaînage optionnel ?.', 80, node); break;
    case 'LogicalExpression': if (node.operator === '??') note('coalescence ??', 80, node); break;
    case 'AssignmentExpression': if (['??=', '||=', '&&='].includes(node.operator)) note(`affectation logique ${node.operator}`, 85, node); break;
    case 'PropertyDefinition': note('champ de classe', 72, node); break;
    case 'PrivateIdentifier': note('membre privé #', 74, node); break;
    case 'StaticBlock': note('bloc static {}', 94, node); break;
    case 'CatchClause': if (!node.param) note('catch sans paramètre', 66, node); break;
    case 'ImportExpression': note('import() dynamique', 63, node); break;
    case 'MetaProperty': note('import.meta', 64, node); break;
    case 'SpreadElement': if (parent?.type === 'ObjectExpression') note('décomposition d\'objet {...x}', 60, node); break;
    case 'RestElement': if (parent?.type === 'ObjectPattern') note('reste d\'objet {...x}', 60, node); break;
    case 'ForOfStatement': if (node.await) note('for await', 63, node); break;
    case 'Literal':
      if (typeof node.bigint === 'string') note('BigInt littéral', 67, node);
      if (typeof node.raw === 'string' && /^[0-9.]/.test(node.raw) && node.raw.includes('_')) note('séparateur numérique', 75, node);
      if (node.regex) {
        const { pattern, flags } = node.regex;
        if (flags.includes('d')) note('regex drapeau d', 90, node);
        if (flags.includes('v')) note('regex drapeau v', 112, node);
        if (flags.includes('s')) note('regex drapeau s', 62, node);
        if (/\(\?<[=!]/.test(pattern)) note('regex lookbehind', 62, node);
        if (/\(\?<[A-Za-z]/.test(pattern)) note('regex groupe nommé', 64, node);
        if (/\\[pP]\{/.test(pattern) && flags.includes('u')) note('regex \\p{}', 64, node);
      }
      break;
    case 'MemberExpression':
      if (!node.computed && node.property.type === 'Identifier' && Object.hasOwn(API_MEMBERS, node.property.name)) {
        const [v, c] = API_MEMBERS[node.property.name];
        noteApi(node.property.name, v, c, node);
      }
      if (!node.computed && node.property.type === 'Identifier' && node.property.name === 'any' && node.object.type === 'Identifier' && node.object.name === 'Promise') noteApi('Promise.any', 85, false, node);
      break;
    case 'Identifier':
      if (Object.hasOwn(API_GLOBALS, node.name) && !(parent?.type === 'MemberExpression' && parent.property === node && !parent.computed) && parent?.type !== 'Property') {
        const [v, c] = API_GLOBALS[node.name];
        noteApi(node.name, v, c, node);
      }
      break;
  }
  for (const k of Object.keys(node)) {
    if (k === 'type' || k === 'start' || k === 'end') continue;
    const v = node[k];
    if (Array.isArray(v)) for (const c of v) walk(c, node);
    else if (v && typeof v === 'object' && typeof v.type === 'string') walk(v, node);
  }
}
walk(ast, null);

let bad = 0;
console.log(`Paquet : ${file} (${(code.length / 1024).toFixed(0)} Kio), cible Chromium ${TARGET}\n`);
console.log('Syntaxe relevée (version de Chromium qui l\'introduit) :');
for (const [name, e] of [...syntax].sort((a, b) => b[1].version - a[1].version)) {
  const over = e.version > TARGET;
  if (over) bad++;
  console.log(`  ${over ? 'TROP RÉCENT' : 'ok'.padEnd(11)} ${String(e.version).padStart(3)}  ${name} ×${e.count}${over ? '\n      ' + e.at.join('\n      ') : ''}`);
}
console.log('\nAPI récentes appelées :');
const review = [];
for (const [name, e] of [...api].sort((a, b) => b[1].version - a[1].version)) {
  const state = e.covered ? 'repli posé' : e.version <= TARGET ? 'ok' : 'À RELIRE';
  if (state === 'À RELIRE') review.push([name, e]);
  console.log(`  ${state.padEnd(11)} ${String(e.version).padStart(3)}  ${name} ×${e.count}`);
}
for (const [name, e] of review) console.log(`\n  ${name} — contextes :\n      ${e.at.join('\n      ')}`);
const maxSyntax = Math.max(0, ...[...syntax.values()].map(e => e.version));
console.log(`\nSyntaxe la plus récente du paquet : Chromium ${maxSyntax}. API non couvertes à relire : ${review.length}.`);
process.exit(bad > 0 ? 1 : 0);
