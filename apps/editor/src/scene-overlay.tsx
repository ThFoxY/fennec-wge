/** The lines drawn over a scene: its edge, the grid, the selection and the boxes. */
import type { Layer, ProjectScene } from "@fennec-wge/format";
import type { Rectangle } from "@fennec-wge/runtime";
import { For, Show } from "solid-js";
import type { Point } from "./scene-edits.ts";
import type { PlacedInstance, Size, View } from "./scene-view.ts";

/** Closest lines of the grid that are drawn, in screen pixels: closer ones hide the scene. */
const MIN_GRID_GAP = 6;

/** Side of a size handle, and its distance from the instance, in screen pixels. */
const HANDLE = 10;
const HANDLE_GAP = 2;

/** The edges and corners that change the size, with the pointer over each. */
const EDGES: readonly (Point & { readonly cursor: string })[] = [
  { x: -1, y: -1, cursor: "nwse-resize" },
  { x: 0, y: -1, cursor: "ns-resize" },
  { x: 1, y: -1, cursor: "nesw-resize" },
  { x: -1, y: 0, cursor: "ew-resize" },
  { x: 1, y: 0, cursor: "ew-resize" },
  { x: -1, y: 1, cursor: "nesw-resize" },
  { x: 0, y: 1, cursor: "ns-resize" },
  { x: 1, y: 1, cursor: "nwse-resize" },
];

export function SceneOverlay(props: {
  readonly scene: ProjectScene;
  /** Size of the game's screen. */
  readonly game: Size;
  /** The layer being edited. */
  readonly layer: Layer;
  readonly placed: readonly PlacedInstance[];
  readonly selection: ReadonlySet<string>;
  /** False when the renderer shows no picture: every instance gets a box. */
  readonly drawn: boolean;
  /** The instance whose size can be dragged. */
  readonly sizing: Rectangle | undefined;
  readonly view: View;
  readonly screen: Size;
  readonly step: number;
}) {
  /** One path for many rectangles: a level has thousands. */
  const outline = (rectangles: readonly Rectangle[]) => {
    const { x, y, zoom } = props.view;
    return rectangles
      .map((rectangle) => {
        const [left, top] = [(rectangle.x - x) * zoom, (rectangle.y - y) * zoom];
        const [width, height] = [rectangle.width * zoom, rectangle.height * zoom];
        // Out of sight. A place too far for SVG to read would also hide the rectangles after it.
        const isSeen =
          left <= props.screen.width &&
          top <= props.screen.height &&
          left + width >= 0 &&
          top + height >= 0;
        return isSeen ? `M${left} ${top}h${width}v${height}h${-width}z` : "";
      })
      .join("");
  };
  const edge = () => outline([{ x: 0, y: 0, ...sizeOf(props.scene.definition) }]);
  const boxes = () =>
    outline(
      props.placed
        .filter(({ look }) => !props.drawn || look.kind === "unknown")
        .map(({ at }) => at),
    );
  const selected = () =>
    outline(
      props.placed
        .filter(
          ({ instance }) => instance.layerId === props.layer.id && props.selection.has(instance.id),
        )
        .map(({ at }) => at),
    );
  const gap = () => props.step * props.view.zoom;
  /** Where a handle goes: around the instance, which must stay free to be dragged itself. */
  const handleAt = (start: number, side: number, edge: number) =>
    edge < 0
      ? start - HANDLE_GAP - HANDLE
      : edge > 0
        ? start + side + HANDLE_GAP
        : start + (side - HANDLE) / 2;

  return (
    <svg aria-hidden="true" data-drawn={props.drawn ? "true" : "false"}>
      <Show when={props.step > 1 && gap() >= MIN_GRID_GAP}>
        <pattern
          id="scene-grid"
          patternUnits="userSpaceOnUse"
          width={gap()}
          height={gap()}
          x={-props.view.x * props.view.zoom}
          y={-props.view.y * props.view.zoom}
        >
          <path class="grid-line" d={`M0 0H${gap()}M0 0V${gap()}`} />
        </pattern>
        <path class="grid" d={edge()} />
      </Show>
      <path
        class="outside"
        d={`M0 0H${props.screen.width}V${props.screen.height}H0z${edge()}`}
        fill-rule="evenodd"
      />
      <path class="edge" d={edge()} />
      <Show when={!props.layer.followsCamera}>
        <path class="game-screen" d={outline([{ x: 0, y: 0, ...sizeOf(props.game) }])} />
      </Show>
      <path class="boxes" d={boxes()} />
      <path class="selected" d={selected()} />
      <Show when={props.sizing}>
        {(at) => (
          <For each={EDGES}>
            {(edge) => (
              <rect
                class="handle"
                data-edge={`${edge.x} ${edge.y}`}
                style={{ cursor: edge.cursor }}
                width={HANDLE}
                height={HANDLE}
                x={handleAt(
                  (at().x - props.view.x) * props.view.zoom,
                  at().width * props.view.zoom,
                  edge.x,
                )}
                y={handleAt(
                  (at().y - props.view.y) * props.view.zoom,
                  at().height * props.view.zoom,
                  edge.y,
                )}
              />
            )}
          </For>
        )}
      </Show>
    </svg>
  );
}

function sizeOf({ width, height }: Size): Size {
  return { width, height };
}
