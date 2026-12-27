/**
 * What the menus of the event editor offer: the conditions and actions of the objects and of
 * the built-ins, as plugins declare them (docs/adr/0055), and what a value can be made of.
 */
import {
  type EventSheetContext,
  type EventSheetObject,
  FUNCTION_NAMES,
  type FunctionDeclarationNode,
  formatOwner,
} from "@fennec-wge/compiler";
import type { EventMemberInfo, ParameterInfo } from "@fennec-wge/runtime";

/** What a sheet may use. */
export interface SheetContext extends EventSheetContext {
  /** The functions of the sheet, and the shared ones. */
  readonly functions: readonly FunctionDeclarationNode[];
}

export type MemberKind = "condition" | "action" | "value";

/** A condition, an action or a value of an object or of a built-in. */
export interface Member {
  /** As events write it after the owner: `isNear`, or `Platform.isOnFloor`. */
  readonly name: string;
  readonly info: EventMemberInfo;
}

type Members = Readonly<Record<string, EventMemberInfo>> | undefined;
type MemberOwner = { conditions?: Members; actions?: Members; values?: Members } | undefined;

const PROPERTY = { condition: "conditions", action: "actions", value: "values" } as const;

const toMembers = (owner: MemberOwner, kind: MemberKind, prefix = ""): Member[] =>
  Object.entries(owner?.[PROPERTY[kind]] ?? {}).map(([name, info]) => ({
    name: `${prefix}${name}`,
    info,
  }));

/** The members of an object, its behaviors included, or of a built-in, by its name. */
export function membersOf(context: SheetContext, owner: string, kind: MemberKind): Member[] {
  const object = context.objects.find(({ name }) => name === owner);
  if (object !== undefined) return objectMembers(context, object, kind);
  return toMembers(
    context.providers.find(({ name }) => name === owner),
    kind,
  );
}

function objectMembers(
  context: SheetContext,
  object: EventSheetObject,
  kind: MemberKind,
): Member[] {
  const type = context.objectTypes.find((candidate) => candidate.type === object.type);
  return [
    ...toMembers(type, kind),
    ...(object.behaviors ?? []).flatMap((behavior) =>
      toMembers(
        context.behaviorTypes?.find((candidate) => candidate.type === behavior.type),
        kind,
        `${behavior.name}.`,
      ),
    ),
  ];
}

/** The strings a parameter accepts, if only some are: `run`, for an animation. */
export function choicesOf(
  { choices, keysOf }: ParameterInfo,
  owner: EventSheetObject | undefined,
): readonly string[] | undefined {
  if (choices !== undefined || keysOf === undefined) return choices;
  const keyed = owner?.properties?.[keysOf];
  return typeof keyed === "object" && keyed !== null ? Object.keys(keyed) : undefined;
}

/** The variables events can change, as they write them, with their type. */
export function variablesOf(context: SheetContext): Map<string, "number" | "string" | "boolean"> {
  const found = new Map<string, "number" | "string" | "boolean">();
  const add = (owner: string, variables: Readonly<Record<string, unknown>> | undefined) => {
    for (const [name, value] of Object.entries(variables ?? {})) {
      found.set(`${owner}.${name}`, typeof value as "number" | "string" | "boolean");
    }
  };
  add("scene", context.sceneVariables);
  add("game", context.gameVariables);
  for (const { name, variables } of context.objects) add(formatOwner(name), variables);
  return found;
}

/**
 * Most entries of a menu: more would freeze the page.
 * shortcut: the rest can only be written as text, until menus can be searched.
 */
const MAX_ENTRIES = 1000;

/** The first entries of a long menu, and the one chosen wherever it is. */
export function menuOf(names: Iterable<string>, chosen: string): readonly string[] {
  const all = [...names];
  const first = all.slice(0, MAX_ENTRIES);
  return all.includes(chosen) && !first.includes(chosen) ? [chosen, ...first] : first;
}

/** The names of the objects that have members of a kind. */
export function* ownersOf(context: SheetContext, kind: MemberKind): Generator<string> {
  for (const object of context.objects) {
    if (objectMembers(context, object, kind).length > 0) yield object.name;
  }
}

/** What can be put in a calculation, by group. */
export function valuesOf(
  context: SheetContext,
  parameters: readonly string[],
): { readonly group: string; readonly values: readonly string[] }[] {
  const call = (owner: string, { name, info }: Member) =>
    `${owner}.${name}(${info.parameters.map((parameter) => parameter.name).join(", ")})`;
  const groups = [
    { group: "Values of the function", values: parameters },
    { group: "Variables", values: menuOf(variablesOf(context).keys(), "") },
    // Each object has several values.
    ...context.objects.slice(0, MAX_ENTRIES / 5).map((object) => ({
      group: object.name,
      values: objectMembers(context, object, "value").map((member) =>
        call(formatOwner(object.name), member),
      ),
    })),
    ...context.providers.map(({ name }) => ({
      group: name,
      values: membersOf(context, name, "value").map((member) => call(name, member)),
    })),
    {
      group: "Functions",
      values: [
        ...FUNCTION_NAMES.map((name) => `${name}()`),
        ...context.functions
          .filter(({ returns }) => returns !== undefined)
          .map(({ name }) => `${name}()`),
      ],
    },
  ];
  return groups.filter(({ values }) => values.length > 0);
}
