/** A line of an event as a sentence, which can be selected, opened, and changed in place. */
import type { EventLine, ForEachNode } from "@fennec-wge/compiler";
import { createMemo, createSignal, For, flush, Show } from "solid-js";
import { toDraft, type ValueField, valueIn } from "./event-line.ts";
import { hasSpaceBefore, type Part, type Phrase, phraseOf } from "./event-phrases.ts";
import { pathKey } from "./event-rows.ts";
import type { Path } from "./event-tree.ts";
import { type EventView, ObjectPicture, rowEvents } from "./event-view.tsx";
import { Icon } from "./icon.tsx";
import { ValueInPlace } from "./value-in-place.tsx";

const toField = (key: string): ValueField =>
  key === "left" || key === "right" || key === "value" ? key : Number(key);
const fieldOf = (part: Part): ValueField | undefined =>
  part.kind === "value" ? part.field : undefined;
/** An edit reads the whole sheet again: most sentences stay the same, and so does the page. */
const isSamePhrase = (one: Phrase, other: Phrase): boolean =>
  JSON.stringify(one) === JSON.stringify(other);

/** A condition, an action or a loop. */
export function PhraseRow(props: {
  readonly line: EventLine | ForEachNode;
  readonly path: Path;
  /** What joins a condition to those above. */
  readonly word?: "and" | "or" | undefined;
  readonly view: EventView;
}) {
  const [field, setField] = createSignal<ValueField | undefined>(undefined);
  let row: HTMLElement | undefined;
  const phrase = createMemo(() => phraseOf(props.line, props.view.context()), {
    equals: isSamePhrase,
  });
  const isNegated = () => "negated" in props.line && props.line.negated;

  /** Shows the field of a value; false when it takes the dialog. */
  const edit = (wanted: ValueField): boolean => {
    const { line } = props;
    if (props.view.busy() || line.kind === "forEach") return false;
    const draft = toDraft(line, props.view.context());
    const found = draft && valueIn(draft, wanted, props.view.context());
    // A field of one line would lose the others.
    if (found === undefined || found.value.text.includes("\n")) return false;
    setField(wanted);
    return true;
  };
  /** Changes the value under the pointer in its place, or opens the dialog of the line. */
  const open = (target: EventTarget | null) => {
    const value = target instanceof Element && target.closest<HTMLElement>("[data-field]");
    const key = value instanceof HTMLElement ? value.dataset["field"] : undefined;
    if (key === undefined || !edit(toField(key))) props.view.open(props.path);
  };

  const show = (part: Part) => {
    const own = fieldOf(part);
    switch (part.kind) {
      case "object":
        return <ObjectPicture name={part.name} view={props.view} />;
      case "text":
        return part.text;
      case "code":
        return <span class="code">{part.text}</span>;
      case "value":
        return (
          <Show
            when={own !== undefined && field() === own ? { own } : undefined}
            fallback={
              <span class="value" data-field={own === undefined ? undefined : String(own)}>
                {part.text}
              </span>
            }
          >
            {(now) => (
              <ValueInPlace
                line={props.line as EventLine}
                field={now().own}
                context={props.view.context()}
                onChange={(line) => props.view.replace(props.path, line)}
                onClose={(keepsFocus) => {
                  setField(undefined);
                  flush();
                  if (keepsFocus) row?.focus();
                }}
              />
            )}
          </Show>
        );
    }
  };
  const Sentence = () => (
    <>
      <Show when={props.word}>
        <span class="word">{props.word}</span>{" "}
      </Show>
      <Show when={isNegated()}>
        <span class="word not">not</span>{" "}
      </Show>
      <Show when={phrase().parts[0]?.kind !== "object"}>
        <Icon name={phrase().icon} />
      </Show>
      <For each={phrase().parts}>
        {(part) => (
          <>
            {hasSpaceBefore(part) ? " " : ""}
            {show(part)}
          </>
        )}
      </For>
    </>
  );

  return (
    <Show
      when={field() === undefined}
      fallback={
        <span class="event-row line" data-path={pathKey(props.path)}>
          <Sentence />
        </span>
      }
    >
      <button
        type="button"
        class="event-row line"
        data-path={pathKey(props.path)}
        aria-current={props.view.selected() === pathKey(props.path) ? "true" : undefined}
        ref={(element) => {
          row = element;
        }}
        {...rowEvents(() => props.path, props.view, open)}
        onKeyDown={(event) => {
          if (event.key !== "F2") return;
          const first = phrase()
            .parts.map(fieldOf)
            .find((candidate) => candidate !== undefined);
          if (first !== undefined) edit(first);
        }}
      >
        <Sentence />
      </button>
    </Show>
  );
}
