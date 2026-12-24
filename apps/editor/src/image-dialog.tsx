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
import { fitGrid, gridError, imagePathError } from "./image-import.ts";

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
  readonly onSubmit: (path: string, settings: ImageSettings) => void;
  readonly onClose: () => void;
}) {
  // The dialog is made anew for each image: it starts from it, then keeps its own values.
  const image = untrack(() => props.image);
  const taken = untrack(() => [...props.taken]);
  const [path, setPath] = createSignal(image.path);
  const [filtering, setFiltering] = createSignal<ImageFiltering>(image.settings.filtering);
  const [grid, setGrid] = createSignal<ImageGrid | null>(image.settings.grid);
  let dialog: HTMLDialogElement | undefined;

  const pathError = () => (image.isNew ? imagePathError(path(), taken) : undefined);
  const cellsError = () => {
    const current = grid();
    return current === null ? undefined : gridError(current, image.size);
  };

  const changeGrid = (key: keyof ImageGrid, value: number) => {
    const current = grid();
    if (current === null) return;
    const next = { ...current, [key]: value };
    // The count follows the cells, until the user changes the count itself.
    setGrid(key === "columns" || key === "rows" ? next : fitGrid(next, image.size));
  };

  onSettled(() => dialog?.showModal());

  return (
    <dialog
      aria-labelledby="image-dialog-title"
      ref={(element) => {
        dialog = element;
      }}
      onClose={() => props.onClose()}
    >
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (pathError() === undefined && cellsError() === undefined) {
            props.onSubmit(path(), { filtering: filtering(), grid: grid() });
          }
        }}
      >
        <h2 id="image-dialog-title">{image.isNew ? "Import image" : image.path}</h2>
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
                      onInput={(event) => changeGrid(key, event.currentTarget.valueAsNumber)}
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
        <div class="buttons">
          <button type="button" onClick={() => dialog?.close()}>
            Cancel
          </button>
          <button
            type="submit"
            class="primary"
            disabled={pathError() !== undefined || cellsError() !== undefined}
          >
            {image.isNew ? "Import" : "Apply"}
          </button>
        </div>
      </form>
    </dialog>
  );
}

/** The image with the outline of each cell. */
function Preview(props: { readonly image: EditedImage; readonly grid: ImageGrid | null }) {
  const { content, size } = untrack(() => props.image);
  const url = URL.createObjectURL(content);
  onSettled(() => () => URL.revokeObjectURL(url));
  const cells = () => (props.grid === null ? 0 : props.grid.columns * props.grid.rows);
  const outlines = () => {
    const { grid } = props;
    if (grid === null) return "";
    // shortcut: draws the first 10,000 cells, draw on a canvas when bigger grids need more.
    return Array.from({ length: Math.min(cells(), MAX_DRAWN_CELLS) }, (_, cell) => {
      const { x, y, width, height } = cellRegion(grid, cell);
      return `M${x} ${y}h${width}v${height}h${-width}z`;
    }).join("");
  };
  return (
    <figure>
      <svg
        role="img"
        aria-label="Preview of the image and its grid"
        viewBox={`0 0 ${size.width} ${size.height}`}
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
