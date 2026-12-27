/**
 * What the pointer and the keyboard do in the scene editor. A drag, or an arrow key held down,
 * is one edit, made when it ends.
 */
import { createId } from "@fennec-wge/format";
import type { Rectangle } from "@fennec-wge/runtime";
import { addInstance, changeInstances, type Point, removeInstances } from "./scene-edits.ts";
import {
  NOTHING_MOVED,
  NOTHING_SELECTED,
  type SceneEditorProps,
  type SceneState,
} from "./scene-state.ts";
import { fitView, instanceAt, resized, snap, toScene, zoomAt } from "./scene-view.ts";

/** How far the pointer goes before a click becomes a drag, in screen pixels. */
const DRAG_START = 3;
/** How far an arrow key moves the view, in screen pixels. */
const KEY_PAN = 48;
const ZOOM_STEP = 1.5;

const ARROWS: Readonly<Record<string, Point>> = {
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
};

/** What the pointer does until it is released. */
interface Drag {
  readonly pointerId: number;
  /** Where it began, on the screen and in the scene. */
  readonly from: Point;
  readonly origin: Point;
  /**
   * Where the instance under the pointer was: it is the one that follows the grid. None when
   * the drag moves the view.
   */
  readonly grabbed: Point | undefined;
  /** The size handle dragged, and the rectangle it changes. */
  readonly sizing?: { readonly edge: Point; readonly from: Rectangle };
  /** True once it is more than a click. */
  far: boolean;
}

/** The edge or corner a size handle of the overlay is for, from its `data-edge`. */
function edgeOf(target: EventTarget | null): Point | undefined {
  const edge = target instanceof SVGElement ? target.dataset["edge"] : undefined;
  if (edge === undefined) return undefined;
  const [x = 0, y = 0] = edge.split(" ").map(Number);
  return { x, y };
}

/** Creates the handlers of a scene shown in `area`. */
export function createSceneGestures(
  props: SceneEditorProps,
  state: SceneState,
  area: () => HTMLElement | undefined,
) {
  const { sceneId, layer, looks, placed, selected, selection, setSelection } = state;
  const { placing, setPlacing, step, screen, view, setView, moved, setMoved } = state;
  let drag: Drag | undefined;

  const pointOf = (event: MouseEvent): Point => {
    const box = area()?.getBoundingClientRect();
    return { x: event.clientX - (box?.left ?? 0), y: event.clientY - (box?.top ?? 0) };
  };
  const center = (): Point => ({ x: screen().width / 2, y: screen().height / 2 });

  /** Ends a move or a change of size: what was shown becomes one edit. */
  const commitMove = () => {
    const places = moved();
    if (places.size === 0) return;
    props.onEdit((open) => changeInstances(open, sceneId(), places));
    setMoved(NOTHING_MOVED);
  };

  const place = (at: Point) => {
    const objectId = placing();
    const look = objectId === undefined ? undefined : looks().get(objectId);
    if (objectId === undefined || look === undefined) return;
    const point = toScene(view(), at);
    // In the grid cell under the pointer; without a grid, centered on it.
    const corner = (value: number, side: number) =>
      step() > 1 ? Math.floor(value / step()) * step() + 0 : snap(value - side / 2, 1);
    const instance = {
      objectId,
      layerId: layer().id,
      x: corner(point.x, look.width),
      y: corner(point.y, look.height),
    };
    const id = createId();
    if (props.onEdit((open) => addInstance(open, sceneId(), instance, id))) {
      setSelection(new Set([id]));
    }
  };

  const remove = () => {
    const ids = new Set(selected().map(({ id }) => id));
    if (ids.size > 0) props.onEdit((open) => removeInstances(open, sceneId(), ids));
  };

  const onPointerDown = (event: PointerEvent) => {
    if (props.busy || drag !== undefined || (event.button !== 0 && event.button !== 1)) return;
    // Ends what is typed in a field first: it belongs to what is selected now.
    area()?.focus({ preventScroll: true });
    commitMove();
    const from = pointOf(event);
    const origin = toScene(view(), from);
    const start = { pointerId: event.pointerId, from, origin, grabbed: undefined, far: false };
    area()?.setPointerCapture(event.pointerId);
    if (event.button === 1) {
      // Without this, the browser starts its own scrolling.
      event.preventDefault();
      drag = { ...start, far: true };
      return;
    }
    if (placing() !== undefined) {
      place(from);
      return;
    }
    const edge = edgeOf(event.target);
    const shown = state.single();
    if (edge !== undefined && shown !== undefined) {
      drag = { ...start, grabbed: shown.at, sizing: { edge, from: shown.at } };
      return;
    }
    const hit = instanceAt(placed(), layer().id, origin)?.instance;
    if (hit === undefined) {
      drag = start;
    } else if (event.shiftKey || event.ctrlKey || event.metaKey) {
      const ids = new Set(selection());
      if (!ids.delete(hit.id)) ids.add(hit.id);
      setSelection(ids);
    } else {
      if (!selection().has(hit.id)) setSelection(new Set([hit.id]));
      drag = { ...start, grabbed: hit };
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (drag?.pointerId !== event.pointerId) return;
    const at = pointOf(event);
    const { from, origin, grabbed } = drag;
    if (!drag.far && Math.hypot(at.x - from.x, at.y - from.y) < DRAG_START) return;
    drag.far = true;
    // What was under the pointer stays under it, even when the view moves meanwhile.
    if (grabbed === undefined) {
      const { zoom: scale } = view();
      setView({ zoom: scale, x: origin.x - at.x / scale, y: origin.y - at.y / scale });
      return;
    }
    const now = toScene(view(), at);
    const { sizing } = drag;
    const [first] = selected();
    if (sizing !== undefined && first !== undefined) {
      const by = { x: now.x - origin.x, y: now.y - origin.y };
      const next = resized(sizing.from, sizing.edge, by, step());
      const { width, height } = sizing.from;
      // Back at its size: it must not get one of its own.
      const same = next.width === width && next.height === height;
      setMoved(same ? NOTHING_MOVED : new Map([[first.id, next]]));
      return;
    }
    moveSelected({
      x: snap(grabbed.x + now.x - origin.x, step()) - grabbed.x,
      y: snap(grabbed.y + now.y - origin.y, step()) - grabbed.y,
    });
  };

  /** Shows the selected instances away from where they are. */
  const moveSelected = (by: Point) => {
    setMoved(new Map(selected().map(({ id, x, y }) => [id, { x: x + by.x, y: y + by.y }])));
  };

  const onPointerUp = (event: PointerEvent) => {
    if (drag?.pointerId !== event.pointerId) return;
    if (drag.grabbed !== undefined) commitMove();
    // A click beside every instance.
    else if (!drag.far) setSelection(NOTHING_SELECTED);
    drag = undefined;
  };

  const cancelDrag = () => {
    drag = undefined;
    setMoved(NOTHING_MOVED);
  };

  const onWheel = (event: WheelEvent) => {
    event.preventDefault();
    // Firefox counts in lines, about 16 pixels each.
    const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? 16 : 1;
    if (event.ctrlKey || event.metaKey) {
      setView(zoomAt(view(), pointOf(event), Math.exp(-event.deltaY * unit * 0.003)));
      return;
    }
    const { x, y, zoom } = view();
    setView({
      zoom,
      x: x + (event.deltaX * unit) / zoom,
      y: y + (event.deltaY * unit) / zoom,
    });
  };

  const zoom = (factor: number) => setView(zoomAt(view(), center(), factor));
  const fit = () => setView(fitView(props.scene.definition, screen()));

  /** What each key does in the scene; true when it did something. */
  const onKey = (event: KeyboardEvent): boolean => {
    if (event.ctrlKey || event.metaKey || event.altKey) {
      // A shortcut such as undo, which the app handles next: it must not meet half a move.
      if (event.key.length === 1 && drag !== undefined) cancelDrag();
      else if (event.key.length === 1) commitMove();
      return false;
    }
    const arrow = ARROWS[event.key];
    if (arrow !== undefined) {
      if (selected().length === 0) {
        const { x, y, zoom: scale } = view();
        setView({
          zoom: scale,
          x: x + (arrow.x * KEY_PAN) / scale,
          y: y + (arrow.y * KEY_PAN) / scale,
        });
      } else if (drag === undefined && !props.busy) {
        // Shift moves by one pixel, whatever the grid.
        const by = event.shiftKey ? 1 : step();
        const [first] = selected();
        if (first === undefined) return false;
        const { x, y } = { ...first, ...moved().get(first.id) };
        moveSelected({ x: x - first.x + arrow.x * by, y: y - first.y + arrow.y * by });
      }
      return true;
    }
    switch (event.key) {
      case "Enter":
        // Held down, it would stack copies in one place.
        if (!event.repeat) place(center());
        return placing() !== undefined;
      case "Delete":
      case "Backspace":
        if (drag === undefined) remove();
        return true;
      case "Escape":
        if (drag !== undefined || moved().size > 0) cancelDrag();
        else if (placing() !== undefined) setPlacing(undefined);
        else setSelection(NOTHING_SELECTED);
        return true;
      case "+":
      case "=":
        zoom(ZOOM_STEP);
        return true;
      case "-":
        zoom(1 / ZOOM_STEP);
        return true;
      case "0":
        fit();
        return true;
      default:
        return false;
    }
  };

  return {
    zoomIn: () => zoom(ZOOM_STEP),
    zoomOut: () => zoom(1 / ZOOM_STEP),
    fit,
    remove,
    onWheel,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onPointerCancel: (event: PointerEvent) => {
      if (drag?.pointerId === event.pointerId) cancelDrag();
    },
    onKeyDown: (event: KeyboardEvent) => {
      if (onKey(event)) event.preventDefault();
    },
    onKeyUp: (event: KeyboardEvent) => {
      if (ARROWS[event.key] !== undefined && drag === undefined) commitMove();
    },
    onBlur: () => {
      if (drag === undefined) commitMove();
    },
  };
}
