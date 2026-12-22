import * as OBC from "@thatopen/components";
import * as THREE from "three";
import type { Viewer } from "../core/viewer";

export const directions = {
  Isometric: [0.68, 0.58, 1],
  Front: [0, 0, 1],
  Right: [1, 0, 0],
  Back: [0, 0, -1],
  Left: [-1, 0, 0],
  Top: [0, 1, 0.0001],
  Bottom: [0, -1, 0.0001],
};

export function bounds(viewer: Viewer) {
  const box = new THREE.Box3();
  for (const model of viewer.components.get(OBC.FragmentsManager).list.values())
    box.union(model.box);
  return box;
}

// Fit the projected corners, leaving room for the toolbar on short screens.
export async function frame(
  viewer: Viewer,
  box = viewer.extent?.(bounds(viewer)) ?? bounds(viewer),
  view?: keyof typeof directions,
  animate = true,
) {
  if (box.isEmpty()) return;
  const { controls, three: camera } = viewer.world.camera;
  const center = box.getCenter(new THREE.Vector3());
  const normal = view
    ? new THREE.Vector3(...directions[view])
    : controls.getPosition(new THREE.Vector3()).sub(controls.getTarget(new THREE.Vector3()));
  normal.normalize();
  const right = new THREE.Vector3().crossVectors(camera.up, normal).normalize();
  const up = new THREE.Vector3().crossVectors(normal, right);
  const from = center.clone();
  if (camera instanceof THREE.PerspectiveCamera) {
    const tangent = Math.tan((camera.fov * Math.PI) / 360);
    let distance = 0;
    for (const x of [box.min.x, box.max.x])
      for (const y of [box.min.y, box.max.y])
        for (const z of [box.min.z, box.max.z]) {
          const delta = new THREE.Vector3(x, y, z).sub(center);
          const extent = Math.max(
            Math.abs(delta.dot(right)) / (camera.aspect * 0.88),
            Math.abs(delta.dot(up)) / 0.73,
          );
          distance = Math.max(distance, extent / tangent + delta.dot(normal));
        }
    // Raise the building in the frame, clear of the floating tools.
    center.addScaledVector(up, -0.125 * tangent * distance);
    from.copy(center).addScaledVector(normal, Math.max(0.1, distance));
  } else {
    from.addScaledVector(normal, Math.max(1, controls.distance));
  }
  await controls.setLookAt(from.x, from.y, from.z, center.x, center.y, center.z, animate);
  if (camera instanceof THREE.OrthographicCamera)
    await controls.fitToSphere(box.getBoundingSphere(new THREE.Sphere()), animate);
}

export function setupGround(viewer: Viewer) {
  const grid = viewer.components.get(OBC.Grids).create(viewer.world);
  grid.setup({
    color: new THREE.Color("#9ba9ba"),
    primarySize: 5,
    secondarySize: 1,
    distance: 130,
  });
  grid.material.transparent = true;
  const surface = document.createElement("canvas");
  surface.width = surface.height = 256;
  const ctx = surface.getContext("2d")!;
  ctx.filter = "blur(13px)";
  ctx.fillStyle = "rgba(22,42,67,0.33)";
  ctx.fillRect(32, 32, 192, 192);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(surface),
      transparent: true,
      depthWrite: false,
    }),
  );
  shadow.rotation.x = -Math.PI / 2;
  viewer.world.scene.three.add(shadow);
  shadow.visible = false;
  shadow.raycast = () => {};
  return {
    grid,
    setPlan(active: boolean) {
      viewer.world.renderer!.three.shadowMap.enabled = shadow.visible && !active;
    },
    update(sample: boolean) {
      const box = bounds(viewer);
      shadow.visible = sample;
      const scene = viewer.world.scene;
      const map = viewer.world.renderer!.three.shadowMap;
      map.enabled = sample;
      map.type = THREE.PCFShadowMap;
      for (const light of scene.directionalLights.values()) {
        light.castShadow = sample;
        if (!sample) continue;
        const center = box.getCenter(new THREE.Vector3());
        light.target.position.copy(center);
        scene.three.add(light.target);
        light.position.copy(center).add(new THREE.Vector3(-20, 35, 24));
        Object.assign(light.shadow.camera, {
          left: -21,
          right: 21,
          top: 21,
          bottom: -21,
          near: 1,
          far: 90,
        });
        light.shadow.camera.updateProjectionMatrix();
        light.shadow.mapSize.set(2048, 2048);
        light.shadow.normalBias = 0.028;
        light.shadow.bias = -0.0002;
      }
      if (box.isEmpty()) return;
      const center = box.getCenter(new THREE.Vector3()),
        size = box.getSize(new THREE.Vector3());
      grid.three.position.y = box.min.y - 0.04;
      shadow.scale.set(size.x * 1.42, size.z * 1.42, 1);
      shadow.position.set(center.x + 0.5, box.min.y - 0.02, center.z - 0.3);
    },
  };
}
