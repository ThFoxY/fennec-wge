/**
 * A line of an event while menus edit it (docs/adr/0075): the menus hold a draft, which gives
 * the text of the line, and the parser of event sheets reads that text. A line that a draft
 * cannot give back exactly, such as a complex calculation, opens as text.
 */
import {
  type CallNode,
  type EventLine,
  type ExpressionNode,
  formatEventLine,
  formatExpression,
  formatObjectName,
  parseEventLine,
} from "@fennec-wge/compiler";
import type { ParameterInfo, ParameterType } from "@fennec-wge/runtime";
import { choicesOf, membersOf, type SheetContext, variablesOf } from "./event-members.ts";
import { isCondition, isJoined } from "./event-tree.ts";
import { ProjectStorageError } from "./project-storage.ts";

/** A value in a field. */
export interface ValueDraft {
  /** True when `text` is an expression, such as `Fennec.x() + 1`; false for a plain text. */
  readonly isCalculated: boolean;
  readonly text: string;
}

/** What a line does, as menus show it. */
export type Statement =
  /** A condition or an action of an object, or of a built-in such as `Keyboard`. */
  | {
      readonly kind: "member";
      readonly owner: string;
      /** `isNear`, or `Platform.isOnFloor`; `""` until one is chosen. */
      readonly member: string;
      readonly values: readonly ValueDraft[];
    }
  /** Two values compared; no operator when the left one is true or false by itself. */
  | {
      readonly kind: "comparison";
      readonly left: string;
      readonly operator: string;
      readonly right: string;
    }
  | {
      readonly kind: "assignment";
      readonly target: string;
      readonly operator: string;
      readonly value: ValueDraft;
    }
  | { readonly kind: "function"; readonly name: string; readonly values: readonly ValueDraft[] }
  | { readonly kind: "return"; readonly value: string };

export interface LineDraft {
  /** The first word of the line. */
  readonly keyword: "when" | "or" | "xor" | "do";
  readonly isNegated: boolean;
  readonly statement: Statement;
}

const isPlain = (type: ParameterType | undefined): boolean => type === "string";

/** The parameters a statement gives values to. */
export function parametersOf(
  statement: Statement,
  keyword: LineDraft["keyword"],
  context: SheetContext,
): readonly ParameterInfo[] {
  if (statement.kind === "member") {
    const kind = keyword === "do" ? "action" : "condition";
    return (
      membersOf(context, statement.owner, kind).find(({ name }) => name === statement.member)?.info
        .parameters ?? []
    );
  }
  if (statement.kind !== "function") return [];
  const declared = context.functions.find(({ name }) => name === statement.name);
  return (declared?.parameters ?? []).map(({ name, type }) => ({ name, type, description: "" }));
}

/** A value of a statement: the place of a parameter, or the part of a comparison or a change. */
export type ValueField = number | "left" | "right" | "value";

/** A value of a statement, with what it takes; undefined when it has no such value. */
export function valueIn(
  { statement, keyword }: LineDraft,
  field: ValueField,
  context: SheetContext,
): { readonly value: ValueDraft; readonly parameter: ParameterInfo } | undefined {
  const calculated = (text: string) => ({
    value: { isCalculated: true, text },
    parameter: { name: "Value", type: "number", description: "" } as const,
  });
  if (typeof field === "number") {
    const parameter = parametersOf(statement, keyword, context)[field];
    const value = "values" in statement ? statement.values[field] : undefined;
    return parameter && value && { value, parameter };
  }
  if (statement.kind === "comparison" && field !== "value") return calculated(statement[field]);
  if (statement.kind === "return" && field === "value") return calculated(statement.value);
  if (statement.kind !== "assignment" || field !== "value") return undefined;
  const type = variablesOf(context).get(statement.target) ?? "number";
  return { value: statement.value, parameter: { name: "Value", type, description: "" } };
}

/** A draft with another text in one of its values. */
export function withValue(draft: LineDraft, field: ValueField, text: string): LineDraft {
  const { statement } = draft;
  if (typeof field === "number") {
    if (!("values" in statement)) return draft;
    const values = statement.values.map((value, index) =>
      index === field ? { ...value, text } : value,
    );
    return { ...draft, statement: { ...statement, values } };
  }
  if (statement.kind === "assignment") {
    return { ...draft, statement: { ...statement, value: { ...statement.value, text } } };
  }
  return { ...draft, statement: { ...statement, [field]: text } as Statement };
}

/** The value a field starts with. */
export function firstValue(
  parameter: ParameterInfo,
  owner: string | undefined,
  context: SheetContext,
): ValueDraft {
  const object = context.objects.find(({ name }) => name === owner);
  switch (parameter.type) {
    case "number":
      return { isCalculated: true, text: "0" };
    case "boolean":
      return { isCalculated: true, text: "true" };
    case "object": {
      const other = context.objects.find(({ name }) => name !== owner) ?? object;
      return { isCalculated: true, text: other === undefined ? "" : formatObjectName(other.name) };
    }
    case "string":
      return { isCalculated: false, text: choicesOf(parameter, object)?.[0] ?? "" };
  }
}

/** A statement of a member or a function, with the values its fields start with. */
export function withFirstValues(
  statement: Statement,
  keyword: LineDraft["keyword"],
  context: SheetContext,
): Statement {
  if (statement.kind !== "member" && statement.kind !== "function") return statement;
  const owner = statement.kind === "member" ? statement.owner : undefined;
  const values = parametersOf(statement, keyword, context).map((parameter) =>
    firstValue(parameter, owner, context),
  );
  return { ...statement, values };
}

/** The value a variable is given first. */
export function firstAssigned(target: string, context: SheetContext): ValueDraft {
  const type = variablesOf(context).get(target);
  return type === "string"
    ? { isCalculated: false, text: "" }
    : { isCalculated: true, text: type === "boolean" ? "true" : "1" };
}

/** What starts a new line: an object or a built-in by its name, or a kind of statement. */
export function firstStatement(subject: string, context: SheetContext): Statement {
  const [variable] = variablesOf(context).keys();
  switch (subject) {
    case "#comparison":
      return { kind: "comparison", left: variable ?? "0", operator: "=", right: "0" };
    case "#assignment": {
      const target = variable ?? "";
      return { kind: "assignment", target, operator: "=", value: firstAssigned(target, context) };
    }
    case "#function": {
      const name = context.functions[0]?.name ?? "";
      return withFirstValues({ kind: "function", name, values: [] }, "do", context);
    }
    case "#return":
      return { kind: "return", value: "" };
    default:
      return { kind: "member", owner: subject, member: "", values: [] };
  }
}

const valueText = ({ isCalculated, text }: ValueDraft): string =>
  isCalculated ? text : JSON.stringify(text);

function statementText(statement: Statement): string {
  switch (statement.kind) {
    case "member":
      return `${formatObjectName(statement.owner)}.${statement.member}(${statement.values.map(valueText).join(", ")})`;
    case "comparison":
      return statement.operator === ""
        ? statement.left
        : `${statement.left} ${statement.operator} ${statement.right}`;
    case "assignment":
      return `${statement.target} ${statement.operator} ${valueText(statement.value)}`;
    case "function":
      return `${statement.name}(${statement.values.map(valueText).join(", ")})`;
    case "return":
      return statement.value;
  }
}

/** The text of the line a draft stands for. It may have mistakes: a field may be empty. */
export function draftText({ keyword, isNegated, statement }: LineDraft): string {
  if (statement.kind === "return") return `return ${statement.value}`.trimEnd();
  return `${keyword} ${isNegated && keyword !== "do" ? "not " : ""}${statementText(statement)}`;
}

/** Reads the text of a line, or says what is wrong with it. */
export function readLine(text: string): EventLine {
  const read = parseEventLine(text);
  if ("error" in read) throw new ProjectStorageError(read.error);
  return read.line;
}

/** The canonical text of a line, or undefined while it has a mistake. */
export function canonicalLine(text: string): string | undefined {
  const read = parseEventLine(text);
  return "error" in read ? undefined : formatEventLine(read.line);
}

function toValue(node: ExpressionNode, type: ParameterType | undefined): ValueDraft {
  return isPlain(type) && node.kind === "literal" && typeof node.value === "string"
    ? { isCalculated: false, text: node.value }
    : { isCalculated: true, text: formatExpression(node) };
}

function toMember(
  call: CallNode,
  keyword: LineDraft["keyword"],
  context: SheetContext,
): Extract<Statement, { kind: "member" }> {
  const statement = {
    kind: "member",
    owner: call.owner,
    member: `${call.behavior === undefined ? "" : `${call.behavior.name}.`}${call.member}`,
    values: [],
  } as const;
  const parameters = parametersOf(statement, keyword, context);
  return {
    ...statement,
    values: call.arguments.map((node, index) => {
      const type = parameters[index]?.type;
      // An object may be named in quotes: menus write it as they do.
      return type === "object" && node.kind === "literal"
        ? { isCalculated: true, text: formatObjectName(String(node.value)) }
        : toValue(node, type);
    }),
  };
}

function toStatement(line: EventLine, context: SheetContext): Statement {
  if (line.kind === "return") {
    return { kind: "return", value: line.value === undefined ? "" : formatExpression(line.value) };
  }
  if (isCondition(line)) {
    const { test } = line;
    if (test.kind === "comparison") {
      return {
        kind: "comparison",
        left: formatExpression(test.left),
        operator: test.operator,
        right: formatExpression(test.right),
      };
    }
    if (test.kind === "call") {
      const member = toMember(test, "when", context);
      const isValue = membersOf(context, member.owner, "value").some(
        ({ name }) => name === member.member,
      );
      if (!isValue) return member;
    }
    return { kind: "comparison", left: formatExpression(test), operator: "", right: "" };
  }
  const { statement } = line;
  if (statement.kind === "call") return toMember(statement, "do", context);
  if (statement.kind === "function") {
    const draft = { kind: "function", name: statement.name, values: [] } as const;
    const parameters = parametersOf(draft, "do", context);
    return {
      ...draft,
      values: statement.arguments.map((node, index) => toValue(node, parameters[index]?.type)),
    };
  }
  const target = formatExpression(statement.target);
  return {
    kind: "assignment",
    target,
    operator: statement.operator,
    value: toValue(statement.value, variablesOf(context).get(target)),
  };
}

function hasMember(
  statement: Statement,
  keyword: LineDraft["keyword"],
  context: SheetContext,
): boolean {
  if (statement.kind !== "member") return true;
  const kind = keyword === "do" ? "action" : "condition";
  return membersOf(context, statement.owner, kind).some(({ name }) => name === statement.member);
}

/** The draft of a line; undefined when menus cannot show all of it, as in a disabled event. */
export function toDraft(line: EventLine, context: SheetContext): LineDraft | undefined {
  const keyword = isJoined(line) ? line.kind : line.kind === "condition" ? "when" : "do";
  const statement = toStatement(line, context);
  const draft: LineDraft = {
    keyword,
    isNegated: "negated" in line && line.negated,
    statement,
  };
  const parameters = parametersOf(statement, keyword, context);
  const known =
    statement.kind === "member"
      ? hasMember(statement, keyword, context) && parameters.length === statement.values.length
      : statement.kind === "function"
        ? context.functions.some(({ name }) => name === statement.name) &&
          parameters.length === statement.values.length
        : statement.kind !== "assignment" || variablesOf(context).has(statement.target);
  const values = "values" in statement ? statement.values : [];
  const names = new Set(context.objects.map(({ name }) => formatObjectName(name)));
  const hasObjects = parameters.every(
    ({ type }, index) => type !== "object" || names.has(values[index]?.text ?? ""),
  );
  return known && hasObjects ? draft : undefined;
}
