import { describe, expect, it } from "vitest";
import { toCsv } from "./csv";
import { IMPERIAL_UNITS } from "../../core/units";

describe("toCsv", () => {
  it("writes header with unit labels, escapes fields, uses CRLF", () => {
    const csv = toCsv(
      [
        {
          category: "IFCWALL",
          type: 'Says "hi", ok',
          count: 2,
          area: 15,
          volume: null,
        },
      ],
      IMPERIAL_UNITS,
    );
    // slice(1) drops the UTF-8 BOM prepended for Excel
    const lines = csv.slice(1).split("\r\n");
    expect(lines[0]).toBe("Category,Type,Count,Area (ft²),Volume (ft³)");
    expect(lines[1]).toBe('IFCWALL,"Says ""hi"", ok",2,15,');
  });

  it("rounds values to 3 decimals for spreadsheet readability", () => {
    const csv = toCsv(
      [{ category: "IFCSLAB", type: "Floor", count: 1, area: 3508.173682, volume: 2.5 }],
      IMPERIAL_UNITS,
    );
    expect(csv.split("\r\n")[1]).toBe("IFCSLAB,Floor,1,3508.174,2.5");
  });

  it("starts with a UTF-8 BOM so Excel reads the units symbols", () => {
    const csv = toCsv([], IMPERIAL_UNITS);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
  });
});
