import { describe, expect, it } from "vitest";
import { extractItemQuantities, itemTypeName } from "./extract";

const wall = {
  Name: { value: "Basic Wall:Generic - 8\"" },
  ObjectType: { value: "Basic Wall:Generic - 8\"" },
  IsDefinedBy: [
    {
      Name: { value: "Qto_WallBaseQuantities" },
      HasQuantities: [
        { Name: { value: "NetSideArea" }, AreaValue: { value: 42.5 } },
        { Name: { value: "NetVolume" }, VolumeValue: { value: 12.25 } },
        { Name: { value: "Height" }, LengthValue: { value: 10 } },
      ],
    },
  ],
};

describe("extractItemQuantities", () => {
  it("finds area and volume in nested quantity sets", () => {
    expect(extractItemQuantities(wall)).toEqual({ area: 42.5, volume: 12.25 });
  });

  it("returns nulls when there are no quantity sets", () => {
    expect(extractItemQuantities({ Name: { value: "x" } })).toEqual({
      area: null,
      volume: null,
    });
  });

  it("prefers Net values over Gross values", () => {
    const item = {
      IsDefinedBy: [
        {
          HasQuantities: [
            { Name: { value: "GrossArea" }, AreaValue: { value: 100 } },
            { Name: { value: "NetArea" }, AreaValue: { value: 90 } },
          ],
        },
      ],
    };
    expect(extractItemQuantities(item).area).toBe(90);
  });

  it("survives cyclic relation graphs (element <-> property set)", () => {
    const qto: Record<string, unknown> = {
      Name: { value: "Qto_SlabBaseQuantities" },
      HasQuantities: [{ Name: { value: "NetArea" }, AreaValue: { value: 7 } }],
    };
    const slab: Record<string, unknown> = { IsDefinedBy: [qto] };
    qto.DefinesOccurrence = [slab];
    expect(extractItemQuantities(slab)).toEqual({ area: 7, volume: null });
  });

  it("handles null attribute values without crashing", () => {
    expect(extractItemQuantities({ Foo: null, Bar: [null] })).toEqual({
      area: null,
      volume: null,
    });
  });
});

describe("itemTypeName", () => {
  it("prefers ObjectType, falls back to Name, then (untyped)", () => {
    expect(itemTypeName(wall)).toBe('Basic Wall:Generic - 8"');
    expect(itemTypeName({ Name: { value: "N" } })).toBe("N");
    expect(itemTypeName({})).toBe("(untyped)");
  });
});
