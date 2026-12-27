/**
 * The dialog that imports an image or changes its settings, with a preview of its grid
 * (docs/adr/0048).
 */
import {
  IMAGE_FILTERING_MODES,
  type ImageFiltering,
  type ImageGrid,
  type ImageSettings,
  type ImageSize,
} from "@fennec-wge/format";
import { cellRegion } from "@fennec-wge/renderer";
import { createSignal, For, onSettled, Show, untrack } from "solid-js";
import { FormDialog } from "./form-dialog.tsx";
import { cellAt, changeGrid, fitGrid, gridError, imagePathError } from "./image-import.ts";

/** The image the dialog shows. */
export interface EditedImage {
  readonly path: string;
  /** True for an import, whose path can still change. */
  readonly isNew: boolean;
  readonly content: Blob;
  readonly size: ImageSize;
  readonly settings: ImageSettings;
}

const FILTERING_LABELS: Readonly<Record<ImageFiltering, string>> = {
  project: "As the project",
  smooth: "Smooth",
  pixel: "Pixel art",
};

const GRID_FIELDS = [
  ["cellWidth", "Cell width", 1],
  ["cellHeight", "Cell height", 1],
  ["offsetX", "Margin left", 0],
  ["offsetY", "Margin top", 0],
  ["spacingX", "Gap across", 0],
  ["spacingY", "Gap down", 0],
  ["columns", "Columns", 1],
  ["rows", "Rows", 1],
] as const;

const NEW_GRID: ImageGrid = {
  cellWidth: 32,
  cellHeight: 32,
  columns: 1,
  rows: 1,
  offsetX: 0,
  offsetY: 0,
  spacingX: 0,
  spacingY: 0,
};

/** Most cells drawn in the preview. */
const MAX_DRAWN_CELLS = 10_000;

export function ImageDialog(props: {
  readonly image: EditedImage;
  readonly taken: Iterable<string>;
  /** Why the last submit failed, or `""`. */
  readonly error: string;
  readonly onSubmit: (path: string, settings: ImageSettings) => void;
  readonly onClose: () => void;
}) {
  // The dialog is made anew for each image: it starts from it, then keeps its own values.
  const image = untrack(() => props.image);
  const taken = untrack(() => [...props.taken]);
  const [path, setPath] = createSignal(image.path);
  const [filtering, setFiltering] = createSignal<ImageFiltering>(image.settings.filtering);
  const [grid, setGrid] = createSignal<ImageGrid | null>(image.settings.grid);

  const pathError = () => (image.isNew ? imagePathError(path(), taken) : undefined);
  const cellsError = () => {
    const current = grid();
    return current === null ? undefined : gridError(current, image.size);
  };

  return (
    <FormDialog
      title={image.isNew ? "Import image" : image.path}
      submitLabel={image.isNew ? "Import" : "Apply"}
      submitDisabled={pathError() !== undefined || cellsError() !== undefined}
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => {
        if (pathError() === undefined && cellsError() === undefined) {
          props.onSubmit(path(), { filtering: filtering(), grid: grid() });
        }
      }}
    >
      <Preview image={image} grid={cellsError() === undefined ? grid() : null} />
      <Show when={image.isNew}>
        <label>
          Path in the project
          <input
            type="text"
            value={path()}
            aria-invalid={pathError() === undefined ? "false" : "true"}
            aria-describedby="path-error"
            onInput={(event) => setPath(event.currentTarget.value)}
          />
        </label>
        <p id="path-error" class="error">
          {pathError()}
        </p>
      </Show>
      <label>
        Filtering
        <select onChange={(event) => setFiltering(event.currentTarget.value as ImageFiltering)}>
          <For each={IMAGE_FILTERING_MODES}>
            {(mode) => (
              <option value={mode} selected={mode === image.settings.filtering}>
                {FILTERING_LABELS[mode]}
              </option>
            )}
          </For>
        </select>
      </label>
      <label class="check">
        <input
          type="checkbox"
          checked={grid() !== null}
          onChange={(event) =>
            setGrid(event.currentTarget.checked ? fitGrid(NEW_GRID, image.size) : null)
          }
        />
        Cut into a grid (sprite sheet or tileset)
      </label>
      <Show when={grid()}>
        {(current) => (
          <fieldset aria-describedby="grid-error">
            <legend>Grid, in pixels</legend>
            <For each={GRID_FIELDS}>
              {([key, label, min]) => (
                <label>
                  {label}
                  <input
                    type="number"
                    min={min}
                    required
                    value={Number.isNaN(current()[key]) ? "" : current()[key]}
                    onInput={(event) =>
                      setGrid(
                        changeGrid(current(), key, event.currentTarget.valueAsNumber, image.size),
                      )
                    }
                  />
                </label>
              )}
            </For>
          </fieldset>
        )}
      </Show>
      <p id="grid-error" class="error">
        {cellsError()}
      </p>
    </FormDialog>
  );
}

/** The image with the outline of each cell, or of one only. */
export function Preview(props: {
  readonly image: EditedImage;
  readonly grid: ImageGrid | null;
  readonly cell?: number;
  /** Called with the cell clicked. Give another way for the keyboard. */
  readonly onPickCell?: (cell: number) => void;
}) {
  let drawing: SVGSVGElement | undefined;
  const pickCell = (event: MouseEvent) => {
    const matrix = drawing?.getScreenCTM();
    if (props.grid === null || matrix === null || matrix === undefined) return;
    const { x, y } = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    const cell = cellAt(props.grid, x, y);
    if (cell !== undefined) props.onPickCell?.(cell);
  };
  const { content, size } = untrack(() => props.image);
  const url = URL.createObjectURL(content);
  onSettled(() => () => URL.revokeObjectURL(url));
  const cells = () => (props.grid === null ? 0 : props.grid.columns * props.grid.rows);
  const outlines = () => {
    const { grid } = props;
    if (grid === null) return "";
    const outline = (cell: number) => {
      const { x, y, width, height } = cellRegion(grid, cell);
      return `M${x} ${y}h${width}v${height}h${-width}z`;
    };
    if (props.cell !== undefined) return outline(props.cell);
    // shortcut: draws the first 10,000 cells, draw on a canvas when bigger grids need more.
    const drawn = Math.min(cells(), MAX_DRAWN_CELLS);
    return Array.from({ length: drawn }, (_, cell) => outline(cell)).join("");
  };
  return (
    <figure>
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: who gives onPickCell also gives fields for the keyboard. */}
      <svg
        role="img"
        aria-label="Preview of the image and its grid"
        viewBox={`0 0 ${size.width} ${size.height}`}
        class={props.onPickCell === undefined ? undefined : "pickable"}
        ref={(element) => {
          drawing = element;
        }}
        onClick={pickCell}
      >
        <image href={url} width={size.width} height={size.height} />
        <path d={outlines()} />
      </svg>
      <figcaption>
        {size.width} × {size.height} pixels, {cells() === 0 ? "no grid" : `${cells()} cells`}
      </figcaption>
    </figure>
  );
}
