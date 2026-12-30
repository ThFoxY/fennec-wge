/** The dialog open over an event sheet: for a line, an event, a comment or a function. */
import {
  type EventLine,
  type EventSheet,
  type FunctionDeclarationNode,
  formatEventLine,
} from "@fennec-wge/compiler";
import {
  CommentDialog,
  EventDialog,
  FunctionDialog,
  type SectionChoice,
  SectionDialog,
} from "./event-dialogs.tsx";
import {
  addBlock,
  addLine,
  changeEvent,
  commentAt,
  type Edited,
  matchGroup,
  NEW_EVENT,
  readFunction,
  replaceItem,
  setComment,
} from "./event-edits.ts";
import type { Statement } from "./event-line.ts";
import type { SheetContext } from "./event-members.ts";
import { pathKey, toPath } from "./event-rows.ts";
import { isCondition, itemAt, nodesOf, type Path, toVisible } from "./event-tree.ts";
import { LineDialog } from "./line-dialog.tsx";
import {
  addSection,
  addSectionComment,
  canMove,
  changeSection,
  moveToSection,
  sectionsOf,
} from "./section-edits.ts";

/** What is open, and on what. */
export type EventEditorDialogState =
  | {
      readonly kind: "line";
      /** The event of the line; undefined for the first condition of a new event. */
      readonly parent: Path | undefined;
      readonly path?: Path;
      readonly isAction: boolean;
      readonly start?: Statement | undefined;
    }
  | { readonly kind: "event"; readonly path: Path; readonly isLoop?: boolean }
  | { readonly kind: "comment"; readonly path: Path; readonly isNew?: boolean }
  /** A new section, after what is selected or in another one. */
  | { readonly kind: "newSection"; readonly after?: Path | undefined; readonly inside?: Path }
  | { readonly kind: "section"; readonly path: Path }
  | { readonly kind: "function"; readonly path?: Path };

/** The dialog that changes what is at a path. */
export function dialogFor(sheet: EventSheet, path: Path): EventEditorDialogState | undefined {
  const item = itemAt(sheet, path);
  if (item === undefined) return undefined;
  switch (item.kind) {
    case "comment":
      return { kind: "comment", path };
    case "event":
      return { kind: "event", path };
    case "section":
      return { kind: "section", path };
    case "forEach":
      return { kind: "event", path: path.slice(0, -1), isLoop: true };
    case "functionDeclaration":
      return { kind: "function", path };
    default:
      return { kind: "line", parent: path.slice(0, -1), path, isAction: !isCondition(item) };
  }
}

/** The sections of a sheet to choose from, without the one at a path and those inside it. */
function sectionChoices(sheet: EventSheet, without?: Path): SectionChoice[] {
  const names = new Map<string, string>();
  for (const { path, section } of sectionsOf(sheet)) {
    if (without !== undefined && pathKey(path.slice(0, without.length)) === pathKey(without)) {
      continue;
    }
    const outer = names.get(pathKey(path.slice(0, -1)));
    const name = toVisible(section.name);
    names.set(pathKey(path), outer === undefined ? name : `${outer} / ${name}`);
  }
  return [...names].map(([key, name]) => ({ key, name }));
}

/** The function a path is in, if any. */
function functionAt(sheet: EventSheet, path: Path): FunctionDeclarationNode | undefined {
  const block = itemAt(sheet, path.slice(0, 1));
  return block?.kind === "functionDeclaration" ? block : undefined;
}

/** Made anew for each dialog: what it is on does not change while it is open. */
export function EventEditorDialog(props: {
  readonly shown: EventEditorDialogState;
  readonly sheet: EventSheet;
  readonly context: SheetContext;
  readonly error: string;
  /** Changes the sheet; false when the edit is refused. */
  readonly onChange: (action: (sheet: EventSheet) => Edited) => boolean;
  readonly onRemove: (path: Path) => boolean | Promise<boolean>;
  readonly onClose: () => void;
}) {
  const { shown } = props;
  const at = "path" in shown ? shown.path : undefined;
  const item = at && itemAt(props.sheet, at);
  const common = { onClose: props.onClose, onRemove: at && (() => props.onRemove(at)) };
  switch (shown.kind) {
    case "line": {
      const { parent, path } = shown;
      const before =
        parent === undefined ? [] : nodesOf(props.sheet, parent).slice(0, path?.at(-1));
      return (
        <LineDialog
          {...common}
          error={props.error}
          line={item as EventLine | undefined}
          isAction={shown.isAction}
          start={shown.start}
          canJoin={before.some(isCondition)}
          isNewEvent={parent === undefined}
          inFunction={functionAt(props.sheet, parent ?? [])}
          context={props.context}
          onSubmit={(line, name) =>
            props.onChange((now) => {
              if (path !== undefined) return matchGroup(replaceItem(now, path, line));
              return parent === undefined
                ? addBlock(now, { ...NEW_EVENT, name: name.trim() || undefined, body: [line] })
                : matchGroup(addLine(now, parent, line));
            })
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
          objects={props.context.objects.map(({ name }) => name)}
          sections={canMove(props.sheet, shown.path) ? sectionChoices(props.sheet) : []}
          section={pathKey(shown.path.slice(0, -1))}
          onSubmit={(settings, section) =>
            props.onChange((now) => {
              const { sheet } = changeEvent(now, shown.path, settings);
              return canMove(sheet, shown.path)
                ? moveToSection(sheet, shown.path, toPath(section))
                : { sheet, path: shown.path };
            })
          }
        />
      ) : undefined;
    case "comment":
      return (
        <CommentDialog
          error={props.error}
          onClose={common.onClose}
          isNew={shown.isNew ?? false}
          text={shown.isNew ? "" : commentAt(props.sheet, shown.path)}
          hasColors={
            shown.isNew ||
            [undefined, "section"].includes(itemAt(props.sheet, shown.path.slice(0, -1))?.kind)
          }
          onSubmit={(comment) =>
            props.onChange((now) =>
              shown.isNew
                ? addSectionComment(now, shown.path, comment)
                : setComment(now, shown.path, comment),
            )
          }
        />
      );
    case "newSection":
      return (
        <SectionDialog
          {...common}
          error={props.error}
          section={undefined}
          sections={sectionChoices(props.sheet)}
          inside={pathKey(shown.inside ?? [])}
          onSubmit={(settings, key) =>
            props.onChange((now) => {
              const inside = toPath(key);
              const place = inside === undefined ? { after: shown.after } : { inside };
              return addSection(now, settings, place);
            })
          }
        />
      );
    case "section":
      return item?.kind === "section" ? (
        <SectionDialog
          {...common}
          error={props.error}
          section={item}
          sections={sectionChoices(props.sheet, shown.path)}
          inside={pathKey(shown.path.slice(0, -1))}
          onSubmit={(settings, key) =>
            props.onChange((now) =>
              moveToSection(
                changeSection(now, shown.path, settings).sheet,
                shown.path,
                toPath(key),
              ),
            )
          }
        />
      ) : undefined;
    case "function": {
      const previous = item?.kind === "functionDeclaration" ? item : undefined;
      return (
        <FunctionDialog
          {...common}
          error={props.error}
          header={previous && formatEventLine(previous).replace(/^function /, "")}
          onSubmit={(header) =>
            props.onChange((now) => {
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
}
