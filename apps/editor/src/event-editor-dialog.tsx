/** The dialog open over an event sheet: for a line, an event, a comment or a function. */
import {
  type EventLine,
  type EventSheet,
  type FunctionDeclarationNode,
  formatEventLine,
} from "@fennec-wge/compiler";
import { CommentDialog, EventDialog, FunctionDialog } from "./event-dialogs.tsx";
import {
  addBlock,
  addLine,
  changeEvent,
  commentAt,
  type Edited,
  NEW_EVENT,
  readFunction,
  replaceItem,
  setComment,
} from "./event-edits.ts";
import type { Statement } from "./event-line.ts";
import type { SheetContext } from "./event-members.ts";
import { type Item, itemAt, nodesOf, type Path } from "./event-tree.ts";
import { LineDialog } from "./line-dialog.tsx";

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
  | { readonly kind: "comment"; readonly path: Path }
  | { readonly kind: "function"; readonly path?: Path };

const isTest = (item: Item) => item.kind === "condition" || item.kind === "or";

/** The dialog that changes what is at a path. */
export function dialogFor(sheet: EventSheet, path: Path): EventEditorDialogState | undefined {
  const item = itemAt(sheet, path);
  if (item === undefined) return undefined;
  switch (item.kind) {
    case "comment":
      return { kind: "comment", path };
    case "event":
      return { kind: "event", path };
    case "forEach":
      return { kind: "event", path: path.slice(0, -1), isLoop: true };
    case "functionDeclaration":
      return { kind: "function", path };
    default:
      return { kind: "line", parent: path.slice(0, -1), path, isAction: !isTest(item) };
  }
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
  readonly onRemove: (path: Path) => boolean;
  readonly onClose: () => void;
}) {
  const { shown } = props;
  const item = shown.path && itemAt(props.sheet, shown.path);
  const common = {
    onClose: props.onClose,
    onRemove: shown.path && (() => props.onRemove(shown.path as Path)),
  };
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
          canJoin={before.some(isTest)}
          inFunction={functionAt(props.sheet, parent ?? [])}
          context={props.context}
          onSubmit={(line) =>
            props.onChange((now) => {
              if (path !== undefined) return replaceItem(now, path, line);
              return parent === undefined
                ? addBlock(now, { ...NEW_EVENT, body: [line] })
                : addLine(now, parent, line);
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
          onSubmit={(settings) => props.onChange((now) => changeEvent(now, shown.path, settings))}
        />
      ) : undefined;
    case "comment":
      return (
        <CommentDialog
          error={props.error}
          onClose={common.onClose}
          text={commentAt(props.sheet, shown.path)}
          onSubmit={(comment) => props.onChange((now) => setComment(now, shown.path, comment))}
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
