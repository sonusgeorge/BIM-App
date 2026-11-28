import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";
import type { Viewer } from "../core/viewer";
import type { Tool } from "./tools";
import { getModelUnits, measurementLabel } from "../core/units";

export interface MeasurementsApi {
  length: Tool;
  area: Tool;
  clearAll(): void;
}

/** Units of the first loaded model (mixed-unit multi-model is out of scope). */
function activeUnits(viewer: Viewer) {
  const fragments = viewer.components.get(OBC.FragmentsManager);
  const first = fragments.list.keys().next();
  return getModelUnits(first.done ? "" : first.value);
}

export function setupMeasurements(viewer: Viewer): MeasurementsApi {
  const { components, world } = viewer;

  const length = components.get(OBF.LengthMeasurement);
  const area = components.get(OBF.AreaMeasurement);
  for (const tool of [length, area]) {
    tool.world = world;
    tool.enabled = false;
  }
  length.units = "m";
  area.units = "m2";

  // The library measures in meters and always appends its own metric suffix
  // after the formatter's text, so measurementLabel() returns
  // "<imperial> · <metric number>" for imperial models (see units.ts).
  // The formatter is a shared static; the ToolCoordinator guarantees only one
  // measurement tool is active at a time, so swapping it on activate is safe.
  const useFormat = (kind: "length" | "area") => {
    OBF.Measurement.valueFormatter = (value: number) =>
      measurementLabel(value, kind, activeUnits(viewer));
  };

  // The library only tracks the pointer; placing points is up to the app.
  // Double-click places a point (single click stays free for selecting and
  // orbiting). Length: two points. Area: corner points, Enter to finish.
  // Delete removes the measurement under the cursor.
  const viewport = world.renderer!.three.domElement;
  viewport.addEventListener("dblclick", () => {
    if (length.enabled) length.create();
    if (area.enabled) area.create();
  });
  window.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && area.enabled) area.endCreation();
    if (event.key === "Delete" || event.key === "Backspace") {
      if (length.enabled) length.delete();
      if (area.enabled) area.delete();
    }
  });

  return {
    length: {
      activate: () => {
        useFormat("length");
        length.enabled = true;
      },
      deactivate: () => {
        length.cancelCreation();
        length.enabled = false;
      },
    },
    area: {
      activate: () => {
        useFormat("area");
        area.enabled = true;
      },
      deactivate: () => {
        area.cancelCreation();
        area.enabled = false;
      },
    },
    clearAll: () => {
      for (const tool of [length, area]) tool.list.clear();
    },
  };
}
