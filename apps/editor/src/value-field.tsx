/** The fields of the line dialog that hold a value: a number, a text, an object, a choice. */
import { type EventSheetObject, formatObjectName } from "@fennec-wge/compiler";
import type { ParameterInfo } from "@fennec-wge/runtime";
import { createSignal, createUniqueId, For, onSettled, Show, untrack } from "solid-js";
import type { ValueDraft } from "./event-line.ts";
import { choicesOf, type SheetContext, valuesOf } from "./event-members.ts";
import { CheckField } from "./fields.tsx";

/** A field for a calculation, as events write it. */
export function FormulaField(props: {
  readonly label: string;
  readonly describedBy?: string | undefined;
  readonly value: string;
  readonly onChange: (text: string) => void;
}) {
  return (
    <label>
      {props.label}
      <input
        type="text"
        required
        class="formula"
        spellcheck={false}
        autocomplete="off"
        autocapitalize="off"
        aria-describedby={props.describedBy}
        value={props.value}
        onInput={(event) => props.onChange(event.currentTarget.value)}
      />
    </label>
  );
}

/** Puts a variable or a value in the formula that had the focus last, or in the first one. */
export function InsertField(props: {
  readonly context: SheetContext;
  readonly parameters: readonly string[];
}) {
  const [picked, setPicked] = createSignal("");
  let row: HTMLElement | undefined;
  let last: HTMLInputElement | undefined;
  onSettled(() => {
    const form = row?.closest("form");
    const remember = ({ target }: FocusEvent) => {
      if (target instanceof HTMLInputElement && target.matches(".formula")) last = target;
    };
    form?.addEventListener("focusin", remember);
    return () => form?.removeEventListener("focusin", remember);
  });
  const insert = () => {
    const form = row?.closest("form");
    const field = last?.isConnected ? last : form?.querySelector<HTMLInputElement>(".formula");
    if (!field || picked() === "") return;
    // A field untouched holds only its first value: take its place.
    const isFresh = field !== last;
    const [start, end] = isFresh
      ? [0, field.value.length]
      : [field.selectionStart ?? 0, field.selectionEnd ?? 0];
    field.setRangeText(picked(), start, end, "end");
    field.dispatchEvent(new InputEvent("input", { bubbles: true }));
    field.focus();
    // Inside the parentheses, when a value goes there.
    if (picked().endsWith("()")) return;
    const open = field.value.indexOf("(", start);
    const close = field.value.indexOf(")", start);
    if (open >= 0 && close > open + 1) field.setSelectionRange(open + 1, close);
  };
  return (
    <div
      class="add-row insert"
      ref={(element) => {
        row = element;
      }}
    >
      <label>
        Variable or value
        <select onChange={(event) => setPicked(event.currentTarget.value)}>
          <option value="">Choose…</option>
          <For each={valuesOf(props.context, props.parameters)}>
            {({ group, values }) => (
              <optgroup label={group}>
                <For each={values}>{(value) => <option value={value}>{value}</option>}</For>
              </optgroup>
            )}
          </For>
        </select>
      </label>
      <button type="button" onClick={insert}>
        Insert in the calculation
      </button>
    </div>
  );
}

/** Waits for a key, and gives its place or its character. */
function KeyButton(props: { readonly onKey: (event: KeyboardEvent) => void }) {
  const [waiting, setWaiting] = createSignal(false);
  return (
    <button
      type="button"
      aria-pressed={waiting() ? "true" : "false"}
      onClick={() => setWaiting(true)}
      onBlur={() => setWaiting(false)}
      onKeyDown={(event) => {
        if (!waiting()) return;
        event.preventDefault();
        setWaiting(false);
        props.onKey(event);
      }}
      // Space acts on a button when it is released: it would wait again.
      onKeyUp={(event) => event.preventDefault()}
    >
      {waiting() ? "Press the key now" : "Choose by pressing a key"}
    </button>
  );
}

const YES_OR_NO = /^(true|false)$/;

/** A value for a parameter of a condition, an action or a function. */
export function ValueField(props: {
  readonly parameter: ParameterInfo;
  /** The object the line is about, whose names some parameters take. */
  readonly owner: EventSheetObject | undefined;
  /** True for the keys of the keyboard, which can be pressed instead of written. */
  readonly isKey?: boolean;
  readonly context: SheetContext;
  readonly value: ValueDraft;
  readonly onChange: (value: ValueDraft) => void;
}) {
  const id = createUniqueId();
  const type = () => props.parameter.type;
  const [isCalculated, setCalculated] = createSignal(
    untrack(() =>
      props.parameter.type === "boolean"
        ? !YES_OR_NO.test(props.value.text)
        : props.parameter.type === "number" || props.value.isCalculated,
    ),
  );
  const choices = () => {
    const listed = choicesOf(props.parameter, props.owner);
    const { text } = props.value;
    return listed === undefined || listed.includes(text) ? listed : [text, ...listed];
  };
  const setText = (text: string) =>
    props.onChange({ isCalculated: type() !== "string" || isCalculated(), text });
  const switchTo = (calculated: boolean) => {
    const { text } = props.value;
    setCalculated(calculated);
    if (type() === "boolean") props.onChange({ isCalculated: true, text: "true" });
    else if (calculated) props.onChange({ isCalculated: true, text: JSON.stringify(text) });
    else props.onChange({ isCalculated: false, text: plainText(text) ?? choices()?.[0] ?? "" });
  };
  const description = () => (
    <Show when={props.parameter.description}>
      <p id={id} class="hint">
        {props.parameter.description}
      </p>
    </Show>
  );

  return (
    <div class="value-field">
      <Show when={type() === "object"}>
        <label>
          {props.parameter.name}
          <select aria-describedby={id} onChange={(event) => setText(event.currentTarget.value)}>
            <For each={props.context.objects}>
              {({ name }) => (
                <option
                  value={formatObjectName(name)}
                  selected={formatObjectName(name) === props.value.text}
                >
                  {name}
                </option>
              )}
            </For>
          </select>
        </label>
      </Show>
      <Show when={type() !== "object" && isCalculated()}>
        <FormulaField
          label={props.parameter.name}
          describedBy={id}
          value={props.value.text}
          onChange={setText}
        />
      </Show>
      <Show when={type() === "boolean" && !isCalculated()}>
        <label>
          {props.parameter.name}
          <select aria-describedby={id} onChange={(event) => setText(event.currentTarget.value)}>
            <option value="true" selected={props.value.text === "true"}>
              Yes
            </option>
            <option value="false" selected={props.value.text === "false"}>
              No
            </option>
          </select>
        </label>
      </Show>
      <Show when={type() === "string" && !isCalculated()}>
        <Show
          when={choices()}
          fallback={
            <label>
              {props.parameter.name}
              <textarea
                rows={1}
                aria-describedby={id}
                value={props.value.text}
                onInput={(event) => setText(event.currentTarget.value)}
              />
            </label>
          }
        >
          {(listed) => (
            <label>
              {props.parameter.name}
              <select
                aria-describedby={id}
                onChange={(event) => setText(event.currentTarget.value)}
              >
                <For each={listed()}>
                  {(choice) => (
                    <option value={choice} selected={choice === props.value.text}>
                      {choice}
                    </option>
                  )}
                </For>
              </select>
            </label>
          )}
        </Show>
        <Show when={props.isKey}>
          <KeyButton
            onKey={({ code, key }) => setText(props.parameter.name === "code" ? code : key)}
          />
        </Show>
      </Show>
      {description()}
      <Show when={type() === "string" || type() === "boolean"}>
        <CheckField
          label={`Calculate ${props.parameter.name}`}
          checked={isCalculated()}
          onChange={switchTo}
        />
      </Show>
    </div>
  );
}

/** The text a calculation is, when it is only that. */
function plainText(formula: string): string | undefined {
  try {
    const value: unknown = JSON.parse(formula);
    return typeof value === "string" ? value : undefined;
  } catch {
    return undefined;
  }
}
