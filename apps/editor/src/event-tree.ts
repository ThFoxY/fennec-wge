/**
 * Finding and changing the nodes of an event sheet (docs/adr/0075). A path gives the place of
 * an item: its index in the sheet, then in the body of each section or event it is in.
 */
import type {
  BodyItem,
  CommentNode,
  ConditionNode,
  EventNode,
  EventSheet,
  FunctionDeclarationNode,
  OrNode,
  SectionNode,
  SheetItem,
} from "@fennec-wge/compiler";

export type Item = BodyItem | SheetItem;
export type Path = readonly number[];

/** An item with the comments just above it, or comments that belong to no item. */
export interface Unit {
  /** Index of its first node in its container. */
  readonly start: number;
  readonly comments: readonly CommentNode[];
  /** Undefined for comments apart: a blank line follows them, or nothing. */
  readonly item: Item | undefined;
}

/** Index of the item of a unit in its container; of its first comment without an item. */
export const itemIndex = ({ start, comments, item }: Unit): number =>
  item === undefined ? start : start + comments.length;

/**
 * A text of events to show: characters that reorder or hide others are written as `\\u202e`, so
 * that a line reads as it runs. Never what is edited, or written back.
 */
export const toVisible = (text: string): string =>
  text.replace(
    /(?!\n)[\p{Cc}\p{Bidi_Control}\u2028\u2029]/gu,
    (character) => `\\u${character.charCodeAt(0).toString(16).padStart(4, "0")}`,
  );

/** Groups the nodes of a container. */
export function toUnits(nodes: readonly Item[]): Unit[] {
  const units: Unit[] = [];
  let comments: CommentNode[] = [];
  nodes.forEach((node, index) => {
    const start = index - comments.length;
    // A blank line: these comments say something of their own.
    if (node.blankLineBefore && comments.length > 0) {
      units.push({ start, comments, item: undefined });
      comments = [];
    }
    if (node.kind === "comment") {
      comments.push(node);
      return;
    }
    units.push({ start: index - comments.length, comments, item: node });
    comments = [];
  });
  if (comments.length > 0) {
    units.push({ start: nodes.length - comments.length, comments, item: undefined });
  }
  return units;
}

/** What holds other items. */
export type Block = EventNode | FunctionDeclarationNode | SectionNode;

export const isBlock = (item: Item | undefined): item is Block =>
  item?.kind === "event" || item?.kind === "functionDeclaration" || item?.kind === "section";

/** True for a condition, first of its group or joined to those above it. */
export const isCondition = (item: Item | undefined): item is ConditionNode | OrNode =>
  item?.kind === "condition" || isJoined(item);

/** True for a condition joined with `or` or `xor` to those above it. */
export const isJoined = (item: Item | undefined): item is OrNode =>
  item?.kind === "or" || item?.kind === "xor";

/** The nodes a path is in: those of the sheet, or of the body of a section or an event. */
export function nodesOf(sheet: EventSheet, container: Path): readonly Item[] {
  let nodes: readonly Item[] = sheet.items;
  for (const index of container) {
    const item = nodes[index];
    if (!isBlock(item)) return [];
    nodes = item.body;
  }
  return nodes;
}

export const itemAt = (sheet: EventSheet, path: Path): Item | undefined =>
  nodesOf(sheet, path.slice(0, -1))[path.at(-1) ?? -1];

/** Changes the nodes of a container, and keeps everything around it. */
export function changeNodes(
  sheet: EventSheet,
  container: Path,
  change: (nodes: readonly Item[]) => readonly Item[],
): EventSheet {
  const at = (nodes: readonly Item[], path: Path): readonly Item[] => {
    const [index, ...rest] = path;
    if (index === undefined) return change(nodes);
    return nodes.map((node, position) =>
      position === index && isBlock(node) ? ({ ...node, body: at(node.body, rest) } as Item) : node,
    );
  };
  return { items: at(sheet.items, container) as readonly SheetItem[] };
}

export const splitPath = (path: Path): [container: Path, index: number] => [
  path.slice(0, -1),
  path.at(-1) ?? 0,
];

export const withBlank = <Node extends Item>(node: Node, blankLineBefore: boolean): Node =>
  node.blankLineBefore === blankLineBefore ? node : { ...node, blankLineBefore };

export function unitAt(nodes: readonly Item[], index: number): Unit | undefined {
  return toUnits(nodes).find(
    ({ start, comments, item }) =>
      index >= start && index < start + comments.length + (item === undefined ? 0 : 1),
  );
}

export const nodesIn = ({ comments, item }: Unit): Item[] =>
  item === undefined ? [...comments] : [...comments, item];
