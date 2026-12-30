/** The buttons above an event sheet: what they add, change and show. */
import { For, Show } from "solid-js";
import type { Item, Path } from "./event-tree.ts";
import { Icon, IconButton, type IconName } from "./icon.tsx";

const LAYOUTS = [
  { layout: "grid", icon: "table-2", label: "Grid" },
  { layout: "list", icon: "list", label: "List" },
  { layout: "text", icon: "code", label: "Text" },
] as const;

/** How a sheet is shown. */
export type EventLayout = (typeof LAYOUTS)[number]["layout"];

export function EventTools(props: {
  readonly title: string;
  readonly layout: EventLayout;
  readonly onLayout: (layout: EventLayout) => void;
  /** False for the shared functions. */
  readonly canAddEvent: boolean;
  readonly isDisabled: boolean;
  readonly selected: { readonly path: Path; readonly item: Item } | undefined;
  /** The event or function selected, or that holds the line selected. */
  readonly block: Path | undefined;
  readonly onNewEvent: (after: Path | undefined) => void;
  readonly onNewSection: (after: Path | undefined) => void;
  readonly onNewFunction: () => void;
  readonly onSubEvent: (parent: Path) => void;
  readonly onOpen: (path: Path) => void;
  readonly onComment: (path: Path) => void;
  readonly onMove: (path: Path, step: -1 | 1) => void;
  readonly onDuplicate: (path: Path) => void;
  readonly onRemove: (path: Path) => void;
}) {
  /** A tool that acts on a path: disabled without one. */
  const Tool = (tool: {
    readonly icon: IconName;
    readonly label: string;
    readonly path: Path | undefined;
    readonly onClick: (path: Path) => void;
  }) => (
    <IconButton
      icon={tool.icon}
      label={tool.label}
      disabled={props.isDisabled || tool.path === undefined}
      onClick={() => {
        if (tool.path !== undefined) tool.onClick(tool.path);
      }}
    />
  );
  const path = () => props.selected?.path;
  return (
    <div class="event-tools">
      <h2>{props.title}</h2>
      <Show when={props.canAddEvent}>
        <IconButton
          icon="plus"
          label="New event"
          showLabel
          class="primary"
          disabled={props.isDisabled}
          onClick={() => props.onNewEvent(path())}
        />
        <IconButton
          icon="folder-plus"
          label="New section"
          showLabel
          disabled={props.isDisabled}
          onClick={() => props.onNewSection(path())}
        />
      </Show>
      <IconButton
        icon="square-function"
        label="New function"
        showLabel
        disabled={props.isDisabled}
        onClick={() => props.onNewFunction()}
      />
      <Tool
        icon="corner-down-right"
        label="New event inside"
        path={props.block}
        onClick={props.onSubEvent}
      />
      <Tool icon="pencil" label="Edit" path={path()} onClick={props.onOpen} />
      <Tool icon="message-square" label="Comment" path={path()} onClick={props.onComment} />
      <Tool
        icon="arrow-up"
        label="Move up"
        path={path()}
        onClick={(moved) => props.onMove(moved, -1)}
      />
      <Tool
        icon="arrow-down"
        label="Move down"
        path={path()}
        onClick={(moved) => props.onMove(moved, 1)}
      />
      <Tool
        icon="copy"
        label="Duplicate"
        path={
          props.selected?.item.kind === "event" || props.selected?.item.kind === "section"
            ? path()
            : undefined
        }
        onClick={props.onDuplicate}
      />
      <Tool icon="trash-2" label="Remove" path={path()} onClick={props.onRemove} />
      <fieldset class="views" aria-label="Show the events as">
        <For each={LAYOUTS}>
          {({ layout, icon, label }) => (
            <button
              type="button"
              aria-pressed={props.layout === layout ? "true" : "false"}
              onClick={() => props.onLayout(layout)}
            >
              <Icon name={icon} />
              {label}
            </button>
          )}
        </For>
      </fieldset>
    </div>
  );
}
