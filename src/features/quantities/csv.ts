import type { ModelUnits } from "../../core/units";
import type { QuantityGroup } from "./aggregate";

function escapeField(value: string): string {
  if (/^\s*[=+@-]/.test(value)) value = "'" + value;
  if (/[",\r\n]/.test(value)) return `"${value.replace(/"/g, '""')}"`;
  return value;
}

/** Rounds to 3 decimals and drops trailing zeros (15 -> "15", 1.23456 -> "1.235"). */
function num(value: number | null): string {
  return value === null ? "" : String(Number(value.toFixed(3)));
}

export function toCsv(groups: QuantityGroup[], units: ModelUnits): string {
  const header = [
    "Category",
    "Type",
    "Count",
    `Area (${units.areaSymbol})`,
    `Volume (${units.volumeSymbol})`,
  ];
  const lines = [header.map(escapeField).join(",")];
  for (const g of groups) {
    lines.push(
      [
        escapeField(g.category),
        escapeField(g.type),
        String(g.count),
        num(g.area),
        num(g.volume),
      ].join(","),
    );
  }
  return "\uFEFF" + lines.join("\r\n");
}
