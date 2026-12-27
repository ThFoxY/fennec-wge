/**
 * What the scene editor remembers beside the project: the layer edited, the selection, the
 * view. None of it is saved (DESIGN.md, "Safe for teams").
 */
import type { Project, ProjectScene } from "@fennec-wge/format";
import type { Rectangle } from "@fennec-wge/runtime";
import { createMemo, createSignal } from "solid-js";
import type { OpenProject } from "./open-project.ts";
import { objectLooks, placeInstances, type Size, type View } from "./scene-view.ts";

/** What the app gives the scene editor. */
export interface SceneEditorProps {
  readonly project: Project;
  readonly images: ReadonlyMap<string, Blob>;
  readonly scene: ProjectScene;
  readonly busy: boolean;
  /** Opens the dialog that creates an object without an image. */
  readonly onNewObject: () => void;
  /** Opens the settings of an object. */
  readonly onEditObject: (objectId: string) => void;
  /** Makes an edit; false when it is refused. */
  readonly onEdit: (change: (open: OpenProject) => OpenProject) => boolean;
}

export const NOTHING_MOVED: ReadonlyMap<string, Partial<Rectangle>> = new Map();
export const NOTHING_SELECTED: ReadonlySet<string> = new Set();

/** Measures a text as the renderer draws it. */
function measureText(text: string, fontSize: number): Size {
  const context = document.createElement("canvas").getContext("2d");
  const lines = text.split("\n");
  if (context !== null) context.font = `${fontSize}px sans-serif`;
  const widths = lines.map((line) => context?.measureText(line).width ?? line.length * fontSize);
  return { width: Math.max(...widths), height: lines.length * fontSize * 1.2 };
}

export type SceneState = ReturnType<typeof createSceneState>;

/** Creates the state of one scene editor. */
export function createSceneState(props: SceneEditorProps) {
  const [layerId, setLayerId] = createSignal<string | undefined>(undefined);
  const [selection, setSelection] = createSignal(NOTHING_SELECTED);
  const [picked, setPlacing] = createSignal<string | undefined>(undefined);
  const [step, setStep] = createSignal(1);
  const [screen, setScreen] = createSignal<Size>({ width: 0, height: 0 });
  const [view, setView] = createSignal<View>({ x: 0, y: 0, zoom: 1 });
  /** Where a drag, or an arrow key held down, shows instances before it ends, and their size. */
  const [moved, setMoved] = createSignal<ReadonlyMap<string, Partial<Rectangle>>>(NOTHING_MOVED);

  const sceneId = () => props.scene.definition.id;
  const layer = createMemo(() => {
    const { layers } = props.scene.definition;
    const found =
      layers.find(({ id }) => id === layerId()) ??
      layers.findLast(({ followsCamera }) => followsCamera) ??
      layers[0];
    if (found === undefined) throw new Error("A scene has at least one layer");
    return found;
  });
  const objects = createMemo(() => new Map(props.project.objects.map((item) => [item.id, item])));
  /** The object being placed: one removed meanwhile no longer is. */
  const placing = createMemo(() => {
    const id = picked();
    return id !== undefined && objects().has(id) ? id : undefined;
  });
  const looks = createMemo(() => objectLooks(props.project, measureText));
  const placed = createMemo(() => placeInstances(props.scene, looks(), moved()));
  /** The instances of the layer, and those selected: an undo may have removed some. */
  const inLayer = createMemo(() =>
    props.scene.instances.filter((instance) => instance.layerId === layer().id),
  );
  const selected = createMemo(() => inLayer().filter(({ id }) => selection().has(id)));
  /** The instance selected, when there is only one, as it is shown: the one with settings. */
  const single = createMemo(() => {
    const [first, ...others] = selected();
    if (first === undefined || others.length > 0) return undefined;
    return placed().find(({ instance }) => instance.id === first.id);
  });

  return {
    sceneId,
    layer,
    objects,
    looks,
    placed,
    inLayer,
    selected,
    single,
    selection,
    setSelection,
    placing,
    setPlacing,
    step,
    setStep,
    screen,
    setScreen,
    view,
    setView,
    moved,
    setMoved,
    /** Edits another layer: what was selected is not in it. */
    pickLayer: (id: string) => {
      setLayerId(id);
      setSelection(NOTHING_SELECTED);
    },
  };
}
