/** The behaviors of an object, in its dialog: which ones it has, and their settings. */
import type { BehaviorDefinition, JsonValue } from "@fennec-wge/format";
import { CORE_BEHAVIOR_TYPES } from "@fennec-wge/plugins-core";
import { createSignal, For, flush, Show } from "solid-js";
import { newBehavior } from "./create-project.ts";
import { CheckField, NumberField } from "./fields.tsx";

const TYPE_LABELS: Readonly<Record<string, string>> = {
  "fennec.solid": "Solid: stops characters",
  "fennec.platform": "Platform: runs and jumps with the keyboard",
  "fennec.eight-direction": "8 directions: walks with the keyboard, seen from above",
};

const SETTING_LABELS: Readonly<Record<string, string>> = {
  maxSpeed: "Speed, in pixels per second",
  acceleration: "Speed gained each second",
  deceleration: "Speed lost each second when no key is held",
  defaultControls: "Moves with the arrow keys, or W, A, S and D",
  gravity: "Gravity: fall speed gained each second",
  jumpSpeed: "Jump speed, in pixels per second",
  maxFallSpeed: "Largest fall speed, in pixels per second",
};

/**
 * The settings of a behavior, with the defaults of its plugin for those it leaves out. The
 * plugin does not read the others: one it refuses must stay in its field, to be corrected.
 */
function settingsOf({ type, properties }: BehaviorDefinition): [string, JsonValue][] {
  const defaults = CORE_BEHAVIOR_TYPES.find((candidate) => candidate.type === type)?.parse(
    {},
    { images: new Map() },
  );
  return Object.entries({
    ...(defaults?.ok ? (defaults.properties as object) : null),
    ...properties,
  });
}

export function BehaviorFields(props: {
  readonly behaviors: readonly BehaviorDefinition[];
  readonly onChange: (behaviors: readonly BehaviorDefinition[]) => void;
}) {
  let group: HTMLFieldSetElement | undefined;
  const missing = () =>
    CORE_BEHAVIOR_TYPES.map(({ type }) => type).filter(
      (type) => !props.behaviors.some((behavior) => behavior.type === type),
    );
  const [picked, setPicked] = createSignal("");
  /** The behavior the menu shows: the one picked, until it is added. */
  const next = () => (missing().includes(picked()) ? picked() : missing()[0]);
  const set = (type: string, key: string, value: JsonValue) =>
    props.onChange(
      props.behaviors.map((behavior) =>
        behavior.type === type
          ? { ...behavior, properties: { ...behavior.properties, [key]: value } }
          : behavior,
      ),
    );

  return (
    <fieldset
      class="rows"
      tabindex={-1}
      ref={(element) => {
        group = element;
      }}
    >
      <legend>Behaviors ({props.behaviors.length})</legend>
      <For each={props.behaviors} keyed={(behavior) => behavior.type}>
        {(behavior) => (
          <fieldset>
            <legend>{TYPE_LABELS[behavior().type] ?? behavior().name}</legend>
            <For each={settingsOf(behavior())} keyed={([key]) => key}>
              {(setting) => (
                <SettingField
                  label={SETTING_LABELS[setting()[0]] ?? setting()[0]}
                  value={setting()[1]}
                  onChange={(value) => set(behavior().type, setting()[0], value)}
                />
              )}
            </For>
            <button
              type="button"
              aria-label={`Remove the behavior ${behavior().name}`}
              onClick={() => {
                props.onChange(props.behaviors.filter(({ type }) => type !== behavior().type));
                flush();
                group?.focus();
              }}
            >
              Remove
            </button>
          </fieldset>
        )}
      </For>
      <Show when={next()}>
        {(type) => (
          <div class="add-row">
            <label>
              Behavior to add
              <select onChange={(event) => setPicked(event.currentTarget.value)}>
                <For each={missing()}>
                  {(option) => (
                    <option value={option} selected={option === type()}>
                      {TYPE_LABELS[option] ?? option}
                    </option>
                  )}
                </For>
              </select>
            </label>
            <button
              type="button"
              onClick={() => {
                props.onChange([...props.behaviors, newBehavior(type())]);
                flush();
                group?.focus();
              }}
            >
              Add behavior
            </button>
          </div>
        )}
      </Show>
    </fieldset>
  );
}

function SettingField(props: {
  readonly label: string;
  readonly value: JsonValue;
  readonly onChange: (value: JsonValue) => void;
}) {
  return (
    <Show
      when={typeof props.value === "boolean"}
      fallback={
        <NumberField label={props.label} value={Number(props.value)} onChange={props.onChange} />
      }
    >
      <CheckField label={props.label} checked={props.value === true} onChange={props.onChange} />
    </Show>
  );
}
