/** The settings of the instance selected: its place, layer and size, and its own variables. */
import type { ObjectDefinition, ProjectScene, VariableValue } from "@fennec-wge/format";
import { For, Show } from "solid-js";
import type { OpenProject } from "./open-project.ts";
import { changeInstances, type InstanceChange, setInstanceVariable } from "./scene-edits.ts";
import { clampSide, type PlacedInstance } from "./scene-view.ts";

/** A field for a number. It shows the value kept, which may not be the one typed. */
function NumberField(props: {
  readonly label: string;
  readonly value: number;
  readonly onChange: (value: number) => void;
}) {
  return (
    <label>
      {props.label}
      <input
        type="number"
        step="any"
        value={props.value}
        onChange={(event) => {
          const input = event.currentTarget;
          if (Number.isFinite(input.valueAsNumber)) props.onChange(input.valueAsNumber + 0);
          input.value = String(props.value);
        }}
      />
    </label>
  );
}

export function InstancePanel(props: {
  readonly scene: ProjectScene;
  readonly shown: PlacedInstance;
  readonly object: ObjectDefinition | undefined;
  readonly busy: boolean;
  /** Makes an edit; false when it is refused. */
  readonly onEdit: (change: (open: OpenProject) => OpenProject) => boolean;
  /** The instance went to another layer. */
  readonly onLayer: (id: string, layerId: string) => void;
}) {
  const instance = () => props.shown.instance;
  const change = (values: InstanceChange) => {
    const changes = new Map([[instance().id, values]]);
    return props.onEdit((open) => changeInstances(open, props.scene.definition.id, changes));
  };
  const setVariable = (name: string, value: VariableValue | undefined) => {
    const before = instance();
    return props.onEdit((open) =>
      setInstanceVariable(open, props.scene.definition.id, before, name, value),
    );
  };
  const hasSize = () => props.shown.look.kind === "sprite" && props.shown.look.resize !== undefined;
  const variables = () => Object.keys(props.object?.variables ?? {}).sort();

  return (
    <fieldset class="instance" disabled={props.busy}>
      <legend>Selected: {props.object?.name}</legend>
      <NumberField label="X" value={props.shown.at.x} onChange={(x) => change({ x })} />
      <NumberField label="Y" value={props.shown.at.y} onChange={(y) => change({ y })} />
      <Show when={hasSize()}>
        <NumberField
          label="Width"
          value={props.shown.at.width}
          onChange={(width) => change({ width: clampSide(width), height: props.shown.at.height })}
        />
        <NumberField
          label="Height"
          value={props.shown.at.height}
          onChange={(height) => change({ width: props.shown.at.width, height: clampSide(height) })}
        />
        <button
          type="button"
          disabled={instance().width === undefined}
          onClick={() => change({ width: undefined, height: undefined })}
        >
          Use the picture's size
        </button>
      </Show>
      <label>
        Layer
        <select
          onChange={(event) => {
            const select = event.currentTarget;
            const layerId = select.value;
            const { onLayer } = props;
            const { id } = instance();
            // Once moved, the instance is not in the layer edited: this panel is gone.
            if (change({ layerId })) onLayer(id, layerId);
            else select.value = instance().layerId;
          }}
        >
          <For each={props.scene.definition.layers.toReversed()} keyed={(layer) => layer.id}>
            {(layer) => (
              <option value={layer().id} selected={layer().id === instance().layerId}>
                {layer().name}
              </option>
            )}
          </For>
        </select>
      </label>
      <For each={variables()}>
        {(name) => (
          <VariableField
            name={name}
            initial={props.object?.variables[name] ?? ""}
            own={instance().variables?.[name]}
            onChange={(value) => setVariable(name, value)}
          />
        )}
      </For>
    </fieldset>
  );
}

/** A variable: the value of the object, until the instance has its own. */
function VariableField(props: {
  readonly name: string;
  readonly initial: VariableValue;
  readonly own: VariableValue | undefined;
  /** Sets the instance's value, or goes back to the object's. False when it is refused. */
  readonly onChange: (value: VariableValue | undefined) => boolean;
}) {
  const value = () => props.own ?? props.initial;
  // A value like the object's changes nothing: the format leaves it out.
  const set = (next: VariableValue) => props.onChange(next === props.initial ? undefined : next);

  return (
    <div class="variable">
      <Show when={typeof props.initial === "number"}>
        <NumberField label={props.name} value={Number(value())} onChange={set} />
      </Show>
      <Show when={typeof props.initial === "string"}>
        <label>
          {props.name}
          <input
            type="text"
            value={String(value())}
            onChange={(event) => {
              const input = event.currentTarget;
              set(input.value);
              input.value = String(value());
            }}
          />
        </label>
      </Show>
      <Show when={typeof props.initial === "boolean"}>
        <label class="check">
          <input
            type="checkbox"
            checked={value() === true}
            onChange={(event) => {
              const input = event.currentTarget;
              set(input.checked);
              input.checked = value() === true;
            }}
          />
          {props.name}
        </label>
      </Show>
      <Show when={props.own !== undefined}>
        <button type="button" onClick={() => props.onChange(undefined)}>
          Reset {props.name} to {String(props.initial) || "empty"}
        </button>
      </Show>
    </div>
  );
}
