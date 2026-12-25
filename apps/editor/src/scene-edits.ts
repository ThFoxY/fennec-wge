/**
 * Edits of a scene: its instances and its layers. Each takes an open project and returns a
 * new one, with one more step to undo (docs/adr/0069), or the same one when nothing changes.
 */
import {
  createId,
  type Instance,
  type Layer,
  type ProjectScene,
  scenePaths,
  toCanonicalJson,
  toCanonicalJsonLines,
} from "@fennec-wge/format";
import { editFiles, type OpenProject } from "./open-project.ts";
import { ProjectStorageError } from "./project-storage.ts";

/** A place in a scene, in pixels. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

function sceneOf(open: OpenProject, sceneId: string): ProjectScene {
  const scene = open.project?.scenes.find(({ definition }) => definition.id === sceneId);
  if (scene === undefined) throw new ProjectStorageError("This scene is no longer in the project");
  return scene;
}

function setInstances(
  open: OpenProject,
  scene: ProjectScene,
  instances: readonly Instance[],
): OpenProject {
  // The format keeps them sorted by ID, so two people adding instances rarely conflict.
  const sorted = [...instances].sort((a, b) => (a.id < b.id ? -1 : 1));
  const path = scenePaths(scene.definition.name).instances;
  return editFiles(open, new Map([[path, toCanonicalJsonLines(sorted)]]));
}

/** Places a new instance of an object in a scene. */
export function addInstance(
  open: OpenProject,
  sceneId: string,
  instance: Omit<Instance, "id">,
  id = createId(),
): OpenProject {
  const scene = sceneOf(open, sceneId);
  return setInstances(open, scene, [...scene.instances, { ...instance, id }]);
}

/** Moves instances to new places, given by instance ID. */
export function moveInstances(
  open: OpenProject,
  sceneId: string,
  places: ReadonlyMap<string, Point>,
): OpenProject {
  const scene = sceneOf(open, sceneId);
  let moved = false;
  const instances = scene.instances.map((instance) => {
    const place = places.get(instance.id);
    if (place === undefined || (place.x === instance.x && place.y === instance.y)) return instance;
    moved = true;
    return { ...instance, x: place.x, y: place.y };
  });
  return moved ? setInstances(open, scene, instances) : open;
}

/** Removes instances from a scene. */
export function removeInstances(
  open: OpenProject,
  sceneId: string,
  ids: ReadonlySet<string>,
): OpenProject {
  const scene = sceneOf(open, sceneId);
  const instances = scene.instances.filter(({ id }) => !ids.has(id));
  return instances.length === scene.instances.length ? open : setInstances(open, scene, instances);
}

function setLayers(
  open: OpenProject,
  { definition, instances }: ProjectScene,
  layers: readonly Layer[],
): OpenProject {
  const paths = scenePaths(definition.name);
  const known = new Set(layers.map(({ id }) => id));
  const kept = instances.filter(({ layerId }) => known.has(layerId));
  const changes = new Map([[paths.scene, toCanonicalJson({ ...definition, layers })]]);
  if (kept.length < instances.length) changes.set(paths.instances, toCanonicalJsonLines(kept));
  return editFiles(open, changes);
}

/** Adds an empty layer in front of the others. */
export function addLayer(
  open: OpenProject,
  sceneId: string,
  name: string,
  id = createId(),
): OpenProject {
  const scene = sceneOf(open, sceneId);
  return setLayers(open, scene, [...scene.definition.layers, { id, name, followsCamera: true }]);
}

/** Changes the name of a layer, or whether it follows the camera. */
export function changeLayer(
  open: OpenProject,
  sceneId: string,
  layerId: string,
  change: Partial<Omit<Layer, "id">>,
): OpenProject {
  const scene = sceneOf(open, sceneId);
  const { layers } = scene.definition;
  const before = layers.find(({ id }) => id === layerId);
  if (before === undefined) return open;
  const after = { ...before, ...change };
  if (after.name === before.name && after.followsCamera === before.followsCamera) return open;
  return setLayers(
    open,
    scene,
    layers.map((layer) => (layer === before ? after : layer)),
  );
}

/** Moves a layer one step to the front (`1`) or to the back (`-1`). */
export function moveLayer(
  open: OpenProject,
  sceneId: string,
  layerId: string,
  step: 1 | -1,
): OpenProject {
  const scene = sceneOf(open, sceneId);
  const layers = [...scene.definition.layers];
  const from = layers.findIndex(({ id }) => id === layerId);
  const layer = layers[from];
  const other = layers[from + step];
  if (layer === undefined || other === undefined) return open;
  layers[from] = other;
  layers[from + step] = layer;
  return setLayers(open, scene, layers);
}

/** Removes a layer and its instances. A scene keeps at least one layer. */
export function removeLayer(open: OpenProject, sceneId: string, layerId: string): OpenProject {
  const scene = sceneOf(open, sceneId);
  const layers = scene.definition.layers.filter(({ id }) => id !== layerId);
  if (layers.length === 0 || layers.length === scene.definition.layers.length) return open;
  return setLayers(open, scene, layers);
}
