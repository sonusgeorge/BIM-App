import { IfcImporter } from "@thatopen/fragments";

// A short-lived worker keeps WASM and its peak memory off the render thread.
// Transfer the buffers in both directions, without a second copy of the IFC.
self.onmessage = async ({ data: { bytes, path } }) => {
  try {
    const importer = new IfcImporter();
    importer.wasm = { path, absolute: true };
    importer.webIfcSettings = { COORDINATE_TO_ORIGIN: true };
    importer.parseOnce = true;
    let last = -1;
    const result = await importer.process({
      bytes,
      progressCallback(value) {
        const percent = Math.floor(value * 100);
        if (percent > last) self.postMessage({ progress: value });
        last = percent;
      },
    });
    self.postMessage({ result }, { transfer: [result.buffer as ArrayBuffer] });
  } catch (error) {
    self.postMessage({ error: String(error) });
  }
};
