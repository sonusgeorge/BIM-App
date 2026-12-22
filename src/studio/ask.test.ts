import { describe, expect, it } from "vitest";
import type { Part } from "../features/catalog";
import { parse } from "./ask";

let id = 0;
const part = (category: string, level: string, name = "x", type = name): Part => ({ id: ++id, category, level, name, type });
const levels = ["Ground floor", "Level 01", "Level 02", "Roof"];
const parts = [
  part("IFCWINDOW", "Level 01", "Triple glazed"),
  part("IFCWINDOW", "Level 02", "Triple glazed"),
  part("IFCDOOR", "Ground floor", "Oak door"),
  part("IFCWALL", "Level 02", "Brick 200"),
  part("IFCROOF", "Roof", "Green roof"),
  part("IFCBUILDINGELEMENTPROXY", "Roof", "Solar panel"),
];
const ask = (text: string) => parse(text, parts, levels);
const found = (text: string) => {
  const c = ask(text);
  return c?.do === "elements" ? [c.verb, c.parts.length, c.label] : c;
};

describe("ask about elements", () => {
  it("finds kinds on a storey", () => {
    expect(found("Show me the windows on level 2")).toEqual(["select", 1, "windows on Level 02"]);
    expect(found("windows on the 2nd floor")).toEqual(["select", 1, "windows on Level 02"]);
    expect(found("how many windows are there?")).toEqual(["count", 2, "windows"]);
    expect(found("isolate level 01")).toEqual(["isolate", 1, "elements on Level 01"]);
    expect(found("hide the walls")).toEqual(["hide", 1, "walls"]);
    expect(found("x-ray doors")).toEqual(["xray", 1, "doors"]);
  });
  it("matches names, with plurals", () => {
    expect(found("where are the solar panels")).toEqual(["select", 1, "solar panels"]);
    expect(found("brick walls")).toEqual(["select", 1, "brick walls"]);
  });
  it("tells a roof from the storey called Roof", () => {
    expect(found("show the roof")).toEqual(["select", 1, "roofs"]);
    expect(found("everything on the roof")).toEqual(["select", 2, "elements on Roof"]);
    expect(found("elements on the roof")).toEqual(["select", 2, "elements on Roof"]);
  });
  it("asks for quantities", () => {
    expect(ask("what is the area of the walls")).toMatchObject({ verb: "count", amount: "area" });
  });
  it("admits when it does not know", () => {
    expect(ask("purple elephants")).toBeNull();
    expect(ask("")).toBeNull();
  });
});

describe("ask for light", () => {
  it("reads times, dates and places", () => {
    expect(ask("sunset")).toEqual({ do: "time", at: "sunset" });
    expect(ask("5pm in december")).toEqual({ do: "time", minutes: 1020, month: 12, day: 21 });
    expect(ask("show shadows at 9:30 am on 21 june")).toEqual({ do: "time", minutes: 570, month: 6, day: 21 });
    expect(ask("sunrise in Kochi")).toMatchObject({ do: "time", at: "sunrise", place: { name: "Kochi" } });
    expect(ask("make it night")).toEqual({ do: "time", minutes: 1350 });
  });
});

describe("ask for actions", () => {
  it.each([
    ["explode the building", { do: "floors", open: true }],
    ["put the floors back together", { do: "floors", open: false }],
    ["build it", { do: "build" }],
    ["walk through level 1", { do: "walk", level: "Level 01" }],
    ["go inside", { do: "walk", level: undefined }],
    ["colour by storey", { do: "color", by: "storey" }],
    ["make a film", { do: "film" }],
    ["play the whole day", { do: "playday" }],
    ["top view", { do: "view", name: "Top" }],
    ["floor plan of level 2", { do: "plan", level: "Level 02" }],
    ["show everything", { do: "reset" }],
  ])("%s", (text, command) => expect(ask(text)).toEqual(command));
});
