import { describe, expect, it } from "vitest";
import {
  detectUnitsFromIfc,
  formatArea,
  formatLength,
  getModelUnits,
  IMPERIAL_UNITS,
  measurementLabel,
  METRIC_UNITS,
  setModelUnits,
} from "./units";

describe("detectUnitsFromIfc", () => {
  it("detects imperial from a FOOT conversion-based unit", () => {
    const header = "#19=IFCCONVERSIONBASEDUNIT(#18,.LENGTHUNIT.,'FOOT',#17);";
    expect(detectUnitsFromIfc(header).system).toBe("imperial");
  });

  it("detects imperial regardless of case and spacing", () => {
    const header =
      "#19 = ifcconversionbasedunit ( #18 , .LENGTHUNIT. , 'Foot' , #17 );";
    expect(detectUnitsFromIfc(header).system).toBe("imperial");
  });

  it("reads imperial area and volume symbols", () => {
    const header = [
      "#5=IFCCONVERSIONBASEDUNIT(#2,.LENGTHUNIT.,'FOOT',#4);",
      "#9=IFCCONVERSIONBASEDUNIT(#6,.AREAUNIT.,'SQUARE FOOT',#8);",
      "#13=IFCCONVERSIONBASEDUNIT(#10,.VOLUMEUNIT.,'CUBIC FOOT',#12);",
    ].join("\n");
    expect(detectUnitsFromIfc(header)).toEqual(IMPERIAL_UNITS);
  });

  it("keeps SI area units when only length is imperial", () => {
    const header = "#5=IFCCONVERSIONBASEDUNIT(#2,.LENGTHUNIT.,'FOOT',#4);";
    expect(detectUnitsFromIfc(header).areaSymbol).toBe("m²");
  });

  it("defaults to metric for SI units (incl. millimetres)", () => {
    const header = "#20=IFCSIUNIT(*,.LENGTHUNIT.,.MILLI.,.METRE.);";
    expect(detectUnitsFromIfc(header)).toBe(METRIC_UNITS);
  });

  it("ignores non-length conversion units (e.g. degrees)", () => {
    const header =
      "#21=IFCCONVERSIONBASEDUNIT(#18,.PLANEANGLEUNIT.,'DEGREE',#17);";
    expect(detectUnitsFromIfc(header).system).toBe("metric");
  });
});

describe("formatting", () => {
  it("formats metric lengths in meters", () => {
    expect(formatLength(2.5, METRIC_UNITS)).toBe("2.50 m");
  });

  it("converts meters to feet for imperial models", () => {
    expect(formatLength(0.3048, IMPERIAL_UNITS)).toBe("1.00 ft");
  });

  it("converts square meters to square feet", () => {
    expect(formatArea(0.09290304, IMPERIAL_UNITS)).toBe("1.00 ft²");
  });

  it("respects the decimals argument", () => {
    expect(formatLength(1.2345, METRIC_UNITS, 1)).toBe("1.2 m");
  });
});

describe("measurementLabel", () => {
  it("is just the number for metric (library appends the unit)", () => {
    expect(measurementLabel(3.81, "length", METRIC_UNITS)).toBe("3.81");
  });

  it("leads with imperial and ends with the bare metric number", () => {
    expect(measurementLabel(0.3048, "length", IMPERIAL_UNITS)).toBe(
      "1.00 ft · 0.30",
    );
    expect(measurementLabel(0.09290304, "area", IMPERIAL_UNITS)).toBe(
      "1.00 ft² · 0.09",
    );
  });
});

describe("model units registry", () => {
  it("returns metric for unknown models", () => {
    expect(getModelUnits("never-registered")).toBe(METRIC_UNITS);
  });

  it("returns registered units", () => {
    setModelUnits("my-model", IMPERIAL_UNITS);
    expect(getModelUnits("my-model")).toBe(IMPERIAL_UNITS);
  });
});
