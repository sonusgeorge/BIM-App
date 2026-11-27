import type * as FRAGS from "@thatopen/fragments";

export function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Builds fragments item queries for the finder panel. All provided filters
 * are ANDed. Returns [] when there is nothing to search for.
 */
export function buildFinderQueries(
  text: string,
  category: string | null,
  storey: string | null,
): FRAGS.ItemsQueryParams[] {
  const trimmed = text.trim();
  if (!trimmed && !category && !storey) return [];

  const query: FRAGS.ItemsQueryParams = {};
  if (category) {
    query.categories = [new RegExp(`^${escapeRegExp(category)}$`)];
  }
  if (trimmed) {
    query.attributes = {
      queries: [{ name: /Name/, value: new RegExp(escapeRegExp(trimmed), "i") }],
    };
  }
  if (storey) {
    query.relation = {
      name: "ContainedInStructure",
      query: {
        attributes: {
          queries: [{ name: /^Name$/, value: new RegExp(`^${escapeRegExp(storey)}$`) }],
        },
      },
    };
  }
  return [query];
}
