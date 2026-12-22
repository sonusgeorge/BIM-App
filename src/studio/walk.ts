import * as THREE from "three";
import { MeshBVH, type SerializedBVH } from "three-mesh-bvh";
import type { Viewer } from "../core/viewer";
import type { Studio } from ".";
import type { Twin } from "./twin";

const EYE = 1.62;
const RADIUS = 0.24;
/** Highest step a person climbs without a stair, metres. */
const STEP = 0.48;
/** Doors open for the visitor; loose furniture never traps them. */
const passable = /^IFC(DOOR|SPACE|OPENING|FURNI|FURNISHING|ANNOTATION|GRID)/;

/** First-person walk with gravity, stairs and solid walls. */
export class Walk {
  active = false;
  ready = false;
  readonly onChanged = new Set<() => void>();
  readonly feet = new THREE.Vector3();
  yaw = 0;
  pitch = 0;
  private trees = new Map<Twin, Promise<MeshBVH>>();
  private solid: MeshBVH[] = [];
  private keys = new Set<string>();
  private fall = 0;
  private bob = 0;
  private goal: THREE.Vector3 | null = null;
  private stuck = 0;
  private before?: { position: THREE.Vector3; target: THREE.Vector3; fov: number; near: number };
  private viewer: Viewer;
  private studio: Studio;

  constructor(viewer: Viewer, studio: Studio) {
    this.viewer = viewer;
    this.studio = studio;
    const canvas = viewer.world.renderer!.three.domElement;
    let last: PointerEvent | null = null;
    canvas.addEventListener("pointerdown", (e) => {
      if (this.active) last = e;
    });
    window.addEventListener("pointermove", (e) => {
      if (!this.active || !last || last.pointerId !== e.pointerId) return;
      this.yaw += (e.clientX - last.clientX) * 0.0042;
      this.pitch = THREE.MathUtils.clamp(this.pitch + (e.clientY - last.clientY) * 0.0036, -1.35, 1.35);
      last = e;
      studio.wake();
    });
    for (const type of ["pointerup", "pointercancel"] as const)
      window.addEventListener(type, () => (last = null));
    canvas.addEventListener("dblclick", (e) => {
      if (this.active) this.goTo(e);
    });
    window.addEventListener("keydown", (e) => {
      if (!this.active || e.ctrlKey || e.metaKey || e.altKey) return;
      if ((e.target as Element).closest?.("input,select,textarea,dialog")) return;
      const key = e.key.toLowerCase();
      if (!/^(w|a|s|d|q|e|shift|arrow(up|down|left|right))$/.test(key)) return;
      e.preventDefault();
      // The viewer's own shortcuts share these letters.
      e.stopImmediatePropagation();
      if (key !== "shift") this.goal = null;
      this.keys.add(key);
    }, true);
    window.addEventListener("keyup", (e) => this.keys.delete(e.key.toLowerCase()));
    window.addEventListener("blur", () => this.keys.clear());
  }

  private build(twin: Twin): Promise<MeshBVH> {
    const { position, index } = twin.collider((category) => !passable.test(category));
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", position);
    return new Promise((resolve, reject) => {
      const worker = new Worker(new URL("./bvh.worker.ts", import.meta.url), { type: "module" });
      worker.onmessage = ({ data }: MessageEvent<SerializedBVH>) => {
        worker.terminate();
        geometry.setIndex(new THREE.BufferAttribute(data.index as Uint32Array, 1));
        resolve(MeshBVH.deserialize(data, geometry, { setIndex: false }));
      };
      worker.onerror = (e) => {
        worker.terminate();
        reject(new Error(e.message || "Could not prepare the walk-through."));
      };
      const copy = new Float32Array(position.array as Float32Array);
      worker.postMessage({ position: copy, index }, [copy.buffer, index.buffer]);
    });
  }
  /** Sorts the building for collisions; safe to call early. */
  async prepare() {
    const twins = [...this.studio.twins.values()];
    for (const t of this.trees.keys()) if (!twins.includes(t)) this.trees.delete(t);
    for (const t of twins)
      if (!this.trees.has(t)) {
        const task = this.build(t);
        task.catch(() => this.trees.delete(t));
        this.trees.set(t, task);
      }
    this.solid = await Promise.all(twins.map((t) => this.trees.get(t)!));
    this.ready = true;
  }

  private ray = new THREE.Ray();
  /** Distance to the first solid surface, or Infinity. */
  cast(x: number, y: number, z: number, dx: number, dy: number, dz: number, far = 100) {
    this.ray.origin.set(x, y, z);
    this.ray.direction.set(dx, dy, dz);
    let best = Infinity;
    for (const tree of this.solid) {
      const hit = tree.raycastFirst(this.ray, THREE.DoubleSide, 0, Math.min(best, far));
      if (hit && hit.distance < best) best = hit.distance;
    }
    return best;
  }

  /** The floor last chosen from the bar, and the height it put the visitor at. */
  private picked: { band: number; y: number } | null = null;

  /** The most open place to stand on a floor, and the direction with a view. */
  private spot(band: number, fine = false): { feet: THREE.Vector3; yaw: number } | null {
    const { box, bands } = this.studio;
    const base = bands[band]?.y ?? box.min.y;
    const next = bands[band + 1]?.y ?? base + 3.4;
    const from = Math.min(next - 0.4, base + 2.1);
    let best: { feet: THREE.Vector3; yaw: number; score: number } | null = null;
    const size = box.getSize(new THREE.Vector3());
    const step = Math.max(fine ? 0.4 : 0.9, Math.sqrt((size.x * size.z) / (fine ? 6000 : 700)));
    for (let x = box.min.x + step / 2; x < box.max.x; x += step)
      for (let z = box.min.z + step / 2; z < box.max.z; z += step) {
        const down = this.cast(x, from, z, 0, -1, 0, 4);
        const y = from - down;
        // Split-level buildings have floors well below the named level.
        if (down === Infinity || down < 1.75 || y < base - 1.2) continue;
        const up = this.cast(x, y + 1.7, z, 0, 1, 0, 9);
        let near = Infinity,
          far = 0,
          yaw = 0,
          walls = 0;
        for (let i = 0; i < 12; i++) {
          const a = (i / 12) * Math.PI * 2;
          const d = Math.min(14, this.cast(x, y + 1.1, z, Math.sin(a), 0, -Math.cos(a), 14));
          near = Math.min(near, d);
          if (d >= 14) continue;
          walls++;
          if (d > far) [far, yaw] = [d, a];
        }
        if (near < (fine ? 0.35 : 0.55)) continue;
        // Indoors first: a roof overhead and walls around.
        const inside = up < 8 && up > 0.25 && walls >= 10 ? 20 : 0;
        const score = inside + walls * 0.4 + Math.min(near, 1.6) * 4 + Math.min(far, 11) * 0.8;
        if (!best || score > best.score) best = { feet: new THREE.Vector3(x, y, z), yaw, score };
      }
    return best ?? (fine ? null : this.spot(band, true));
  }

  /** Stands the visitor on a floor. False when nobody could stand there. */
  stand(band: number) {
    const spot = this.spot(band);
    if (!spot) return false;
    this.feet.copy(spot.feet);
    this.picked = { band, y: spot.feet.y };
    this.yaw = spot.yaw;
    this.pitch = -0.04;
    this.fall = 0;
    this.goal = null;
    this.studio.wake();
    return true;
  }

  async enter(band: number) {
    await this.prepare();
    if (this.active) {
      this.stand(band);
      return true;
    }
    const { camera } = this.viewer.world;
    if (camera.projection.current !== "Perspective") await camera.projection.set("Perspective");
    if (this.studio.spread > 0) this.studio.setSpread(0);
    if (this.studio.built < 1) this.studio.setBuilt(1);
    // Fall back to any floor with room to stand.
    if (!this.stand(band) && !this.studio.bands.some((_, i) => this.stand(i))) return false;
    const { controls } = camera;
    const three = camera.three as THREE.PerspectiveCamera;
    this.before = {
      position: controls.getPosition(new THREE.Vector3()),
      target: controls.getTarget(new THREE.Vector3()),
      fov: three.fov,
      near: three.near,
    };
    controls.enabled = false;
    const start = this.before.position.clone();
    const look = this.before.target.clone().sub(start).normalize();
    const eye = this.eye();
    const ahead = this.ahead();
    this.active = true;
    for (const f of this.onChanged) f();
    // One glide from the outside view to standing in the room.
    const arrived = await this.studio.tween("walk", 0, 1, 1900, (t) => {
      const p = start.clone().lerp(eye, t);
      const d = look.clone().lerp(ahead, t * t).normalize();
      this.lens(THREE.MathUtils.lerp(this.before!.fov, 66, t), THREE.MathUtils.lerp(this.before!.near, 0.06, t));
      this.studio.stage.indoorLight = t * t;
      this.look(p, d);
    });
    if (!arrived || !this.active) return true;
    this.studio.stage.indoorLight = 1;
    this.lens(66, 0.06);
    this.studio.onFrame.add(this.tick);
    return true;
  }

  leave() {
    if (!this.active) return;
    this.active = false;
    this.studio.stop("walk");
    this.studio.onFrame.delete(this.tick);
    this.studio.stage.indoorLight = 0;
    this.keys.clear();
    const { controls } = this.viewer.world.camera;
    const { position, target, fov, near } = this.before!;
    this.lens(fov, near);
    controls.enabled = true;
    this.studio.aim(position, target);
    this.studio.wake();
    for (const f of this.onChanged) f();
  }

  get band() {
    let found = 0;
    // Still on the floor that was picked, even if it lies below its named level.
    if (this.picked && Math.abs(this.feet.y - this.picked.y) < 0.5) return this.picked.band;
    this.studio.bands.forEach((b, i) => {
      if (this.feet.y >= b.y - 0.6) found = i;
    });
    return found;
  }
  private eye() {
    return new THREE.Vector3(this.feet.x, this.feet.y + EYE, this.feet.z);
  }
  private ahead() {
    const c = Math.cos(this.pitch);
    return new THREE.Vector3(Math.sin(this.yaw) * c, Math.sin(this.pitch), -Math.cos(this.yaw) * c);
  }
  private lens(fov: number, near: number) {
    const camera = this.viewer.world.camera.three as THREE.PerspectiveCamera;
    camera.fov = fov;
    camera.near = near;
    camera.updateProjectionMatrix();
  }
  private look(eye: THREE.Vector3, ahead: THREE.Vector3) {
    this.studio.aim(eye, eye.clone().add(ahead));
  }

  private goTo(e: MouseEvent) {
    const camera = this.viewer.world.camera.three;
    const r = (e.target as Element).getBoundingClientRect();
    const at = new THREE.Vector3(
      ((e.clientX - r.left) / r.width) * 2 - 1,
      1 - ((e.clientY - r.top) / r.height) * 2,
      0.5,
    )
      .unproject(camera)
      .sub(camera.position)
      .normalize();
    const p = camera.position;
    const d = this.cast(p.x, p.y, p.z, at.x, at.y, at.z, 60);
    if (d === Infinity) return;
    // Stop short of a wall rather than inside it.
    this.goal = p.clone().addScaledVector(at, Math.max(0, d - (at.y < -0.12 ? 0 : 0.6)));
    this.stuck = 0;
  }

  /** Slides the body around walls: pushes out of the nearest surface found. */
  private slide(next: THREE.Vector3) {
    for (const height of [STEP + RADIUS, 1.05, 1.5]) {
      for (let pass = 0; pass < 2; pass++)
        for (const tree of this.solid) {
          const c = new THREE.Vector3(next.x, next.y + height, next.z);
          const hit = tree.closestPointToPoint(c, {} as never, 0, RADIUS);
          if (!hit || hit.distance >= RADIUS || hit.distance < 1e-5) continue;
          const dx = c.x - hit.point.x,
            dz = c.z - hit.point.z;
          const flat = Math.hypot(dx, dz);
          if (flat < 1e-4) continue;
          const push = RADIUS - hit.distance;
          next.x += (dx / flat) * push;
          next.z += (dz / flat) * push;
        }
    }
    return next;
  }

  /** Advances the visitor; public so tests can step it without a clock. */
  step(seconds: number) {
    const k = (...names: string[]) => (names.some((n) => this.keys.has(n)) ? 1 : 0);
    this.yaw += (k("arrowright", "e") - k("arrowleft", "q")) * seconds * 1.7;
    let forward = k("w", "arrowup") - k("s", "arrowdown"),
      side = k("d") - k("a");
    let dx = Math.sin(this.yaw) * forward + Math.cos(this.yaw) * side;
    let dz = -Math.cos(this.yaw) * forward + Math.sin(this.yaw) * side;
    if (this.goal) {
      dx = this.goal.x - this.feet.x;
      dz = this.goal.z - this.feet.z;
      if (Math.hypot(dx, dz) < 0.12 || this.stuck > 0.5) this.goal = null;
    }
    const length = Math.hypot(dx, dz);
    const moving = length > 0 && (!!this.goal || !!forward || !!side);
    const speed = this.keys.has("shift") ? 4.6 : this.goal ? 2.8 : 2.1;
    let rest = moving ? speed * seconds : 0;
    if (this.goal) rest = Math.min(rest, length);
    const from = this.feet.clone();
    // Short steps, so a slow frame can never jump through a wall.
    while (rest > 1e-4) {
      const s = Math.min(rest, RADIUS * 0.6);
      rest -= s;
      const next = this.feet.clone();
      next.x += (dx / length) * s;
      next.z += (dz / length) * s;
      this.slide(next);
      const ground = this.ground(next);
      // Never walk off an edge: roofs and lift shafts are not adventures.
      if (this.fall === 0 && (ground === null || ground < this.feet.y - 1.3)) break;
      this.feet.x = next.x;
      this.feet.z = next.z;
      if (ground !== null && ground > this.feet.y) this.feet.y = ground;
    }
    const ground = this.ground(this.feet);
    if (ground !== null) {
      if (this.feet.y - ground > STEP) {
        this.fall += 9.8 * seconds;
        this.feet.y = Math.max(ground, this.feet.y - this.fall * seconds);
      } else {
        this.feet.y = ground;
        this.fall = 0;
      }
    }
    const went = Math.hypot(this.feet.x - from.x, this.feet.z - from.z);
    if (this.goal) this.stuck = went < speed * seconds * 0.2 ? this.stuck + seconds : 0;
    if (went > 0) this.bob += went * 4.2;
    return moving || this.fall > 0 || !!k("arrowleft", "arrowright", "q", "e");
  }
  private ground(p: THREE.Vector3) {
    let best = Infinity;
    for (const [ox, oz] of [
      [0, 0],
      [0.14, 0],
      [-0.14, 0],
      [0, 0.14],
      [0, -0.14],
    ])
      best = Math.min(best, this.cast(p.x + ox, p.y + STEP + 0.02, p.z + oz, 0, -1, 0, 40));
    if (best !== Infinity) return p.y + STEP + 0.02 - best;
    // Around the building the visitor walks on the studio's own ground.
    const land = this.studio.box.min.y - 0.03;
    return p.y - land < 1 ? land : null;
  }

  private height = 0;
  private place = -1;
  private tick = (seconds: number) => {
    const busy = this.step(seconds);
    // Eyes follow stairs smoothly instead of jolting on every tread.
    const y = this.feet.y;
    if (Math.abs(this.height - y) > 1.2) this.height = y;
    this.height += (y - this.height) * Math.min(1, seconds * 11);
    const eye = this.eye();
    eye.y = this.height + EYE + Math.sin(this.bob) * 0.012;
    this.look(eye, this.ahead());
    if (this.place !== this.band) {
      this.place = this.band;
      for (const f of this.onChanged) f();
    }
    return busy || Math.abs(this.height - y) > 0.002;
  };
}
