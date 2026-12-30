/**
 * Where event sheets name an object, to know what still uses it, and renaming objects,
 * variables and what else the project names (docs/adr/0073, docs/adr/0074). Disabled events
 * count too: they can be enabled again.
 */
import { type EventSheetContext, ExpressionChecker } from "./check-expressions.ts";
import { formatEventSheet } from "./format-sheet.ts";
import { parseEventSheet } from "./parse.ts";
import type {
  BodyItem,
  CallNode,
  ComparisonNode,
  EventSheet,
  ExpressionNode,
  ObjectVariableNode,
  ScopeVariableNode,
  SheetItem,
  SourcePosition,
} from "./syntax-tree.ts";

/** Something in a sheet that names an object. */
interface OwnerNode {
  readonly owner: string;
  readonly at: SourcePosition;
}

/** Gives the name for each one of a sheet: the same, to keep it. */
interface NameMapper {
  readonly object: (node: OwnerNode) => string;
  readonly variable?: (node: ObjectVariableNode | ScopeVariableNode) => string;
  /** A string that names a key of a property of an object, such as an animation. */
  readonly key?: (owner: string, property: string, name: string) => string;
}

/** Copies a sheet with other names. */
function mapNames(
  sheet: EventSheet,
  context: EventSheetContext,
  {
    object: rename,
    variable = ({ name }) => name,
    key = (_owner, _property, name) => name,
  }: NameMapper,
): EventSheet {
  const checker = new ExpressionChecker(context, () => {});
  const providers = new Set(context.providers.map(({ name }) => name));
  /** An argument: a string is a name where the plugin expects one, and only there. */
  const argument = (call: CallNode, node: ExpressionNode, index: number): ExpressionNode => {
    if (node.kind === "group") {
      return { ...node, expression: argument(call, node.expression, index) };
    }
    if (node.kind !== "literal" || typeof node.value !== "string") return expression(node);
    const parameter = checker.parameterOf(call, index);
    if (parameter?.keysOf !== undefined) {
      return { ...node, value: key(call.owner, parameter.keysOf, node.value) };
    }
    if (parameter?.type !== "object") return node;
    const owner = rename({ owner: node.value, at: node.at });
    return owner === node.value ? node : { kind: "objectName", owner, quoted: false, at: node.at };
  };
  const expression = <Node extends ExpressionNode | ComparisonNode>(node: Node): Node =>
    mapExpression(node) as Node;
  const mapExpression = (
    node: ExpressionNode | ComparisonNode,
  ): ExpressionNode | ComparisonNode => {
    switch (node.kind) {
      case "literal":
        return node;
      case "scopeVariable":
        return { ...node, name: variable(node) };
      case "objectName":
        return { ...node, owner: rename(node) };
      case "objectVariable":
        return { ...node, owner: rename(node), name: variable(node) };
      case "call":
        return {
          ...node,
          owner: providers.has(node.owner) ? node.owner : rename(node),
          arguments: node.arguments.map((child, index) => argument(node, child, index)),
        };
      case "function":
        return { ...node, arguments: node.arguments.map(expression) };
      case "negation":
        return { ...node, operand: expression(node.operand) };
      case "group":
        return { ...node, expression: expression(node.expression) };
      case "binary":
      case "comparison":
        return { ...node, left: expression(node.left), right: expression(node.right) };
    }
  };
  const mapItem = <Item extends BodyItem | SheetItem>(item: Item): Item => map(item) as Item;
  const map = (item: BodyItem | SheetItem): BodyItem | SheetItem => {
    switch (item.kind) {
      case "comment":
        return item;
      case "forEach":
        return { ...item, owner: rename(item) };
      case "condition":
      case "or":
      case "xor":
        return { ...item, test: expression(item.test) };
      case "return":
        return item.value === undefined ? item : { ...item, value: expression(item.value) };
      case "action": {
        const { statement } = item;
        if (statement.kind !== "assignment") {
          return { ...item, statement: expression(statement) };
        }
        const target = expression(statement.target);
        return {
          ...item,
          statement: { ...statement, target, value: expression(statement.value) },
        };
      }
      case "event":
      case "functionDeclaration":
        return { ...item, body: item.body.map(mapItem) };
      case "section":
        return { ...item, body: item.body.map(mapItem) };
    }
  };
  return { items: sheet.items.map(mapItem) };
}

/** Finds where a sheet names an object. */
export function findObjectReferences(
  text: string,
  name: string,
  context: EventSheetContext,
): SourcePosition[] {
  const found: SourcePosition[] = [];
  mapNames(parseEventSheet(text).sheet, context, {
    object: ({ owner, at }) => {
      if (owner === name) found.push(at);
      return owner;
    },
  });
  return found;
}

/** New names, by the names they replace. */
type Names = ReadonlyMap<string, string>;

/** What `renameInSheet` renames. All of it changes at once, so two names can be exchanged. */
export interface SheetRenames {
  readonly object?: {
    /** The object's name before the change. */
    readonly name: string;
    /** Its new name; the same when left out. */
    readonly to?: string;
    readonly variables?: Names;
    /** Keys of its properties, such as its `animations`, by property (docs/adr/0074). */
    readonly keys?: Readonly<Record<string, Names>>;
  };
  /** Variables of the sheet's scene. */
  readonly sceneVariables?: Names;
  readonly gameVariables?: Names;
}

/**
 * Gives other names to what a sheet names, and changes nothing else: comments, texts and IDs
 * stay. The sheet comes back in canonical form, or as it was when no name changes. It must
 * have no syntax mistake: what the parser cannot read would be lost. The context is the
 * project's before the change; a parameter of a function with the name of an object, which
 * `checkEventSheet` reports, would be renamed too.
 */
export function renameInSheet(
  text: string,
  { object, sceneVariables, gameVariables }: SheetRenames,
  context: EventSheetContext,
): string {
  let changes = 0;
  const rename = (name: string, names: Names | undefined): string => {
    const to = names?.get(name) ?? name;
    if (to !== name) changes++;
    return to;
  };
  const objectNames = new Map(object?.to === undefined ? [] : [[object.name, object.to]]);
  const { sheet, issues } = parseEventSheet(text);
  const renamed = mapNames(sheet, context, {
    object: ({ owner }) => rename(owner, objectNames),
    variable: (node) => {
      if (node.kind === "scopeVariable") {
        return rename(node.name, node.scope === "scene" ? sceneVariables : gameVariables);
      }
      return rename(node.name, node.owner === object?.name ? object.variables : undefined);
    },
    key: (owner, property, name) =>
      rename(name, owner === object?.name ? object.keys?.[property] : undefined),
  });
  if (changes === 0) return text;
  if (issues.length > 0) throw new TypeError("Cannot rename in a sheet with syntax mistakes");
  return formatEventSheet(renamed);
}
