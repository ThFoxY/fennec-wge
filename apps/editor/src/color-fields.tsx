/** The choice of a background and a text color, for a section or a comment. */
import type { SectionColors } from "@fennec-wge/compiler";
import { For, Show } from "solid-js";
import { contrastOf, MIN_CONTRAST } from "./event-colors.ts";

const BACKGROUNDS = [
  ["Blue", "#3d4a68"],
  ["Brown", "#6b5430"],
  ["Purple", "#6a4468"],
  ["Teal", "#2a4f55"],
  ["Green", "#3f5a3f"],
  ["Red", "#5a3b3e"],
  ["Gray", "#4a4b57"],
] as const;

const TEXTS = [
  ["Ivory", "#f4f2ea"],
  ["Light blue", "#c9d4f2"],
  ["Sand", "#ecd9bb"],
  ["Pink", "#e9cdea"],
  ["Cyan", "#bfe3e9"],
  ["Light green", "#c9e6cd"],
  ["Light red", "#f6c9ce"],
  ["White", "#ffffff"],
] as const;

/** Without a background, there is no text color either: both are those of the editor. */
export function ColorFields(props: {
  readonly colors: SectionColors | undefined;
  readonly onChange: (colors: SectionColors | undefined) => void;
}) {
  const text = () => props.colors?.text ?? TEXTS[0][1];
  const setBackground = (background: string) => props.onChange({ background, text: text() });
  const setText = (next: string) => {
    if (props.colors !== undefined) props.onChange({ ...props.colors, text: next });
  };
  return (
    <>
      <div class="on-one-line">
        <Swatches
          legend="Background"
          colors={BACKGROUNDS}
          color={props.colors?.background}
          onPick={setBackground}
          onNone={() => props.onChange(undefined)}
        />
        <Swatches
          legend="Text color"
          colors={TEXTS}
          color={props.colors && text()}
          disabled={props.colors === undefined}
          onPick={setText}
        />
      </div>
      <Show when={props.colors && contrastOf(props.colors) < MIN_CONTRAST}>
        <p role="status">These two colors are too close: the text will be hard to read.</p>
      </Show>
    </>
  );
}

function Swatches(props: {
  readonly legend: string;
  readonly colors: readonly (readonly [name: string, color: string])[];
  readonly color: string | undefined;
  readonly disabled?: boolean;
  readonly onPick: (color: string) => void;
  /** Adds the choice of no color. */
  readonly onNone?: () => void;
}) {
  const isOther = () =>
    props.color !== undefined && !props.colors.some(([, color]) => color === props.color);
  const Swatch = (swatch: {
    readonly name: string;
    readonly color?: string;
    readonly onPick: () => void;
  }) => (
    <label title={swatch.name}>
      <input
        class="unseen"
        type="radio"
        name={props.legend}
        aria-label={swatch.name}
        checked={props.color === swatch.color}
        onChange={() => swatch.onPick()}
      />
      <span class="swatch" style={{ "--back": swatch.color }} />
    </label>
  );
  return (
    <fieldset class="swatches colors" disabled={props.disabled ?? false}>
      <legend>{props.legend}</legend>
      <Show when={props.onNone}>
        {(none) => <Swatch name="No color" onPick={() => none()()} />}
      </Show>
      <For each={props.colors}>
        {([name, color]) => <Swatch name={name} color={color} onPick={() => props.onPick(color)} />}
      </For>
      <input
        type="color"
        class={isOther() ? "picked" : ""}
        aria-label={`${props.legend}: another color`}
        title="Another color"
        value={props.color ?? props.colors[0]?.[1] ?? ""}
        onInput={(event) => props.onPick(event.currentTarget.value)}
      />
    </fieldset>
  );
}
