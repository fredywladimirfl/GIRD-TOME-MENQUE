import {
  isPointInPolygon,
  IUF_POLYGONS,
  SAFE_ZONES,
  SUPPLY_ZONES,
} from '../data/tomeMenqueGeoJson';
import type {
  ActiveFirePoint,
  FireIsochrone,
  FireSpreadProjection,
} from '../types/gird';

const DIRS = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSO', 'SO', 'OSO', 'O', 'ONO', 'NO', 'NNO'];

export function degToCardinalEs(deg: number): string {
  const norm = ((deg % 360) + 360) % 360;
  return DIRS[Math.round(norm / 22.5) % 16];
}

// Offset lat/lon by distance in meters and bearing in degrees (0 = North, 90 = East)
export function destinationPoint(lat: number, lon: number, distanceM: number, bearingDeg: number): [number, number] {
  const R = 6371000;
  const brng = (bearingDeg * Math.PI) / 180;
  const lat1 = (lat * Math.PI) / 180;
  const lon1 = (lon * Math.PI) / 180;
  const dByR = distanceM / R;

  const lat2 = Math.asin(
    Math.sin(lat1) * Math.cos(dByR) + Math.cos(lat1) * Math.sin(dByR) * Math.cos(brng)
  );
  const lon2 =
    lon1 +
    Math.atan2(
      Math.sin(brng) * Math.sin(dByR) * Math.cos(lat1),
      Math.cos(dByR) - Math.sin(lat1) * Math.sin(lat2)
    );

  return [
    Number(((lat2 * 180) / Math.PI).toFixed(5)),
    Number(((lon2 * 180) / Math.PI).toFixed(5)),
  ];
}

/**
 * Generates an elliptical wildfire spread perimeter oriented along `spreadToDeg`
 * where `headDistM` is the forward propagation and `backDistM` is the backing fire.
 */
function buildEllipticalFirePolygon(
  originLat: number,
  originLon: number,
  spreadToDeg: number,
  headDistM: number,
  flankHalfWidthM: number,
  backDistM: number
): [number, number][] {
  const steps = 28;
  const points: [number, number][] = [];
  const centerShiftM = (headDistM - backDistM) / 2;
  const semiMajorM = (headDistM + backDistM) / 2;
  const semiMinorM = flankHalfWidthM;
  const radHeading = (spreadToDeg * Math.PI) / 180;

  for (let i = 0; i < steps; i++) {
    const theta = (2 * Math.PI * i) / steps;
    // Local ellipse coordinates: u along spread axis, v perpendicular
    const u = centerShiftM + semiMajorM * Math.cos(theta);
    const v = semiMinorM * Math.sin(theta);

    // Rotate local (u, v) to geographic (North, East)
    const dNorth = u * Math.cos(radHeading) - v * Math.sin(radHeading);
    const dEast = u * Math.sin(radHeading) + v * Math.cos(radHeading);
    const dist = Math.hypot(dNorth, dEast);
    const bearing = (Math.atan2(dEast, dNorth) * 180) / Math.PI;
    points.push(destinationPoint(originLat, originLon, dist, bearing));
  }

  return points;
}

export function computeFireSpreadProjection(
  firePoint: ActiveFirePoint,
  params: {
    windFromDeg: number;
    windSpeedKmh: number;
    windGustsKmh: number;
    temperatureC: number;
    humidityPct: number;
  }
): FireSpreadProjection {
  const windFromDeg = ((params.windFromDeg % 360) + 360) % 360;
  // Wind blowing FROM 240° (WSW) pushes fire TOWARDS 60° (ENE)
  const spreadToDeg = (windFromDeg + 180) % 360;

  // Check if ignition sits inside dense Pinus radiata / Eucalyptus IUF polygon
  const inDenseIuf = IUF_POLYGONS.some((p) => isPointInPolygon(firePoint.lat, firePoint.lon, p.coordinates));
  const fuelMultiplier = inDenseIuf ? 1.35 : 0.9;

  // Simplified Rothermel rate of spread (m/h) calibrated for Chilean coastal plantations
  const drynessFactor = Math.max(0.45, (85 - params.humidityPct) / 38);
  const tempFactor = Math.max(0.65, 0.65 + Math.max(0, params.temperatureC - 12) * 0.032);
  const windFactor = 1 + Math.pow(Math.max(0, params.windSpeedKmh) / 14, 1.35);
  const intensityFactor = Math.min(1.5, 0.9 + firePoint.intensityMw / 80);

  const rateOfSpreadMPerHour = Math.round(
    185 * fuelMultiplier * drynessFactor * tempFactor * windFactor * intensityFactor
  );

  // Length-to-breadth ratio increases with wind speed (narrower, faster head)
  const lengthToBreadth = Math.min(4.2, 1.35 + params.windSpeedKmh * 0.06);
  const spottingRisk = params.windGustsKmh >= 35 && params.humidityPct <= 45;

  const horizons: Array<1 | 2 | 4> = [1, 2, 4];
  const isochrones: FireIsochrone[] = horizons.map((hours) => {
    // Slight acceleration at 2h-4h if spotting/gusts active
    const spottingBoost = spottingRisk && hours > 1 ? 1.12 : 1.0;
    const headDistanceM = Math.round(rateOfSpreadMPerHour * hours * spottingBoost);
    const backDistM = Math.round(Math.max(45, headDistanceM * 0.14));
    const flankHalfWidthM = Math.round(Math.max(80, (headDistanceM + backDistM) / (2 * lengthToBreadth)));
    const areaHectares = Math.round((Math.PI * ((headDistanceM + backDistM) / 2) * flankHalfWidthM) / 10000);

    return {
      hours,
      label: `+${hours}h (${(headDistanceM / 1000).toFixed(2)} km)`,
      headDistanceM,
      flankWidthM: flankHalfWidthM * 2,
      areaHectares,
      polygon: buildEllipticalFirePolygon(
        firePoint.lat,
        firePoint.lon,
        spreadToDeg,
        headDistanceM,
        flankHalfWidthM,
        backDistM
      ),
    };
  });

  // Generate multi-point thermal heatmap nodes along the active fire core & 1h head plume
  const head1h = isochrones[0].headDistanceM;
  const heatNodes: Array<{ lat: number; lon: number; weight: number }> = [
    { lat: firePoint.lat, lon: firePoint.lon, weight: 1.0 },
  ];
  const steps = 6;
  for (let i = 1; i <= steps; i++) {
    const frac = i / steps;
    const [nLat, nLon] = destinationPoint(firePoint.lat, firePoint.lon, head1h * frac * 0.85, spreadToDeg);
    heatNodes.push({ lat: nLat, lon: nLon, weight: Math.max(0.32, 0.92 - frac * 0.55) });
    // Lateral flank heat nodes
    if (i <= 3) {
      const [lLat, lLon] = destinationPoint(nLat, nLon, head1h * 0.14, (spreadToDeg + 90) % 360);
      const [rLat, rLon] = destinationPoint(nLat, nLon, head1h * 0.14, (spreadToDeg + 270) % 360);
      heatNodes.push({ lat: lLat, lon: lLon, weight: 0.45 });
      heatNodes.push({ lat: rLat, lon: rLon, weight: 0.45 });
    }
  }

  // Estimated angular propagation cone anchored at the active fire marker:
  // Stronger winds focus the flame front into a narrower, longer spearhead cone.
  const coneHalfAngleDeg = Math.round(Math.max(15, Math.min(42, 46 - params.windSpeedKmh * 0.55)));
  const coneMaxReachM = isochrones[2].headDistanceM;
  const coneArcSteps = 16;
  const spreadConePolygon: [number, number][] = [[firePoint.lat, firePoint.lon]];
  for (let i = 0; i <= coneArcSteps; i++) {
    const angle = spreadToDeg - coneHalfAngleDeg + (2 * coneHalfAngleDeg * i) / coneArcSteps;
    spreadConePolygon.push(destinationPoint(firePoint.lat, firePoint.lon, coneMaxReachM, angle));
  }
  spreadConePolygon.push([firePoint.lat, firePoint.lon]);

  // Wind vector arrow tip superimposed on top of the active fire marker (scaled by wind speed)
  const vectorShaftM = Math.max(450, Math.min(2600, Math.round(params.windSpeedKmh * 42)));
  const windVectorTip = destinationPoint(firePoint.lat, firePoint.lon, vectorShaftM, spreadToDeg);

  // Check which Safe Zones and Supply Zones fall inside the 4h projected fire perimeter or cone
  const outer4h = isochrones[2].polygon;
  const threatenedSafeZones = SAFE_ZONES.filter(
    (sz) => isPointInPolygon(sz.lat, sz.lon, outer4h) || isPointInPolygon(sz.lat, sz.lon, spreadConePolygon)
  ).map((sz) => sz.name);
  const threatenedSupplyZones = SUPPLY_ZONES.filter(
    (sup) => isPointInPolygon(sup.lat, sup.lon, outer4h) || isPointInPolygon(sup.lat, sup.lon, spreadConePolygon)
  ).map((sup) => `${sup.code} · ${sup.name}`);

  return {
    firePoint,
    windFromDeg,
    windFromCardinal: degToCardinalEs(windFromDeg),
    spreadToDeg,
    spreadToCardinal: degToCardinalEs(spreadToDeg),
    windSpeedKmh: Math.round(params.windSpeedKmh),
    windGustsKmh: Math.round(params.windGustsKmh),
    rateOfSpreadMPerHour,
    spottingRisk,
    coneHalfAngleDeg,
    spreadConePolygon,
    windVectorTip,
    isochrones,
    heatNodes,
    threatenedSafeZones,
    threatenedSupplyZones,
  };
}
