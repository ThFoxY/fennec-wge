/** The dialogs of the event editor for an event, a comment and the first line of a function. */
import {
  type EventNode,
  SECTION_ICONS,
  type SectionColors,
  type SectionNode,
} from "@fennec-wge/compiler";
import { createSignal, For, Show, untrack } from "solid-js";
import { ColorFields } from "./color-fields.tsx";
import { NameField } from "./create-dialogs.tsx";
import { colorStyle, joinComment, splitComment } from "./event-colors.ts";
import { type EventSettings, eventSettings } from "./event-edits.ts";
import { menuOf } from "./event-members.ts";
import { CheckField } from "./fields.tsx";
import { FormDialog } from "./form-dialog.tsx";
import { Icon } from "./icon.tsx";
import type { SectionSettings } from "./section-edits.ts";
import { SectionIcon } from "./section-icon.tsx";

interface DialogProps<Value> {
  readonly error: string;
  readonly onSubmit: (value: Value) => boolean;
  readonly onRemove?: (() => boolean | Promise<boolean>) | undefined;
  readonly onClose: () => void;
}

/** A choice of section: its key, and its name after those it is in. */
export interface SectionChoice {
  readonly key: string;
  readonly name: string;
}

/** Chooses a section of the sheet, or none. */
function SectionField(props: {
  readonly label: string;
  readonly sections: readonly SectionChoice[];
  readonly section: string;
  readonly onPick: (key: string) => void;
}) {
  return (
    <label>
      {props.label}
      <select onChange={(event) => props.onPick(event.currentTarget.value)}>
        <For each={[{ key: "", name: "Top level" }, ...props.sections]}>
          {({ key, name }) => (
            <option value={key} selected={key === props.section}>
              {name}
            </option>
          )}
        </For>
      </select>
    </label>
  );
}

/** The name of an event, its section, whether it runs, and its loop. */
export function EventDialog(
  props: Omit<DialogProps<EventSettings>, "onSubmit"> & {
    readonly onSubmit: (settings: EventSettings, section: string) => boolean;
    /** The sections it can go in; none for an event inside another. */
    readonly sections: readonly SectionChoice[];
    /** Key of the section it is in; `""` for none. */
    readonly section: string;
    readonly event: EventNode;
    /** Names of the objects an event can run for one by one. */
    readonly objects: readonly string[];
  },
) {
  const [settings, setSettings] = createSignal(untrack(() => eventSettings(props.event)));
  const [section, setSection] = createSignal(untrack(() => props.section));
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
      onSubmit={() => props.onSubmit(settings(), section())}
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
      <Show when={props.sections.length > 0}>
        <SectionField
          label="Section"
          sections={props.sections}
          section={section()}
          onPick={setSection}
        />
      </Show>
      <CheckField
        label="Disabled: neither this event nor those inside it run"
        checked={settings().disabled}
        onChange={(disabled) => change({ disabled })}
      />
    </FormDialog>
  );
}

/** The name, the icon and the colors of a section. */
export function SectionDialog(
  props: Omit<DialogProps<SectionSettings>, "onSubmit"> & {
    /** The section to change; undefined for a new one. */
    readonly section: SectionNode | undefined;
    /** The sections it can go in, and the one it is in. */
    readonly sections: readonly SectionChoice[];
    readonly inside: string;
    readonly onSubmit: (settings: SectionSettings, inside: string) => boolean;
  },
) {
  const { section, start } = untrack(() => ({ section: props.section, start: props.inside }));
  const [name, setName] = createSignal(section?.name ?? "");
  const [icon, setIcon] = createSignal(section?.icon?.name);
  const [colors, setColors] = createSignal<SectionColors | undefined>(section?.colors);
  const [inside, setInside] = createSignal(start);
  const Choice = (choice: { readonly name: string | undefined }) => (
    <label title={choice.name ?? "No icon"}>
      <input
        class="unseen"
        type="radio"
        name="section-icon"
        aria-label={choice.name?.replaceAll("-", " ") ?? "No icon"}
        checked={icon() === choice.name}
        onChange={() => setIcon(() => choice.name)}
      />
      <Show when={choice.name} fallback={<Icon name="square-dashed" />}>
        <SectionIcon name={choice.name} />
      </Show>
    </label>
  );
  return (
    <FormDialog
      class="wide"
      title={section === undefined ? "New section" : "Section"}
      submitLabel={section === undefined ? "Create" : "Apply"}
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => props.onSubmit({ name: name(), icon: icon(), colors: colors() }, inside())}
    >
      <div class="on-one-line">
        <NameField value={name()} onInput={setName} />
        <SectionField
          label="Inside"
          sections={props.sections}
          section={inside()}
          onPick={setInside}
        />
      </div>
      <fieldset class="swatches icons">
        <legend>Icon</legend>
        <Choice name={undefined} />
        <For each={SECTION_ICONS}>{(choice) => <Choice name={choice} />}</For>
      </fieldset>
      <ColorFields colors={colors()} onChange={setColors} />
      <p class={`section-preview ${colors() ? "colored" : ""}`} style={colorStyle(colors())}>
        <SectionIcon name={icon()} />
        <strong>{name() || "Name"}</strong>
      </p>
      <p class="detail">Sections only sort events: they never change how the game works.</p>
    </FormDialog>
  );
}

/** The comment above a line or an event, or apart. */
export function CommentDialog(
  props: DialogProps<string> & {
    readonly text: string;
    /** True for a new one: an empty text then adds none. */
    readonly isNew?: boolean;
    /** False for the comment of a line of an event. */
    readonly hasColors: boolean;
  },
) {
  const before = untrack(() => splitComment(props.text));
  const [text, setText] = createSignal(before.text);
  const [colors, setColors] = createSignal(before.colors);
  return (
    <FormDialog
      class="wide"
      title={props.isNew ? "New comment" : "Comment"}
      submitLabel={props.isNew ? "Add" : "Apply"}
      error={props.error}
      onClose={props.onClose}
      onSubmit={() => props.onSubmit(joinComment(text(), colors()))}
    >
      <label>
        {props.isNew ? "Text" : "Text, empty to remove the comment"}
        <textarea rows={4} value={text()} onInput={(event) => setText(event.currentTarget.value)} />
      </label>
      <Show when={props.hasColors || before.colors !== undefined}>
        <ColorFields colors={colors()} onChange={setColors} />
        <p class={`section-preview ${colors() ? "colored" : ""}`} style={colorStyle(colors())}>
          <Icon name="message-square" />
          <span>{text() || "Text"}</span>
        </p>
      </Show>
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
