/** The field of a value of an event, in its place in the sentence. */
import type { EventLine } from "@fennec-wge/compiler";
import { For, onSettled, untrack } from "solid-js";
import { draftText, readLine, toDraft, type ValueField, valueIn, withValue } from "./event-line.ts";
import { choicesOf, type SheetContext } from "./event-members.ts";

const YES_OR_NO = { true: "yes", false: "no" } as const;

/** Changes one value of a line. */
export function ValueInPlace(props: {
  readonly line: EventLine;
  readonly field: ValueField;
  readonly context: SheetContext;
  /** Puts the line in place; false when it is refused. */
  readonly onChange: (line: () => EventLine) => boolean;
  readonly onClose: (keepsFocus: boolean) => void;
}) {
  const found = untrack(() => {
    const draft = toDraft(props.line, props.context);
    return draft && valueIn(draft, props.field, props.context);
  });
  const text = found?.value.text ?? "";
  const owner = untrack(() => {
    const draft = toDraft(props.line, props.context);
    const name = draft?.statement.kind === "member" ? draft.statement.owner : undefined;
    return props.context.objects.find((object) => object.name === name);
  });
  const choices = (() => {
    if (found === undefined) return undefined;
    if (found.parameter.type === "boolean" && Object.hasOwn(YES_OR_NO, text)) {
      return Object.entries(YES_OR_NO);
    }
    if (found.value.isCalculated) return undefined;
    const listed = choicesOf(found.parameter, owner);
    // A menu without the text of a disabled event would change it when it closes.
    return listed?.includes(text) ? listed.map((choice) => [choice, choice] as const) : undefined;
  })();
  let field: HTMLInputElement | HTMLSelectElement | undefined;
  let isDone = false;
  onSettled(() => {
    field?.focus();
    if (field instanceof HTMLInputElement) field.select();
  });
  const finish = (keepsFocus: boolean) => {
    // Closing takes the field away, which then loses the focus.
    if (isDone || field === undefined) return;
    const next = field.value;
    isDone = true;
    if (next !== text) {
      isDone = props.onChange(() => {
        const draft = toDraft(props.line, props.context);
        if (draft === undefined) return props.line;
        return readLine(draftText(withValue(draft, props.field, next)));
      });
    }
    // Refused: what was written stays, to correct it.
    if (isDone) props.onClose(keepsFocus);
  };
  const common = {
    "aria-label": found?.parameter.name ?? "Value",
    onBlur: () => finish(false),
    onKeyDown: (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        isDone = true;
        props.onClose(true);
      } else if (event.key === "Enter") {
        event.preventDefault();
        finish(true);
      }
    },
  };
  return choices === undefined ? (
    <input
      {...common}
      type="text"
      class="formula"
      spellcheck={false}
      autocomplete="off"
      size={Math.min(Math.max(text.length + 1, 4), 28)}
      value={text}
      ref={(element) => {
        field = element;
      }}
    />
  ) : (
    <select
      {...common}
      ref={(element) => {
        field = element;
      }}
    >
      <For each={choices}>
        {([value, label]) => (
          <option value={value} selected={value === text}>
            {label}
          </option>
        )}
      </For>
    </select>
  );
}
