/** The panel of the event selected: its conditions, and its actions in the order they run. */
import { createSignal, For, Show } from "solid-js";
import { colorStyle } from "./event-colors.ts";
import { Tests } from "./event-grid.tsx";
import { type BlockRow, titleOf } from "./event-rows.ts";
import { type Path, toVisible } from "./event-tree.ts";
import { CommentLine, type EventView } from "./event-view.tsx";
import { Icon, IconButton } from "./icon.tsx";
import { PhraseRow } from "./phrase-row.tsx";
import { Section } from "./section.tsx";

export function EventPanel(props: {
  readonly row: BlockRow | undefined;
  readonly view: EventView;
  /** Moves an action up or down, by a number of places. */
  readonly onMove: (path: Path, places: number) => void;
}) {
  return (
    <aside class="event-panel" aria-label="Selected event">
      <Show
        when={props.row}
        fallback={
          <p class="hint">Select an event to see its conditions, and its actions in their order.</p>
        }
      >
        {(row) => <Selected row={row()} view={props.view} onMove={props.onMove} />}
      </Show>
    </aside>
  );
}

function Selected(props: {
  readonly row: BlockRow;
  readonly view: EventView;
  readonly onMove: (path: Path, places: number) => void;
}) {
  /** Places of the action dragged, and of the one under it. */
  const [dragged, setDragged] = createSignal<number | undefined>(undefined);
  const [over, setOver] = createSignal<number | undefined>(undefined);
  /** Moves an action to the place of another. Comments apart have no place of their own. */
  const drop = (from: number, to: number) => {
    const { acts } = props.row;
    const line = acts[from];
    const target = acts[to];
    if (line?.item === undefined || target?.item === undefined || from === to) return;
    const places = acts
      .slice(Math.min(from, to), Math.max(from, to))
      .filter(({ item }) => item !== undefined).length;
    props.onMove(line.path, to > from ? places : -places);
  };
  const count = () => props.row.tests.flat().filter(({ item }) => item !== undefined).length;
  const isEvent = () => props.row.block.kind === "event";
  const title = () => props.row.block.name ?? titleOf(props.row);
  return (
    <>
      <header>
        <span
          class={`event-badge ${props.row.colors ? "colored" : ""}`}
          style={colorStyle(props.row.colors)}
        >
          <Show when={props.row.number} fallback={<Icon name="square-function" />}>
            {props.row.number}
          </Show>
        </span>
        <div>
          <h2>{toVisible(title())}</h2>
          <p class="detail">
            {isEvent() ? "Event" : "Function"}
            {props.row.section ? `, in the section ${toVisible(props.row.section.name)}` : ""}
            {props.row.isOff ? ", does not run" : ""}
          </p>
        </div>
        <IconButton
          icon="settings-2"
          label={isEvent() ? "Name, loop and state of the event" : "Name and values"}
          disabled={props.view.busy()}
          onClick={() => props.view.open(props.row.path)}
        />
      </header>
      <Section icon="list-filter" title="Conditions" count={count()}>
        <div class="event-tests">
          <Tests row={props.row} view={props.view} />
        </div>
        <IconButton
          icon="plus"
          label="Add condition"
          showLabel
          disabled={props.view.busy()}
          onClick={() => props.view.add(props.row.path, false)}
        />
      </Section>
      <Section
        icon="list-checks"
        title="Actions, from first to last"
        count={props.row.acts.filter(({ item }) => item !== undefined).length}
      >
        <ol class="event-order">
          <For each={props.row.acts} keyed={false}>
            {(line, index) => (
              <li
                class={over() === index && dragged() !== undefined ? "over" : ""}
                draggable={props.view.busy() || line().item === undefined ? "false" : "true"}
                onDragStart={(event) => {
                  // Firefox drags nothing without data.
                  event.dataTransfer?.setData("text/plain", "");
                  setDragged(index);
                }}
                onDragEnd={() => {
                  setDragged(undefined);
                  setOver(undefined);
                }}
                onDragOver={(event) => {
                  if (dragged() === undefined) return;
                  event.preventDefault();
                  setOver(index);
                }}
                onDrop={(event) => {
                  const from = dragged();
                  if (from === undefined) return;
                  event.preventDefault();
                  setDragged(undefined);
                  drop(from, index);
                }}
              >
                <Icon name="grip-vertical" />
                <div>
                  <CommentLine line={line()} view={props.view} />
                  <Show when={line().item}>
                    {(item) => <PhraseRow line={item()} path={line().path} view={props.view} />}
                  </Show>
                </div>
              </li>
            )}
          </For>
        </ol>
        <Show when={props.row.acts.length > 1}>
          <p class="hint">
            All in the same frame. Drag one, or press Alt and an arrow, if a result must come before
            another.
          </p>
        </Show>
        <IconButton
          icon="plus"
          label="Add action"
          showLabel
          disabled={props.view.busy()}
          onClick={() => props.view.add(props.row.path, true)}
        />
      </Section>
    </>
  );
}
