import { describe, expect, it } from "vitest";
import {
  clock,
  compoundAngle,
  dayLength,
  places,
  sunAt,
  sunDirection,
  sunPosition,
  toUtc,
  trueNorthFromIfc,
} from "./sun";

const place = (name: string) => places.find((p) => p.name === name)!;

describe("sun position", () => {
  it("is overhead near the equator at the equinox", () => {
    const s = sunPosition(Date.UTC(2026, 2, 20, 12, 7), 0, 0);
    expect(s.altitude).toBeGreaterThan(89);
  });
  it("matches the solstice noon altitude for London", () => {
    // 90 - 51.51 + 23.44
    const s = sunPosition(Date.UTC(2026, 5, 21, 12, 2), 51.51, -0.13);
    expect(s.altitude).toBeCloseTo(61.93, 0);
    expect(s.azimuth).toBeGreaterThan(178);
    expect(s.azimuth).toBeLessThan(182);
  });
  it("is in the north at noon in the southern hemisphere", () => {
    const s = sunAt(place("Sydney"), { year: 2026, month: 6, day: 21, minutes: 12 * 60 });
    expect(Math.min(s.azimuth, 360 - s.azimuth)).toBeLessThan(5);
  });
  it("rises in the east and sets in the west", () => {
    const day = { year: 2026, month: 3, day: 20, minutes: 0 };
    const { rise, set } = dayLength(place("Kochi"), day)!;
    expect(sunAt(place("Kochi"), { ...day, minutes: rise }).azimuth).toBeCloseTo(90, -1);
    expect(sunAt(place("Kochi"), { ...day, minutes: set }).azimuth).toBeCloseTo(270, -1);
  });
});

describe("clock time", () => {
  it("applies summer time from the place's zone", () => {
    const at = (month: number) =>
      new Date(toUtc(place("London"), { year: 2026, month, day: 10, minutes: 720 })).getUTCHours();
    expect(at(1)).toBe(12);
    expect(at(7)).toBe(11);
  });
  it("falls back to the longitude without a zone", () => {
    const utc = toUtc({ name: "Site", lat: 40, lon: -79.9 }, { year: 2026, month: 1, day: 1, minutes: 0 });
    expect(new Date(utc).getUTCHours()).toBe(5);
  });
  it("gives London's known midsummer sunrise and sunset", () => {
    const { rise, set } = dayLength(place("London"), { year: 2026, month: 6, day: 21, minutes: 0 })!;
    expect(Math.abs(rise - (4 * 60 + 43))).toBeLessThan(4);
    expect(Math.abs(set - (21 * 60 + 21))).toBeLessThan(4);
  });
  it("reports no sunrise in polar night", () => {
    expect(
      dayLength({ name: "Svalbard", lat: 78.2, lon: 15.6 }, { year: 2026, month: 12, day: 21, minutes: 0 }),
    ).toBeNull();
  });
  it("formats and wraps minutes", () => {
    expect(clock(65)).toBe("01:05");
    expect(clock(1440)).toBe("00:00");
    expect(clock(-30)).toBe("23:30");
  });
});

describe("site data from IFC", () => {
  it("reads Revit's compound angles, including negative ones", () => {
    expect(compoundAngle([40, 1, 20, 538978])).toBeCloseTo(40.0224, 3);
    expect(compoundAngle([-79, -53, -11, -994970])).toBeCloseTo(-79.8867, 3);
    expect(compoundAngle(null)).toBeNull();
  });
  it("reads true north", () => {
    const ifc =
      "#20=IFCAXIS2PLACEMENT3D(#6,$,$);\n#21=IFCDIRECTION((0.5,0.8660254));\n#22=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,0.0001,#20,#21);";
    expect(trueNorthFromIfc(ifc)).toBeCloseTo(30, 3);
    expect(trueNorthFromIfc("#22=IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-5,#20,$);")).toBe(0);
  });
  it("maps compass directions to the scene", () => {
    const round = (v: number[]) => v.map((n) => Math.round(n) + 0);
    expect(round(sunDirection(0, 90))).toEqual([1, 0, 0]);
    expect(round(sunDirection(0, 180))).toEqual([0, 0, 1]);
    expect(round(sunDirection(90, 0))).toEqual([0, 1, 0]);
    expect(round(sunDirection(0, 0, 90))).toEqual([1, 0, 0]);
  });
});
