export type UnitSystem = "metric" | "imperial";

export interface ModelUnits {
  system: UnitSystem;
  lengthSymbol: string;
  areaSymbol: string;
  volumeSymbol: string;
}

export const METRIC_UNITS: ModelUnits = {
  system: "metric",
  lengthSymbol: "m",
  areaSymbol: "m²",
  volumeSymbol: "m³",
};

export const IMPERIAL_UNITS: ModelUnits = {
  system: "imperial",
  lengthSymbol: "ft",
  areaSymbol: "ft²",
  volumeSymbol: "ft³",
};

const METERS_PER_FOOT = 0.3048;

function conversionUnitName(ifcText: string, kind: string): string | null {
  const match = new RegExp(
    `IFCCONVERSIONBASEDUNIT\\s*\\(\\s*[^,]*,\\s*\\.${kind}\\.\\s*,\\s*'([^']*)'`,
    "i",
  ).exec(ifcText);
  return match ? match[1] : null;
}

/**
 * Detects the model's units from raw IFC (STEP) text. Imperial Revit exports
 * declare IFCCONVERSIONBASEDUNIT(..., .LENGTHUNIT., 'FOOT', ...) and similar
 * for area/volume; metric exports declare SI units instead. Area and volume
 * are read separately because quantity sets use those declarations.
 */
export function detectUnitsFromIfc(ifcText: string): ModelUnits {
  const length = conversionUnitName(ifcText, "LENGTHUNIT");
  if (!length || !/FOOT|FEET|INCH/i.test(length)) return METRIC_UNITS;
  const area = conversionUnitName(ifcText, "AREAUNIT");
  const volume = conversionUnitName(ifcText, "VOLUMEUNIT");
  return {
    system: "imperial",
    lengthSymbol: /INCH/i.test(length) ? "in" : "ft",
    areaSymbol: area && /FOOT|FEET/i.test(area) ? "ft²" : area ? area : "m²",
    volumeSymbol:
      volume && /FOOT|FEET/i.test(volume) ? "ft³" : volume ? volume : "m³",
  };
}

export function formatLength(
  meters: number,
  units: ModelUnits,
  decimals = 2,
): string {
  const value =
    units.system === "imperial" ? meters / METERS_PER_FOOT : meters;
  return `${value.toFixed(decimals)} ${units.system === "imperial" ? "ft" : "m"}`;
}

export function formatArea(
  sqMeters: number,
  units: ModelUnits,
  decimals = 2,
): string {
  const value =
    units.system === "imperial"
      ? sqMeters / (METERS_PER_FOOT * METERS_PER_FOOT)
      : sqMeters;
  return `${value.toFixed(decimals)} ${units.system === "imperial" ? "ft²" : "m²"}`;
}

/**
 * Text for a measurement label. The measurement library always appends its
 * own metric suffix (" m" / " m2") after this text, so for imperial models we
 * lead with the imperial value and end with the bare metric number:
 * "12.50 ft · 3.81" + " m". Metric models get just the number.
 */
export function measurementLabel(
  value: number,
  kind: "length" | "area",
  units: ModelUnits,
  decimals = 2,
): string {
  const metric = value.toFixed(decimals);
  if (units.system !== "imperial") return metric;
  const imperial =
    kind === "length" ? formatLength(value, units, decimals) : formatArea(value, units, decimals);
  return `${imperial} · ${metric}`;
}

const unitsByModel = new Map<string, ModelUnits>();

export function setModelUnits(modelId: string, units: ModelUnits): void {
  unitsByModel.set(modelId, units);
}

export function getModelUnits(modelId: string): ModelUnits {
  return unitsByModel.get(modelId) ?? METRIC_UNITS;
}
