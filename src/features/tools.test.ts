import { describe, expect, it, vi } from "vitest";
import { ToolCoordinator, type Tool } from "./tools";

function makeTool(): Tool & { activate: ReturnType<typeof vi.fn> } {
  return { activate: vi.fn(), deactivate: vi.fn() } as never;
}

describe("ToolCoordinator", () => {
  it("activates a registered tool on toggle", () => {
    const c = new ToolCoordinator();
    const section = makeTool();
    c.register("section", section);
    expect(c.toggle("section")).toBe(true);
    expect(section.activate).toHaveBeenCalledOnce();
    expect(c.active).toBe("section");
  });

  it("deactivates on second toggle of the same tool", () => {
    const c = new ToolCoordinator();
    const section = makeTool();
    c.register("section", section);
    c.toggle("section");
    expect(c.toggle("section")).toBe(false);
    expect(section.deactivate).toHaveBeenCalledOnce();
    expect(c.active).toBeNull();
  });

  it("switching tools deactivates the previous one", () => {
    const c = new ToolCoordinator();
    const section = makeTool();
    const length = makeTool();
    c.register("section", section);
    c.register("length", length);
    c.toggle("section");
    c.toggle("length");
    expect(section.deactivate).toHaveBeenCalledOnce();
    expect(length.activate).toHaveBeenCalledOnce();
    expect(c.active).toBe("length");
  });

  it("deactivateAll clears the active tool", () => {
    const c = new ToolCoordinator();
    const area = makeTool();
    c.register("area", area);
    c.toggle("area");
    c.deactivateAll();
    expect(area.deactivate).toHaveBeenCalledOnce();
    expect(c.active).toBeNull();
  });

  it("deactivateAll is safe with nothing active", () => {
    const c = new ToolCoordinator();
    expect(() => c.deactivateAll()).not.toThrow();
  });

  it("notifies listeners on every change", () => {
    const c = new ToolCoordinator();
    c.register("section", makeTool());
    const seen: (string | null)[] = [];
    c.onChanged.add((active) => seen.push(active));
    c.toggle("section");
    c.deactivateAll();
    expect(seen).toEqual(["section", null]);
  });

  it("throws on toggling an unregistered tool", () => {
    const c = new ToolCoordinator();
    expect(() => c.toggle("length")).toThrow(/not registered/i);
  });
});
