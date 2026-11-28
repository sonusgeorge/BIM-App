import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

export interface Viewer {
  components: OBC.Components;
  world: OBC.SimpleWorld<
    OBC.SimpleScene,
    OBC.OrthoPerspectiveCamera,
    OBC.SimpleRenderer
  >;
}

export function createViewer(container: HTMLElement): Viewer {
  const components = new OBC.Components();
  const worlds = components.get(OBC.Worlds);
  const world = worlds.create<
    OBC.SimpleScene,
    OBC.OrthoPerspectiveCamera,
    OBC.SimpleRenderer
  >();

  world.scene = new OBC.SimpleScene(components);
  world.scene.setup();
  world.scene.three.background = null;

  // RendererWith2D also draws HTML labels in 3D (measurement values);
  // the plain SimpleRenderer silently shows none.
  world.renderer = new OBF.RendererWith2D(components, container);
  world.camera = new OBC.OrthoPerspectiveCamera(components);

  components.init();
  components.get(OBC.Grids).create(world);

  return { components, world };
}
