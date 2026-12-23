// Potential density of seawater by TEOS-10, the international standard since
// 2010 (www.teos-10.org). The polynomials are the official ones, copied by a
// script from the GSW-C toolbox, so don't retype them. Checked against the
// reference library in __tests__/teos10.test.ts.
//
// GSW-C and its atlas: Copyright (c) 2011, SCOR/IAPSO WG127. Licence, conditions
// and disclaimer: teos10.LICENSE.txt.
import atlas from "./teos10Atlas.json";

const SFAC = 0.0248826675584615;
const CP0 = 3991.86795711963;
const SSO = 35.16504; // g/kg, the reference ocean
const UPS = SSO / 35;

// gsw_ct_from_pt
function ctFromPt(sa: number, pt: number): number {
  const x2 = SFAC * sa;
  const x = Math.sqrt(x2);
  const y = pt * 0.025;
  const pot_enthalpy =
    61.01362420681071 +
    y *
      (168776.46138048015 +
        y *
          (-2735.2785605119625 +
            y *
              (2574.2164453821433 +
                y *
                  (-1536.6644434977543 +
                    y * (545.7340497931629 + (-50.91091728474331 - 18.30489878927802 * y) * y))))) +
    x2 *
      (268.5520265845071 +
        y *
          (-12019.028203559312 +
            y *
              (3734.858026725145 +
                y *
                  (-2046.7671145057618 +
                    y *
                      (465.28655623826234 + (-0.6370820302376359 - 10.650848542359153 * y) * y)))) +
        x *
          (937.2099110620707 +
            y *
              (588.1802812170108 +
                y * (248.39476522971285 + (-3.871557904936333 - 2.6268019854268356 * y) * y)) +
            x *
              (-1687.914374187449 +
                x * (246.9598888781377 + x * (123.59576582457964 - 48.5891069025409 * x)) +
                y *
                  (936.3206544460336 +
                    y *
                      (-942.7827304544439 +
                        y *
                          (369.4389437509002 +
                            (-33.83664947895248 - 9.987880382780322 * y) * y))))));
  return pot_enthalpy / CP0;
}

// gsw_entropy_part
function entropyPart(sa: number, t: number, p: number): number {
  const x2 = SFAC * sa;
  const x = Math.sqrt(x2);
  const y = t * 0.025;
  const z = p * 1e-4;
  const g03 =
    z *
      (-270.983805184062 +
        z *
          (776.153611613101 +
            z * (-196.51255088122 + (28.9796526294175 - 2.13290083518327 * z) * z))) +
    y *
      (-24715.571866078 +
        z *
          (2910.0729080936 +
            z *
              (-1513.116771538718 +
                z * (546.959324647056 + z * (-111.1208127634436 + 8.68841343834394 * z)))) +
        y *
          (2210.2236124548363 +
            z *
              (-2017.52334943521 +
                z *
                  (1498.081172457456 +
                    z * (-718.6359919632359 + (146.4037555781616 - 4.9892131862671505 * z) * z))) +
            y *
              (-592.743745734632 +
                z *
                  (1591.873781627888 +
                    z * (-1207.261522487504 + (608.785486935364 - 105.4993508931208 * z) * z)) +
                y *
                  (290.12956292128547 +
                    z *
                      (-973.091553087975 +
                        z * (602.603274510125 + z * (-276.361526170076 + 32.40953340386105 * z))) +
                    y *
                      (-113.90630790850321 +
                        y * (21.35571525415769 - 67.41756835751434 * z) +
                        z *
                          (381.06836198507096 +
                            z * (-133.7383902842754 + 49.023632509086724 * z)))))));
  const g08 =
    x2 *
    (z *
      (729.116529735046 +
        z *
          (-343.956902961561 +
            z * (124.687671116248 + z * (-31.656964386073 + 7.04658803315449 * z)))) +
      x *
        (x *
          (y *
            (-137.1145018408982 +
              y * (148.10030845687618 + y * (-68.5590309679152 + 12.4848504784754 * y))) -
            22.6683558512829 * z) +
          z * (-175.292041186547 + (83.1923927801819 - 29.483064349429 * z) * z) +
          y *
            (-86.1329351956084 +
              z * (766.116132004952 + z * (-108.3834525034224 + 51.2796974779828 * z)) +
              y *
                (-30.0682112585625 -
                  1380.9597954037708 * z +
                  y * (3.50240264723578 + 938.26075044542 * z)))) +
      y *
        (1760.062705994408 +
          y *
            (-675.802947790203 +
              y *
                (365.7041791005036 +
                  y * (-108.30162043765552 + 12.78101825083098 * y) +
                  z * (-1190.914967948748 + (298.904564555024 - 145.9491676006352 * z) * z)) +
              z *
                (2082.7344423998043 +
                  z * (-614.668925894709 + (340.685093521782 - 33.3848202979239 * z) * z))) +
          z *
            (-1721.528607567954 +
              z *
                (674.819060538734 +
                  z * (-356.629112415276 + (88.4080716616 - 15.84003094423364 * z) * z)))));
  return -(g03 + g08) * 0.025;
}

// gsw_entropy_part_zerop
function entropyPartZeroP(sa: number, pt0: number): number {
  const x2 = SFAC * sa;
  const x = Math.sqrt(x2);
  const y = pt0 * 0.025;
  const g03 =
    y *
    (-24715.571866078 +
      y *
        (2210.2236124548363 +
          y *
            (-592.743745734632 +
              y * (290.12956292128547 + y * (-113.90630790850321 + y * 21.35571525415769)))));
  const g08 =
    x2 *
    (x *
      (x *
        (y *
          (-137.1145018408982 +
            y * (148.10030845687618 + y * (-68.5590309679152 + 12.4848504784754 * y)))) +
        y * (-86.1329351956084 + y * (-30.0682112585625 + y * 3.50240264723578))) +
      y *
        (1760.062705994408 +
          y *
            (-675.802947790203 +
              y * (365.7041791005036 + y * (-108.30162043765552 + 12.78101825083098 * y)))));
  return -(g03 + g08) * 0.025;
}

// gsw_gibbs_pt0_pt0
function gibbsPt0Pt0(sa: number, pt0: number): number {
  const x2 = SFAC * sa;
  const x = Math.sqrt(x2);
  const y = pt0 * 0.025;
  const g03 =
    -24715.571866078 +
    y *
      (4420.4472249096725 +
        y *
          (-1778.231237203896 +
            y * (1160.5182516851419 + y * (-569.531539542516 + y * 128.13429152494615))));
  const g08 =
    x2 *
    (1760.062705994408 +
      x *
        (-86.1329351956084 +
          x *
            (-137.1145018408982 +
              y * (296.20061691375236 + y * (-205.67709290374563 + 49.9394019139016 * y))) +
          y * (-60.136422517125 + y * 10.50720794170734)) +
      y *
        (-1351.605895580406 +
          y * (1097.1125373015109 + y * (-433.20648175062206 + 63.905091254154904 * y))));
  return (g03 + g08) * 0.000625;
}

// gsw_pt0_from_t: potential temperature at the surface.
function pt0FromT(sa: number, t: number, p: number): number {
  const s1 = sa / UPS;
  let pt0 =
    t +
    p *
      (8.65483913395442e-6 -
        s1 * 1.41636299744881e-6 -
        p * 7.38286467135737e-9 +
        t *
          (-8.38241357039698e-6 +
            s1 * 2.83933368585534e-8 +
            t * 1.77803965218656e-8 +
            p * 1.71155619208233e-10));
  let slope = CP0 / ((273.15 + pt0) * (1 - 0.05 * (1 - sa / SSO)));
  const target = entropyPart(sa, t, p);
  for (let i = 0; i < 2; i++) {
    const old = pt0;
    const off = entropyPartZeroP(sa, old) - target;
    slope = -gibbsPt0Pt0(sa, 0.5 * (old - off / slope + old));
    pt0 = old - off / slope;
  }
  return pt0;
}

// gsw_sigma0: potential density anomaly, kg/m3 minus 1000.
function sigma0(sa: number, ct: number): number {
  const xs = Math.sqrt(SFAC * sa + 5.971840214030754e-1);
  const ys = ct * 0.025;
  const vp0 =
    1.0769995862e-3 +
    xs *
      (-3.1038981976e-4 +
        xs *
          (6.6928067038e-4 +
            xs *
              (-8.5047933937e-4 +
                xs * (5.8086069943e-4 + xs * (-2.1092370507e-4 + 3.1932457305e-5 * xs))))) +
    ys *
      (-1.5649734675e-5 +
        xs *
          (3.5009599764e-5 +
            xs *
              (-4.3592678561e-5 +
                xs * (3.4532461828e-5 + xs * (-1.1959409788e-5 + 1.3864594581e-6 * xs)))) +
        ys *
          (2.7762106484e-5 +
            xs *
              (-3.7435842344e-5 +
                xs * (3.590782276e-5 + xs * (-1.8698584187e-5 + 3.8595339244e-6 * xs))) +
            ys *
              (-1.6521159259e-5 +
                xs * (2.4141479483e-5 + xs * (-1.4353633048e-5 + 2.2863324556e-6 * xs)) +
                ys *
                  (6.9111322702e-6 +
                    xs * (-8.7595873154e-6 + 4.3703680598e-6 * xs) +
                    ys * (-8.053961554e-7 + -3.30527589e-7 * xs + 2.0543094268e-7 * ys)))));
  return 1.0 / vp0 - 1000.0;
}

const {
  p: P,
  depth: DEPTH,
  saar: SAAR,
} = atlas as {
  p: number[];
  depth: number[];
  saar: (number | null)[][];
};
const NLAT = 45;

// The line through Central America: the Pacific and the Caribbean don't mix.
const PANAMA: [lon: number, lat: number][] = [
  [260, 19.55],
  [272.59, 13.97],
  [276.5, 9.6],
  [278.65, 8.1],
  [280.73, 9.33],
  [292, 3.4],
];
function northOfPanama(lon: number, lat: number): boolean {
  let k = 0;
  while (k < PANAMA.length - 2 && lon >= PANAMA[k + 1]![0]) k++;
  const [x0, y0] = PANAMA[k]!;
  const [x1, y1] = PANAMA[k + 1]!;
  return y0 + ((lon - x0) / (x1 - x0)) * (y1 - y0) <= lat;
}

// Returns a function that turns practical salinity, temperature (°C) and
// pressure (dbar) at one place into potential density anomaly (kg/m3). Argo
// floats don't work in the Baltic, so its special salinity rule is left out.
export function densityAt(lonIn: number, lat: number) {
  const lon = ((lonIn % 360) + 360) % 360;
  const i = Math.min(89, Math.floor(lon / 4));
  const j = Math.min(NLAT - 2, Math.max(0, Math.floor((lat + 86) / 4)));
  const r = lon / 4 - i;
  const s = (lat + 86) / 4 - j;
  // The four nodes around it, counter-clockwise from the south-west.
  const corners = [
    [i, j],
    [i + 1, j],
    [i + 1, j + 1],
    [i, j + 1],
  ] as const;
  const weights = [(1 - s) * (1 - r), (1 - s) * r, s * r, s * (1 - r)];
  const nodes = corners.map(([a, b]) => a * NLAT + b);
  const deepest = Math.max(...nodes.map((n) => DEPTH[n]!));
  const panama = lon >= 260 && lon <= 291.999 && lat >= 3.4 && lat <= 19.55;
  const side = corners.map(
    ([a, b]) => !panama || northOfPanama(a * 4, b * 4 - 86) === northOfPanama(lon, lat),
  );
  // The anomaly ratio above this spot, at each pressure of the atlas. A node
  // on land (or across Panama) counts as the mean of the others.
  const column = P.slice(0, deepest).map((_, z) => {
    const v = nodes.map((n, k) => (side[k] ? (SAAR[n]![z] ?? null) : null));
    const known = v.filter((x) => x !== null);
    const mean = known.reduce((a, b) => a + b, 0) / (known.length || 1);
    return v.reduce<number>((sum, x, k) => sum + weights[k]! * (x ?? mean), 0) / 1e6;
  });
  let z = 0;
  return (sp: number, t: number, p: number): number => {
    let saar = 0;
    if (column.length > 1) {
      const q = Math.min(p, P[column.length - 1]!);
      while (z < column.length - 2 && q > P[z + 1]!) z++;
      while (z > 0 && q < P[z]!) z--;
      saar = column[z]! + ((q - P[z]!) / (P[z + 1]! - P[z]!)) * (column[z + 1]! - column[z]!);
    }
    const sa = UPS * sp * (1 + saar);
    return sigma0(sa, ctFromPt(sa, pt0FromT(sa, t, p)));
  };
}
