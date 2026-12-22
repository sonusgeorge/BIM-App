import { BufferAttribute, BufferGeometry } from "three";
import { MeshBVH } from "three-mesh-bvh";

// Sorting millions of triangles for collisions takes seconds, so it runs here.
self.onmessage = ({ data }: MessageEvent<{ position: Float32Array; index: Uint32Array }>) => {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(data.position, 3));
  geometry.setIndex(new BufferAttribute(data.index, 1));
  const tree = MeshBVH.serialize(new MeshBVH(geometry), { cloneBuffers: false });
  (self as unknown as Worker).postMessage(tree, [
    ...(tree.roots as ArrayBuffer[]),
    (tree.index as Uint32Array).buffer as ArrayBuffer,
  ]);
};
