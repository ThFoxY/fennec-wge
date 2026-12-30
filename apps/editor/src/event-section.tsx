/** The bar of a section of events, its menu, and dragging events to it (docs/adr/0078). */
import { createSignal, Show } from "solid-js";
import { colorStyle } from "./event-colors.ts";
import { foldKey, pathKey, type SectionRow } from "./event-rows.ts";
import { type Path, toVisible } from "./event-tree.ts";
import { type EventView, SelectRow } from "./event-view.tsx";
import { Icon, IconButton } from "./icon.tsx";
import { MenuButton, type MenuItem } from "./menu.tsx";
import { SectionIcon } from "./section-icon.tsx";

/** What the bar of a section asks of the editor. */
export interface SectionActions {
  readonly isFolded: (key: string) => boolean;
  readonly onFold: (key: string, isFolded: boolean) => void;
  readonly onFoldAll: (isFolded: boolean) => void;
  readonly onNewEvent: (section: Path) => void;
  readonly onNewSection: (inside: Path) => void;
  readonly onComment: (section: Path) => void;
  readonly onTurn: (section: Path, disabled: boolean) => void;
  readonly onRemoveKeeping: (section: Path) => void;
  readonly onRemove: (path: Path) => void;
}

/** What is dragged over the rows, and where it would go. */
export interface RowDrag {
  /** Null when the row under the pointer takes nothing. */
  readonly over: () => string | undefined;
  readonly start: (path: Path | undefined) => void;
  readonly enter: (path: Path) => boolean;
  readonly drop: () => void;
}

/** `onMove` puts what is at a path at another: in a section, or before an event. */
export function createRowDrag(onMove: (from: Path, to: Path) => void): RowDrag {
  const [target, setTarget] = createSignal<Path | undefined>(undefined);
  let dragged: Path | undefined;
  return {
    over: () => {
      const to = target();
      return to && pathKey(to);
    },
    start(path) {
      dragged = path;
      setTarget(undefined);
    },
    enter(path) {
      if (dragged === undefined) return false;
      setTarget(path);
      return true;
    },
    drop() {
      const [from, to] = [dragged, target()];
      dragged = undefined;
      setTarget(undefined);
      if (from !== undefined && to !== undefined) onMove(from, to);
    },
  };
}

/** The place to take a row by. The keyboard has Alt and an arrow, and the dialog of the event. */
export function Grip(props: { readonly path: Path; readonly view: EventView }) {
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: with the keyboard, the dialog of the event moves it
    <span
      class="grip"
      title="Drag to a section, or before an event"
      draggable={props.view.busy() ? "false" : "true"}
      onDragStart={(event) => {
        // Firefox drags nothing without data.
        event.dataTransfer?.setData("text/plain", "");
        props.view.drag.start(props.path);
      }}
      onDragEnd={() => props.view.drag.start(undefined)}
    >
      <Icon name="grip-vertical" />
    </span>
  );
}

/** What makes a row take what is dragged to it. */
export const dropEvents = (path: () => Path, drag: RowDrag) => ({
  onDragOver: (event: DragEvent) => {
    if (drag.enter(path())) event.preventDefault();
  },
  onDrop: (event: DragEvent) => {
    event.preventDefault();
    drag.drop();
  },
});

const countText = (count: number) => `${count} event${count === 1 ? "" : "s"}`;

export function SectionBar(props: { readonly row: SectionRow; readonly view: EventView }) {
  const actions = () => props.view.sections;
  const path = () => props.row.path;
  const name = () => toVisible(props.row.section.name);
  const isFolded = () => actions().isFolded(foldKey(props.row));
  const items = (): MenuItem[] => [
    {
      icon: "plus",
      label: "New event in this section",
      onPick: () => actions().onNewEvent(path()),
    },
    {
      icon: "folder-plus",
      label: "New section inside…",
      onPick: () => actions().onNewSection(path()),
    },
    {
      icon: "message-square",
      label: "Comment in this section…",
      onPick: () => actions().onComment(path()),
    },
    {
      icon: "pencil",
      label: "Name, icon and colors…",
      onPick: () => props.view.open(path()),
    },
    {
      icon: "power",
      label: props.row.section.disabled ? "Turn on the section" : "Turn off the section",
      onPick: () => actions().onTurn(path(), !props.row.section.disabled),
    },
    { icon: "fold-vertical", label: "Fold all sections", onPick: () => actions().onFoldAll(true) },
    {
      icon: "unfold-vertical",
      label: "Unfold all sections",
      onPick: () => actions().onFoldAll(false),
    },
    {
      icon: "ungroup",
      label: "Remove the section, keep its events",
      onPick: () => actions().onRemoveKeeping(path()),
    },
    {
      icon: "trash-2",
      label: props.row.count === 0 ? "Remove the section" : "Delete with its events…",
      onPick: () => actions().onRemove(path()),
    },
  ];
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a right click opens the menu of its button
    <div
      class={`event-section ${props.row.section.colors ? "colored" : ""} ${props.row.isOff ? "off" : ""} ${props.view.drag.over() === pathKey(path()) ? "drop-inside" : ""}`}
      style={{ "--depth": String(props.row.depth), ...colorStyle(props.row.section.colors) }}
      onContextMenu={(event) => {
        event.preventDefault();
        const button = event.currentTarget.querySelector<HTMLElement>("[aria-haspopup]");
        // Outside Windows, this comes before the mouse button is up, which would close the menu.
        if (event.buttons === 0) button?.click();
        else
          window.addEventListener("pointerup", () => setTimeout(() => button?.click()), {
            once: true,
          });
      }}
      {...dropEvents(path, props.view.drag)}
    >
      <div>
        <button
          type="button"
          class="icon-only fold"
          aria-expanded={isFolded() ? "false" : "true"}
          aria-label={`Show the events of ${name()}`}
          title={isFolded() ? "Unfold" : "Fold"}
          onClick={() => actions().onFold(foldKey(props.row), !isFolded())}
        >
          <Icon name="chevron-right" />
        </button>
        <SelectRow path={path()} class="section-name" view={props.view}>
          <SectionIcon name={props.row.section.icon?.name} />
          <span class="unseen">Section </span>
          <strong>{name()}</strong>
        </SelectRow>
        <span class="count">
          {countText(props.row.count)}
          {props.row.isOff ? ", off" : ""}
        </span>
        <IconButton
          icon="plus"
          label={`New event in ${name()}`}
          disabled={props.view.busy()}
          onClick={() => actions().onNewEvent(path())}
        />
        <MenuButton
          label={`More actions for ${name()}`}
          items={items()}
          disabled={props.view.busy()}
        />
        <Grip path={path()} view={props.view} />
      </div>
    </div>
  );
}

/** How a condition joins those above it. The conditions of a group all take the same word. */
export function JoinWord(props: {
  readonly path: Path;
  readonly word: "and" | "or" | "xor" | undefined;
  readonly view: EventView;
}) {
  return (
    <Show when={props.word}>
      {(word) => (
        <select
          class="word"
          aria-label="Joined to the condition above with"
          title="and: both. or: at least one. xor: exactly one."
          disabled={props.view.busy()}
          onChange={(event) => {
            const chosen = event.currentTarget.value;
            // A choice refused leaves the word of the file.
            event.currentTarget.value = word();
            props.view.join(props.path, chosen === "or" || chosen === "xor" ? chosen : "condition");
          }}
        >
          {(["and", "or", "xor"] as const).map((choice) => (
            <option value={choice} selected={choice === word()}>
              {choice}
            </option>
          ))}
        </select>
      )}
    </Show>
  );
}
