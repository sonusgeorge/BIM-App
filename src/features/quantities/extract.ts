export interface QuantityRow {
  category: string;
  type: string;
  area: number | null;
  volume: number | null;
}

interface Found {
  name: string;
  value: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function attributeNumber(value: unknown): number | null {
  if (isRecord(value) && typeof value.value === "number") return value.value;
  return null;
}

function attributeString(value: unknown): string | null {
  if (isRecord(value) && typeof value.value === "string") return value.value;
  return null;
}

/**
 * Recursively collects `<Kind>Value` quantity entries with their Name.
 * Item data with relations is a graph (element -> property set -> back to
 * element…), so visited nodes are tracked to avoid infinite recursion.
 */
function collect(
  node: unknown,
  key: "AreaValue" | "VolumeValue",
  out: Found[],
  seen: Set<object> = new Set(),
): void {
  if (typeof node !== "object" || node === null || seen.has(node)) return;
  seen.add(node);
  if (Array.isArray(node)) {
    for (const child of node) collect(child, key, out, seen);
    return;
  }
  const record = node as Record<string, unknown>;
  const value = attributeNumber(record[key]);
  if (value !== null) {
    out.push({ name: attributeString(record.Name) ?? "", value });
  }
  for (const child of Object.values(record)) collect(child, key, out, seen);
}

function pick(found: Found[]): number | null {
  if (found.length === 0) return null;
  const net = found.find((f) => /net/i.test(f.name));
  return (net ?? found[0]).value;
}

export function extractItemQuantities(item: unknown): {
  area: number | null;
  volume: number | null;
} {
  const areas: Found[] = [];
  const volumes: Found[] = [];
  collect(item, "AreaValue", areas);
  collect(item, "VolumeValue", volumes);
  return { area: pick(areas), volume: pick(volumes) };
}

export function itemTypeName(item: unknown): string {
  if (!isRecord(item)) return "(untyped)";
  return (
    attributeString(item.ObjectType) ??
    attributeString(item.Name) ??
    "(untyped)"
  );
}
