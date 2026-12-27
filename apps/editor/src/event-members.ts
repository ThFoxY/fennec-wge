/**
 * What the menus of the event editor offer: the conditions and actions of the objects and of
 * the built-ins, as plugins declare them (docs/adr/0055), and what a value can be made of.
 */
import {
  type EventSheetContext,
  type EventSheetObject,
  FUNCTION_NAMES,
  type FunctionDeclarationNode,
  formatObjectName,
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
  if (object === undefined) {
    return toMembers(
      context.providers.find(({ name }) => name === owner),
      kind,
    );
  }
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
  for (const { name, variables } of context.objects) add(ownerText(name), variables);
  return found;
}

/** `game` and `scene` alone are words of events: an object so named needs quotes too. */
const ownerText = (name: string): string => formatObjectName(name);

/** What can be put in a calculation, by group. */
export function valuesOf(
  context: SheetContext,
  parameters: readonly string[],
): { readonly group: string; readonly values: readonly string[] }[] {
  const call = (owner: string, { name, info }: Member) =>
    `${owner}.${name}(${info.parameters.map((parameter) => parameter.name).join(", ")})`;
  const groups = [
    { group: "Values of the function", values: parameters },
    { group: "Variables", values: [...variablesOf(context).keys()] },
    ...[...context.objects, ...context.providers].map(({ name }) => ({
      group: name,
      values: membersOf(context, name, "value").map((member) => call(ownerText(name), member)),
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
