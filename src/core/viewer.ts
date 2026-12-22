import * as THREE from "three";
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";

export interface Viewer {
  components: OBC.Components;
  world: OBC.SimpleWorld<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBC.SimpleRenderer>;
  /** Lets the studio report the space a model takes while its floors are lifted. */
  extent?: (box: THREE.Box3) => THREE.Box3;
}

export function createViewer(container: HTMLElement): Viewer {
  const components = new OBC.Components();
  const worlds = components.get(OBC.Worlds);
  const world = worlds.create<OBC.SimpleScene, OBC.OrthoPerspectiveCamera, OBC.SimpleRenderer>();

  world.scene = new OBC.SimpleScene(components);
  world.scene.setup({
    directionalLight: {
      color: new THREE.Color(0xfff6eb),
      intensity: 2.1,
      position: new THREE.Vector3(-6, 11, 8),
    },
    ambientLight: { color: new THREE.Color(0xe4edff), intensity: 1.7 },
  });
  world.scene.three.background = null;
  // Components 3.6 creates both lights from the directional settings.
  for (const light of world.scene.ambientLights.values()) {
    light.intensity = 1.84;
    light.color.set(0xe5efff);
  }

  // RendererWith2D also draws HTML labels in 3D (measurement values);
  // the plain SimpleRenderer silently shows none.
  world.renderer = new OBF.RendererWith2D(components, container);
  world.renderer.showLogo = false;
  world.camera = new OBC.OrthoPerspectiveCamera(components);

  components.init();
  world.camera.threePersp.fov = 32;
  world.camera.threePersp.updateProjectionMatrix();

  return { components, world };
}
