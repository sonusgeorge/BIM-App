import { describe, expect, it } from "vitest";
import { fileNameFromUrl, modelUrlFromSearch } from "./remote";

const BASE = "http://localhost:5173/";

describe("modelUrlFromSearch", () => {
  it("returns null without a model parameter", () => {
    expect(modelUrlFromSearch("", BASE)).toBeNull();
    expect(modelUrlFromSearch("?other=1", BASE)).toBeNull();
  });

  it("accepts an absolute http URL (e.g. from the Revit button)", () => {
    const search = `?model=${encodeURIComponent("http://127.0.0.1:50123/models/My%20Office.ifc")}`;
    expect(modelUrlFromSearch(search, BASE)).toBe(
      "http://127.0.0.1:50123/models/My%20Office.ifc",
    );
  });

  it("resolves a relative path against the page", () => {
    expect(modelUrlFromSearch("?model=models/a.ifc", "http://127.0.0.1:9/")).toBe(
      "http://127.0.0.1:9/models/a.ifc",
    );
  });

  it("rejects non-http schemes", () => {
    expect(modelUrlFromSearch("?model=javascript:alert(1)", BASE)).toBeNull();
    expect(modelUrlFromSearch("?model=file:///C:/a.ifc", BASE)).toBeNull();
  });
});

describe("fileNameFromUrl", () => {
  it("takes the decoded last path segment", () => {
    expect(fileNameFromUrl("http://127.0.0.1:1/models/My%20Office.ifc")).toBe(
      "My Office.ifc",
    );
  });

  it("falls back when there is no file name", () => {
    expect(fileNameFromUrl("http://127.0.0.1:1/")).toBe("model.ifc");
  });

  it("keeps a malformed escape as-is", () => {
    expect(fileNameFromUrl("http://127.0.0.1:1/bad%E0.ifc")).toBe("bad%E0.ifc");
  });
});
