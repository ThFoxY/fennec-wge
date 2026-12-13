/**
 * Checks an event sheet against the project and the plugins (docs/adr/0055,
 * docs/adr/0057): names, arguments, types, and which object each condition picks.
 * Disabled events are not checked: disabling an event is how to keep a broken one aside.
 */
import type { EventProvider } from "@fennec-wge/runtime";
import {
  type EventSheetContext,
  type EventSheetObject,
  ExpressionChecker,
  type ExpressionScope,
  type Resolutions,
} from "./check-expressions.ts";
import type { EventSheetIssue } from "./issues.ts";
import type {
  ActionNode,
  BodyItem,
  ConditionNode,
  EventNode,
  EventSheet,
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

/** The mistakes found, and what the code generator needs to know. */
export interface NameCheck extends Resolutions {
  readonly issues: readonly EventSheetIssue[];
  readonly conditions: ReadonlyMap<ConditionNode, ConditionPlan>;
}

/** Checks every enabled event, and that no two events share an ID. */
export function checkNames(sheet: EventSheet, context: EventSheetContext): NameCheck {
  checkProviders(context.providers);
  const issues: EventSheetIssue[] = [];
  const report = (at: SourcePosition, code: EventSheetIssue["code"], message: string): void => {
    issues.push({ code, line: at.line, column: at.column, message });
  };
  const checker = new ExpressionChecker(context, report);
  const conditions = new Map<ConditionNode, ConditionPlan>();
  const ids = new Set<string>();
  const scope = (subject?: EventSheetObject): ExpressionScope => ({ subject, reads: new Set() });

  const checkCondition = (condition: ConditionNode): void => {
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

  const checkAction = (action: ActionNode): void => {
    const { statement } = action;
    if (statement.kind === "call") {
      checker.member(statement, "action", scope());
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

  const visit = (item: BodyItem, enabled: boolean): void => {
    if (item.kind === "event") visitEvent(item, enabled);
    else if (enabled && item.kind === "condition") checkCondition(item);
    else if (enabled && item.kind === "action") checkAction(item);
  };
  const visitEvent = (event: EventNode, enabled: boolean): void => {
    if (event.id !== undefined) {
      if (ids.has(event.id)) {
        report(
          event.idAt ?? { line: event.line, column: 1 },
          "duplicate-id",
          `Another event already has the ID ${event.id}. Delete this ID, and fennec format gives the event a new one`,
        );
      }
      ids.add(event.id);
    }
    for (const child of event.body) visit(child, enabled && !event.disabled);
  };
  for (const item of sheet.items) visit(item, true);
  return { issues, conditions, ...checker.resolutions };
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
