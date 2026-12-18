/**
 * Writes a syntax tree back as canonical text (docs/adr/0052): two spaces per level, one
 * space between words, `, ` between values, numbers and strings in one spelling, at most
 * one blank line in a row, LF line endings and a final newline. The same tree always
 * gives the same bytes, and formatting formatted text changes nothing.
 */
import { createId } from "@fennec-wge/format";
import type {
  BodyItem,
  CallNode,
  ComparisonNode,
  EventNode,
  EventSheet,
  ExpressionNode,
  FunctionDeclarationNode,
  SheetItem,
} from "./syntax-tree.ts";

/** An owner written without quotes: a word of letters, digits and `_`. */
const BARE_OWNER = /^[\p{L}_][\p{L}\p{N}_]*$/u;
/** Words that mean something else when written bare before a dot or alone. */
const RESERVED_OWNERS = new Set(["game", "scene"]);
const RESERVED_NAMES = new Set(["game", "scene", "true", "false"]);
/** Matches the name of a variable. */
const VARIABLE = /^\p{L}[\p{L}\p{N}_]*$/u;

/** Matches the ID of an event (docs/adr/0037). */
const EVENT_ID = /^[0-9a-z]{12}$/;
/** Matches the name of a condition, an action, a function or a parameter. */
const MEMBER = /^[a-z][A-Za-z0-9]*$/;

/**
 * Writes an event sheet in canonical form. An empty sheet gives an empty text. The tree
 * should come from `parseEventSheet`; a tree that would write text meaning something else,
 * such as a comment with a line break, throws a `TypeError`.
 */
export function formatEventSheet(sheet: EventSheet): string {
  const lines: string[] = [];
  const write = (item: BodyItem | SheetItem, depth: number): void => {
    if (item.blankLineBefore && lines.length > 0) lines.push("");
    const indentation = "  ".repeat(depth);
    switch (item.kind) {
      case "comment":
        if (/[\r\n\u2028\u2029]/.test(item.text)) {
          throw new TypeError(`A comment cannot hold a line break: ${JSON.stringify(item.text)}`);
        }
        lines.push(`${indentation}#${item.text === "" ? "" : ` ${item.text}`}`);
        break;
      case "condition":
      case "or":
        lines.push(
          `${indentation}${item.kind === "or" ? "or" : "when"} ${item.negated ? "not " : ""}${formatTest(item.test)}`,
        );
        break;
      case "forEach":
        lines.push(`${indentation}for each ${formatObjectName(item.owner)}`);
        break;
      case "action":
        lines.push(
          `${indentation}do ${
            item.statement.kind === "assignment"
              ? `${formatExpression(item.statement.target)} ${item.statement.operator} ${formatExpression(item.statement.value)}`
              : formatExpression(item.statement)
          }`,
        );
        break;
      case "return":
        lines.push(
          `${indentation}return${item.value === undefined ? "" : ` ${formatExpression(item.value)}`}`,
        );
        break;
      case "event":
        lines.push(indentation + formatHeader(item));
        for (const child of item.body) write(child, depth + 1);
        break;
      case "functionDeclaration":
        lines.push(indentation + formatFunctionHeader(item));
        for (const child of item.body) write(child, depth + 1);
        break;
    }
  };
  for (const item of sheet.items) write(item, 0);
  return lines.length === 0 ? "" : `${lines.join("\n")}\n`;
}

function formatHeader(event: EventNode): string {
  if (event.id !== undefined && !EVENT_ID.test(event.id)) {
    throw new TypeError(
      `An event ID is 12 characters from 0-9 and a-z, not ${JSON.stringify(event.id)}`,
    );
  }
  return [
    ...(event.disabled ? ["disabled"] : []),
    "event",
    ...(event.id === undefined ? [] : [event.id]),
    ...(event.name === undefined ? [] : [JSON.stringify(event.name)]),
  ].join(" ");
}

function formatFunctionHeader(declaration: FunctionDeclarationNode): string {
  const parameters = declaration.parameters
    .map((parameter) => `${camelCase(parameter.name)}: ${parameter.type}`)
    .join(", ");
  const returns = declaration.returns === undefined ? "" : `: ${declaration.returns}`;
  return `function ${camelCase(declaration.name)}(${parameters})${returns}`;
}

function camelCase(name: string): string {
  if (!MEMBER.test(name)) {
    throw new TypeError(
      `A function or a parameter has a camelCase name, not ${JSON.stringify(name)}`,
    );
  }
  return name;
}

function formatTest(test: ExpressionNode | ComparisonNode): string {
  return test.kind === "comparison"
    ? `${formatExpression(test.left)} ${test.operator} ${formatExpression(test.right)}`
    : formatExpression(test);
}

function formatCall(call: CallNode): string {
  if (!MEMBER.test(call.member)) {
    throw new TypeError(
      `A condition, an action or a value has a camelCase name, not ${JSON.stringify(call.member)}`,
    );
  }
  const behavior = call.behavior === undefined ? "" : `.${call.behavior.name}`;
  return `${formatOwner(call.owner)}${behavior}.${call.member}(${formatArguments(call.arguments)})`;
}

/** Writes an expression: one space around binary operators, none inside parentheses. */
function formatExpression(node: ExpressionNode): string {
  switch (node.kind) {
    case "literal":
      return typeof node.value === "string" ? JSON.stringify(node.value) : String(node.value);
    case "call":
      return formatCall(node);
    case "scopeVariable":
      return `${node.scope}.${variableName(node.name)}`;
    case "objectVariable":
      return `${formatOwner(node.owner)}.${variableName(node.name)}`;
    case "objectName":
      return formatObjectName(node.owner);
    case "function":
      return `${camelCase(node.name)}(${formatArguments(node.arguments)})`;
    case "negation":
      return `-${formatExpression(node.operand)}`;
    case "binary":
      return `${formatExpression(node.left)} ${node.operator} ${formatExpression(node.right)}`;
    case "group":
      return `(${formatExpression(node.expression)})`;
  }
}

function formatArguments(args: readonly ExpressionNode[]): string {
  return args.map(formatExpression).join(", ");
}

/** A bare object name in quotes when it is not a plain word, or would read as a value. */
function formatObjectName(owner: string): string {
  return BARE_OWNER.test(owner) && !RESERVED_NAMES.has(owner) ? owner : JSON.stringify(owner);
}

/** An owner in quotes when it is not a plain word, or when it would read as a scope. */
function formatOwner(owner: string): string {
  return BARE_OWNER.test(owner) && !RESERVED_OWNERS.has(owner) ? owner : JSON.stringify(owner);
}

function variableName(name: string): string {
  if (!VARIABLE.test(name)) {
    throw new TypeError(`A variable's name starts with a letter, not ${JSON.stringify(name)}`);
  }
  return name;
}

/**
 * Gives an ID to every event that has none, sub-events and disabled events included, so
 * `fennec format` can store them. New IDs never repeat an ID of the sheet.
 */
export function addEventIds(sheet: EventSheet, newId: () => string = createId): EventSheet {
  const used = new Set<string>();
  const collect = (item: BodyItem | SheetItem): void => {
    if (item.kind === "functionDeclaration") item.body.forEach(collect);
    if (item.kind !== "event") return;
    if (item.id !== undefined) used.add(item.id);
    item.body.forEach(collect);
  };
  sheet.items.forEach(collect);
  const fill = <Item extends BodyItem | SheetItem>(item: Item): Item => {
    if (item.kind === "functionDeclaration") return { ...item, body: item.body.map(fill) };
    if (item.kind !== "event") return item;
    let id = item.id;
    while (id === undefined || (item.id === undefined && used.has(id))) id = newId();
    used.add(id);
    return { ...item, id, body: item.body.map(fill) };
  };
  return { items: sheet.items.map(fill) };
}
