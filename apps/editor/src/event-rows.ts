/**
 * An event sheet as the rows and the columns of a grid (docs/adr/0077). The grid, the list and
 * the panel of an event show these; none of it is stored.
 */
import type {
  ActionNode,
  EventNode,
  EventSheet,
  FunctionDeclarationNode,
  ReturnNode,
} from "@fennec-wge/compiler";
import { type Item, isBlock, itemIndex, type Path, toUnits, type Unit } from "./event-tree.ts";

/** The key of a path, in the page. */
export const pathKey = (path: Path): string => path.join(".");
/** The path a key stands for. */
export const toPath = (key: string): Path | undefined =>
  key === "" ? undefined : key.split(".").map(Number);

/** A line of an event with its comments, or comments apart. */
export interface LineView<Line extends Item = Item> {
  readonly item: Line | undefined;
  readonly path: Path;
  /** The comments just above the line, and the path that selects them. */
  readonly comment: string;
  readonly commentPath: Path;
}

type Act = ActionNode | ReturnNode;

/** An event or a function. */
export interface BlockRow {
  readonly kind: "block";
  readonly path: Path;
  /** How many events it is in. */
  readonly depth: number;
  /** The place of an event in the sheet, from 1; undefined for a function. */
  readonly number: number | undefined;
  readonly block: EventNode | FunctionDeclarationNode;
  /** True when it does not run: it is disabled, or in an event that is. */
  readonly isOff: boolean;
  /** The conditions, each with those joined to it by `or`; the loop is alone in the first. */
  readonly tests: readonly (readonly LineView[])[];
  /** The actions, from first to last. */
  readonly acts: readonly LineView<Act>[];
}

/** Comments between events, or above one. */
export interface CommentRow {
  readonly kind: "comment";
  readonly path: Path;
  readonly depth: number;
  readonly comment: string;
}

export type EventRow = BlockRow | CommentRow;

type Region = "tests" | "acts" | "blocks";
const regionOf = (item: Item): Region =>
  isBlock(item) ? "blocks" : item.kind === "action" || item.kind === "return" ? "acts" : "tests";

/** The units of a body, by part. Comments apart go with what follows them. */
function unitsByRegion(nodes: readonly Item[]): Record<Region, Unit[]> {
  const found: Record<Region, Unit[]> = { tests: [], acts: [], blocks: [] };
  let region: Region = "blocks";
  for (const unit of toUnits(nodes).toReversed()) {
    if (unit.item !== undefined) region = regionOf(unit.item);
    found[region].unshift(unit);
  }
  return found;
}

const commentOf = ({ comments }: Unit): string => comments.map(({ text }) => text).join("\n");

const toLine = (unit: Unit, container: Path): LineView => ({
  item: unit.item,
  path: [...container, itemIndex(unit)],
  comment: commentOf(unit),
  commentPath: [...container, unit.start],
});

function groupTests(lines: readonly LineView[]): LineView[][] {
  const groups: LineView[][] = [];
  for (const line of lines) {
    const last = groups.at(-1);
    if (line.item?.kind === "or" && last !== undefined) last.push(line);
    else groups.push([line]);
  }
  return groups;
}

/** The rows of a sheet, from top to bottom: an event comes before those inside it. */
export function rowsOf(sheet: EventSheet): EventRow[] {
  const rows: EventRow[] = [];
  let events = 0;
  const visit = (units: readonly Unit[], container: Path, isOff: boolean): void => {
    const depth = container.length;
    for (const unit of units) {
      if (unit.comments.length > 0) {
        const path = [...container, unit.start];
        rows.push({ kind: "comment", path, depth, comment: commentOf(unit) });
      }
      const { item } = unit;
      if (!isBlock(item)) continue;
      const path = [...container, itemIndex(unit)];
      const { tests, acts, blocks } = unitsByRegion(item.body);
      const isEvent = item.kind === "event";
      if (isEvent) events += 1;
      const off = isOff || (isEvent && item.disabled);
      rows.push({
        kind: "block",
        path,
        depth,
        number: isEvent ? events : undefined,
        block: item,
        isOff: off,
        tests: groupTests(tests.map((test) => toLine(test, path))),
        acts: acts.map((act) => toLine(act, path) as LineView<Act>),
      });
      visit(blocks, path, off);
    }
  };
  visit(toUnits(sheet.items), [], false);
  return rows;
}

/** A column of the grid: an object, or what is not one, such as the variables. */
export interface Column {
  readonly kind: "group" | "object";
  readonly name: string;
}

export const columnKey = ({ kind, name }: Column): string => `${kind}:${name}`;

const VARIABLES: Column = { kind: "group", name: "Variables" };
const FUNCTIONS: Column = { kind: "group", name: "Functions" };

/** The column an action is in: that of what it changes. */
export function columnOf(act: Act, builtIns: ReadonlySet<string>): Column {
  if (act.kind === "return" || act.statement.kind === "function") return FUNCTIONS;
  const { statement } = act;
  if (statement.kind === "assignment") {
    const { target } = statement;
    return target.kind === "scopeVariable" ? VARIABLES : { kind: "object", name: target.owner };
  }
  const isBuiltIn = !statement.quoted && builtIns.has(statement.owner);
  return { kind: isBuiltIn ? "group" : "object", name: statement.owner };
}

/**
 * The columns of a sheet: the built-ins that act, the variables, the functions, then the
 * objects, and any other object an action names.
 */
export function columnsOf(
  rows: readonly EventRow[],
  builtIns: ReadonlySet<string>,
  objects: readonly string[],
): Column[] {
  const columns = [
    ...[...builtIns].map((name): Column => ({ kind: "group", name })),
    VARIABLES,
    FUNCTIONS,
    ...objects.map((name): Column => ({ kind: "object", name })),
    ...rows.flatMap((row) =>
      row.kind === "block"
        ? row.acts.flatMap(({ item }) => (item === undefined ? [] : [columnOf(item, builtIns)]))
        : [],
    ),
  ];
  return [...new Map(columns.map((column) => [columnKey(column), column])).values()];
}

/** The actions of an event by the key of their column, each column from first to last. */
export function cellsOf(
  row: BlockRow,
  builtIns: ReadonlySet<string>,
): Map<string, LineView<Act>[]> {
  const cells = new Map<string, LineView<Act>[]>();
  for (const line of row.acts) {
    if (line.item === undefined) continue;
    const key = columnKey(columnOf(line.item, builtIns));
    cells.set(key, [...(cells.get(key) ?? []), line]);
  }
  return cells;
}

/** The names of a block, for the eyes and for screen readers: `Event 3: Collect`. */
export function titleOf({ block, number }: BlockRow): string {
  if (block.kind === "functionDeclaration") return `Function ${block.name}`;
  return block.name === undefined ? `Event ${number}` : `Event ${number}: ${block.name}`;
}

/** The lines of an event that has loops, conditions or both: none means that it always runs. */
export const alwaysRuns = ({ tests }: BlockRow): boolean =>
  tests.flat().every(({ item }) => item === undefined || item.kind === "forEach");
