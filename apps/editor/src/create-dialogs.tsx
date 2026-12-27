/** The dialogs that create a project, a scene, and an object from an image. */
import {
  MAX_SIZE,
  type ProjectSettings,
  TEXTURE_FILTERING_MODES,
  type TextureFiltering,
} from "@fennec-wge/format";
import { createSignal, For, Show, untrack } from "solid-js";
import {
  DEFAULT_BACKGROUND,
  type NewObject,
  type NewScene,
  type PictureType,
  suggestObjectName,
} from "./create-project.ts";
import { FormDialog } from "./form-dialog.tsx";
import { type EditedImage, Preview } from "./image-dialog.tsx";

interface DialogProps<T extends unknown[]> {
  /** Why the last submit failed, or `""`. */
  readonly error: string;
  /** Creates it; the dialog closes when this gives `true`. */
  readonly onSubmit: (...values: T) => unknown;
  readonly onClose: () => void;
}

/** Largest side of the game's screen, in pixels. */
const MAX_RESOLUTION = 16_384;

/** Fits 1280 × 720 and 1920 × 1080 screens exactly, without blur. */
const DEFAULT_RESOLUTION = { width: 640, height: 360 };

const TEXTURE_LABELS: Readonly<Record<TextureFiltering, string>> = {
  pixel: "Pixel art: sharp pixels",
  smooth: "Smooth: drawings and photos",
};

const TYPE_LABELS: Readonly<Record<PictureType, string>> = {
  "fennec.active": "Active: a character, an enemy, an item",
  "fennec.backdrop": "Backdrop: scenery or ground that does not change",
};

function NameField(props: { readonly value: string; readonly onInput: (name: string) => void }) {
  return (
    <label>
      Name
      <input
        type="text"
        required
        maxlength={64}
        value={props.value}
        onInput={(event) => props.onInput(event.currentTarget.value)}
      />
    </label>
  );
}

function SizeFields(props: {
  readonly legend: string;
  readonly max: number;
  readonly size: { readonly width: number; readonly height: number };
  readonly onInput: (size: { width: number; height: number }) => void;
}) {
  return (
    <fieldset>
      <legend>{props.legend}</legend>
      <For each={["width", "height"] as const}>
        {(side) => (
          <label>
            {side === "width" ? "Width" : "Height"}
            <input
              type="number"
              required
              min={1}
              max={props.max}
              value={Number.isNaN(props.size[side]) ? "" : props.size[side]}
              onInput={(event) =>
                props.onInput({ ...props.size, [side]: event.currentTarget.valueAsNumber })
              }
            />
          </label>
        )}
      </For>
    </fieldset>
  );
}

export function ProjectDialog(
  props: DialogProps<[name: string, settings: ProjectSettings]> & {
    /** Tells whether a folder is picked next; otherwise saving downloads a zip. */
    readonly inFolder: boolean;
  },
) {
  const [name, setName] = createSignal("My Game");
  const [size, setSize] = createSignal(DEFAULT_RESOLUTION);
  const [filtering, setFiltering] = createSignal<TextureFiltering>("pixel");
  return (
    <FormDialog
      title="New project"
      submitLabel={props.inFolder ? "Pick a folder" : "Create"}
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => props.onSubmit(name().trim(), { ...size(), textureFiltering: filtering() })}
    >
      <NameField value={name()} onInput={setName} />
      <SizeFields
        legend="Size of the game's screen, in pixels"
        max={MAX_RESOLUTION}
        size={size()}
        onInput={setSize}
      />
      <label>
        Images
        <select onChange={(event) => setFiltering(event.currentTarget.value as TextureFiltering)}>
          <For each={TEXTURE_FILTERING_MODES}>
            {(mode) => (
              <option value={mode} selected={mode === "pixel"}>
                {TEXTURE_LABELS[mode]}
              </option>
            )}
          </For>
        </select>
      </label>
      <p>
        {props.inFolder
          ? "Next, pick or create an empty folder for the project. Nothing is written in it before you save."
          : "Saving downloads the project as a zip."}
      </p>
    </FormDialog>
  );
}

export function SceneDialog(
  props: DialogProps<[scene: NewScene]> & {
    /** The size proposed: the game's screen. */
    readonly size: { readonly width: number; readonly height: number };
  },
) {
  const [name, setName] = createSignal("");
  const [size, setSize] = createSignal(
    untrack(() => ({ width: props.size.width, height: props.size.height })),
  );
  const [backgroundColor, setBackgroundColor] = createSignal(DEFAULT_BACKGROUND);
  return (
    <FormDialog
      title="New scene"
      submitLabel="Create"
      error={props.error}
      onClose={props.onClose}
      onSubmit={() =>
        props.onSubmit({ ...size(), name: name().trim(), backgroundColor: backgroundColor() })
      }
    >
      <NameField value={name()} onInput={setName} />
      <SizeFields legend="Size, in pixels" max={MAX_SIZE} size={size()} onInput={setSize} />
      <label>
        Background color
        <input
          type="color"
          value={backgroundColor()}
          onInput={(event) => setBackgroundColor(event.currentTarget.value)}
        />
      </label>
    </FormDialog>
  );
}

export function ObjectDialog(
  props: DialogProps<[object: NewObject]> & { readonly image: EditedImage },
) {
  // The dialog is made anew for each image.
  const image = untrack(() => props.image);
  const { grid } = image.settings;
  const last = grid === null ? 0 : grid.columns * grid.rows - 1;
  const [name, setName] = createSignal(suggestObjectName(image.path));
  const [type, setType] = createSignal<PictureType>("fennec.active");
  const [cell, setCell] = createSignal(0);
  const isCell = () => Number.isInteger(cell()) && cell() >= 0 && cell() <= last;
  return (
    <FormDialog
      title={`New object from ${image.path}`}
      submitLabel="Create"
      error={props.error}
      onClose={props.onClose}
      onSubmit={() =>
        props.onSubmit({
          name: name().trim(),
          type: type(),
          image: image.path,
          cell: grid === null ? undefined : cell(),
        })
      }
    >
      <Preview image={image} grid={isCell() ? grid : null} cell={cell()} />
      <Show when={grid !== null}>
        <label>
          Cell, from 0 to {last}
          <input
            type="number"
            required
            min={0}
            max={last}
            value={Number.isNaN(cell()) ? "" : cell()}
            onInput={(event) => setCell(event.currentTarget.valueAsNumber)}
          />
        </label>
      </Show>
      <NameField value={name()} onInput={setName} />
      <label>
        Type
        <select onChange={(event) => setType(event.currentTarget.value as PictureType)}>
          <For each={Object.keys(TYPE_LABELS) as PictureType[]}>
            {(option) => <option value={option}>{TYPE_LABELS[option]}</option>}
          </For>
        </select>
      </label>
    </FormDialog>
  );
}
