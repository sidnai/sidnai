/**
 * Projections cartographiques nécessaires au croisement DPE × Filosofi.
 *
 *  - Les DPE de l'ADEME sont géocodés par la BAN en Lambert 93 (EPSG:2154).
 *  - Les carreaux INSEE Filosofi sont définis en ETRS89-LAEA (EPSG:3035).
 *
 * RGF93 et ETRS89 étant confondus à l'échelle métrique, on passe de l'un à
 * l'autre par les coordonnées géographiques, sans transformation de datum.
 * Précision obtenue : bien inférieure au mètre, largement suffisante pour
 * affecter une adresse à un carreau de 200 m.
 *
 * Formules : IOGP, Guidance Note 7-2 (Lambert conique conforme 2SP et
 * Lambert azimutale équivalente, ellipsoïde GRS80).
 */

const A = 6_378_137;
const F = 1 / 298.257222101;
const E2 = F * (2 - F);
const E = Math.sqrt(E2);
const DEG = Math.PI / 180;

export interface LatLon {
  lat: number;
  lon: number;
}

export interface XY {
  x: number;
  y: number;
}

// ---------------------------------------------------------------- Lambert 93

const L93 = { lat0: 46.5, lon0: 3, lat1: 49, lat2: 44, x0: 700_000, y0: 6_600_000 };

function mLcc(phi: number): number {
  return Math.cos(phi) / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
}

function tLcc(phi: number): number {
  const s = Math.sin(phi);
  return Math.tan(Math.PI / 4 - phi / 2) / ((1 - E * s) / (1 + E * s)) ** (E / 2);
}

const l93Consts = (() => {
  const p1 = L93.lat1 * DEG;
  const p2 = L93.lat2 * DEG;
  const m1 = mLcc(p1);
  const m2 = mLcc(p2);
  const t1 = tLcc(p1);
  const t2 = tLcc(p2);
  const n = (Math.log(m1) - Math.log(m2)) / (Math.log(t1) - Math.log(t2));
  const bigF = m1 / (n * t1 ** n);
  const rho0 = A * bigF * tLcc(L93.lat0 * DEG) ** n;
  return { n, bigF, rho0 };
})();

export function wgs84VersLambert93({ lat, lon }: LatLon): XY {
  const { n, bigF, rho0 } = l93Consts;
  const rho = A * bigF * tLcc(lat * DEG) ** n;
  const theta = n * (lon - L93.lon0) * DEG;
  return { x: L93.x0 + rho * Math.sin(theta), y: L93.y0 + rho0 - rho * Math.cos(theta) };
}

export function lambert93VersWgs84({ x, y }: XY): LatLon {
  const { n, bigF, rho0 } = l93Consts;
  const dx = x - L93.x0;
  const dy = rho0 - (y - L93.y0);
  const rho = Math.sign(n) * Math.sqrt(dx * dx + dy * dy);
  const t = (rho / (A * bigF)) ** (1 / n);
  const theta = Math.atan2(dx, dy);
  let phi = Math.PI / 2 - 2 * Math.atan(t);
  for (let i = 0; i < 15; i += 1) {
    const s = Math.sin(phi);
    const next = Math.PI / 2 - 2 * Math.atan(t * ((1 - E * s) / (1 + E * s)) ** (E / 2));
    if (Math.abs(next - phi) < 1e-12) {
      phi = next;
      break;
    }
    phi = next;
  }
  return { lat: phi / DEG, lon: theta / n / DEG + L93.lon0 };
}

// ------------------------------------------------------------- ETRS89-LAEA

const LAEA = { lat0: 52, lon0: 10, fe: 4_321_000, fn: 3_210_000 };

function qLaea(phi: number): number {
  const s = Math.sin(phi);
  return (1 - E2) * (s / (1 - E2 * s * s) - (1 / (2 * E)) * Math.log((1 - E * s) / (1 + E * s)));
}

const laeaConsts = (() => {
  const phi0 = LAEA.lat0 * DEG;
  const qP = qLaea(Math.PI / 2);
  const beta0 = Math.asin(qLaea(phi0) / qP);
  const rq = A * Math.sqrt(qP / 2);
  const d = (A * mLcc(phi0)) / (rq * Math.cos(beta0));
  return { qP, beta0, rq, d };
})();

export function wgs84VersLaea({ lat, lon }: LatLon): XY {
  const { qP, beta0, rq, d } = laeaConsts;
  const beta = Math.asin(qLaea(lat * DEG) / qP);
  const dl = (lon - LAEA.lon0) * DEG;
  const b =
    rq *
    Math.sqrt(2 / (1 + Math.sin(beta0) * Math.sin(beta) + Math.cos(beta0) * Math.cos(beta) * Math.cos(dl)));
  return {
    x: LAEA.fe + b * d * Math.cos(beta) * Math.sin(dl),
    y: LAEA.fn + (b / d) * (Math.cos(beta0) * Math.sin(beta) - Math.sin(beta0) * Math.cos(beta) * Math.cos(dl)),
  };
}

export function laeaVersWgs84({ x, y }: XY): LatLon {
  const { beta0, rq, d } = laeaConsts;
  const dx = x - LAEA.fe;
  const dy = y - LAEA.fn;
  const rho = Math.sqrt((dx / d) ** 2 + (d * dy) ** 2);
  if (rho === 0) return { lat: LAEA.lat0, lon: LAEA.lon0 };
  const c = 2 * Math.asin(rho / (2 * rq));
  const betaP = Math.asin(Math.cos(c) * Math.sin(beta0) + (d * dy * Math.sin(c) * Math.cos(beta0)) / rho);
  const lon =
    LAEA.lon0 * DEG +
    Math.atan2(
      dx * Math.sin(c),
      d * rho * Math.cos(beta0) * Math.cos(c) - d * d * dy * Math.sin(beta0) * Math.sin(c),
    );
  const e4 = E2 * E2;
  const e6 = e4 * E2;
  const phi =
    betaP +
    (E2 / 3 + (31 * e4) / 180 + (517 * e6) / 5040) * Math.sin(2 * betaP) +
    ((23 * e4) / 360 + (251 * e6) / 3780) * Math.sin(4 * betaP) +
    ((761 * e6) / 45360) * Math.sin(6 * betaP);
  return { lat: phi / DEG, lon: lon / DEG };
}

// ------------------------------------------------------- Carreaux Filosofi

export const TAILLE_CARREAU_M = 200;

/**
 * Identifiant INSEE du carreau de 200 m contenant le point, au format des
 * fichiers Filosofi : « CRS3035RES200mN{nord}E{est} » (coin inférieur gauche).
 */
export function idCarreauDepuisWgs84(point: LatLon): string {
  const { x, y } = wgs84VersLaea(point);
  const est = Math.floor(x / TAILLE_CARREAU_M) * TAILLE_CARREAU_M;
  const nord = Math.floor(y / TAILLE_CARREAU_M) * TAILLE_CARREAU_M;
  return `CRS3035RES${TAILLE_CARREAU_M}mN${nord}E${est}`;
}

/** Coin inférieur gauche (LAEA) d'un identifiant de carreau, ou null. */
export function coinCarreau(idCarreau: string): XY | null {
  const m = /N(\d+)E(\d+)/.exec(idCarreau);
  if (!m) return null;
  return { x: Number(m[2]), y: Number(m[1]) };
}

/** Polygone WGS84 du carreau (anneau fermé, [lon, lat]) pour un GeoJSON. */
export function polygoneCarreau(idCarreau: string): Array<[number, number]> | null {
  const coin = coinCarreau(idCarreau);
  if (!coin) return null;
  const s = TAILLE_CARREAU_M;
  const coins: XY[] = [
    { x: coin.x, y: coin.y },
    { x: coin.x + s, y: coin.y },
    { x: coin.x + s, y: coin.y + s },
    { x: coin.x, y: coin.y + s },
    { x: coin.x, y: coin.y },
  ];
  return coins.map((c) => {
    const p = laeaVersWgs84(c);
    return [Number(p.lon.toFixed(6)), Number(p.lat.toFixed(6))];
  });
}
