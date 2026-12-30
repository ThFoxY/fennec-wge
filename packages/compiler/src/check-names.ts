/**
 * Checks an event sheet against the project and the plugins (docs/adr/0055,
 * docs/adr/0057, docs/adr/0059, docs/adr/0060): names, arguments, types, functions, and
 * which object each condition picks.
 * Disabled events are not checked: disabling an event is how to keep a broken one aside.
 */
import type { EventProvider } from "@fennec-wge/runtime";
import {
  type EventSheetContext,
  type EventSheetObject,
  ExpressionChecker,
  type ExpressionScope,
  FUNCTION_NAMES,
  type Resolutions,
} from "./check-expressions.ts";
import type { EventSheetIssue } from "./issues.ts";
import type {
  ActionNode,
  BodyItem,
  ConditionNode,
  EventNode,
  EventSheet,
  ForEachNode,
  FunctionDeclarationNode,
  OrNode,
  ReturnNode,
  SectionNode,
  SheetItem,
  SourcePosition,
} from "./syntax-tree.ts";

export type {
  EventSheetContext,
  EventSheetObject,
  Resolutions,
  ResolvedCall,
} from "./check-expressions.ts";

/** How a condition runs. */
export type ConditionPlan =
  /** A plugin condition, written as a call. */
  | { readonly kind: "plugin" }
  /**
   * A comparison or a boolean value: it filters the instances of `object`, or tests the
   * game once when it reads no object.
   */
  | { readonly kind: "expression"; readonly object: EventSheetObject | undefined };

/** The tests of an event or a function: each `when` line with its `or` or `xor` lines. */
export function groupTests(items: readonly BodyItem[]): (ConditionNode | OrNode)[][] {
  const groups: (ConditionNode | OrNode)[][] = [];
  for (const item of items) {
    if (item.kind === "condition") groups.push([item]);
    else if (item.kind === "or" || item.kind === "xor") groups.at(-1)?.push(item);
  }
  return groups;
}

/** The mistakes found, and what the code generator needs to know. */
export interface NameCheck extends Resolutions {
  readonly issues: readonly EventSheetIssue[];
  readonly conditions: ReadonlyMap<ConditionNode | OrNode, ConditionPlan>;
  /** The object the tests of each `xor` group are about, by its first test; none for the game. */
  readonly exclusive: ReadonlyMap<ConditionNode | OrNode, EventSheetObject | undefined>;
  /** The object each `for each` line loops over. */
  readonly loops: ReadonlyMap<ForEachNode, EventSheetObject>;
  /** The functions the module defines: shared ones first, then the sheet's own. */
  readonly functions: readonly FunctionDeclarationNode[];
}

/** What else `checkNames` needs to know (docs/adr/0060). */
export interface NameCheckOptions {
  /** The shared functions every scene may call, from `functions.events`, already parsed. */
  readonly shared?: { readonly path: string; readonly sheet: EventSheet };
  /** True when the sheet is `functions.events` itself. */
  readonly isShared?: boolean;
}

/** Words a function or a parameter cannot be named. */
const RESERVED = new Set([
  ...FUNCTION_NAMES,
  "event",
  "disabled",
  "function",
  "when",
  "not",
  "or",
  "xor",
  "section",
  "for",
  "each",
  "do",
  "return",
  "game",
  "scene",
  "true",
  "false",
]);

/**
 * Checks every enabled event and function, and that no two events or sections share an ID. Mistakes in
 * shared functions carry the shared file's path.
 */
export function checkNames(
  sheet: EventSheet,
  context: EventSheetContext,
  options: NameCheckOptions = {},
): NameCheck {
  checkProviders(context.providers);
  const issues: EventSheetIssue[] = [];
  let path: string | undefined;
  const report = (at: SourcePosition, code: EventSheetIssue["code"], message: string): void => {
    issues.push({
      code,
      line: at.line,
      column: at.column,
      message,
      ...(path === undefined ? {} : { path }),
    });
  };
  const checker = new ExpressionChecker(context, report);
  const conditions = new Map<ConditionNode | OrNode, ConditionPlan>();
  const exclusive = new Map<ConditionNode | OrNode, EventSheetObject | undefined>();
  const loops = new Map<ForEachNode, EventSheetObject>();
  const ids = new Set<string>();
  const objectNames = new Set(context.objects.map((object) => object.name));
  const providerNames = new Set(context.providers.map((provider) => provider.name));
  const sharedNames = new Set<string>();
  const scope = (subject?: EventSheetObject): ExpressionScope => ({ subject, reads: new Set() });

  const declare = (declaration: FunctionDeclarationNode, fromShared: boolean): void => {
    const { name } = declaration;
    const seen = new Set<string>();
    for (const parameter of declaration.parameters) {
      if (seen.has(parameter.name)) {
        report(parameter.at, "invalid-value", `${name} has two parameters named ${parameter.name}`);
      } else if (RESERVED.has(parameter.name)) {
        report(
          parameter.at,
          "invalid-value",
          `${parameter.name} is a reserved word: name the parameter otherwise`,
        );
      } else if (objectNames.has(parameter.name) || providerNames.has(parameter.name)) {
        report(
          parameter.at,
          "invalid-value",
          `${parameter.name} is already an object or a built-in: name the parameter otherwise`,
        );
      }
      seen.add(parameter.name);
    }
    if (RESERVED.has(name)) {
      report(
        declaration.nameAt,
        "invalid-value",
        `${name} is a reserved word or a built-in function: name the function otherwise`,
      );
    } else if (checker.functions.has(name)) {
      report(
        declaration.nameAt,
        "duplicate-id",
        !fromShared && sharedNames.has(name)
          ? `functions.events already has a function named ${name}: name this one otherwise`
          : `Another function is already named ${name}`,
      );
    } else {
      checker.functions.set(name, declaration);
      if (fromShared) sharedNames.add(name);
    }
  };

  const checkCondition = (condition: ConditionNode | OrNode): void => {
    const { test } = condition;
    if (test.kind === "call" && !checker.hasMember(test, "value")) {
      if (checker.member(test, "condition", scope()) !== undefined) {
        conditions.set(condition, { kind: "plugin" });
      }
      return;
    }
    const reads = scope();
    if (test.kind === "comparison") {
      const left = checker.typeOf(test.left, reads);
      const right = checker.typeOf(test.right, reads);
      if (left === undefined || right === undefined) return;
      const ordered = test.operator !== "=" && test.operator !== "!=";
      if (ordered ? left !== "number" || right !== "number" : left !== right) {
        report(
          test.operatorAt,
          "invalid-value",
          ordered
            ? `${test.operator} compares two numbers, not a ${left} and a ${right}`
            : `${test.operator} compares two values of one type, not a ${left} and a ${right}`,
        );
        return;
      }
    } else {
      const type = checker.typeOf(test, reads);
      if (type === undefined) return;
      if (type !== "boolean") {
        report(
          test.at,
          "invalid-value",
          `A condition is true or false, not a ${type}: compare it, such as scene.score >= 10`,
        );
        return;
      }
    }
    const objects = [...reads.reads];
    if (objects.length > 1) {
      report(
        test.at,
        "invalid-value",
        `A comparison reads one object at most, not ${objects.map((object) => object.name).join(" and ")}: compare with a scene variable, or use a condition such as isNear`,
      );
      return;
    }
    conditions.set(condition, { kind: "expression", object: objects[0] });
  };

  /** The tests of an `xor` group are all about the game, or all about one object. */
  const checkExclusive = (group: readonly (ConditionNode | OrNode)[]): void => {
    const [first] = group;
    if (first === undefined || group[1]?.kind !== "xor") return;
    const subjects = group.map((condition) => {
      const plan = conditions.get(condition);
      if (plan?.kind === "expression") return { object: plan.object };
      const { test } = condition;
      const call = test.kind === "call" ? checker.resolutions.calls.get(test) : undefined;
      if (plan === undefined || call === undefined) return undefined;
      return { object: call.kind === "global" ? undefined : call.object };
    });
    subjects.forEach((subject, index) => {
      const wanted = subjects[0];
      if (subject === undefined || wanted === undefined || subject.object === wanted.object) return;
      const nameOf = ({ object }: typeof subject) => object?.name ?? "the game";
      report(
        group[index]?.test.at ?? { line: first.line, column: 1 },
        "invalid-value",
        `The conditions joined by xor are all about the game, or all about one object, not about ${nameOf(wanted)} and ${nameOf(subject)}: use two events`,
      );
    });
    exclusive.set(first, subjects[0]?.object);
  };

  const checkAction = (action: ActionNode): void => {
    const { statement } = action;
    if (statement.kind === "call") {
      checker.member(statement, "action", scope());
      return;
    }
    if (statement.kind === "function") {
      checker.statement(statement, scope());
      return;
    }
    const { target, operator, value } = statement;
    let subject: EventSheetObject | undefined;
    if (target.kind === "objectVariable") {
      subject = checker.object(target.owner, target.at);
      if (subject === undefined) return;
    }
    const targetType = checker.typeOf(target, scope(subject));
    const valueType = checker.typeOf(value, scope(subject));
    if (targetType === undefined || valueType === undefined) return;
    const allowed =
      operator === "="
        ? targetType === valueType
        : operator === "+="
          ? targetType === valueType && targetType !== "boolean"
          : targetType === "number" && valueType === "number";
    if (!allowed) {
      report(
        statement.operatorAt,
        "invalid-value",
        operator === "="
          ? `${target.name} holds a ${targetType}: it cannot take a ${valueType}`
          : operator === "+="
            ? `+= adds a number to a number, or a string to a string, not a ${valueType} to a ${targetType}`
            : `-= takes a number from a number, not a ${valueType} from a ${targetType}`,
      );
    }
  };

  const checkReturn = (item: ReturnNode, owner: FunctionDeclarationNode): void => {
    if (item.value === undefined) {
      if (owner.returns !== undefined) {
        report(
          item.at,
          "invalid-value",
          `${owner.name} returns a ${owner.returns}: write return and a value`,
        );
      }
      return;
    }
    if (owner.returns === undefined) {
      report(
        item.value.at,
        "invalid-value",
        `${owner.name} returns nothing: write return alone, or give its type, as in function ${owner.name}(…): number`,
      );
      return;
    }
    const type = checker.typeOf(item.value, scope());
    if (type !== undefined && type !== owner.returns) {
      report(
        item.value.at,
        "invalid-value",
        `${owner.name} returns a ${owner.returns}, not a ${type}`,
      );
    }
  };

  const visit = (
    item: BodyItem,
    enabled: boolean,
    owner: FunctionDeclarationNode | undefined,
  ): void => {
    if (item.kind === "event") {
      visitEvent(item, enabled, owner);
      return;
    }
    if (!enabled) return;
    switch (item.kind) {
      case "condition":
      case "or":
      case "xor":
        checkCondition(item);
        break;
      case "action":
        checkAction(item);
        break;
      case "forEach": {
        const object = checker.object(item.owner, item.at);
        if (object !== undefined) loops.set(item, object);
        break;
      }
      case "return":
        if (owner !== undefined) checkReturn(item, owner);
        break;
    }
  };
  const checkId = ({ kind, id, idAt, line }: EventNode | SectionNode): void => {
    if (id === undefined) return;
    if (ids.has(id)) {
      report(
        idAt ?? { line, column: 1 },
        "duplicate-id",
        `Another event or section already has the ID ${id}. Delete this ID, and fennec format gives the ${kind} a new one`,
      );
    }
    ids.add(id);
  };
  const visitBody = (
    body: readonly BodyItem[],
    enabled: boolean,
    owner: FunctionDeclarationNode | undefined,
  ): void => {
    for (const child of body) visit(child, enabled, owner);
    if (enabled) groupTests(body).forEach(checkExclusive);
  };
  const visitEvent = (
    event: EventNode,
    enabled: boolean,
    owner: FunctionDeclarationNode | undefined,
  ): void => {
    checkId(event);
    visitBody(event.body, enabled && !event.disabled, owner);
  };
  const visitFunction = (declaration: FunctionDeclarationNode): void => {
    checker.parameters = new Map(
      declaration.parameters.map((parameter) => [parameter.name, parameter]),
    );
    visitBody(declaration.body, true, declaration);
    checker.parameters = undefined;
  };
  const visitSheet = (items: EventSheet["items"], shared: boolean): void => {
    checker.shared = shared;
    const visitItem = (item: SheetItem, enabled: boolean): void => {
      if (item.kind === "comment") return;
      if (item.kind === "functionDeclaration") {
        visitFunction(item);
      } else if (shared) {
        report(
          { line: item.line, column: 1 },
          "event-syntax",
          `functions.events holds functions only: move this ${item.kind} to a scene's event sheet`,
        );
      } else if (item.kind === "event") {
        visitEvent(item, enabled, undefined);
      } else {
        checkId(item);
        for (const child of item.body) visitItem(child, enabled && !item.disabled);
      }
    };
    for (const item of items) visitItem(item, true);
    checker.shared = false;
  };

  const { shared } = options;
  path = shared?.path;
  for (const item of shared?.sheet.items ?? []) {
    if (item.kind === "functionDeclaration") declare(item, true);
  }
  path = undefined;
  for (const item of sheet.items) {
    if (item.kind === "functionDeclaration") declare(item, options.isShared === true);
  }
  if (shared !== undefined) {
    path = shared.path;
    visitSheet(shared.sheet.items, true);
    path = undefined;
    // Event IDs are unique per file.
    ids.clear();
  }
  visitSheet(sheet.items, options.isShared === true);
  return {
    issues,
    conditions,
    exclusive,
    loops,
    functions: [...checker.functions.values()],
    ...checker.resolutions,
  };
}

/** The same rules as the runtime's: a plugin mistake, not a mistake of the sheet. */
function checkProviders(providers: readonly EventProvider[]): void {
  const names = new Set<string>();
  for (const { name } of providers) {
    if (!/^[A-Z][A-Za-z0-9]*$/.test(name)) {
      throw new TypeError(`The event provider "${name}" needs a PascalCase name, such as Keyboard`);
    }
    if (names.has(name))
      throw new TypeError(`Two event providers are named ${name}: give each its own`);
    names.add(name);
  }
}
