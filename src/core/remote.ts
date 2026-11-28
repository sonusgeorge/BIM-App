/**
 * Opening a model from a link: `?model=<url>`. Used by the Revit button
 * ("Open in BIM Viewer"), which serves the exported IFC from this computer
 * (127.0.0.1) and opens the viewer with that link; later also for shared
 * links to hosted files.
 */

/** The model URL from the page's query string, or null. Only http(s). */
export function modelUrlFromSearch(search: string, base: string): string | null {
  const raw = new URLSearchParams(search).get("model");
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw, base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  return url.href;
}

/** The file name at the end of a URL's path, e.g. "Office.ifc". */
export function fileNameFromUrl(url: string): string {
  const last = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
  let name = last;
  try {
    name = decodeURIComponent(last);
  } catch {
    // Malformed escape: keep the raw segment.
  }
  return name || "model.ifc";
}

/**
 * Downloads the model as a File. `lastModified` comes from the server's
 * Last-Modified header so the local cache recognises an unchanged export;
 * without it the cache is skipped by using a fresh timestamp.
 */
export async function fetchModelFile(
  url: string,
  onProgress?: (fraction: number) => void,
): Promise<File> {
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store" });
  } catch {
    throw new Error(
      `Couldn't reach the model at ${url}. If it came from Revit, click "Open in BIM Viewer" again (the link stops working after Revit has been idle for a while or is closed).`,
    );
  }
  if (!response.ok) {
    throw new Error(
      `Couldn't download the model (${response.status} ${response.statusText}).`,
    );
  }

  const total = Number(response.headers.get("Content-Length")) || 0;
  const chunks: BlobPart[] = [];
  if (response.body) {
    const reader = response.body.getReader();
    let received = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      received += value.byteLength;
      if (total > 0) onProgress?.(Math.min(received / total, 1));
    }
  } else {
    chunks.push(await response.arrayBuffer());
  }

  const header = response.headers.get("Last-Modified");
  const parsed = header ? Date.parse(header) : NaN;
  return new File(chunks, fileNameFromUrl(url), {
    lastModified: Number.isNaN(parsed) ? Date.now() : parsed,
  });
}
