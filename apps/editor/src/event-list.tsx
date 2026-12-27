/** The rows of the event editor: events, with their conditions, their actions and their events. */
import {
  type EventNode,
  type FunctionDeclarationNode,
  formatEventLine,
} from "@fennec-wge/compiler";
import { type Element, For, Show } from "solid-js";
import {
  type Item,
  isBlock,
  itemIndex,
  type Path,
  toUnits,
  toVisible,
  type Unit,
} from "./event-tree.ts";

/** What the rows ask of the editor. */
export interface EventListActions {
  /** Key of the path selected. */
  readonly selected: () => string;
  readonly select: (path: Path) => void;
  /** Opens the dialog of what is at a path. */
  readonly open: (path: Path) => void;
  /** Opens the dialog that adds a condition or an action to an event. */
  readonly add: (parent: Path, isAction: boolean) => void;
  readonly busy: () => boolean;
}

export const pathKey = (path: Path): string => path.join(".");
export const toPath = (key: string): Path | undefined =>
  key === "" ? undefined : key.split(".").map(Number);

type Block = EventNode | FunctionDeclarationNode;

type Region = "tests" | "acts" | "blocks";
const regionOf = (item: Item): Region =>
  isBlock(item) ? "blocks" : item.kind === "action" || item.kind === "return" ? "acts" : "tests";

/** The units of one part of a body. Comments apart go with what follows them. */
function unitsIn(nodes: readonly Item[], wanted: Region): Unit[] {
  const units = toUnits(nodes);
  let region: Region = "blocks";
  return units
    .toReversed()
    .filter(({ item }) => {
      if (item !== undefined) region = regionOf(item);
      return region === wanted;
    })
    .toReversed();
}

/** A row that can be selected: a button, which opens with Enter or a double click. */
function Row(props: {
  readonly path: Path;
  readonly class: string;
  readonly actions: EventListActions;
  readonly children: Element;
}) {
  return (
    <button
      type="button"
      class={`event-row ${props.class}`}
      data-path={pathKey(props.path)}
      aria-current={props.actions.selected() === pathKey(props.path) ? "true" : undefined}
      onFocus={() => props.actions.select(props.path)}
      onClick={({ currentTarget, detail }) => {
        // Safari does not focus a button clicked, and the keys act on what has the focus.
        currentTarget.focus();
        props.actions.select(props.path);
        // 0 from the keyboard or a screen reader, 2 for a double click.
        if (detail !== 1) props.actions.open(props.path);
      }}
    >
      {props.children}
    </button>
  );
}

function Comments(props: {
  readonly unit: Unit;
  readonly container: Path;
  readonly actions: EventListActions;
}) {
  return (
    <Show when={props.unit.comments.length > 0}>
      <Row path={[...props.container, props.unit.start]} class="comment" actions={props.actions}>
        {toVisible(props.unit.comments.map(({ text }) => `# ${text}`).join("\n"))}
      </Row>
    </Show>
  );
}

/** The conditions or the actions of an event. */
function Lines(props: {
  readonly block: Block;
  readonly name: string;
  readonly path: Path;
  readonly isAction: boolean;
  readonly actions: EventListActions;
}) {
  const what = () => (props.isAction ? "action" : "condition");
  return (
    <div class="event-lines">
      <For each={unitsIn(props.block.body, props.isAction ? "acts" : "tests")} keyed={false}>
        {(unit) => (
          <>
            <Comments unit={unit()} container={props.path} actions={props.actions} />
            <Show when={unit().item}>
              {(item) => (
                <Row path={[...props.path, itemIndex(unit())]} class="code" actions={props.actions}>
                  {toVisible(formatEventLine(item()).replace(/^(when|do) /, ""))}
                </Row>
              )}
            </Show>
          </>
        )}
      </For>
      <button
        type="button"
        class="link"
        disabled={props.actions.busy()}
        aria-label={`Add ${what()} to ${props.name}`}
        onClick={() => props.actions.add(props.path, props.isAction)}
      >
        Add {what()}
      </button>
    </div>
  );
}

/** Events and functions, one under the other. */
export function Nodes(props: {
  readonly nodes: readonly Item[];
  readonly container: Path;
  readonly actions: EventListActions;
}) {
  return (
    <ul class="events">
      <For each={unitsIn(props.nodes, "blocks")} keyed={false}>
        {(unit) => {
          const path = () => [...props.container, itemIndex(unit())];
          const block = () => {
            const { item } = unit();
            return isBlock(item) ? item : undefined;
          };
          return (
            <li>
              <Comments unit={unit()} container={props.container} actions={props.actions} />
              <Show when={block()}>
                {(shown) => {
                  const name = () => {
                    const now = shown();
                    return now.kind === "event" ? (now.name ?? "Event") : now.name;
                  };
                  const isDisabled = () => {
                    const now = shown();
                    return now.kind === "event" && now.disabled;
                  };
                  const inside = () => unitsIn(shown().body, "blocks").length > 0;
                  return (
                    <div class={isDisabled() ? "event disabled" : "event"}>
                      <Row path={path()} class="event-name" actions={props.actions}>
                        {toVisible(shown().kind === "event" ? name() : formatEventLine(shown()))}
                        {isDisabled() ? " (disabled)" : ""}
                      </Row>
                      <div class="event-body">
                        <Lines
                          block={shown()}
                          name={name()}
                          path={path()}
                          isAction={false}
                          actions={props.actions}
                        />
                        <Lines
                          block={shown()}
                          name={name()}
                          path={path()}
                          isAction
                          actions={props.actions}
                        />
                      </div>
                      <Show when={inside()}>
                        <Nodes nodes={shown().body} container={path()} actions={props.actions} />
                      </Show>
                    </div>
                  );
                }}
              </Show>
            </li>
          );
        }}
      </For>
    </ul>
  );
}
