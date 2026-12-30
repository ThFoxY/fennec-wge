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
  SectionNode,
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
/** Matches a color, and the name of an icon, of a section. */
const COLOR = /^#[0-9a-f]{6}$/;
const ICON_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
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
    lines.push("  ".repeat(depth) + formatEventLine(item));
    if (!("body" in item)) return;
    for (const child of item.body) write(child, depth + 1);
  };
  for (const item of sheet.items) write(item, 0);
  return lines.length === 0 ? "" : `${lines.join("\n")}\n`;
}

/** Writes one line of a sheet, without its indentation: of an event or a section, only its first line. */
export function formatEventLine(item: BodyItem | SheetItem): string {
  switch (item.kind) {
    case "comment":
      if (/[\r\n\u2028\u2029]/.test(item.text)) {
        throw new TypeError(`A comment cannot hold a line break: ${JSON.stringify(item.text)}`);
      }
      return `#${item.text === "" ? "" : ` ${item.text}`}`;
    case "condition":
    case "or":
    case "xor":
      return `${item.kind === "condition" ? "when" : item.kind} ${item.negated ? "not " : ""}${formatTest(item.test)}`;
    case "forEach":
      return `for each ${formatObjectName(item.owner)}`;
    case "action": {
      const { statement } = item;
      return `do ${
        statement.kind === "assignment"
          ? `${formatExpression(statement.target)} ${statement.operator} ${formatExpression(statement.value)}`
          : formatExpression(statement)
      }`;
    }
    case "return":
      return `return${item.value === undefined ? "" : ` ${formatExpression(item.value)}`}`;
    case "event":
      return formatHeader(item);
    case "section":
      return formatHeader(item) + formatSectionLook(item);
    case "functionDeclaration":
      return formatFunctionHeader(item);
  }
}

function formatHeader({ kind, id, name, disabled }: EventNode | SectionNode): string {
  if (id !== undefined && !EVENT_ID.test(id)) {
    throw new TypeError(
      `The ID of an ${kind} is 12 characters from 0-9 and a-z, not ${JSON.stringify(id)}`,
    );
  }
  return [
    ...(disabled ? ["disabled"] : []),
    kind,
    ...(id === undefined ? [] : [id]),
    ...(name === undefined ? [] : [JSON.stringify(name)]),
  ].join(" ");
}

function formatSectionLook({ icon, colors }: SectionNode): string {
  if (icon !== undefined && !ICON_NAME.test(icon.name)) {
    throw new TypeError(`An icon has a name such as gem, not ${JSON.stringify(icon.name)}`);
  }
  const both = colors === undefined ? [] : [colors.background, colors.text];
  for (const color of both) {
    if (!COLOR.test(color)) {
      throw new TypeError(`A color is written #rrggbb, not ${JSON.stringify(color)}`);
    }
  }
  return `${icon === undefined ? "" : ` icon ${icon.name}`}${colors === undefined ? "" : ` colors ${both.join(" ")}`}`;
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
export function formatExpression(node: ExpressionNode): string {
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
export function formatObjectName(owner: string): string {
  return BARE_OWNER.test(owner) && !RESERVED_NAMES.has(owner) ? owner : JSON.stringify(owner);
}

/** An owner in quotes when it is not a plain word, or when it would read as a scope. */
export function formatOwner(owner: string): string {
  return BARE_OWNER.test(owner) && !RESERVED_OWNERS.has(owner) ? owner : JSON.stringify(owner);
}

function variableName(name: string): string {
  if (!VARIABLE.test(name)) {
    throw new TypeError(`A variable's name starts with a letter, not ${JSON.stringify(name)}`);
  }
  return name;
}

/**
 * Gives an ID to every event and section that has none, sub-events and disabled ones included, so
 * `fennec format` can store them. New IDs never repeat an ID of the sheet.
 */
export function addEventIds(sheet: EventSheet, newId: () => string = createId): EventSheet {
  const used = new Set<string>();
  const collect = (item: BodyItem | SheetItem): void => {
    if (!("body" in item)) return;
    if (item.kind !== "functionDeclaration" && item.id !== undefined) used.add(item.id);
    item.body.forEach(collect);
  };
  sheet.items.forEach(collect);
  const fill = <Item extends BodyItem | SheetItem>(item: Item): Item => {
    if (item.kind === "functionDeclaration") return { ...item, body: item.body.map(fill) };
    if (item.kind !== "event" && item.kind !== "section") return item;
    let id = item.id;
    while (id === undefined || (item.id === undefined && used.has(id))) id = newId();
    used.add(id);
    return { ...item, id, body: item.body.map(fill) };
  };
  return { items: sheet.items.map(fill) };
}
