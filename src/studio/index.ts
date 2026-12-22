import * as THREE from "three";
import * as OBC from "@thatopen/components";
import * as OBF from "@thatopen/components-front";
import type { Viewer } from "../core/viewer";
import type { Catalog, Part } from "../features/catalog";
import { bounds } from "../features/camera";
import { Stage } from "./stage";
import { buildTwin, shared, type Twin } from "./twin";
import { bandOf, floorBands, type Band } from "./schedule";
import { compoundAngle, places, sunAt, sunDirection, type Moment, type Place } from "./sun";

export const calm = matchMedia("(prefers-reduced-motion: reduce)");
export const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export interface Paint {
  title: string;
  color: (part: Part) => THREE.Color | null;
}

/**
 * Draws the building as a place rather than a data set. Owns the GPU twins,
 * the light, and every animated state; the rest of the app keeps talking to
 * fragments and only tells the studio when something changed.
 */
export class Studio {
  readonly stage: Stage;
  readonly twins = new Map<string, Twin>();
  readonly onChanged = new Set<() => void>();
  /** Runs before every frame; return true to keep drawing at full rate. */
  readonly onFrame = new Set<(seconds: number) => boolean | void>();
  bands: Band[] = [];
  place: Place = places.find((p) => p.name === "Lisbon")!;
  /** The place written in the active file, if it has one. */
  sitePlace?: Place;
  moment: Moment = { year: new Date().getFullYear(), month: 9, day: 22, minutes: 15 * 60 + 20 };
  north = 0;
  sun = { altitude: 40, azimuth: 180 };
  /** A tool needs every frame, for example while measuring. */
  busy = () => false;
  private wanted = true;
  private suspended = false;
  private lift = 0;
  private tweens = new Map<string, { stop: () => void }>();
  private warmUntil = 0;
  private skip = 0;
  private lastFrame = performance.now();
  private slow = 0;
  private ratio = 1;
  private held = false;
  private pixels = 1;
  private seen = "";
  private planes: readonly THREE.Plane[] = [];
  private pickTarget = new THREE.WebGLRenderTarget(1, 1);
  private pickScene = new THREE.Scene();

  private viewer: Viewer;

  constructor(viewer: Viewer) {
    this.viewer = viewer;
    const { components, world } = viewer;
    const renderer = world.renderer!;
    this.stage = new Stage(renderer.three);
    this.stage.group.visible = false;
    world.scene.three.add(this.stage.group);
    components.get(OBC.FragmentsManager).list.onItemSet.add(({ value }) => {
      if (this.on) value.object.visible = false;
    });
    renderer.onClippingPlanesUpdated.add(() => {
      this.stage.shadowsDirty = true;
      this.wake();
    });
    renderer.onResize.add(() => this.wake());
    this.pixels = renderer.three.getPixelRatio();
    this.lendOriginals();
    renderer.update = () => {
      if (!renderer.enabled || !renderer.currentWorld) return;
      const now = performance.now();
      const elapsed = (now - this.lastFrame) / 1000;
      const delta = Math.min(0.1, elapsed);
      this.lastFrame = now;
      this.matchSize();
      for (const f of [...this.onFrame]) if (f(delta)) this.wake(200);
      const camera = world.camera.three;
      const pose =
        camera.matrixWorld.elements.map((n) => n.toFixed(5)).join() +
        camera.projectionMatrix.elements.join();
      if (pose !== this.seen) this.wake(400);
      this.seen = pose;
      renderer.onBeforeUpdate.trigger(renderer);
      if (renderer.three.clippingPlanes !== this.planes) {
        this.planes = renderer.three.clippingPlanes;
        for (const t of this.twins.values()) t.setClipping(this.planes);
        this.stage.open = this.planes.length > 0;
        this.stage.shadowsDirty = true;
        this.wake();
      }
      if (!this.on) renderer.three.render(world.scene.three, camera);
      else {
        const live = now < this.warmUntil || this.busy();
        // Trade a little sharpness for smoothness while things move on slower
        // graphics, and draw the still image at full quality. Very long gaps are
        // a background window, not a slow one.
        if (live && elapsed > 1 / 26 && elapsed < 0.25) this.slow++;
        else this.slow = Math.max(0, this.slow - 0.5);
        const slowed = live && (this.slow > 14 || this.ratio < 1);
        const ratio = slowed ? 0.62 : 1;
        if (ratio !== this.ratio) {
          this.ratio = ratio;
          this.slow = 0;
          renderer.three.setPixelRatio(this.pixels * ratio);
        }
        if (live || ++this.skip % 12 === 0) {
          this.stage.render(world.scene.three, camera, this.twins.values());
        }
      }
      renderer.onAfterUpdate.trigger(renderer);
    };
    viewer.extent = (box) => {
      if (!this.on) return box;
      const out = box.clone();
      out.max.y += this.lift * Math.max(0, this.bands.length - 1);
      return out;
    };
    this.fit();
    this.refreshSun();
  }

  /**
   * The library learns about size changes from resize observers, which can be
   * late or missed; until then the picture is stretched. Checked every frame.
   */
  private matchSize() {
    if (this.held) return;
    const { renderer, camera } = this.viewer.world;
    const { clientWidth: w, clientHeight: h } = renderer!.container;
    if (!w || !h) return;
    const size = renderer!.getSize();
    if (size.x !== w || size.y !== h) renderer!.resize();
    if (Math.abs(camera.threePersp.aspect - w / h) < 1e-3) return;
    camera.threePersp.aspect = w / h;
    camera.threePersp.updateProjectionMatrix();
    if (camera.three !== camera.threePersp) camera.updateAspect();
  }

  /** Draws at an exact size, frame by frame on request, until called with none. */
  holdSize(width?: number, height?: number) {
    const renderer = this.viewer.world.renderer!;
    const { threePersp } = this.viewer.world.camera;
    this.held = !!width;
    renderer.enabled = !width;
    if (width && height) {
      renderer.three.setPixelRatio(1);
      renderer.three.setSize(width, height, false);
      threePersp.aspect = width / height;
      threePersp.updateProjectionMatrix();
    } else {
      this.ratio = 1;
      renderer.three.setPixelRatio(this.pixels);
      renderer.resize();
      this.matchSize();
      this.wake();
    }
  }

  /** True while the studio picture is what the user sees. */
  get on() {
    return this.wanted && !this.suspended && (this.twins.size > 0 || !this.loaded);
  }
  private get loaded() {
    return this.viewer.components.get(OBC.FragmentsManager).list.size > 0 && !this.pending;
  }
  private pending = 0;
  get enabled() {
    return this.wanted;
  }
  get available() {
    return this.twins.size > 0;
  }

  wake(ms = 700) {
    this.warmUntil = Math.max(this.warmUntil, performance.now() + ms);
  }
  private changed() {
    this.wake();
    for (const f of [...this.onChanged]) f();
  }

  setEnabled(on: boolean) {
    this.wanted = on;
    this.apply();
  }
  /** Plans and other technical views use the plain drawing. */
  suspend(value: boolean) {
    if (this.suspended === value) return;
    this.suspended = value;
    this.apply();
  }
  /** Re-applies the studio's light after something else touched the scene. */
  refresh() {
    this.apply();
  }
  private apply() {
    const { components, world } = this.viewer;
    const on = this.on;
    this.stage.group.visible = on;
    for (const [id, model] of components.get(OBC.FragmentsManager).list)
      model.object.visible = !(on && this.twins.has(id));
    for (const t of this.twins.values()) t.group.visible = on;
    const scene = world.scene;
    for (const l of [...scene.directionalLights.values(), ...scene.ambientLights.values()])
      l.visible = !on;
    const map = world.renderer!.three.shadowMap;
    map.autoUpdate = !on;
    if (on) {
      map.enabled = true;
      map.type = THREE.PCFShadowMap;
      this.stage.shadowsDirty = true;
    } else scene.three.environment = null;
    if (on) this.refreshSun();
    components.get(OBF.Highlighter).config.autoHighlightOnClick = !on;
    this.changed();
  }

  async add(data: Catalog, north: number) {
    this.pending++;
    try {
      const twin = await buildTwin(data);
      const id = data.model.modelId;
      if (twin) {
        this.twins.set(id, twin);
        twin.setClipping(this.planes);
        this.viewer.world.scene.three.add(twin.group);
      } else data.model.object.visible = true;
      this.north = north;
      this.sitePlace = await this.readPlace(data);
      if (this.sitePlace) this.place = this.sitePlace;
      this.arrange();
      return !!twin;
    } finally {
      this.pending--;
      this.apply();
    }
  }
  remove(id: string) {
    this.twins.get(id)?.dispose();
    this.twins.delete(id);
    this.arrange();
    this.apply();
  }

  private async readPlace(data: Catalog): Promise<Place | undefined> {
    try {
      const found = await data.model.getItemsOfCategories([/^IFCSITE$/]);
      const sites = found.IFCSITE ?? [];
      if (!sites.length) return;
      for (const site of await data.model.getItemsData(sites, { attributesDefault: true })) {
        const read = (key: string) => {
          const field = site[key];
          return field && !Array.isArray(field) ? compoundAngle(field.value) : null;
        };
        const lat = read("RefLatitude"),
          lon = read("RefLongitude");
        if (lat === null || lon === null || (lat === 0 && lon === 0)) continue;
        // A known city nearby brings its time zone, so summer time is right.
        const near = places.find((p) => Math.hypot(p.lat - lat, p.lon - lon) < 1.2);
        return { name: near ? near.name + " (from file)" : "Site in file", lat, lon, zone: near?.zone };
      }
    } catch (e) {
      console.warn("No site location", e);
    }
  }

  /** Regroups floors across all open models and refits light to them. */
  private arrange() {
    const twins = [...this.twins.values()];
    this.bands = floorBands(twins.flatMap((t) => t.items));
    for (const t of twins) t.setBands(t.items.map((p) => bandOf(p, this.bands)));
    this.fit();
  }
  get box() {
    const box = new THREE.Box3();
    for (const t of this.twins.values()) box.union(t.box);
    return box.isEmpty() ? bounds(this.viewer) : box;
  }
  private fit() {
    const box = this.twins.size
      ? this.box
      : new THREE.Box3(new THREE.Vector3(-12, 0, -12), new THREE.Vector3(12, 1, 12));
    this.stage.fit(box, shared.uGap.value * Math.max(0, this.bands.length - 1));
  }

  /** Draws one frame now, at full quality, for snapshots and film. */
  renderNow() {
    this.matchSize();
    const { world } = this.viewer;
    if (this.on) this.stage.render(world.scene.three, world.camera.three, this.twins.values());
    else world.renderer!.three.render(world.scene.three, world.camera.three);
  }

  // Light

  setMoment(moment: Partial<Moment>, place = this.place) {
    Object.assign(this.moment, moment);
    this.place = place;
    this.refreshSun();
    this.changed();
  }
  private refreshSun() {
    this.sun = sunAt(this.place, this.moment);
    this.stage.setSun(
      this.sun.altitude,
      sunDirection(this.sun.altitude, this.sun.azimuth, this.north),
    );
    this.wake();
  }

  /** Places the camera at once. Works while the orbit controls are off. */
  aim(eye: THREE.Vector3, target: THREE.Vector3) {
    const { controls } = this.viewer.world.camera;
    void controls.setLookAt(...eye.toArray(), ...target.toArray(), false);
    controls.update(0.016);
  }

  // Movement

  /** Eased change of one named value. A new one replaces the old. */
  tween(name: string, from: number, to: number, ms: number, step: (v: number) => void, curve = ease) {
    this.tweens.get(name)?.stop();
    return new Promise<boolean>((resolve) => {
      if (ms <= 0 || calm.matches) {
        step(to);
        this.wake();
        resolve(true);
        return;
      }
      let time = 0;
      const tick = (delta: number) => {
        time += delta * 1000;
        const t = Math.min(1, time / ms);
        step(from + (to - from) * curve(t));
        if (t < 1) return true;
        end(true);
      };
      const end = (done: boolean) => {
        this.onFrame.delete(tick);
        if (this.tweens.get(name) === entry) this.tweens.delete(name);
        resolve(done);
      };
      const entry = { stop: () => end(false) };
      this.tweens.set(name, entry);
      this.onFrame.add(tick);
    });
  }
  stop(name: string) {
    this.tweens.get(name)?.stop();
  }

  get storeyHeight() {
    const gaps = this.bands.slice(1).map((b, i) => b.y - this.bands[i].y);
    return gaps.length ? gaps.sort((a, b) => a - b)[gaps.length >> 1] : 3.5;
  }
  /** 0 closed, 1 fully lifted. */
  get spread() {
    return this.lift / (this.storeyHeight * 1.5);
  }
  setSpread(value: number) {
    this.lift = value * this.storeyHeight * 1.5;
    shared.uGap.value = this.lift;
    this.fit();
    this.changed();
  }
  spreadTo(value: number, ms = 1500) {
    return this.tween("spread", this.spread, value, ms, (v) => this.setSpread(v));
  }

  get built() {
    return shared.uBuild.value;
  }
  setBuilt(value: number) {
    shared.uBuild.value = value;
    this.stage.shadowsDirty = true;
    this.changed();
  }
  buildTo(value: number, ms: number, curve: (t: number) => number = (t) => t) {
    return this.tween("build", this.built, value, ms, (v) => this.setBuilt(v), curve);
  }
  private introducing = false;
  /** The building assembles itself once, on opening. Any input skips it. */
  intro() {
    if (!this.on || !this.available || calm.matches || document.hidden) return;
    this.introducing = true;
    this.setBuilt(0);
    const skip = () => this.finishIntro();
    for (const type of ["pointerdown", "keydown", "wheel"])
      window.addEventListener(type, skip, { once: true, capture: true });
    void this.buildTo(1, 2600, (t) => 1 - (1 - t) ** 1.6).then(() => {
      this.introducing = false;
      for (const type of ["pointerdown", "keydown", "wheel"])
        window.removeEventListener(type, skip, true);
    });
  }
  finishIntro() {
    if (!this.introducing) return;
    this.introducing = false;
    this.stop("build");
    this.setBuilt(1);
  }
  /** How many elements are in place, and the storey being worked on. */
  progress() {
    let placed = 0,
      total = 0,
      band = 0;
    for (const t of this.twins.values()) {
      total += t.items.length;
      for (let i = 0; i < t.items.length; i++) {
        if (t.plan[i * 4 + 1] < this.built * 1.07 || this.built >= 1) {
          placed++;
          band = Math.max(band, t.plan[i * 4]);
        }
      }
    }
    return { placed: this.built <= 0 ? 0 : placed, total, floor: this.bands[band]?.names[0] ?? "" };
  }

  // State from the rest of the app

  select(map: Record<string, Set<number>>) {
    for (const [id, t] of this.twins) t.setSelected(map[id] ?? new Set());
    this.wake();
  }
  async syncVisibility() {
    await Promise.all(
      [...this.twins.values()].map(async (t) =>
        t.setVisible(await t.data.model.getVisible(t.data.parts.map((p) => p.id))),
      ),
    );
    this.stage.shadowsDirty = true;
    this.wake();
  }
  focused = false;
  /** Keeps matching elements solid and turns the rest to glass. */
  focus(keep: ((part: Part, model: string) => boolean) | null) {
    this.focused = !!keep;
    for (const [id, t] of this.twins)
      t.setFocus(keep ? new Set(t.data.parts.filter((p) => keep(p, id)).map((p) => p.id)) : null);
    this.stage.shadowsDirty = true;
    this.changed();
  }
  paint: Paint | null = null;
  setPaint(paint: Paint | null) {
    this.paint = paint;
    if (paint) for (const t of this.twins.values()) t.setPaint((row) => paint.color(t.data.parts[row]));
    if (paint) shared.uPaintMix.value = Math.max(shared.uPaintMix.value, 0.01);
    void this.tween("paint", shared.uPaintMix.value, paint ? 1 : 0, 450, (v) => {
      shared.uPaintMix.value = v;
    });
    this.changed();
  }

  /**
   * Measuring and sectioning look for surfaces on the original geometry, which
   * the library skips while it is hidden: show it for the length of a lookup.
   */
  private lendOriginals() {
    const { components, world } = this.viewer;
    const picker = components.get(OBC.FastModelPickers).get(world) as unknown as {
      pick: (...args: unknown[]) => unknown;
    };
    const pick = picker.pick.bind(picker);
    picker.pick = (...args) => {
      if (!this.on) return pick(...args);
      const models = [...components.get(OBC.FragmentsManager).list.values()];
      const shown = models.map((m) => m.object.visible);
      for (const m of models) m.object.visible = true;
      try {
        return pick(...args);
      } finally {
        models.forEach((m, i) => (m.object.visible = shown[i]));
      }
    };
  }

  /** The element under a point of the canvas, wherever it has moved to. */
  pick(clientX: number, clientY: number): { model: string; id: number } | null {
    const three = this.viewer.world.renderer!.three;
    const rect = three.domElement.getBoundingClientRect();
    const camera = this.viewer.world.camera.three.clone() as THREE.PerspectiveCamera;
    camera.setViewOffset(
      rect.width,
      rect.height,
      Math.floor(clientX - rect.left),
      Math.floor(clientY - rect.top),
      1,
      1,
    );
    camera.updateProjectionMatrix();
    const planes = three.clippingPlanes;
    three.clippingPlanes = [];
    const shadows = three.shadowMap.enabled;
    const pixel = new Uint8Array(4);
    let found: { model: string; id: number } | null = null;
    const depth = three.autoClear;
    three.setRenderTarget(this.pickTarget);
    three.setClearColor(0, 0);
    three.autoClear = false;
    three.clear();
    // One draw per model keeps the depth, so the nearest one wins.
    for (const [model, twin] of this.twins) {
      this.pickScene.clear();
      this.pickScene.add(twin.pickMesh);
      const before = pixel.slice();
      three.render(this.pickScene, camera);
      three.readRenderTargetPixels(this.pickTarget, 0, 0, 1, 1, pixel);
      if (pixel[3] && (!found || pixel.some((v, i) => v !== before[i]))) {
        const row = pixel[0] + pixel[1] * 256 + pixel[2] * 65536 - 1;
        const part = twin.data.parts[row];
        if (part) found = { model, id: part.id };
      }
    }
    three.setRenderTarget(null);
    three.autoClear = depth;
    three.clippingPlanes = planes;
    three.shadowMap.enabled = shadows;
    return found;
  }
}
