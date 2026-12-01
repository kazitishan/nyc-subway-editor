// Small geometry helpers for the editor: which borough a point is in, distances,
// and "which of these stops is nearest" (used to pick where a line grows from).

// Returns (lat, lng) → borough name, or "" outside the five boroughs.
// The GeoJSON calls it "Bronx"; stops use "The Bronx", so that is mapped here.
export function makeBoroughLocator(boroughs) {
  const areas = (boroughs?.features ?? []).map((f) => {
    const polygons =
      f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates;
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const poly of polygons) {
      for (const [x, y] of poly[0]) {
        minX = Math.min(minX, x);
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
    }
    const name = f.properties.name === "Bronx" ? "The Bronx" : f.properties.name;
    return { name, polygons, box: [minX, minY, maxX, maxY] };
  });

  return (lat, lng) => {
    for (const { name, polygons, box } of areas) {
      if (lng < box[0] || lng > box[2] || lat < box[1] || lat > box[3]) continue;
      for (const [outer, ...holes] of polygons) {
        if (inRing(lng, lat, outer) && !holes.some((h) => inRing(lng, lat, h))) return name;
      }
    }
    return "";
  };
}

// Ray casting point-in-polygon on one ring of [lng, lat] pairs.
function inRing(x, y, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

// Great-circle distance in meters.
export function distanceMeters(a, b) {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLng = (b.lng - a.lng) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// The id in `ids` whose position (from `positionOf(id)`) is closest to `point`.
// Uses a flat-earth approximation, which is plenty at city scale.
export function nearestId(ids, point, positionOf) {
  const k = Math.cos((point.lat * Math.PI) / 180);
  let best = null;
  let bestD = Infinity;
  for (const id of ids) {
    const p = positionOf(id);
    if (!p) continue;
    const d = (p.lat - point.lat) ** 2 + ((p.lng - point.lng) * k) ** 2;
    if (d < bestD) {
      bestD = d;
      best = id;
    }
  }
  return best;
}

export function formatMiles(meters) {
  const mi = meters / 1609.344;
  return `${mi < 10 ? mi.toFixed(1) : Math.round(mi)} mi`;
}
