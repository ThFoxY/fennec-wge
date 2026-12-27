/** The pictures of an object in its dialog: one drawn, and the choice of others. */
import { cellRegion } from "@fennec-wge/renderer";
import { createSignal, For, flush, onSettled, Show } from "solid-js";
import { type EditedImage, Preview } from "./image-dialog.tsx";
import type { PictureValue } from "./object-draft.ts";

/** Most cells chosen at once: a grid may have millions. */
const MAX_PICKED = 1000;

/** The images a dialog may show. */
export interface PictureSource {
  readonly images: readonly EditedImage[];
  /** What to say when there are none. */
  readonly emptyReason: string;
  /** The address of an image, for the page; undefined for one that cannot be shown. */
  readonly url: (path: string) => string | undefined;
}

/** Gives the images addresses, until the dialog goes. */
export function createPictureSource(
  images: readonly EditedImage[],
  emptyReason: string,
): PictureSource {
  const contents = new Map(images.map(({ path, content }) => [path, content]));
  const urls = new Map<string, string>();
  onSettled(() => () => {
    for (const url of urls.values()) URL.revokeObjectURL(url);
  });
  const url = (path: string) => {
    const content = contents.get(path);
    if (content !== undefined && !urls.has(path)) urls.set(path, URL.createObjectURL(content));
    return urls.get(path);
  };
  return { images, emptyReason, url };
}

export function describePicture({ image, cell }: PictureValue): string {
  return cell === undefined ? image : `${image}, cell ${cell}`;
}

/** Draws an image, or only one cell of it. */
export function Picture(props: {
  readonly source: PictureSource;
  readonly picture: PictureValue;
  readonly label: string;
}) {
  const region = () => {
    const image = props.source.images.find(({ path }) => path === props.picture.image);
    if (image === undefined) return undefined;
    const { grid } = image.settings;
    const { cell = 0 } = props.picture;
    const area = grid === null ? { x: 0, y: 0, ...image.size } : cellRegion(grid, cell);
    return { ...area, image };
  };
  return (
    <Show when={region()} fallback={<span>{props.label}</span>}>
      {(shown) => (
        <svg
          class="picture"
          role="img"
          aria-label={props.label}
          viewBox={`0 0 ${shown().width} ${shown().height}`}
        >
          {/* The inner one cuts off the cells beside. */}
          <svg
            aria-hidden="true"
            width={shown().width}
            height={shown().height}
            viewBox={`${shown().x} ${shown().y} ${shown().width} ${shown().height}`}
          >
            <image
              href={props.source.url(shown().image.path)}
              width={shown().image.size.width}
              height={shown().image.size.height}
            />
          </svg>
        </svg>
      )}
    </Show>
  );
}

/** Chooses an image and, when it has a grid, one cell or several in a row. */
export function PicturePicker(props: {
  readonly source: PictureSource;
  /** The image shown first; any when left out. */
  readonly first: string | undefined;
  /** Tells whether several cells may be chosen at once. */
  readonly several: boolean;
  readonly submitLabel: string;
  readonly onPick: (pictures: readonly PictureValue[]) => void;
}) {
  const [path, setPath] = createSignal<string | undefined>(undefined);
  const [cells, setCells] = createSignal({ from: 0, to: 0 });
  const image = () => {
    const { images } = props.source;
    const wanted = path() ?? props.first;
    return images.find((candidate) => candidate.path === wanted) ?? images[0];
  };
  const last = (shown: EditedImage) => {
    const { grid } = shown.settings;
    return grid === null ? 0 : grid.columns * grid.rows - 1;
  };
  const pick = (shown: EditedImage) => {
    if (shown.settings.grid === null) return props.onPick([{ image: shown.path }]);
    const clamp = (cell: number) => Math.min(Math.max(cell, 0), last(shown));
    const from = clamp(cells().from);
    // Backwards too: a jump played from its end to its start.
    const to = props.several ? clamp(cells().to) : from;
    const step = to < from ? -1 : 1;
    const length = Math.min(Math.abs(to - from) + 1, MAX_PICKED);
    props.onPick(
      Array.from({ length }, (_, index) => ({ image: shown.path, cell: from + index * step })),
    );
  };
  const setCell = (key: "from" | "to", input: HTMLInputElement) => {
    const cell = Math.round(input.valueAsNumber);
    if (Number.isFinite(cell)) setCells({ ...cells(), [key]: cell });
  };
  const cellField = (label: string, key: "from" | "to", shown: EditedImage) => (
    <label>
      {label}
      <input
        type="number"
        min={0}
        max={last(shown)}
        value={cells()[key]}
        onChange={(event) => setCell(key, event.currentTarget)}
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          // Enter would apply the dialog, without the cell typed.
          event.preventDefault();
          setCell(key, event.currentTarget);
          flush();
          pick(shown);
        }}
      />
    </label>
  );

  return (
    <Show when={image()} fallback={<p>{props.source.emptyReason}</p>}>
      {(shown) => (
        <div class="picker">
          <label>
            Image
            <select
              onChange={(event) => {
                setPath(event.currentTarget.value);
                setCells({ from: 0, to: 0 });
              }}
            >
              <For each={props.source.images}>
                {(option) => (
                  <option value={option.path} selected={option.path === shown().path}>
                    {option.path}
                  </option>
                )}
              </For>
            </select>
          </label>
          <Show when={shown()} keyed>
            {(current) => (
              <Preview
                image={current}
                grid={current.settings.grid}
                onPickCell={(cell) => props.onPick([{ image: current.path, cell }])}
              />
            )}
          </Show>
          <Show when={shown().settings.grid !== null}>
            <p>Click a cell to choose it, or give its number, from 0.</p>
            <div class="add-row">
              {cellField(props.several ? "From cell" : "Cell", "from", shown())}
              <Show when={props.several}>{cellField("To cell", "to", shown())}</Show>
            </div>
          </Show>
          <button type="button" onClick={() => pick(shown())}>
            {props.submitLabel}
          </button>
        </div>
      )}
    </Show>
  );
}
