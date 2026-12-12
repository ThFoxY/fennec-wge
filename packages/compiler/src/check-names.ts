/**
 * Checks the names and arguments of an event sheet against the project's objects and the
 * plugins' conditions and actions (docs/adr/0055), and finds what each call refers to.
 * Disabled events are not checked: disabling an event is how to keep a broken one aside.
 */
import type { EventMemberInfo, EventProvider, ObjectType } from "@fennec-wge/runtime";
import type { EventSheetIssue } from "./issues.ts";
import type { BodyItem, CallNode, EventNode, EventSheet, SourcePosition } from "./syntax-tree.ts";

/** An object of the project, as event sheets name it. */
export interface EventSheetObject {
  readonly id: string;
  readonly name: string;
  readonly type: string;
}

/** What an event sheet may use: the project's objects, and the plugins. */
export interface EventSheetContext {
  readonly objects: readonly EventSheetObject[];
  readonly objectTypes: readonly ObjectType[];
  readonly providers: readonly EventProvider[];
}

/** What a call refers to. */
export type ResolvedCall =
  | { readonly kind: "global"; readonly provider: string }
  | { readonly kind: "instance"; readonly object: EventSheetObject };

/** The mistakes found, and what each call of an enabled event refers to. */
export interface NameCheck {
  readonly issues: readonly EventSheetIssue[];
  readonly calls: ReadonlyMap<CallNode, ResolvedCall>;
}

/** Checks every enabled event, and that no two events share an ID. */
export function checkNames(sheet: EventSheet, context: EventSheetContext): NameCheck {
  checkProviders(context.providers);
  const issues: EventSheetIssue[] = [];
  const calls = new Map<CallNode, ResolvedCall>();
  const types = new Map(context.objectTypes.map((type) => [type.type, type]));
  const objects = new Map(context.objects.map((object) => [object.name, object]));
  const providers = new Map(context.providers.map((provider) => [provider.name, provider]));
  const ids = new Set<string>();
  const report = (at: SourcePosition, code: EventSheetIssue["code"], message: string): void => {
    issues.push({ code, line: at.line, column: at.column, message });
  };

  const checkCall = (call: CallNode, kind: "condition" | "action"): void => {
    const object = objects.get(call.owner);
    const provider = providers.get(call.owner);
    if (object !== undefined && provider !== undefined) {
      report(
        call.ownerAt,
        "event-reference",
        `"${call.owner}" is both an object and a built-in: rename the object`,
      );
      return;
    }
    let members: Readonly<Record<string, EventMemberInfo>> | undefined;
    let others: Readonly<Record<string, EventMemberInfo>> | undefined;
    let owner: string;
    if (object !== undefined) {
      const type = types.get(object.type);
      if (type === undefined) {
        report(
          call.ownerAt,
          "event-reference",
          `The object "${object.name}" has the type ${object.type}, which no plugin gives here, so its conditions and actions are unknown`,
        );
        return;
      }
      members = kind === "condition" ? type.conditions : type.actions;
      others = kind === "condition" ? type.actions : type.conditions;
      owner = `The object "${object.name}" (${object.type})`;
    } else if (provider !== undefined) {
      members = kind === "condition" ? provider.conditions : provider.actions;
      others = kind === "condition" ? provider.actions : provider.conditions;
      owner = provider.name;
    } else {
      report(call.ownerAt, "event-reference", unknownOwner(call.owner, context));
      return;
    }
    if (members === undefined || !Object.hasOwn(members, call.member)) {
      const plural = `${kind}s`;
      const isOther = others !== undefined && Object.hasOwn(others, call.member);
      const known = Object.keys(members ?? {});
      const hint = isOther
        ? `: ${call.member} is ${kind === "condition" ? "an action, written after do" : "a condition, written after when"}`
        : known.length === 0
          ? `. It has no ${plural}`
          : `. Its ${plural}: ${known.join(", ")}`;
      report(
        call.memberAt,
        "event-reference",
        `${owner} has no ${kind} named "${call.member}"${hint}`,
      );
      return;
    }
    if (!checkArguments(call, members[call.member] as EventMemberInfo, report)) return;
    calls.set(
      call,
      object !== undefined ? { kind: "instance", object } : { kind: "global", provider: owner },
    );
  };

  const visit = (item: BodyItem, enabled: boolean): void => {
    if (item.kind === "event") {
      visitEvent(item, enabled);
    } else if (enabled && item.kind !== "comment") {
      checkCall(item.call, item.kind);
    }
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
  return { issues, calls };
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

function unknownOwner(name: string, context: EventSheetContext): string {
  const names = [
    ...context.providers.map((provider) => provider.name),
    ...context.objects.map((object) => object.name),
  ];
  const lower = name.toLowerCase();
  const close = names.find((candidate) => candidate.toLowerCase() === lower);
  if (close !== undefined)
    return `There is no object or built-in named "${name}". Did you mean ${close}?`;
  const builtIns = context.providers.map((provider) => provider.name).join(", ");
  return `There is no object or built-in named "${name}". Built-ins: ${builtIns || "none"}; objects are in objects/`;
}

/** Checks the number and types of the arguments; returns false after a mistake. */
function checkArguments(
  call: CallNode,
  member: EventMemberInfo,
  report: (at: SourcePosition, code: EventSheetIssue["code"], message: string) => void,
): boolean {
  const { parameters } = member;
  if (call.arguments.length !== parameters.length) {
    const names = parameters.map((parameter) => parameter.name).join(", ");
    const takes =
      parameters.length === 0
        ? "takes no value"
        : `takes ${parameters.length} value${parameters.length === 1 ? "" : "s"} (${names})`;
    report(
      call.openAt,
      "invalid-value",
      `${call.owner}.${call.member} ${takes}, not ${call.arguments.length}`,
    );
    return false;
  }
  let ok = true;
  call.arguments.forEach((argument, index) => {
    const parameter = parameters[index];
    if (parameter === undefined) return;
    const actual = typeof argument.value;
    if (actual !== parameter.type) {
      const article = parameter.type === "boolean" ? "true or false" : `a ${parameter.type}`;
      report(
        argument.at,
        "invalid-value",
        `The value for ${parameter.name} must be ${article}, not a ${actual}`,
      );
      ok = false;
    } else if (
      parameter.type === "string" &&
      parameter.choices !== undefined &&
      !parameter.choices.includes(argument.value as string)
    ) {
      report(
        argument.at,
        "invalid-value",
        `The value for ${parameter.name} must be one of ${parameter.choices.map((choice) => JSON.stringify(choice)).join(", ")}`,
      );
      ok = false;
    }
  });
  return ok;
}
