/** The dialog that adds or changes a condition or an action, with menus or as text. */
import {
  type EventLine,
  type FunctionDeclarationNode,
  formatEventLine,
} from "@fennec-wge/compiler";
import { createSignal, flush, Show, untrack } from "solid-js";
import {
  canonicalLine,
  draftText,
  type LineDraft,
  readLine,
  type Statement,
  toDraft,
} from "./event-line.ts";
import type { SheetContext } from "./event-members.ts";
import { isCondition, toVisible } from "./event-tree.ts";
import { CheckField } from "./fields.tsx";
import { FormDialog } from "./form-dialog.tsx";
import { ProjectStorageError } from "./project-storage.ts";
import { Options, StatementFields, subjectOf } from "./statement-fields.tsx";
import { InsertField } from "./value-field.tsx";

export function LineDialog(props: {
  /** The line to change; undefined for a new one. */
  readonly line: EventLine | undefined;
  readonly isAction: boolean;
  /** What a new line starts from; nothing chosen when undefined. */
  readonly start?: Statement | undefined;
  /** True when a condition comes before: this one may be joined to it with or, or xor. */
  readonly canJoin: boolean;
  /** True for the first condition of a new event, which may have a name too. */
  readonly isNewEvent: boolean;
  /** The function the line is in, if any. */
  readonly inFunction: FunctionDeclarationNode | undefined;
  readonly context: SheetContext;
  readonly error: string;
  readonly onSubmit: (line: EventLine, name: string) => boolean;
  readonly onRemove: (() => boolean | Promise<boolean>) | undefined;
  readonly onClose: () => void;
}) {
  // The dialog is made anew for each line: what it starts from does not change.
  const { line, isAction, inFunction, context, start } = untrack(() => ({
    line: props.line,
    isAction: props.isAction,
    inFunction: props.inFunction,
    context: props.context,
    start: props.start,
  }));
  const kind = isAction ? "action" : "condition";
  const first: LineDraft = {
    keyword: isAction ? "do" : "when",
    isNegated: false,
    statement: start ?? { kind: "member", owner: "", member: "", values: [] },
  };
  const opened = line === undefined ? first : toDraft(line, context);
  const [draft, setDraft] = createSignal<LineDraft>(opened ?? first);
  const [asText, setAsText] = createSignal(opened === undefined);
  const [text, setText] = createSignal(line === undefined ? "" : formatEventLine(line));
  const [name, setName] = createSignal("");
  const [mistake, setMistake] = createSignal("");

  const statement = () => draft().statement;
  const toText = () => {
    const written = draftText(draft());
    setText(canonicalLine(written) ?? written);
    setMistake("");
    setAsText(true);
  };
  /** Reads the text of a line of the kind this dialog is for. */
  const readOwn = (written: string): EventLine => {
    const read = readLine(written);
    if (isCondition(read) !== isAction) return read;
    throw new ProjectStorageError(
      isAction ? "An action starts with do" : "A condition starts with when, or or xor",
    );
  };
  const toMenus = () => {
    try {
      const read = toDraft(readOwn(text()), context);
      if (read === undefined) {
        setMistake("Menus cannot show this line: a name in it is not in the project");
        return;
      }
      setDraft(read);
      setMistake("");
      setAsText(false);
    } catch (error) {
      setMistake(error instanceof Error ? error.message : String(error));
    }
  };
  const submit = () => {
    try {
      const read = readOwn(asText() ? text() : draftText(draft()));
      setMistake("");
      return props.onSubmit(read, name());
    } catch (error) {
      setMistake(error instanceof Error ? error.message : String(error));
      return false;
    }
  };

  return (
    <FormDialog
      title={line === undefined ? `New ${kind}` : isAction ? "Action" : "Condition"}
      submitLabel={line === undefined ? "Add" : "Apply"}
      error={mistake() || props.error}
      onClose={props.onClose}
      onRemove={props.onRemove}
      onSubmit={submit}
    >
      <Show
        when={!asText()}
        fallback={
          <label>
            Text of the line
            <input
              type="text"
              required
              class="code"
              spellcheck={false}
              autocomplete="off"
              autocapitalize="off"
              value={text()}
              onInput={(event) => setText(event.currentTarget.value)}
            />
          </label>
        }
      >
        <Show when={!isAction && props.canJoin}>
          <label>
            Joined to the condition above with
            <select
              onChange={(event) => {
                const keyword = event.currentTarget.value as "when" | "or" | "xor";
                setDraft((now) => ({ ...now, keyword }));
              }}
            >
              <Options
                of={{ when: "and", or: "or", xor: "xor: exactly one of them" }}
                value={draft().keyword}
              />
            </select>
          </label>
        </Show>
        <StatementFields
          statement={statement()}
          keyword={draft().keyword}
          inFunction={inFunction}
          context={context}
          onChange={(next) => {
            setDraft((now) => ({ ...now, statement: next }));
            flush();
          }}
        />
        <Show when={!isAction}>
          <CheckField
            label="Not: true when this is false"
            checked={draft().isNegated}
            onChange={(isNegated) => setDraft((now) => ({ ...now, isNegated }))}
          />
        </Show>
        <InsertField
          context={context}
          isNew={line === undefined}
          parameters={(inFunction?.parameters ?? []).map(({ name }) => name)}
        />
        <Show when={subjectOf(statement()) !== ""}>
          <p>
            In the file:{" "}
            <code>{toVisible(canonicalLine(draftText(draft())) ?? draftText(draft()))}</code>
          </p>
        </Show>
      </Show>
      <Show when={props.isNewEvent}>
        <label>
          Name of the event, if you want one
          <input
            type="text"
            value={name()}
            onInput={(event) => setName(event.currentTarget.value)}
          />
        </label>
      </Show>
      <button type="button" class="link" onClick={() => (asText() ? toMenus() : toText())}>
        {asText() ? "Edit with menus" : "Edit as text"}
      </button>
    </FormDialog>
  );
}
