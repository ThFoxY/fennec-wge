/** The dialogs of the event editor for an event, a comment and the first line of a function. */
import type { EventNode } from "@fennec-wge/compiler";
import { createSignal, For, Show, untrack } from "solid-js";
import { type EventSettings, eventSettings } from "./event-edits.ts";
import { menuOf } from "./event-members.ts";
import { CheckField } from "./fields.tsx";
import { FormDialog } from "./form-dialog.tsx";

interface DialogProps<Value> {
  readonly error: string;
  readonly onSubmit: (value: Value) => boolean;
  readonly onRemove?: (() => boolean) | undefined;
  readonly onClose: () => void;
}

/** The name of an event, whether it runs, and its loop. */
export function EventDialog(
  props: DialogProps<EventSettings> & {
    readonly event: EventNode;
    /** Names of the objects an event can run for one by one. */
    readonly objects: readonly string[];
  },
) {
  const [settings, setSettings] = createSignal(untrack(() => eventSettings(props.event)));
  // A disabled event may name an object removed.
  const objects = untrack(() => {
    const { forEach } = settings();
    const { objects } = props;
    return menuOf(
      forEach === "" || objects.includes(forEach) ? objects : [forEach, ...objects],
      forEach,
    );
  });
  const change = (values: Partial<EventSettings>) => setSettings((now) => ({ ...now, ...values }));
  return (
    <FormDialog
      title="Event"
      submitLabel="Apply"
      error={props.error}
      onClose={props.onClose}
      onRemove={props.onRemove}
      onSubmit={() => props.onSubmit(settings())}
    >
      <label>
        Name, for you: the game does not use it
        <input
          type="text"
          value={settings().name}
          onInput={(event) => change({ name: event.currentTarget.value })}
        />
      </label>
      <label>
        Runs
        <select onChange={(event) => change({ forEach: event.currentTarget.value })}>
          <option value="" selected={settings().forEach === ""}>
            once, for all the instances together
          </option>
          <For each={objects}>
            {(name) => (
              <option value={name} selected={name === settings().forEach}>
                for each {name}, one by one
              </option>
            )}
          </For>
        </select>
      </label>
      <CheckField
        label="Disabled: neither this event nor those inside it run"
        checked={settings().disabled}
        onChange={(disabled) => change({ disabled })}
      />
    </FormDialog>
  );
}

/** The comment above a line or an event. */
export function CommentDialog(props: DialogProps<string> & { readonly text: string }) {
  const [text, setText] = createSignal(untrack(() => props.text));
  return (
    <FormDialog
      title="Comment"
      submitLabel="Apply"
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => props.onSubmit(text())}
    >
      <label>
        Text, empty to remove the comment
        <textarea rows={4} value={text()} onInput={(event) => setText(event.currentTarget.value)} />
      </label>
    </FormDialog>
  );
}

/** The first line of a function: its name, what it takes and what it gives. */
export function FunctionDialog(
  props: DialogProps<string> & { readonly header: string | undefined },
) {
  const [header, setHeader] = createSignal(untrack(() => props.header ?? ""));
  return (
    <FormDialog
      title={props.header === undefined ? "New function" : "Function"}
      submitLabel={props.header === undefined ? "Add" : "Apply"}
      error={props.error}
      onClose={props.onClose}
      onRemove={props.onRemove}
      onSubmit={() => props.onSubmit(header())}
    >
      <label>
        Name, and the values it takes
        <input
          type="text"
          required
          class="code"
          spellcheck={false}
          autocomplete="off"
          autocapitalize="off"
          aria-describedby="function-help"
          value={header()}
          onInput={(event) => setHeader(event.currentTarget.value)}
        />
      </label>
      <p id="function-help" class="hint">
        Such as <code>addScore(points: number)</code>. Types are number, string and boolean. A
        function that gives a value ends with its type: <code>half(n: number): number</code>.
      </p>
      <Show when={props.header !== undefined}>
        <p class="hint">Events that call it do not follow a new name: change them first.</p>
      </Show>
    </FormDialog>
  );
}
