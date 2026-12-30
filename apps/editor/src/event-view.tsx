/** What the views of an event sheet share: the grid, the list and the panel of an event. */
import type { EventLine } from "@fennec-wge/compiler";
import type { Project } from "@fennec-wge/format";
import { type Element, Show } from "solid-js";
import { colorStyle, splitComment } from "./event-colors.ts";
import type { Join } from "./event-edits.ts";
import type { SheetContext } from "./event-members.ts";
import { type Column, type LineView, pathKey } from "./event-rows.ts";
import type { RowDrag, SectionActions } from "./event-section.tsx";
import { type Path, toVisible } from "./event-tree.ts";
import { Icon } from "./icon.tsx";
import { type ImageUrl, Thumbnail } from "./object-thumbnail.tsx";
import type { Look } from "./scene-view.ts";

/** What the views of a sheet show, and what they ask of the editor. */
export interface EventView {
  readonly context: () => SheetContext;
  readonly project: () => Project;
  readonly looks: () => ReadonlyMap<string, Look>;
  readonly url: ImageUrl;
  readonly busy: () => boolean;
  /** Key of the path selected. */
  readonly selected: () => string;
  readonly select: (path: Path) => void;
  /** Opens the dialog of what is at a path. */
  readonly open: (path: Path) => void;
  /** Opens the dialog that adds a condition or an action, for what a column stands for. */
  readonly add: (parent: Path, isAction: boolean, column?: Column) => void;
  /** Goes to an action in the panel of its event. */
  readonly showInPanel: (path: Path) => void;
  /** Puts a line in the place of another; false when it is refused. */
  readonly replace: (path: Path, line: () => EventLine) => boolean;
  /** Changes how a condition joins those above it. */
  readonly join: (path: Path, join: Join) => void;
  readonly sections: SectionActions;
  readonly drag: RowDrag;
}

/** An object in a sentence: its picture with its name to hover, or its icon and its name. */
export function ObjectPicture(props: { readonly name: string; readonly view: EventView }) {
  const object = () => props.view.project().objects.find(({ name }) => name === props.name);
  const hasPicture = () => props.view.looks().get(object()?.id ?? "")?.kind === "sprite";
  return (
    <span class="object" title={props.name}>
      <Show when={object()}>
        {(shown) => (
          <Thumbnail
            project={props.view.project()}
            object={shown()}
            look={props.view.looks().get(shown().id)}
            url={props.view.url}
          />
        )}
      </Show>
      <span class={hasPicture() ? "unseen" : ""}>{toVisible(props.name)}</span>
    </span>
  );
}

/** A row that can be selected, and opened with Enter or a double click. */
export function SelectRow(props: {
  readonly path: Path;
  readonly class: string;
  readonly view: EventView;
  readonly children: Element;
}) {
  return (
    <button
      type="button"
      class={`event-row ${props.class}`}
      data-path={pathKey(props.path)}
      aria-current={props.view.selected() === pathKey(props.path) ? "true" : undefined}
      {...rowEvents(
        () => props.path,
        props.view,
        () => props.view.open(props.path),
      )}
    >
      {props.children}
    </button>
  );
}

/** What selects a row, and opens it with Enter or a double click. */
export const rowEvents = (
  path: () => Path,
  view: EventView,
  open: (target: EventTarget | null) => void,
) => ({
  onFocus: () => view.select(path()),
  onClick: (event: MouseEvent & { readonly currentTarget: HTMLElement }) => {
    // Safari does not focus a button clicked, and the keys act on what has the focus.
    event.currentTarget.focus();
    view.select(path());
    // 0 from the keyboard or a screen reader, 2 for a double click.
    if (event.detail !== 1) open(event.detail === 0 ? null : event.target);
  },
});

/** The comments above a line, or apart. */
export function CommentLine(props: { readonly line: LineView; readonly view: EventView }) {
  const comment = () => splitComment(props.line.comment);
  return (
    <Show when={props.line.comment !== ""}>
      <div class={comment().colors ? "colored" : ""} style={colorStyle(comment().colors)}>
        <SelectRow path={props.line.commentPath} class="comment" view={props.view}>
          <Icon name="message-square" /> <span>{toVisible(comment().text)}</span>
        </SelectRow>
      </div>
    </Show>
  );
}
