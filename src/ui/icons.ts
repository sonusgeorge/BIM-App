import { ICON_COLLECTIONS } from "./icons.generated";

interface IconifyElement {
  addCollection(data: unknown): boolean;
}

/**
 * Registers the app's icons locally. @thatopen/ui renders icons with the
 * <iconify-icon> element, which otherwise downloads each one from
 * api.iconify.design (so icons vanish offline or behind a firewall).
 * Must run after @thatopen/ui has been imported (it defines the element).
 */
export function registerIcons(): void {
  const element = customElements.get("iconify-icon") as
    | (CustomElementConstructor & IconifyElement)
    | undefined;
  if (!element) return;
  for (const collection of ICON_COLLECTIONS) element.addCollection(collection);
}
