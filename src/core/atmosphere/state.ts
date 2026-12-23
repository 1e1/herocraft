/**
 * [SPEC-ATM-001] État d'atmosphère (couche L2 du plan d'ambiance, § 4.2) : 12 octets, partagés, transmis au passage
 * de carte. Donnée pure, entière : deux téléviseurs qui reçoivent les mêmes 12 octets (et la même carte, L0)
 * calculent les mêmes paramètres de rendu.
 *
 * Disposition des octets (petit-boutiste pour la graine) :
 *
 * | octet | champ          | domaine                         | sens                                                    |
 * |-------|----------------|---------------------------------|---------------------------------------------------------|
 * | 0     | `hour`         | 0..95                           | heure de la carte en quarts d'heure (D5 : fixe par carte) |
 * | 1     | `weather`      | 0..5 (6, 7 réservés)            | étiquette : clair, nuageux, pluie, orage, brume, neige  |
 * | 2     | `precipitation`| 0..255                          | intensité des précipitations (pluie ou neige)           |
 * | 3     | `windDir`      | 0..255                          | direction vers laquelle souffle le vent, 256 crans      |
 * | 4     | `windForce`    | 0..255                          | force du vent                                           |
 * | 5     | `cloudCover`   | 0..255                          | couverture nuageuse                                     |
 * | 6     | `fogDensity`   | 0..255                          | opacité maximale de la brume de hauteur                 |
 * | 7     | `fogHeight`    | 0..255                          | plafond de la brume, en fraction du relief de la carte  |
 * | 8     | version        | `ATMOSPHERE_FORMAT`             | format de l'encodage                                    |
 * | 9–11  | `seed`         | 0..2²⁴−1                        | graine du bruit des nuages, des rafales, des particules |
 *
 * Direction du vent : angle `windDir · 2π / 256` dans le repère des tuiles (x vers l'est, y vers le sud) ; 0 = vers
 * l'est, 64 = vers le sud, 128 = vers l'ouest, 192 = vers le nord.
 */

/** Étiquette de météo (octet 1). L'étiquette nomme ; les octets 2 à 7 dosent. */
export const WEATHER = {
  CLEAR: 0,
  CLOUDY: 1,
  RAIN: 2,
  STORM: 3,
  FOG: 4,
  SNOW: 5
} as const;
export type Weather = (typeof WEATHER)[keyof typeof WEATHER];
export const WEATHER_NAMES: Record<Weather, string> = { 0: 'clair', 1: 'nuageux', 2: 'pluie', 3: 'orage', 4: 'brume', 5: 'neige' };
/** Codes 6 (cendre) et 7 (pollen) réservés au chapitre 10 : non dérivés (la cendre est locale au volcan, jalon A5). */
export const WEATHER_COUNT = 6;

/** Version du format des 12 octets (octet 8). */
export const ATMOSPHERE_FORMAT = 1;
export const ATMOSPHERE_BYTES = 12;
/** Quarts d'heure par jour. */
export const HOUR_STEPS = 96;

export interface AtmosphereState {
  /** Quarts d'heure depuis minuit, 0..95. */
  hour: number;
  weather: Weather;
  precipitation: number;
  windDir: number;
  windForce: number;
  cloudCover: number;
  fogDensity: number;
  fogHeight: number;
  /** Entier non signé sur 24 bits. */
  seed: number;
}

const U8_FIELDS = ['precipitation', 'windDir', 'windForce', 'cloudCover', 'fogDensity', 'fogHeight'] as const;

function checkInt(name: string, v: number, max: number): void {
  if (!Number.isInteger(v) || v < 0 || v > max) throw new Error(`atmosphère : ${name} = ${v} hors de 0..${max}`);
}

/** Lève une erreur si un champ sort de son domaine (entier, bornes du tableau ci-dessus). */
export function validateAtmosphere(s: AtmosphereState): AtmosphereState {
  checkInt('hour', s.hour, HOUR_STEPS - 1);
  checkInt('weather', s.weather, WEATHER_COUNT - 1);
  for (const f of U8_FIELDS) checkInt(f, s[f], 255);
  checkInt('seed', s.seed, 0xffffff);
  return s;
}

/** État → 12 octets. */
export function encodeAtmosphere(s: AtmosphereState): Uint8Array {
  validateAtmosphere(s);
  const b = new Uint8Array(ATMOSPHERE_BYTES);
  b[0] = s.hour;
  b[1] = s.weather;
  b[2] = s.precipitation;
  b[3] = s.windDir;
  b[4] = s.windForce;
  b[5] = s.cloudCover;
  b[6] = s.fogDensity;
  b[7] = s.fogHeight;
  b[8] = ATMOSPHERE_FORMAT;
  b[9] = s.seed & 0xff;
  b[10] = (s.seed >>> 8) & 0xff;
  b[11] = (s.seed >>> 16) & 0xff;
  return b;
}

/** 12 octets → état. Refuse une autre longueur, une autre version ou un champ hors domaine. */
export function decodeAtmosphere(b: Uint8Array): AtmosphereState {
  if (b.length !== ATMOSPHERE_BYTES) throw new Error(`atmosphère : ${b.length} octets au lieu de ${ATMOSPHERE_BYTES}`);
  if (b[8] !== ATMOSPHERE_FORMAT) throw new Error(`atmosphère : format ${b[8]} inconnu (attendu ${ATMOSPHERE_FORMAT})`);
  return validateAtmosphere({
    hour: b[0],
    weather: b[1] as Weather,
    precipitation: b[2],
    windDir: b[3],
    windForce: b[4],
    cloudCover: b[5],
    fogDensity: b[6],
    fogHeight: b[7],
    seed: b[9] | (b[10] << 8) | (b[11] << 16)
  });
}

/** Égalité champ à champ (équivaut à l'égalité des 12 octets). */
export function sameAtmosphere(a: AtmosphereState, b: AtmosphereState): boolean {
  const x = encodeAtmosphere(a);
  const y = encodeAtmosphere(b);
  return x.every((v, i) => v === y[i]);
}

/** Heure décimale (0 ≤ h < 24). */
export const hourOf = (s: Pick<AtmosphereState, 'hour'>): number => s.hour / 4;

/** Quantification d'une grandeur de [0, 1] sur un octet (arrondi, bornée). Arithmétique exacte sur tout moteur. */
export const toByte = (v: number): number => (v <= 0 ? 0 : v >= 1 ? 255 : Math.round(v * 255));
