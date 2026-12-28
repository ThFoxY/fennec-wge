/**
 * The event editor (docs/adr/0026, docs/adr/0075): the events of a scene, or the functions every
 * scene shares, as a list with conditions on the left and actions on the right.
 */
import type { EventLine, EventSheet, FunctionDeclarationNode } from "@fennec-wge/compiler";
import { formatEventLine } from "@fennec-wge/compiler";
import type { Project } from "@fennec-wge/format";
import { createEffect, createMemo, createSignal, flush, Show } from "solid-js";
import { CommentDialog, EventDialog, FunctionDialog } from "./event-dialogs.tsx";
import {
  addBlock,
  addLine,
  addSubEvent,
  changeEvent,
  commentAt,
  duplicateEvent,
  type Edited,
  moveItem,
  NEW_EVENT,
  readFunction,
  removeItem,
  replaceItem,
  setComment,
} from "./event-edits.ts";
import { type EventListActions, Nodes, pathKey, toPath } from "./event-list.tsx";
import { editSheet, readSheet, sheetContext, sheetText } from "./event-sheets.ts";
import { type Item, itemAt, nodesOf, type Path } from "./event-tree.ts";
import { Icon, IconButton, type IconName } from "./icon.tsx";
import { LineDialog } from "./line-dialog.tsx";
import type { OpenProject } from "./open-project.ts";

/** The dialog open over the list. */
type Dialog =
  | {
      readonly kind: "line";
      readonly parent: Path;
      readonly path?: Path;
      readonly isAction: boolean;
    }
  | { readonly kind: "event"; readonly path: Path; readonly isLoop?: boolean }
  | { readonly kind: "comment"; readonly path: Path }
  | { readonly kind: "function"; readonly path?: Path };

const isTest = (item: Item) => item.kind === "condition" || item.kind === "or";

export function EventEditor(props: {
  readonly project: Project;
  /** ID of the scene; undefined for the shared functions. */
  readonly sceneId: string | undefined;
  readonly title: string;
  readonly busy: boolean;
  /** Why the last edit was refused, for the dialog. */
  readonly error: string;
  /** Makes an edit; false when it is refused. */
  readonly onEdit: (change: (open: OpenProject) => OpenProject) => boolean;
  /** Told when a dialog opens or closes: it then shows the errors. */
  readonly onDialog: (isOpen: boolean) => void;
}) {
  const text = createMemo(() => sheetText(props.project, props.sceneId));
  const read = createMemo(() => readSheet(text()));
  const sheet = () => read().sheet;
  const context = createMemo(() => sheetContext(props.project, props.sceneId, sheet()));
  const [selected, setSelected] = createSignal("");
  const [dialog, setDialog] = createSignal<Dialog | undefined>(undefined);
  let list: HTMLElement | undefined;

  /** The item selected, unless an edit took it away. */
  const current = createMemo(() => {
    const path = toPath(selected());
    const item = path && itemAt(sheet(), path);
    return item && path ? { path, item } : undefined;
  });

  // Undo changes the sheet too: the path selected may then be that of another item.
  createEffect(text, () => {
    const focused = document.activeElement?.closest<HTMLElement>("[data-path]");
    setSelected(focused && list?.contains(focused) ? (focused.dataset["path"] ?? "") : "");
  });

  const focus = (wanted: Path | undefined) => {
    let path = wanted;
    // Comments may have moved out of an event: then the event itself.
    while (path !== undefined && itemAt(sheet(), path) === undefined) {
      path = path.length > 1 ? path.slice(0, -1) : undefined;
    }
    setSelected(path === undefined ? "" : pathKey(path));
    flush();
    const row = path && list?.querySelector<HTMLElement>(`[data-path="${pathKey(path)}"]`);
    (row ?? list)?.focus({ preventScroll: true });
    row?.scrollIntoView({ block: "nearest" });
  };
  /** What gets the focus once the dialog is closed. */
  let next: Path | undefined;

  const change = (action: (sheet: EventSheet) => Edited): boolean => {
    let edited: Edited | undefined;
    const done = props.onEdit((open) =>
      editSheet(open, props.sceneId, (before) => {
        edited = action(before);
        return edited.sheet;
      }),
    );
    if (!done) return false;
    if (dialog() === undefined) focus(edited?.path);
    else next = edited?.path ?? [];
    return true;
  };

  const openDialog = (opened: Dialog) => {
    next = undefined;
    setDialog(opened);
    props.onDialog(true);
  };
  const closeDialog = (closed: Dialog) => {
    // The browser says so a moment after: another may already be open.
    if (dialog() !== closed) return;
    setDialog(undefined);
    props.onDialog(false);
    if (next !== undefined) focus(next.length === 0 ? undefined : next);
  };

  /** Opens what is at a path. */
  const open = (path: Path) => {
    const item = itemAt(sheet(), path);
    if (item === undefined) return;
    switch (item.kind) {
      case "comment":
        return openDialog({ kind: "comment", path });
      case "event":
        return openDialog({ kind: "event", path });
      case "forEach":
        return openDialog({ kind: "event", path: path.slice(0, -1), isLoop: true });
      case "functionDeclaration":
        return openDialog({ kind: "function", path });
      default:
        return openDialog({
          kind: "line",
          parent: path.slice(0, -1),
          path,
          isAction: !isTest(item),
        });
    }
  };
  const remove = (path: Path) =>
    change((now) =>
      itemAt(now, path)?.kind === "comment" ? setComment(now, path, "") : removeItem(now, path),
    );

  const actions: EventListActions = {
    selected,
    select: (path) => setSelected(pathKey(path)),
    open,
    add: (parent, isAction) => openDialog({ kind: "line", parent, isAction }),
    busy: () => props.busy,
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const row = event.target instanceof HTMLElement && event.target.closest("[data-path]");
    const path = row instanceof HTMLElement ? toPath(row.dataset["path"] ?? "") : undefined;
    if (!row || path === undefined || event.ctrlKey || event.metaKey) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      remove(path);
      return;
    }
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    const step = event.key === "ArrowUp" ? -1 : 1;
    if (event.altKey) {
      change((now) => moveItem(now, path, step));
      return;
    }
    const rows = [...(list?.querySelectorAll<HTMLElement>("[data-path]") ?? [])];
    rows[rows.indexOf(row as HTMLElement) + step]?.focus();
  };

  /** The function a path is in, if any. */
  const functionAt = (path: Path): FunctionDeclarationNode | undefined => {
    const block = itemAt(sheet(), path.slice(0, 1));
    return block?.kind === "functionDeclaration" ? block : undefined;
  };
  const isBlock = () => {
    const kind = current()?.item.kind;
    return kind === "event" || kind === "functionDeclaration";
  };
  /** The event or function selected, or the one that holds the line selected. */
  const block = (): Path | undefined => {
    const now = current();
    if (now === undefined) return undefined;
    if (isBlock()) return now.path;
    return now.path.length > 1 ? now.path.slice(0, -1) : undefined;
  };

  const Tool = (tool: {
    readonly icon: IconName;
    readonly label: string;
    readonly showLabel?: boolean;
    readonly class?: string;
    readonly needs?: "selection" | "event" | "block";
    readonly onClick: (path: Path) => void;
  }) => (
    <IconButton
      icon={tool.icon}
      label={tool.label}
      showLabel={tool.showLabel ?? false}
      class={tool.class ?? ""}
      disabled={
        props.busy ||
        read().isTooLong ||
        (tool.needs === "selection" && current() === undefined) ||
        (tool.needs === "event" && current()?.item.kind !== "event") ||
        (tool.needs === "block" && block() === undefined)
      }
      onClick={() => tool.onClick(current()?.path ?? [])}
    />
  );

  return (
    <section class="event-editor" aria-label="Event editor">
      <div class="event-tools">
        <h2>{props.title}</h2>
        <Show when={props.sceneId !== undefined}>
          <Tool
            icon="plus"
            label="New event"
            showLabel
            class="primary"
            onClick={(path) =>
              change((now) =>
                addBlock(now, NEW_EVENT, path.length === 0 ? undefined : path.slice(0, 1)),
              )
            }
          />
        </Show>
        <Tool
          icon="square-function"
          label="New function"
          showLabel
          onClick={() => openDialog({ kind: "function" })}
        />
        <Tool
          icon="corner-down-right"
          label="New event inside"
          needs="block"
          onClick={() => change((now) => addSubEvent(now, block() ?? []))}
        />
        <Tool icon="pencil" label="Edit" needs="selection" onClick={open} />
        <Tool
          icon="message-square"
          label="Comment"
          needs="selection"
          onClick={(path) => openDialog({ kind: "comment", path })}
        />
        <Tool
          icon="arrow-up"
          label="Move up"
          needs="selection"
          onClick={(path) => change((now) => moveItem(now, path, -1))}
        />
        <Tool
          icon="arrow-down"
          label="Move down"
          needs="selection"
          onClick={(path) => change((now) => moveItem(now, path, 1))}
        />
        <Tool
          icon="copy"
          label="Duplicate"
          needs="event"
          onClick={(path) => change((now) => duplicateEvent(now, path))}
        />
        <Tool icon="trash-2" label="Remove" needs="selection" onClick={remove} />
      </div>
      <Show when={read().note}>
        <p>{read().note}</p>
      </Show>
      {/* The keys act on the rows, which are buttons. */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: the focus is always on a button inside */}
      <div
        class="event-list"
        tabindex={-1}
        ref={(element) => {
          list = element;
        }}
        onKeyDown={onKeyDown}
      >
        <Show
          when={sheet().items.length > 0}
          fallback={
            <div class="welcome">
              <Icon name={props.sceneId === undefined ? "square-function" : "table-2"} />
              <p>
                {props.sceneId === undefined
                  ? "No shared function yet. The events of every scene can call the functions made here."
                  : "No event yet. An event does its actions when its conditions are true."}
              </p>
            </div>
          }
        >
          <Nodes nodes={sheet().items} container={[]} actions={actions} />
        </Show>
      </div>
      <p class="hint">
        Double-click a line to change it. Keys: arrows to go from line to line, Enter to change,
        Delete to remove, Alt and an arrow to move.
      </p>
      <Show when={dialog()} keyed>
        {(shown) => {
          const item = shown.path && itemAt(sheet(), shown.path);
          const common = {
            onClose: () => closeDialog(shown),
            onRemove: shown.path && (() => remove(shown.path as Path)),
          };
          switch (shown.kind) {
            case "line": {
              const before = nodesOf(sheet(), shown.parent).slice(0, shown.path?.at(-1));
              return (
                <LineDialog
                  {...common}
                  error={props.error}
                  line={item as EventLine | undefined}
                  isAction={shown.isAction}
                  canJoin={before.some(isTest)}
                  inFunction={functionAt(shown.parent)}
                  context={context()}
                  onSubmit={(line) =>
                    change((now) =>
                      shown.path === undefined
                        ? addLine(now, shown.parent, line)
                        : replaceItem(now, shown.path, line),
                    )
                  }
                />
              );
            }
            case "event":
              return item?.kind === "event" ? (
                <EventDialog
                  {...common}
                  // Not from the row of its loop: it would remove the whole event.
                  onRemove={shown.isLoop ? undefined : common.onRemove}
                  error={props.error}
                  event={item}
                  objects={props.project.objects.map(({ name }) => name)}
                  onSubmit={(settings) => change((now) => changeEvent(now, shown.path, settings))}
                />
              ) : undefined;
            case "comment":
              return (
                <CommentDialog
                  error={props.error}
                  onClose={common.onClose}
                  text={commentAt(sheet(), shown.path)}
                  onSubmit={(comment) => change((now) => setComment(now, shown.path, comment))}
                />
              );
            case "function": {
              const previous = item?.kind === "functionDeclaration" ? item : undefined;
              return (
                <FunctionDialog
                  {...common}
                  error={props.error}
                  header={previous && formatEventLine(previous).replace(/^function /, "")}
                  onSubmit={(header) =>
                    change((now) => {
                      const declaration = readFunction(header, previous);
                      return shown.path === undefined
                        ? addBlock(now, declaration)
                        : replaceItem(now, shown.path, declaration);
                    })
                  }
                />
              );
            }
          }
        }}
      </Show>
    </section>
  );
}
