/**
 * The event editor (docs/adr/0075, docs/adr/0077): the events of a scene, or the functions every
 * scene shares, as a grid, a list or a text, with the event selected in a panel.
 */
import type { EventSheet } from "@fennec-wge/compiler";
import type { Project } from "@fennec-wge/format";
import { createEffect, createMemo, createSignal, flush, Show } from "solid-js";
import {
  type EventEditorDialogState as Dialog,
  dialogFor,
  EventEditorDialog,
} from "./event-editor-dialog.tsx";
import {
  addSubEvent,
  duplicateBlock,
  type Edited,
  moveItem,
  moveItemBy,
  removeItem,
  replaceItem,
  setComment,
  setJoin,
} from "./event-edits.ts";
import { EventGrid } from "./event-grid.tsx";
import { firstStatement } from "./event-line.ts";
import { membersOf, variablesOf } from "./event-members.ts";
import { EventPanel } from "./event-panel.tsx";
import {
  type Column,
  columnsOf,
  foldKey,
  pathKey,
  rowsOf,
  toPath,
  withoutFolded,
} from "./event-rows.ts";
import { createRowDrag } from "./event-section.tsx";
import { editSheet, readSheet, sheetContext, sheetText } from "./event-sheets.ts";
import { EventText } from "./event-text.tsx";
import { type EventLayout, EventTools } from "./event-tools.tsx";
import { isBlock, itemAt, type Path, toVisible } from "./event-tree.ts";
import type { EventView } from "./event-view.tsx";
import { createFoldedSections } from "./folded-sections.ts";
import { Icon } from "./icon.tsx";
import { createImageUrls } from "./object-thumbnail.tsx";
import type { OpenProject } from "./open-project.ts";
import { objectLooks } from "./scene-view.ts";
import {
  addEvent,
  countEvents,
  moveTo,
  removeSection,
  sectionsOf,
  turnSection,
} from "./section-edits.ts";

export function EventEditor(props: {
  readonly project: Project;
  readonly images: ReadonlyMap<string, Blob>;
  /** ID of the scene; undefined for the shared functions. */
  readonly sceneId: string | undefined;
  readonly title: string;
  /** How the events are shown: the same for every scene, and not in the project. */
  readonly layout: EventLayout;
  readonly onLayout: (layout: EventLayout) => void;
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
  const rows = createMemo(() => rowsOf(sheet()));
  const folded = createFoldedSections();
  const shownRows = createMemo(() => withoutFolded(rows(), folded.isFolded));
  /** The built-ins that do something: they have a column. */
  const builtIns = createMemo(
    () =>
      new Set(
        context()
          .providers.map(({ name }) => name)
          .filter((name) => membersOf(context(), name, "action").length > 0),
      ),
  );
  const columns = createMemo(() => {
    const scene = props.project.scenes.find(({ definition }) => definition.id === props.sceneId);
    const placed = scene && new Set(scene.instances.map(({ objectId }) => objectId));
    // The functions are not of one scene: they may act on every object.
    const objects = props.project.objects.filter(({ id }) => placed?.has(id) ?? true);
    return columnsOf(
      rows(),
      builtIns(),
      objects.map(({ name }) => name),
    );
  });
  // Only pictures are shown here: the size of a text does not matter.
  const looks = createMemo(() => objectLooks(props.project, () => ({ width: 1, height: 1 })));
  const url = createImageUrls(props);

  const [selected, setSelected] = createSignal("");
  const [dialog, setDialog] = createSignal<Dialog | undefined>(undefined);
  let editor: HTMLElement | undefined;
  /** The view or the panel, whichever had the focus last: a line may be in both. */
  let lastArea: Element | null | undefined;
  const areaOf = (element: Element) => element.closest(".event-list, .event-panel");

  /** The item selected, unless an edit took it away. */
  const current = createMemo(() => {
    const path = toPath(selected());
    const item = path && itemAt(sheet(), path);
    return item && path ? { path, item } : undefined;
  });
  /** The event or function selected, or the one that holds the line selected. */
  const block = createMemo(() => {
    const now = current();
    if (now === undefined || isBlock(now.item)) return now?.path;
    return now.path.length > 1 ? now.path.slice(0, -1) : undefined;
  });
  const blockKey = createMemo(() => pathKey(block() ?? []));
  const blockRow = createMemo(() =>
    rows()
      .filter((row) => row.kind === "block")
      .find((row) => pathKey(row.path) === blockKey()),
  );

  // Undo changes the sheet too: the path selected may then be that of another item.
  createEffect(text, () => {
    const focused = document.activeElement?.closest<HTMLElement>("[data-path]");
    setSelected(focused && editor?.contains(focused) ? (focused.dataset["path"] ?? "") : "");
  });

  /** The row of a path: in an area, or in the one that had the focus last if it is there too. */
  const rowOf = (path: Path, area?: string) => {
    const found = [
      ...(editor?.querySelectorAll<HTMLElement>(`${area ?? ""} [data-path="${pathKey(path)}"]`) ??
        []),
    ];
    return found.find((row) => lastArea?.contains(row)) ?? found[0];
  };
  /** Unfolds the sections around an item. */
  const showInside = (path: Path) => {
    const around = sectionsOf(sheet()).filter(
      (one) => one.path.length < path.length && one.path.every((at, index) => at === path[index]),
    );
    const keys = around.map(foldKey).filter(folded.isFolded);
    if (keys.length > 0) folded.fold(keys, false);
  };
  const focus = (wanted: Path | undefined, area?: string) => {
    let path = wanted;
    // Comments may have moved out of an event: then the event itself.
    while (path !== undefined && itemAt(sheet(), path) === undefined) {
      path = path.length > 1 ? path.slice(0, -1) : undefined;
    }
    setSelected(path === undefined ? "" : pathKey(path));
    if (path !== undefined) showInside(path);
    flush();
    const row = path && rowOf(path, area);
    // First: Safari gives no focus to a row just made, before it has a place in the page.
    row?.scrollIntoView({ block: "nearest", inline: "nearest" });
    (row ?? editor?.querySelector<HTMLElement>(".event-list"))?.focus({ preventScroll: true });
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
  /** Removes what is at a path. A section goes with its events only after a question. */
  const remove = (path: Path): boolean | Promise<boolean> => {
    const item = itemAt(sheet(), path);
    const go = () =>
      change((now) =>
        item?.kind === "comment" ? setComment(now, path, "") : removeItem(now, path),
      );
    const count = item?.kind === "section" ? countEvents(item) : 0;
    if (item?.kind !== "section" || count === 0) return go();
    const question = `Delete the section "${toVisible(item.name)}" with its ${count} event${count === 1 ? "" : "s"}? Undo brings everything back.`;
    // The desktop app answers later than the browser.
    const answer: boolean | Promise<boolean> = window.confirm(question);
    return Promise.resolve(answer).then((isSure) => isSure && go());
  };

  /** What the dialog starts from, for the column pointed at. */
  const startOf = (column: Column | undefined) => {
    if (column === undefined) return undefined;
    if (column.kind === "object" || builtIns().has(column.name)) {
      const canAct = membersOf(context(), column.name, "action").length > 0;
      return canAct ? firstStatement(column.name, context()) : undefined;
    }
    const [subject, isThere] =
      column.name === "Variables"
        ? (["#assignment", variablesOf(context()).size > 0] as const)
        : (["#function", context().functions.length > 0] as const);
    return isThere ? firstStatement(subject, context()) : undefined;
  };

  const view: EventView = {
    context,
    project: () => props.project,
    looks,
    url,
    busy: () => props.busy,
    selected,
    select: (path) => setSelected(pathKey(path)),
    open: (path) => {
      const opened = dialogFor(sheet(), path);
      if (opened !== undefined) openDialog(opened);
    },
    add: (parent, isAction, column) =>
      openDialog({ kind: "line", parent, isAction, start: startOf(column) }),
    showInPanel: (path) => focus(path, ".event-panel"),
    replace: (path, line) => change((now) => replaceItem(now, path, line())),
    join: (path, join) => change((now) => setJoin(now, path, join)),
    sections: {
      isFolded: folded.isFolded,
      onFold: (key, isFolded) => folded.fold([key], isFolded),
      onFoldAll: (isFolded) => folded.fold(sectionsOf(sheet()).map(foldKey), isFolded),
      onNewEvent: (section) => change((now) => addEvent(now, section)),
      onNewSection: (inside) => openDialog({ kind: "newSection", inside }),
      onComment: (path) => openDialog({ kind: "comment", path, isNew: true }),
      onTurn: (section, disabled) => change((now) => turnSection(now, section, disabled)),
      onRemoveKeeping: (section) => change((now) => removeSection(now, section)),
      onRemove: remove,
    },
    drag: createRowDrag((from, to) => change((now) => moveTo(now, from, to))),
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const { target } = event;
    // The field of a value has its own keys.
    if (!(target instanceof HTMLElement) || target.matches("input, select")) return;
    const row = target.closest<HTMLElement>("[data-path]");
    const path = toPath(row?.dataset["path"] ?? "");
    if (row === null || path === undefined || event.ctrlKey || event.metaKey) return;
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
    const around = [...(areaOf(row)?.querySelectorAll<HTMLElement>("[data-path]") ?? [])];
    around[around.indexOf(row) + step]?.focus();
  };

  const isEmpty = () => sheet().items.length === 0;
  return (
    // The keys act on the rows, which are buttons.
    <section
      class="event-editor"
      aria-label="Event editor"
      ref={(element) => {
        editor = element;
      }}
      onKeyDown={onKeyDown}
      onFocusIn={({ target }) => {
        if (target instanceof Element) lastArea = areaOf(target) ?? lastArea;
      }}
    >
      <div class="event-main">
        <EventTools
          title={props.title}
          layout={props.layout}
          onLayout={props.onLayout}
          canAddEvent={props.sceneId !== undefined}
          isDisabled={props.busy || read().isTooLong}
          selected={current()}
          block={block()}
          onNewFunction={() => openDialog({ kind: "function" })}
          onNewEvent={(selected) => change((now) => addEvent(now, selected))}
          onNewSection={(after) => openDialog({ kind: "newSection", after })}
          onSubEvent={(parent) => change((now) => addSubEvent(now, parent))}
          onOpen={view.open}
          onComment={(path) => openDialog({ kind: "comment", path })}
          onMove={(path, step) => change((now) => moveItem(now, path, step))}
          onDuplicate={(path) => change((now) => duplicateBlock(now, path))}
          onRemove={remove}
        />
        {/* The text has every line, those with a mistake too. */}
        <Show when={read().note !== "" && (props.layout !== "text" || read().isTooLong)}>
          <p class="event-note">{read().note}</p>
        </Show>
        <div class="event-list" tabindex={-1}>
          <Show
            when={props.layout !== "text"}
            fallback={<EventText text={read().isTooLong ? "" : text()} />}
          >
            <Show when={isEmpty()}>
              <div class="welcome">
                <Icon name={props.sceneId === undefined ? "square-function" : "table-2"} />
                <p>
                  {props.sceneId === undefined
                    ? "No shared function yet. The events of every scene can call the functions made here."
                    : "No event yet. An event does its actions when its conditions are true."}
                </p>
              </div>
            </Show>
            <Show when={!isEmpty() || (props.sceneId !== undefined && !read().isTooLong)}>
              <EventGrid
                rows={shownRows()}
                columns={columns()}
                isGrid={props.layout === "grid"}
                builtIns={builtIns()}
                selectedBlock={blockKey()}
                onNewCondition={
                  props.sceneId === undefined
                    ? undefined
                    : () => openDialog({ kind: "line", parent: undefined, isAction: false })
                }
                view={view}
              />
            </Show>
          </Show>
        </div>
        <Show when={props.layout !== "text"}>
          <p class="hint">
            Double-click a line or a value to change it. Keys: arrows to go from line to line, Enter
            to change, F2 to change a value in its place, Delete to remove, Alt and an arrow to
            move.
          </p>
        </Show>
      </div>
      <EventPanel
        row={blockRow()}
        view={view}
        onMove={(path, places) => change((now) => moveItemBy(now, path, places))}
      />
      <Show when={dialog()} keyed>
        {(shown) => (
          <EventEditorDialog
            shown={shown}
            sheet={sheet()}
            context={context()}
            error={props.error}
            onChange={change}
            onRemove={remove}
            onClose={() => closeDialog(shown)}
          />
        )}
      </Show>
    </section>
  );
}
