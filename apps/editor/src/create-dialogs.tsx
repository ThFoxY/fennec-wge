/** The dialogs that create a project, and create or change a scene or an object. */
import {
  MAX_SIZE,
  type ProjectSettings,
  TEXTURE_FILTERING_MODES,
  type TextureFiltering,
} from "@fennec-wge/format";
import { MAX_FONT_SIZE, MAX_TEXT_LENGTH } from "@fennec-wge/plugins-core";
import { createSignal, For, Show, untrack } from "solid-js";
import {
  DEFAULT_BACKGROUND,
  type NewLabel,
  type NewObject,
  type NewScene,
  type PictureKind,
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

const KIND_LABELS: Readonly<Record<PictureKind, string>> = {
  active: "Active: an enemy, an item, anything that moves or changes",
  platform: "Platform character: runs and jumps with the keyboard",
  eightDirection: "Top-down character: walks in 8 directions with the keyboard",
  backdrop: "Backdrop: scenery that does not change",
  solid: "Solid ground: a backdrop that stops characters",
};

const LABEL_TYPES: Readonly<Record<NewLabel["type"], string>> = {
  "fennec.text": "Text",
  "fennec.counter": "Counter: a number, such as a score",
};

/** Font size of a new text, in game pixels. */
const DEFAULT_FONT_SIZE = 16;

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
  props: DialogProps<[scene: NewScene, isStart: boolean]> & {
    /** The size proposed for a new scene: the game's screen. */
    readonly size: { readonly width: number; readonly height: number };
    /** The scene to change; undefined for a new one. */
    readonly scene?: NewScene | undefined;
    /** Tells whether the game starts with the scene to change. */
    readonly isStart?: boolean;
    readonly onRemove?: () => unknown;
  },
) {
  // The dialog is made anew for each scene.
  const scene = untrack(() => props.scene);
  const wasStart = untrack(() => props.isStart === true);
  const { width, height } = scene ?? untrack(() => props.size);
  const [name, setName] = createSignal(scene?.name ?? "");
  const [size, setSize] = createSignal({ width, height });
  const [backgroundColor, setBackgroundColor] = createSignal(
    scene?.backgroundColor ?? DEFAULT_BACKGROUND,
  );
  const [isStart, setIsStart] = createSignal(wasStart);
  return (
    <FormDialog
      title={scene === undefined ? "New scene" : `Scene ${scene.name}`}
      submitLabel={scene === undefined ? "Create" : "Apply"}
      error={props.error}
      onClose={props.onClose}
      onRemove={props.onRemove}
      onSubmit={() =>
        props.onSubmit(
          { ...size(), name: name().trim(), backgroundColor: backgroundColor() },
          isStart(),
        )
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
      <Show when={scene !== undefined}>
        <label class="check">
          <input
            type="checkbox"
            checked={isStart()}
            // Another scene takes its place: a game always starts with one.
            disabled={wasStart}
            onInput={(event) => setIsStart(event.currentTarget.checked)}
          />
          The game starts with this scene
        </label>
      </Show>
    </FormDialog>
  );
}

/** Changes an object: its name, for now. */
export function ObjectSettingsDialog(
  props: DialogProps<[name: string]> & {
    readonly name: string;
    readonly onRemove: () => unknown;
  },
) {
  const before = untrack(() => props.name);
  const [name, setName] = createSignal(before);
  return (
    <FormDialog
      title={`Object ${before}`}
      submitLabel="Apply"
      error={props.error}
      onClose={props.onClose}
      onRemove={props.onRemove}
      onSubmit={() => props.onSubmit(name().trim())}
    >
      <NameField value={name()} onInput={setName} />
      <p>Events that use this object follow its new name.</p>
    </FormDialog>
  );
}

/** Creates an object that needs no image: a text or a number on the screen. */
export function LabelDialog(props: DialogProps<[label: NewLabel]>) {
  const [type, setType] = createSignal<NewLabel["type"]>("fennec.text");
  const [name, setName] = createSignal("");
  const [text, setText] = createSignal("");
  const [value, setValue] = createSignal(0);
  const [size, setSize] = createSignal(DEFAULT_FONT_SIZE);
  const [color, setColor] = createSignal("#ffffff");
  return (
    <FormDialog
      title="New text or counter"
      submitLabel="Create"
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => {
        const look = { name: name().trim(), size: size(), color: color() };
        const kind = type();
        return props.onSubmit(
          kind === "fennec.text"
            ? { ...look, type: kind, text: text() }
            : // Adding 0 turns -0, which the format does not write, into 0.
              { ...look, type: kind, value: value() + 0 },
        );
      }}
    >
      <label>
        Type
        <select onChange={(event) => setType(event.currentTarget.value as NewLabel["type"])}>
          <For each={Object.keys(LABEL_TYPES) as NewLabel["type"][]}>
            {(option) => <option value={option}>{LABEL_TYPES[option]}</option>}
          </For>
        </select>
      </label>
      <NameField value={name()} onInput={setName} />
      <Show
        when={type() === "fennec.text"}
        fallback={
          <label>
            Starting number
            <input
              type="number"
              required
              step="any"
              // Not the signal: writing it back would erase the "-" typed before a number.
              value={0}
              onInput={(event) => setValue(event.currentTarget.valueAsNumber)}
            />
          </label>
        }
      >
        <label>
          Text to show
          <textarea
            required
            rows={2}
            maxlength={MAX_TEXT_LENGTH}
            value={text()}
            onInput={(event) => setText(event.currentTarget.value)}
          />
        </label>
      </Show>
      <label>
        Font size, in pixels
        <input
          type="number"
          required
          min={1}
          max={MAX_FONT_SIZE}
          value={Number.isNaN(size()) ? "" : size()}
          onInput={(event) => setSize(event.currentTarget.valueAsNumber)}
        />
      </label>
      <label>
        Color
        <input
          type="color"
          value={color()}
          onInput={(event) => setColor(event.currentTarget.value)}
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
  const [kind, setKind] = createSignal<PictureKind>("active");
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
          kind: kind(),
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
        <select onChange={(event) => setKind(event.currentTarget.value as PictureKind)}>
          <For each={Object.keys(KIND_LABELS) as PictureKind[]}>
            {(option) => <option value={option}>{KIND_LABELS[option]}</option>}
          </For>
        </select>
      </label>
    </FormDialog>
  );
}
