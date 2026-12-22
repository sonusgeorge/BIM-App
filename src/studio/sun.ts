/**
 * Where the sun is, for a real place, date and clock time. Pure maths (NOAA's
 * low-precision solar equations, good to a fraction of a degree), so it works
 * offline and can be unit-tested.
 */
export interface Place {
  name: string;
  lat: number;
  lon: number;
  /** IANA zone. Without one the clock uses the longitude and no summer time. */
  zone?: string;
}

/** Local calendar day plus minutes after midnight on the clock at that place. */
export interface Moment {
  year: number;
  /** 1 to 12 */
  month: number;
  day: number;
  minutes: number;
}

const rad = Math.PI / 180;

export function sunPosition(utc: number, lat: number, lon: number) {
  const d = utc / 86_400_000 + 2_440_587.5 - 2_451_545;
  const g = (357.529 + 0.98560028 * d) * rad;
  const q = 280.459 + 0.98564736 * d;
  const l = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad;
  const e = (23.439 - 0.00000036 * d) * rad;
  const ra = Math.atan2(Math.cos(e) * Math.sin(l), Math.cos(l));
  const dec = Math.asin(Math.sin(e) * Math.sin(l));
  const sidereal = ((18.697374558 + 24.06570982441908 * d) % 24) * 15 + lon;
  const h = sidereal * rad - ra;
  const phi = lat * rad;
  const altitude = Math.asin(
    Math.sin(phi) * Math.sin(dec) + Math.cos(phi) * Math.cos(dec) * Math.cos(h),
  );
  // Clockwise from true north.
  const azimuth =
    Math.atan2(Math.sin(h), Math.cos(h) * Math.sin(phi) - Math.tan(dec) * Math.cos(phi)) + Math.PI;
  return { altitude: altitude / rad, azimuth: (((azimuth / rad) % 360) + 360) % 360 };
}

const formats = new Map<string, Intl.DateTimeFormat>();
function zoneOffset(zone: string, utc: number) {
  let format = formats.get(zone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone: zone,
      hourCycle: "h23",
      year: "numeric",
      month: "numeric",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      second: "numeric",
    });
    formats.set(zone, format);
  }
  const p: Record<string, number> = {};
  for (const { type, value } of format.formatToParts(utc)) p[type] = Number(value);
  return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - utc) / 60_000;
}

export function toUtc(place: Place, m: Moment) {
  const wall = Date.UTC(m.year, m.month - 1, m.day, 0, 0) + m.minutes * 60_000;
  if (!place.zone) return wall - Math.round(place.lon / 15) * 3_600_000;
  // Two passes settle the hours either side of a summer-time change.
  let utc = wall - zoneOffset(place.zone, wall) * 60_000;
  utc = wall - zoneOffset(place.zone, utc) * 60_000;
  return utc;
}

export function sunAt(place: Place, m: Moment) {
  return sunPosition(toUtc(place, m), place.lat, place.lon);
}

/** Clock minutes of sunrise and sunset, or null in polar day or night. */
export function dayLength(place: Place, m: Moment) {
  const at = (minutes: number) => sunAt(place, { ...m, minutes }).altitude + 0.833;
  const cross = (a: number, b: number) => {
    const up = at(a) < 0;
    for (let i = 0; i < 12; i++) {
      const mid = (a + b) / 2;
      if (at(mid) < 0 === up) a = mid;
      else b = mid;
    }
    return Math.round(b);
  };
  let rise: number | null = null,
    set: number | null = null;
  let before = at(0);
  for (let t = 10; t <= 1440; t += 10) {
    const now = at(t);
    if (before < 0 && now >= 0) rise = cross(t - 10, t);
    if (before >= 0 && now < 0) set = cross(t - 10, t);
    before = now;
  }
  return rise === null || set === null ? null : { rise, set };
}

/**
 * World direction towards the sun. The scene has +X as the model's east and -Z
 * as its north; `north` turns that to true north (degrees clockwise).
 */
export function sunDirection(altitude: number, azimuth: number, north = 0): [number, number, number] {
  const a = altitude * rad,
    z = (azimuth + north) * rad;
  return [Math.cos(a) * Math.sin(z), Math.sin(a), -Math.cos(a) * Math.cos(z)];
}

/** IFC stores an angle as degrees, minutes, seconds and millionths. */
export function compoundAngle(value: unknown): number | null {
  if (!Array.isArray(value) || value.length < 3) return null;
  const [d, m, s, u = 0] = value.map(Number);
  const angle = d + m / 60 + s / 3600 + u / 3_600_000_000;
  return Number.isFinite(angle) ? angle : null;
}

/** Degrees clockwise from the model's north to true north, from raw IFC text. */
export function trueNorthFromIfc(text: string): number {
  const context = /IFCGEOMETRICREPRESENTATIONCONTEXT\s*\([^;]*,\s*#(\d+)\s*\)\s*;/i.exec(text);
  if (!context) return 0;
  const direction = new RegExp(
    `#${context[1]}\\s*=\\s*IFCDIRECTION\\s*\\(\\s*\\(([^)]*)\\)`,
    "i",
  ).exec(text);
  if (!direction) return 0;
  const [x, y] = direction[1].split(",").map(Number);
  const angle = Math.atan2(x, y) / rad;
  return Number.isFinite(angle) ? angle : 0;
}

export function clock(minutes: number) {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return String(Math.floor(m / 60)).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
}

export const places: Place[] = [
  { name: "Auckland", lat: -36.85, lon: 174.76, zone: "Pacific/Auckland" },
  { name: "Bengaluru", lat: 12.97, lon: 77.59, zone: "Asia/Kolkata" },
  { name: "Berlin", lat: 52.52, lon: 13.4, zone: "Europe/Berlin" },
  { name: "Cape Town", lat: -33.92, lon: 18.42, zone: "Africa/Johannesburg" },
  { name: "Chicago", lat: 41.88, lon: -87.63, zone: "America/Chicago" },
  { name: "Dubai", lat: 25.2, lon: 55.27, zone: "Asia/Dubai" },
  { name: "Kochi", lat: 9.93, lon: 76.27, zone: "Asia/Kolkata" },
  { name: "Lisbon", lat: 38.72, lon: -9.14, zone: "Europe/Lisbon" },
  { name: "London", lat: 51.51, lon: -0.13, zone: "Europe/London" },
  { name: "Mumbai", lat: 19.08, lon: 72.88, zone: "Asia/Kolkata" },
  { name: "New Delhi", lat: 28.61, lon: 77.21, zone: "Asia/Kolkata" },
  { name: "New York", lat: 40.71, lon: -74.01, zone: "America/New_York" },
  { name: "Reykjavik", lat: 64.15, lon: -21.94, zone: "Atlantic/Reykjavik" },
  { name: "San Francisco", lat: 37.77, lon: -122.42, zone: "America/Los_Angeles" },
  { name: "São Paulo", lat: -23.55, lon: -46.63, zone: "America/Sao_Paulo" },
  { name: "Singapore", lat: 1.35, lon: 103.82, zone: "Asia/Singapore" },
  { name: "Sydney", lat: -33.87, lon: 151.21, zone: "Australia/Sydney" },
  { name: "Tokyo", lat: 35.68, lon: 139.69, zone: "Asia/Tokyo" },
  { name: "Toronto", lat: 43.65, lon: -79.38, zone: "America/Toronto" },
];
