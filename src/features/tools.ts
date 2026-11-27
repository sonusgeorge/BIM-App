export type ToolId = "section" | "length" | "area";

export interface Tool {
  activate(): void;
  deactivate(): void;
}

/** Ensures at most one 3D tool is active; Esc returns to plain navigation. */
export class ToolCoordinator {
  readonly onChanged = new Set<(active: ToolId | null) => void>();

  private tools = new Map<ToolId, Tool>();
  private _active: ToolId | null = null;

  get active(): ToolId | null {
    return this._active;
  }

  register(id: ToolId, tool: Tool): void {
    this.tools.set(id, tool);
  }

  /** Returns true if the tool is active after the call. */
  toggle(id: ToolId): boolean {
    const tool = this.tools.get(id);
    if (!tool) throw new Error(`Tool "${id}" is not registered.`);
    const wasActive = this._active === id;
    this.deactivateCurrent();
    if (!wasActive) {
      tool.activate();
      this._active = id;
    }
    this.notify();
    return !wasActive;
  }

  deactivateAll(): void {
    const hadActive = this._active !== null;
    this.deactivateCurrent();
    if (hadActive) this.notify();
  }

  private deactivateCurrent(): void {
    if (this._active) this.tools.get(this._active)?.deactivate();
    this._active = null;
  }

  private notify(): void {
    for (const listener of this.onChanged) listener(this._active);
  }
}

export function wireEscKey(coordinator: ToolCoordinator): void {
  window.addEventListener("keydown", (event) => {
    if (event.key === "Escape") coordinator.deactivateAll();
  });
}
