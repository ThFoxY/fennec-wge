/** The variables of an object, of a scene or of the game, in a dialog. */
import type { Variables, VariableValue } from "@fennec-wge/format";
import { createSignal, For, flush, Show, untrack } from "solid-js";
import { CheckField, NumberField } from "./fields.tsx";
import { FormDialog } from "./form-dialog.tsx";
import { freeName, toRows, type VariableRow } from "./variable-rows.ts";

/** The types of variables, with their first value. */
const TYPES = { number: 0, string: "", boolean: false } as const;
const TYPE_LABELS = { number: "Number", string: "Text", boolean: "Yes or no" } as const;

export function VariableFields(props: {
  readonly rows: readonly VariableRow[];
  readonly onChange: (rows: readonly VariableRow[]) => void;
}) {
  let list: HTMLUListElement | undefined;
  let add: HTMLButtonElement | undefined;
  const change = (key: string, values: Partial<VariableRow>) => {
    props.onChange(props.rows.map((row) => (row.key === key ? { ...row, ...values } : row)));
    // The next change of the same event must start from this one.
    flush();
  };

  return (
    <fieldset class="rows">
      <legend>Variables ({props.rows.length})</legend>
      <ul
        ref={(element) => {
          list = element;
        }}
      >
        <For each={props.rows} keyed={(row) => row.key}>
          {(row) => (
            <li class="variable-row">
              <label>
                Name
                <input
                  type="text"
                  required
                  maxlength={64}
                  pattern="\p{L}[\p{L}\p{N}_]*"
                  title="A letter, then letters, digits or _"
                  value={row().name}
                  onInput={(event) => change(row().key, { name: event.currentTarget.value })}
                />
              </label>
              <label>
                Type
                <select
                  onChange={(event) =>
                    change(row().key, {
                      value: TYPES[event.currentTarget.value as keyof typeof TYPES],
                    })
                  }
                >
                  <For each={Object.keys(TYPES) as (keyof typeof TYPES)[]}>
                    {(type) => (
                      <option value={type} selected={typeof row().value === type}>
                        {TYPE_LABELS[type]}
                      </option>
                    )}
                  </For>
                </select>
              </label>
              <ValueField value={row().value} onChange={(value) => change(row().key, { value })} />
              <button
                type="button"
                aria-label={`Remove the variable ${row().name}`}
                onClick={() => {
                  props.onChange(props.rows.filter(({ key }) => key !== row().key));
                  flush();
                  add?.focus();
                }}
              >
                Remove
              </button>
            </li>
          )}
        </For>
      </ul>
      <button
        type="button"
        ref={(element) => {
          add = element;
        }}
        onClick={() => {
          const name = freeName(props.rows, "variable");
          const row = { key: crypto.randomUUID(), from: undefined, name, value: 0 };
          props.onChange([...props.rows, row]);
          flush();
          list?.querySelector<HTMLInputElement>("li:last-child input")?.select();
        }}
      >
        Add variable
      </button>
    </fieldset>
  );
}

function ValueField(props: {
  readonly value: VariableValue;
  readonly onChange: (value: VariableValue) => void;
}) {
  return (
    <div>
      <Show when={typeof props.value === "number"}>
        <NumberField label="Value" value={Number(props.value)} onChange={props.onChange} />
      </Show>
      <Show when={typeof props.value === "string"}>
        <label>
          Value
          <textarea
            rows={1}
            value={String(props.value)}
            onInput={(event) => props.onChange(event.currentTarget.value)}
          />
        </label>
      </Show>
      <Show when={typeof props.value === "boolean"}>
        <CheckField label="Yes" checked={props.value === true} onChange={props.onChange} />
      </Show>
    </div>
  );
}

/** The variables of the game: every scene shares them. */
export function GameVariablesDialog(props: {
  readonly variables: Variables;
  readonly error: string;
  readonly onSubmit: (rows: readonly VariableRow[]) => unknown;
  readonly onClose: () => void;
}) {
  const [rows, setRows] = createSignal<readonly VariableRow[]>(
    untrack(() => toRows(props.variables)),
  );
  return (
    <FormDialog
      title="Game variables"
      submitLabel="Apply"
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => props.onSubmit(rows())}
    >
      <p>Every scene shares them, and they keep their value from one scene to the next.</p>
      <VariableFields rows={rows()} onChange={setRows} />
    </FormDialog>
  );
}
