/**
 * Edits of an event sheet as a tree (docs/adr/0075): each gives a new sheet, and keeps the
 * comments and the blank lines of the rest.
 */
import {
  type BodyItem,
  type CommentNode,
  type EventLine,
  type EventNode,
  type EventSheet,
  type FunctionDeclarationNode,
  parseEventSheet,
  type SectionNode,
} from "@fennec-wge/compiler";
import {
  changeNodes,
  type Item,
  isBlock,
  isCondition,
  isJoined,
  itemAt,
  nodesIn,
  nodesOf,
  type Path,
  splitPath,
  toUnits,
  type Unit,
  unitAt,
  withBlank,
} from "./event-tree.ts";
import { ProjectStorageError } from "./project-storage.ts";

/** A sheet after an edit, and the place of what it changed. */
export interface Edited {
  readonly sheet: EventSheet;
  /** Undefined when nothing is left there. */
  readonly path: Path | undefined;
}

/** An empty event. Its ID comes when the sheet is written. */
export const NEW_EVENT: EventNode = {
  kind: "event",
  id: undefined,
  idAt: undefined,
  name: undefined,
  disabled: false,
  body: [],
  line: 0,
  blankLineBefore: true,
};

/** Adds an event, a section or a function at the end of the sheet, or after what is at a path. */
export function addBlock(
  sheet: EventSheet,
  block: EventNode | FunctionDeclarationNode | SectionNode,
  after?: Path,
): Edited {
  // A function is at the top level, and so is what comes after one of its lines.
  const isTop = block.kind === "functionDeclaration" || after === undefined;
  const [container, last] = isTop ? [[], after?.[0] ?? sheet.items.length - 1] : splitPath(after);
  // A comment selected stays with what it is about.
  const nodes = nodesOf(sheet, container);
  const unit = unitAt(nodes, last);
  const index = unit === undefined ? nodes.length : unit.start + nodesIn(unit).length;
  const next = changeNodes(sheet, container, (all) => all.toSpliced(index, 0, block));
  return { sheet: next, path: [...container, index] };
}

/** Adds an event at the end of the body of another, or of a section. */
export function addSubEvent(sheet: EventSheet, parent: Path): Edited {
  const index = nodesOf(sheet, parent).length;
  const next = changeNodes(sheet, parent, (nodes) => [...nodes, NEW_EVENT]);
  return { sheet: next, path: [...parent, index] };
}

const isTest = (item: Item): boolean => item.kind === "forEach" || isCondition(item);
const isAct = (item: Item): boolean => item.kind === "action" || item.kind === "return";

/** Adds a line to an event, after its other conditions or actions. */
export function addLine(sheet: EventSheet, parent: Path, line: EventLine): Edited {
  const nodes = nodesOf(sheet, parent);
  const lastTest = nodes.findLastIndex(isTest);
  const index = (isAct(line) ? Math.max(nodes.findLastIndex(isAct), lastTest) : lastTest) + 1;
  const next = changeNodes(sheet, parent, (all) => all.toSpliced(index, 0, line));
  return { sheet: next, path: [...parent, index] };
}

/** Puts another item in the place of one, with the same blank line before it. */
export function replaceItem(sheet: EventSheet, path: Path, item: Item): Edited {
  const [container, index] = splitPath(path);
  const next = changeNodes(sheet, container, (nodes) =>
    nodes.map((node, position) =>
      position === index ? withBlank(item, node.blankLineBefore) : node,
    ),
  );
  return { sheet: next, path };
}

/** Removes an item with the comments just above it, or comments apart. */
export function removeItem(sheet: EventSheet, path: Path): Edited {
  const [container, index] = splitPath(path);
  const unit = unitAt(nodesOf(sheet, container), index);
  if (unit === undefined) return { sheet, path: undefined };
  const { start } = unit;
  const end = start + unit.comments.length + (unit.item === undefined ? 0 : 1);
  const next = changeNodes(sheet, container, (nodes) => {
    const left = nodes.toSpliced(start, end - start);
    // Comments apart, above, stay apart.
    const next = left[start];
    if (next !== undefined && nodes[start]?.blankLineBefore) left[start] = withBlank(next, true);
    const after = left.slice(start).findIndex((node) => node.kind !== "comment");
    const following = after < 0 ? undefined : left[start + after];
    // The next test of the group starts it now: joined to another group, it would mean more.
    if (unit.item?.kind === "condition" && isJoined(following)) {
      left[start + after] = { ...following, kind: "condition" };
    }
    return left;
  });
  const left = nodesOf(next, container);
  if (left.length > 0)
    return { sheet: next, path: [...container, Math.min(start, left.length - 1)] };
  return { sheet: next, path: container.length === 0 ? undefined : container };
}

/** What moves over what: events over events, groups of tests over groups, and so on. */
function rowsAround(units: readonly Unit[], unit: Unit): (readonly Unit[])[] {
  const { item } = unit;
  if (item === undefined || item.kind === "forEach") return [];
  if (isBlock(item)) return units.filter((other) => isBlock(other.item)).map((other) => [other]);
  if (isAct(item)) {
    return units
      .filter(({ item: other }) => other !== undefined && isAct(other))
      .map((one) => [one]);
  }
  const groups: Unit[][] = [];
  let apart: Unit[] = [];
  for (const other of units) {
    if (other.item === undefined) {
      apart.push(other);
      continue;
    }
    // Comments apart inside a group belong to it.
    if (other.item.kind === "condition") groups.push([other]);
    else if (isJoined(other.item)) groups.at(-1)?.push(...apart, other);
    apart = [];
  }
  if (item.kind === "condition") return groups;
  const group = groups.find((candidate) => candidate.includes(unit)) ?? [];
  return group.filter((one) => one.item !== undefined).map((one) => [one]);
}

/**
 * Moves an item one place up (-1) or down (1), with its comments. A `when` moves with its `or`
 * or `xor` lines, and these stay in their group, so that the event tests the same.
 */
export function moveItem(sheet: EventSheet, path: Path, step: -1 | 1): Edited {
  const [container, index] = splitPath(path);
  const nodes = nodesOf(sheet, container);
  const units = toUnits(nodes);
  const moved = unitAt(nodes, index);
  const unit = units.find(({ start }) => start === moved?.start);
  if (unit === undefined) return { sheet, path };
  const rows = rowsAround(units, unit);
  const from = rows.findIndex((row) => row.includes(unit));
  const first = rows[Math.min(from, from + step)];
  const second = rows[Math.max(from, from + step)];
  if (from < 0 || first === undefined || second === undefined) return { sheet, path };

  const a = first.flatMap(nodesIn);
  const b = second.flatMap(nodesIn);
  const aStart = first[0]?.start ?? 0;
  const bStart = second[0]?.start ?? 0;
  const between = nodes.slice(aStart + a.length, bStart);
  // The layout stays: blank lines belong to the place, and so does the word that starts a group.
  const [aHead, bHead] = [a[0], b[0]];
  if (aHead === undefined || bHead === undefined) return { sheet, path };
  a[0] = withBlank(aHead, bHead.blankLineBefore);
  b[0] = withBlank(bHead, aHead.blankLineBefore);
  if (isJoined(unit.item) || isJoined(second[0]?.item)) {
    const kinds = [first[0]?.item?.kind, second[0]?.item?.kind];
    setKind(a, kinds[1]);
    setKind(b, kinds[0]);
  }
  const next = changeNodes(sheet, container, (all) =>
    all.toSpliced(aStart, bStart + b.length - aStart, ...b, ...between, ...a),
  );
  const offset = index - unit.start;
  const start = step < 0 ? aStart : aStart + b.length + between.length;
  return { sheet: next, path: [...container, start + offset] };
}

/** Moves an item several places up (below 0) or down. */
export function moveItemBy(sheet: EventSheet, path: Path, places: number): Edited {
  let edited: Edited = { sheet, path };
  for (let left = Math.abs(places); left > 0; left -= 1) {
    edited = moveItem(edited.sheet, edited.path ?? path, places < 0 ? -1 : 1);
  }
  return edited;
}

function setKind(nodes: Item[], kind: Item["kind"] | undefined): void {
  const last = nodes.at(-1);
  if (!isCondition(last)) return;
  if (kind === "condition" || kind === "or" || kind === "xor") {
    nodes[nodes.length - 1] = { ...last, kind } as Item;
  }
}

/** How a condition joins those above it: `condition` starts a group, which reads "and". */
export type Join = "condition" | "or" | "xor";

/**
 * Changes how a condition joins those above it. A group has one word: the others of the group
 * take it too.
 */
export function setJoin(sheet: EventSheet, path: Path, join: Join): Edited {
  const [container, index] = splitPath(path);
  const next = changeNodes(sheet, container, (nodes) => {
    const changed = [...nodes];
    const node = nodes[index];
    if (!isCondition(node)) return nodes;
    changed[index] = { ...node, kind: join } as Item;
    if (join === "condition") return changed;
    for (const step of [-1, 1]) {
      for (let at = index + step; at in changed; at += step) {
        const node = changed[at];
        if (node?.kind === "comment") continue;
        if (!isJoined(node)) break;
        changed[at] = { ...node, kind: join };
      }
    }
    return changed;
  });
  return { sheet: next, path };
}

/** After a condition is added or changed: the others of its group take its word. */
export function matchGroup({ sheet, path }: Edited): Edited {
  const item = path && itemAt(sheet, path);
  return path !== undefined && isJoined(item) ? setJoin(sheet, path, item.kind) : { sheet, path };
}

/** Copies an event or a section, its comments and all it holds, just after it, with new IDs. */
export function duplicateBlock(sheet: EventSheet, path: Path): Edited {
  const [container, index] = splitPath(path);
  const unit = unitAt(nodesOf(sheet, container), index);
  if (unit?.item?.kind !== "event" && unit?.item?.kind !== "section") return { sheet, path };
  const withoutIds = <Node extends Item>(node: Node): Node =>
    node.kind === "event" || node.kind === "section"
      ? { ...node, id: undefined, idAt: undefined, body: node.body.map(withoutIds) }
      : node;
  const copies = nodesIn(unit).map(withoutIds);
  const [head] = copies;
  if (head !== undefined) copies[0] = withBlank(head, true);
  const next = changeNodes(sheet, container, (nodes) => nodes.toSpliced(index + 1, 0, ...copies));
  return { sheet: next, path: [...container, index + copies.length] };
}

/** The comments an item has above it, or comments apart, as one text. */
export function commentAt(sheet: EventSheet, path: Path): string {
  const [container, index] = splitPath(path);
  const unit = unitAt(nodesOf(sheet, container), index);
  return (unit?.comments ?? []).map(({ text }) => text).join("\n");
}

/** Changes the comments of an item, or comments apart; an empty text removes them. */
export function setComment(sheet: EventSheet, path: Path, text: string): Edited {
  const [container, index] = splitPath(path);
  const nodes = nodesOf(sheet, container);
  const unit = unitAt(nodes, index);
  if (unit === undefined) return { sheet, path };
  const blank = nodes[unit.start]?.blankLineBefore ?? false;
  const lines = text.trim() === "" ? [] : text.trimEnd().split(/\r\n|[\r\n\u2028\u2029]/);
  const comments = lines.map(
    (line, position): CommentNode => ({
      kind: "comment",
      text: line.trimEnd(),
      line: 0,
      blankLineBefore: blank && position === 0,
    }),
  );
  const { item } = unit;
  const kept = item === undefined ? [] : [withBlank(item, blank && comments.length === 0)];
  const next = changeNodes(sheet, container, (all) =>
    all.toSpliced(unit.start, unit.comments.length + kept.length, ...comments, ...kept),
  );
  const at = unit.start + (item === undefined ? 0 : comments.length);
  const left = nodesOf(next, container).length;
  return { sheet: next, path: left === 0 ? undefined : [...container, Math.min(at, left - 1)] };
}

/** What the settings of an event hold. */
export interface EventSettings {
  readonly name: string;
  readonly disabled: boolean;
  /** Name of the object whose instances the event runs for one by one; `""` for none. */
  readonly forEach: string;
}

export function eventSettings({ name = "", disabled, body }: EventNode): EventSettings {
  const loop = body.find((item) => item.kind === "forEach");
  return { name, disabled, forEach: loop?.owner ?? "" };
}

/** Changes the settings of an event, and keeps its ID, its lines and its sub-events. */
export function changeEvent(sheet: EventSheet, path: Path, settings: EventSettings): Edited {
  const event = itemAt(sheet, path);
  if (event?.kind !== "event") throw new ProjectStorageError("This event is no longer here");
  const name = settings.name.trim();
  const loop = event.body.findIndex((item) => item.kind === "forEach");
  const previous = event.body[loop];
  const at = { line: 0, column: 0 };
  const added: BodyItem[] =
    settings.forEach === ""
      ? []
      : [
          {
            kind: "forEach",
            owner: settings.forEach,
            quoted: false,
            at,
            line: 0,
            blankLineBefore: previous?.blankLineBefore ?? false,
          },
        ];
  const body = loop < 0 ? [...added, ...event.body] : event.body.toSpliced(loop, 1, ...added);
  return replaceItem(sheet, path, {
    ...event,
    name: name === "" ? undefined : name,
    disabled: settings.disabled,
    body,
  });
}

/**
 * Reads the first line of a function, without the word `function`. Its body is that of the
 * function it replaces, if any.
 */
export function readFunction(
  header: string,
  previous?: FunctionDeclarationNode,
): FunctionDeclarationNode {
  const { sheet, issues } = parseEventSheet(`function ${header.trim()}\n`);
  const [declaration] = sheet.items;
  if (issues[0] !== undefined) throw new ProjectStorageError(issues[0].message);
  if (sheet.items.length !== 1 || declaration?.kind !== "functionDeclaration") {
    throw new ProjectStorageError("Write the name of one function, such as addScore()");
  }
  return { ...declaration, body: previous?.body ?? [], blankLineBefore: true };
}
