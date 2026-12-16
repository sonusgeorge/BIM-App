import type { Part } from "./catalog";

const labels: Record<string, string> = {
  IFCFURNITURE: "Furniture",
  IFCFLOWTERMINAL: "Flow terminals",
  IFCTRANSPORTELEMENT: "Transport",
  IFCSITE: "Site",
  IFCRAMPFLIGHT: "Ramp flights",
  IFCWALL: "Walls",
  IFCWALLSTANDARDCASE: "Standard walls",
  IFCWINDOW: "Windows",
  IFCBEAM: "Beams",
  IFCSLAB: "Slabs",
  IFCDOOR: "Doors",
  IFCCOLUMN: "Columns",
  IFCMEMBER: "Members",
  IFCROOF: "Roofs",
  IFCBUILDINGELEMENTPROXY: "Proxies",
  IFCRAILING: "Railings",
  IFCSTAIR: "Stairs",
  IFCPLATE: "Plates",
  IFCCOVERING: "Coverings",
  IFCFURNISHINGELEMENT: "Furnishings",
  IFCCURTAINWALL: "Curtain walls",
  IFCSTAIRFLIGHT: "Stair flights",
  IFCSPACE: "Spaces",
  IFCFOOTING: "Footings",
};
export function categoryName(key: string) {
  return labels[key] ?? key;
}

// Plain substring matching keeps model names containing regex syntax literal.
export function matchesPart(p: Part, query: string, category: string, level: string) {
  if ((category && p.category !== category) || (level && p.level !== level)) return false;
  const q = query.toLowerCase().trim();
  return (
    !q ||
    [p.name, p.type, p.category, categoryName(p.category), p.level, "#" + p.id].some((s) =>
      s.toLowerCase().includes(q),
    )
  );
}
