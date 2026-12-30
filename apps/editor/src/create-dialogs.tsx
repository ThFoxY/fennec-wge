/** The dialogs that create a project, and create or change a scene or an object. */
import {
  MAX_SIZE,
  type ProjectSettings,
  type SceneDefinition,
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
import { NumberField } from "./fields.tsx";
import { FormDialog } from "./form-dialog.tsx";
import { type EditedImage, Preview } from "./image-dialog.tsx";
import { VariableFields } from "./variable-fields.tsx";
import { toRows, type VariableRow } from "./variable-rows.ts";

export interface DialogProps<T extends unknown[]> {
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

export function NameField(props: {
  readonly value: string;
  readonly onInput: (name: string) => void;
}) {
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
  props: DialogProps<[scene: NewScene, isStart: boolean, variables: readonly VariableRow[]]> & {
    /** The size proposed for a new scene: the game's screen. */
    readonly size: { readonly width: number; readonly height: number };
    /** The scene to change; undefined for a new one. */
    readonly scene?: SceneDefinition | undefined;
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
  const [variables, setVariables] = createSignal<readonly VariableRow[]>(
    toRows(scene?.variables ?? {}),
  );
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
          variables(),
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
            // Another scene takes its place: the game always starts with the first.
            disabled={wasStart}
            onInput={(event) => setIsStart(event.currentTarget.checked)}
          />
          The game starts with this scene
        </label>
        <VariableFields rows={variables()} onChange={setVariables} />
      </Show>
    </FormDialog>
  );
}

/** Creates an object that needs no image: a text or a number on the screen. */
export function LabelDialog(props: DialogProps<[label: NewLabel]>) {
  const [type, setType] = createSignal<NewLabel["type"]>("fennec.text");
  const [name, setName] = createSignal("");
  const [look, setLook] = createSignal({ text: "", value: 0, size: 16, color: "#ffffff" });
  return (
    <FormDialog
      title="New text or counter"
      submitLabel="Create"
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => {
        const { text, value, ...style } = look();
        const label = { ...style, name: name().trim() };
        const kind = type();
        return props.onSubmit(
          kind === "fennec.text" ? { ...label, type: kind, text } : { ...label, type: kind, value },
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
      <LabelFields
        isNew
        isText={type() === "fennec.text"}
        look={look()}
        onChange={(change) => setLook((now) => ({ ...now, ...change }))}
      />
    </FormDialog>
  );
}

/** What a Text or a Counter shows. */
export interface LabelLook {
  readonly text: string;
  readonly value: number;
  readonly size: number;
  readonly color: string;
}

export function LabelFields(props: {
  /** False for a Counter, which shows its `value` instead of its `text`. */
  readonly isText: boolean;
  readonly isNew?: boolean;
  readonly look: LabelLook;
  readonly onChange: (change: Partial<LabelLook>) => void;
}) {
  return (
    <>
      <Show
        when={props.isText}
        fallback={
          <NumberField
            label="Starting number"
            value={props.look.value}
            onChange={(value) => props.onChange({ value })}
          />
        }
      >
        <label>
          Text to show
          <textarea
            // An empty text cannot be seen in the scene; events may still fill one later.
            required={props.isNew === true}
            rows={2}
            maxlength={MAX_TEXT_LENGTH}
            value={props.look.text}
            onInput={(event) => props.onChange({ text: event.currentTarget.value })}
          />
        </label>
      </Show>
      <NumberField
        label="Font size, in pixels"
        min={1}
        max={MAX_FONT_SIZE}
        value={props.look.size}
        onChange={(size) => props.onChange({ size })}
      />
      <label>
        Color
        <input
          type="color"
          value={props.look.color}
          onInput={(event) => props.onChange({ color: event.currentTarget.value })}
        />
      </label>
    </>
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
