/**
 * Where event sheets name an object, to rename it or to know what still uses it
 * (docs/adr/0073). Disabled events count too: they can be enabled again.
 */
import { type EventSheetContext, ExpressionChecker } from "./check-expressions.ts";
import { formatEventSheet } from "./format-sheet.ts";
import { parseEventSheet } from "./parse.ts";
import type {
  BodyItem,
  ComparisonNode,
  EventSheet,
  ExpressionNode,
  SheetItem,
  SourcePosition,
} from "./syntax-tree.ts";

/** Something in a sheet that names an object. */
interface OwnerNode {
  readonly owner: string;
  readonly at: SourcePosition;
}

/** Copies a sheet with other object names: `rename` gives the name for each one. */
function mapOwners(
  sheet: EventSheet,
  context: EventSheetContext,
  rename: (node: OwnerNode) => string,
): EventSheet {
  const checker = new ExpressionChecker(context, () => {});
  const providers = new Set(context.providers.map(({ name }) => name));
  /** An argument: a string names an object where the plugin expects one, and only there. */
  const argument = (node: ExpressionNode, isObject: boolean): ExpressionNode => {
    if (!isObject || node.kind !== "literal" || typeof node.value !== "string") {
      return expression(node);
    }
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
      case "scopeVariable":
        return node;
      case "objectName":
      case "objectVariable":
        return { ...node, owner: rename(node) };
      case "call":
        return {
          ...node,
          owner: providers.has(node.owner) ? node.owner : rename(node),
          arguments: node.arguments.map((child, index) =>
            argument(child, checker.takesObject(node, index)),
          ),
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
  mapOwners(parseEventSheet(text).sheet, context, ({ owner, at }) => {
    if (owner === name) found.push(at);
    return owner;
  });
  return found;
}

/**
 * Gives an object another name in a sheet, and nothing else: comments, strings and IDs stay.
 * The sheet comes back in canonical form, or as it was when it does not name the object. It
 * must have no syntax mistake: what the parser cannot read would be lost. The context is the
 * project's before the change; a parameter of a function with the name of an object, which
 * `checkEventSheet` reports, would be renamed too.
 */
export function renameObjectInSheet(
  text: string,
  from: string,
  to: string,
  context: EventSheetContext,
): string {
  if (findObjectReferences(text, from, context).length === 0) return text;
  const { sheet, issues } = parseEventSheet(text);
  if (issues.length > 0) throw new TypeError("Cannot rename in a sheet with syntax mistakes");
  return formatEventSheet(mapOwners(sheet, context, ({ owner }) => (owner === from ? to : owner)));
}
