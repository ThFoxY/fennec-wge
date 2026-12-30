/**
 * An event sheet as a grid, with a column for each object, or as a list, with the actions in
 * their order (docs/adr/0077). The conditions are the same in both.
 */
import { formatEventLine } from "@fennec-wge/compiler";
import { createMemo, For, Show } from "solid-js";
import { colorStyle } from "./event-colors.ts";
import { phraseOf, phraseText } from "./event-phrases.ts";
import {
  alwaysRuns,
  type BlockRow,
  type Column,
  cellsOf,
  columnKey,
  type EventRow,
  type LineView,
  pathKey,
  type SectionRow,
  titleOf,
} from "./event-rows.ts";
import { dropEvents, Grip, JoinWord, SectionBar } from "./event-section.tsx";
import { isCondition, isJoined, type Path, toVisible } from "./event-tree.ts";
import { CommentLine, type EventView, ObjectPicture, rowEvents, SelectRow } from "./event-view.tsx";
import { Icon, IconButton, type IconName } from "./icon.tsx";
import { PhraseRow } from "./phrase-row.tsx";

const GROUP_ICONS: Readonly<Record<string, IconName>> = {
  Variables: "variable",
  Functions: "square-function",
};

/** The conditions of an event, those joined by `or` or `xor` together. */
export function Tests(props: { readonly row: BlockRow; readonly view: EventView }) {
  /** Place of the first group that tests something: a word joins those after it. */
  const first = () =>
    props.row.tests.findIndex((group) => group.some(({ item }) => item?.kind === "condition"));
  return (
    <>
      <For each={props.row.tests} keyed={false}>
        {(group, groupIndex) => (
          <div class={group().length > 1 ? "any-of" : ""}>
            <For each={group()} keyed={false}>
              {(line) => (
                <>
                  <CommentLine line={line()} view={props.view} />
                  <Show when={testOf(line())}>
                    {(test) => (
                      <div class="joined">
                        <JoinWord
                          path={line().path}
                          word={wordOf(test()) ?? (groupIndex > first() ? "and" : undefined)}
                          view={props.view}
                        />
                        <PhraseRow line={test()} path={line().path} view={props.view} />
                      </div>
                    )}
                  </Show>
                </>
              )}
            </For>
          </div>
        )}
      </For>
      <Show when={alwaysRuns(props.row)}>
        <p class="always">
          <Icon name="infinity" /> Always
        </p>
      </Show>
    </>
  );
}

const testOf = ({ item }: LineView) =>
  isCondition(item) || item?.kind === "forEach" ? item : undefined;
const wordOf = (item: NonNullable<LineView["item"]>) => (isJoined(item) ? item.kind : undefined);

/** The actions of an event in one column. */
function Cell(props: {
  readonly lines: BlockRow["acts"];
  /** Place of the column, from 1. */
  readonly column: number;
  readonly view: EventView;
}) {
  const phrases = createMemo(() =>
    props.lines.flatMap(({ item }) =>
      item === undefined ? [] : [phraseOf(item, props.view.context())],
    ),
  );
  const path = (): Path => props.lines[0]?.path ?? [];
  const isOne = () => props.lines.length === 1;
  const isCurrent = () =>
    props.lines.some((line) => pathKey(line.path) === props.view.selected()) ? "true" : undefined;
  const label = () => {
    const texts = phrases().map(phraseText).join("; ");
    return isOne() ? texts : `${props.lines.length} actions: ${texts}`;
  };
  return (
    <button
      type="button"
      class="event-cell"
      style={{ "grid-column": String(props.column) }}
      data-path={pathKey(path())}
      aria-current={isCurrent()}
      aria-label={label()}
      title={label()}
      {...rowEvents(path, props.view, () =>
        isOne() ? props.view.open(path()) : props.view.showInPanel(path()),
      )}
    >
      <Show
        when={isOne()}
        fallback={
          <>
            <Icon name="ellipsis" />
            {props.lines.length}
          </>
        }
      >
        <Icon name={phrases()[0]?.icon ?? "code"} />
      </Show>
    </button>
  );
}

/** An event or a function: its number, its conditions, then its actions. */
function Block(props: {
  readonly row: BlockRow;
  readonly columns: readonly Column[];
  readonly isGrid: boolean;
  readonly builtIns: ReadonlySet<string>;
  readonly isSelected: boolean;
  readonly view: EventView;
}) {
  const name = () => toVisible(titleOf(props.row));
  const title = () => {
    const { block } = props.row;
    return toVisible(
      block.kind === "event" ? (block.name ?? "") : formatEventLine(block).replace("function ", ""),
    );
  };
  const isDisabled = () => props.row.block.kind === "event" && props.row.block.disabled;
  const cells = createMemo(() => cellsOf(props.row, props.builtIns));
  /** The columns the event acts in, and their place: the others have nothing in the page. */
  const filled = createMemo(() =>
    props.columns.flatMap((column, index) => {
      const lines = cells().get(columnKey(column));
      return lines === undefined ? [] : [{ lines, column: index + 1 }];
    }),
  );
  const isOver = () => props.view.drag.over() === pathKey(props.row.path);
  /** The column under the pointer. */
  const columnAt = (event: MouseEvent & { readonly currentTarget: HTMLElement }) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    return Math.floor(((event.clientX - left) / width) * props.columns.length);
  };
  return (
    <div
      class={`event ${props.isSelected ? "selected" : ""} ${props.row.isOff ? "off" : ""} ${isOver() ? "drop-before" : ""}`}
      style={{ "--depth": String(props.row.depth), ...colorStyle(props.row.colors) }}
      {...dropEvents(() => props.row.path, props.view.drag)}
    >
      <div class="event-left">
        <SelectRow
          path={props.row.path}
          class={`event-number ${props.row.colors ? "colored" : ""}`}
          view={props.view}
        >
          <Show
            when={props.row.number}
            fallback={
              <>
                <Icon name="square-function" />
                <span class="unseen">{name()}</span>
              </>
            }
          >
            <span aria-hidden="true">{props.row.number}</span>
            <span class="unseen">
              {name()}
              {isDisabled() ? " (disabled)" : ""}
            </span>
          </Show>
        </SelectRow>
        <div class="event-tests">
          <Show when={title() !== "" || isDisabled()}>
            {/* The number says it to screen readers. */}
            <p class="event-title" aria-hidden="true">
              {title()} {isDisabled() ? "(disabled)" : ""}
            </p>
          </Show>
          <Tests row={props.row} view={props.view} />
        </div>
        <Show when={props.row.canMove}>
          <Grip path={props.row.path} view={props.view} />
        </Show>
        <IconButton
          icon="plus"
          label={`Add condition to ${name()}`}
          class="add"
          disabled={props.view.busy()}
          onClick={() => props.view.add(props.row.path, false)}
        />
      </div>
      <Show
        when={props.isGrid}
        fallback={
          <div class="event-acts">
            <ol>
              <For each={props.row.acts} keyed={false}>
                {(line) => (
                  <li>
                    <CommentLine line={line()} view={props.view} />
                    <Show when={line().item}>
                      {(item) => <PhraseRow line={item()} path={line().path} view={props.view} />}
                    </Show>
                  </li>
                )}
              </For>
            </ol>
            <IconButton
              icon="plus"
              label={`Add action to ${name()}`}
              class="add"
              disabled={props.view.busy()}
              onClick={() => props.view.add(props.row.path, true)}
            />
          </div>
        }
      >
        {/* biome-ignore lint/a11y/useKeyWithClickEvents: with the keyboard, the panel of the event adds actions */}
        {/* biome-ignore lint/a11y/noStaticElementInteractions: an empty cell is only a place to point at */}
        <div
          class="event-cells"
          onPointerMove={(event) =>
            event.currentTarget.style.setProperty("--pointed", String(columnAt(event)))
          }
          onClick={(event) => {
            if (event.target !== event.currentTarget || props.view.busy()) return;
            props.view.add(props.row.path, true, props.columns[columnAt(event)]);
          }}
        >
          <For each={filled()} keyed={false}>
            {(cell) => <Cell lines={cell().lines} column={cell().column} view={props.view} />}
          </For>
        </div>
      </Show>
    </div>
  );
}

/** The rows of a sheet, under a head with its columns. */
export function EventGrid(props: {
  readonly rows: readonly EventRow[];
  readonly columns: readonly Column[];
  /** False for the list. */
  readonly isGrid: boolean;
  readonly builtIns: ReadonlySet<string>;
  /** Key of the event selected, or that holds the line selected. */
  readonly selectedBlock: string;
  /** Adds an event that starts with a condition; undefined where only functions are. */
  readonly onNewCondition: (() => void) | undefined;
  readonly view: EventView;
}) {
  return (
    <div
      class={`event-grid ${props.isGrid ? "" : "as-list"}`}
      style={{ "--columns": String(props.columns.length) }}
    >
      <Show when={props.isGrid}>
        <div class="event-head">
          <span class="event-left">Conditions</span>
          <For each={props.columns} keyed={columnKey}>
            {(column) => (
              <span class="event-column" title={column().name}>
                <Show
                  when={column().kind === "object"}
                  fallback={
                    <>
                      <span class="thumbnail">
                        <Icon name={GROUP_ICONS[column().name] ?? "puzzle"} />
                      </span>
                      <span>{column().name}</span>
                    </>
                  }
                >
                  <ObjectPicture name={column().name} view={props.view} />
                </Show>
              </span>
            )}
          </For>
        </div>
      </Show>
      <For each={props.rows} keyed={false}>
        {(row) => (
          <Show
            when={blockOf(row())}
            fallback={
              <Show
                when={sectionOf(row())}
                fallback={
                  <div class="event-comment" style={{ "--depth": String(row().depth) }}>
                    <CommentLine line={commentOf(row())} view={props.view} />
                  </div>
                }
              >
                {(section) => <SectionBar row={section()} view={props.view} />}
              </Show>
            }
          >
            {(block) => (
              <Block
                row={block()}
                columns={props.columns}
                isGrid={props.isGrid}
                builtIns={props.builtIns}
                isSelected={props.selectedBlock === pathKey(block().path)}
                view={props.view}
              />
            )}
          </Show>
        )}
      </For>
      <Show when={props.onNewCondition}>
        {(add) => (
          <div class="event-new">
            <IconButton
              icon="plus"
              label="New condition"
              showLabel
              disabled={props.view.busy()}
              onClick={() => add()()}
            />
          </div>
        )}
      </Show>
    </div>
  );
}

const blockOf = (row: EventRow): BlockRow | undefined => (row.kind === "block" ? row : undefined);
const sectionOf = (row: EventRow): SectionRow | undefined =>
  row.kind === "section" ? row : undefined;
const commentOf = (row: EventRow): LineView => ({
  item: undefined,
  path: row.path,
  comment: row.kind === "comment" ? row.comment : "",
  commentPath: row.path,
});
