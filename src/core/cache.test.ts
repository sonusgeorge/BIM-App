import { describe, expect, it } from "vitest";
import { cacheKey, supersededKeys } from "./cache";

describe("cacheKey", () => {
  it("combines name, size and lastModified", () => {
    const key = cacheKey({ name: "office.ifc", size: 1234, lastModified: 99 });
    expect(key).toBe("office.ifc|1234|99");
  });

  it("differs when the file content changes (size/mtime)", () => {
    const a = cacheKey({ name: "office.ifc", size: 1234, lastModified: 99 });
    const b = cacheKey({ name: "office.ifc", size: 1235, lastModified: 99 });
    const c = cacheKey({ name: "office.ifc", size: 1234, lastModified: 100 });
    expect(a).not.toBe(b);
    expect(a).not.toBe(c);
  });
});

describe("supersededKeys", () => {
  const P = "frags-3.4.6|";
  it("finds older versions of the same file (fragments and units)", () => {
    const all = [
      `${P}office.ifc|100|1`,
      "units|office.ifc|100|1",
      `${P}office.ifc|120|2`,
      `${P}other.ifc|100|1`,
      `${P}office.ifc.bak|100|1`,
    ];
    expect(supersededKeys(all, "office.ifc|120|2", P)).toEqual([
      `${P}office.ifc|100|1`,
      "units|office.ifc|100|1",
    ]);
  });

  it("ignores non-string keys and other prefixes", () => {
    expect(supersededKeys([42, "frags-0.0.1|office.ifc|1|1"], "office.ifc|2|2", P)).toEqual([]);
  });
});
