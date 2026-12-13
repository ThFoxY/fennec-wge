/**
 * Finds the type of each expression of an event sheet, and what its names refer to
 * (docs/adr/0057): variables, plugin values, objects and built-in functions. Mistakes are
 * reported with their line and column; an expression with a mistake has no type.
 */
import type {
  EventMemberInfo,
  EventProvider,
  ObjectType,
  ParameterInfo,
  ValueType,
  VariableValue,
} from "@fennec-wge/runtime";
import type { EventSheetIssue } from "./issues.ts";
import type {
  CallNode,
  ExpressionNode,
  LiteralNode,
  ObjectNameNode,
  ObjectVariableNode,
  SourcePosition,
} from "./syntax-tree.ts";

/** An object of the project, as event sheets name it. */
export interface EventSheetObject {
  readonly id: string;
  readonly name: string;
  readonly type: string;
  /** Its variables and their initial values: none when left out. */
  readonly variables?: Readonly<Record<string, VariableValue>>;
}

/** What an event sheet may use: the project's objects and variables, and the plugins. */
export interface EventSheetContext {
  readonly objects: readonly EventSheetObject[];
  readonly objectTypes: readonly ObjectType[];
  readonly providers: readonly EventProvider[];
  /** The game's variables, from `fennec.json`. */
  readonly gameVariables?: Readonly<Record<string, VariableValue>>;
  /** The variables of the sheet's scene, from its `scene.json`. */
  readonly sceneVariables?: Readonly<Record<string, VariableValue>>;
}

/** What a call refers to. */
export type ResolvedCall =
  | { readonly kind: "global"; readonly provider: string }
  | { readonly kind: "instance"; readonly object: EventSheetObject };

/** The kinds of plugin members. */
export type MemberKind = "condition" | "action" | "value";

/** What the checks found, for the code generator. */
export interface Resolutions {
  readonly calls: Map<CallNode, ResolvedCall>;
  /** The object each object variable, object name or object-naming string refers to. */
  readonly objects: Map<ObjectVariableNode | ObjectNameNode | LiteralNode, EventSheetObject>;
  /** The type of each variable and plugin value read, and of each assigned variable. */
  readonly types: Map<ExpressionNode, ValueType>;
}

/** Where an expression is computed: the instance an action or a condition is on. */
export interface ExpressionScope {
  /** The object whose instance is the current one, if any. */
  readonly subject: EventSheetObject | undefined;
  /** Every object whose variables or values the expression reads, filled in as it goes. */
  readonly reads: Set<EventSheetObject>;
}

type Report = (at: SourcePosition, code: EventSheetIssue["code"], message: string) => void;

/** The built-in functions: their parameter types and their result. */
const FUNCTIONS: Readonly<
  Record<string, { readonly parameters: readonly ValueType[] | "any"; readonly returns: ValueType }>
> = {
  str: { parameters: "any", returns: "string" },
  floor: { parameters: ["number"], returns: "number" },
  round: { parameters: ["number"], returns: "number" },
  abs: { parameters: ["number"], returns: "number" },
  min: { parameters: ["number", "number"], returns: "number" },
  max: { parameters: ["number", "number"], returns: "number" },
  random: { parameters: ["number"], returns: "number" },
};

/** Names of the built-in functions, for the code generator. */
export const FUNCTION_NAMES: readonly string[] = Object.keys(FUNCTIONS);

/** Checks expressions and calls against the project and the plugins. */
export class ExpressionChecker {
  readonly resolutions: Resolutions = { calls: new Map(), objects: new Map(), types: new Map() };
  private readonly context: EventSheetContext;
  private readonly types: Map<string, ObjectType>;
  private readonly objects: Map<string, EventSheetObject>;
  private readonly providers: Map<string, EventProvider>;
  private readonly report: Report;

  constructor(context: EventSheetContext, report: Report) {
    this.context = context;
    this.report = report;
    this.types = new Map(context.objectTypes.map((type) => [type.type, type]));
    this.objects = new Map(context.objects.map((object) => [object.name, object]));
    this.providers = new Map(context.providers.map((provider) => [provider.name, provider]));
  }

  /**
   * Finds the member a call names, and checks its arguments. Returns its info, or
   * undefined after reporting a mistake.
   */
  member(call: CallNode, kind: MemberKind, scope: ExpressionScope): EventMemberInfo | undefined {
    const owner = this.owner(call);
    if (owner === undefined) return undefined;
    const found = owner.members(kind);
    if (found === undefined || !Object.hasOwn(found, call.member)) {
      this.reportMissingMember(call, kind, owner);
      return undefined;
    }
    const info = found[call.member] as EventMemberInfo;
    const inner: ExpressionScope =
      owner.object !== undefined ? { subject: owner.object, reads: scope.reads } : scope;
    if (!this.checkArguments(call, info.parameters, kind === "value" ? scope : inner)) {
      return undefined;
    }
    if (kind === "value" && owner.object !== undefined) scope.reads.add(owner.object);
    this.resolutions.calls.set(
      call,
      owner.object !== undefined
        ? { kind: "instance", object: owner.object }
        : { kind: "global", provider: owner.label },
    );
    return info;
  }

  /** Tells whether the call names a member of this kind, without reporting anything. */
  hasMember(call: CallNode, kind: MemberKind): boolean {
    const object = this.objects.get(call.owner);
    const provider = this.providers.get(call.owner);
    if (object !== undefined && provider !== undefined) return false;
    const members =
      object !== undefined
        ? membersOf(this.types.get(object.type), kind)
        : provider !== undefined
          ? membersOf(provider, kind)
          : undefined;
    return members !== undefined && Object.hasOwn(members, call.member);
  }

  /** The type of an expression, or undefined after reporting a mistake. */
  typeOf(node: ExpressionNode, scope: ExpressionScope): ValueType | undefined {
    switch (node.kind) {
      case "literal":
        return typeof node.value as ValueType;
      case "group":
        return this.typeOf(node.expression, scope);
      case "scopeVariable": {
        const variables =
          node.scope === "game" ? this.context.gameVariables : this.context.sceneVariables;
        const where = node.scope === "game" ? "The game" : "The scene";
        const file = node.scope === "game" ? "fennec.json" : "the scene's scene.json";
        const type = this.variable(
          node,
          variables,
          where,
          `Declare it under "variables" in ${file}`,
        );
        if (type !== undefined) this.resolutions.types.set(node, type);
        return type;
      }
      case "objectVariable": {
        const object = this.object(node.owner, node.at);
        if (object === undefined) return undefined;
        this.resolutions.objects.set(node, object);
        const type = this.variable(
          node,
          object.variables,
          `The object "${object.name}"`,
          `Declare it under "variables" in its .object.json`,
          object,
        );
        if (type !== undefined) {
          scope.reads.add(object);
          this.resolutions.types.set(node, type);
        }
        return type;
      }
      case "objectName":
        this.report(
          node.at,
          "event-reference",
          `${node.owner} alone is an object: write ${node.owner}.name for one of its variables, or ${node.owner}.name() for a value`,
        );
        return undefined;
      case "call": {
        const info = this.member(node, "value", scope);
        if (info === undefined) return undefined;
        const { returns } = info as EventMemberInfo & { returns: ValueType };
        this.resolutions.types.set(node, returns);
        return returns;
      }
      case "function":
        return this.function(node, scope);
      case "negation": {
        const type = this.typeOf(node.operand, scope);
        if (type === undefined) return undefined;
        if (type !== "number") {
          this.report(node.at, "invalid-value", `- works on a number, not on a ${type}`);
          return undefined;
        }
        return "number";
      }
      case "binary": {
        const left = this.typeOf(node.left, scope);
        const right = this.typeOf(node.right, scope);
        if (left === undefined || right === undefined) return undefined;
        if (node.operator === "+" && left === right && left !== "boolean") return left;
        if (left === "number" && right === "number") return "number";
        this.report(
          node.operatorAt,
          "invalid-value",
          node.operator === "+"
            ? `+ adds two numbers or joins two strings, not a ${left} and a ${right}. str() turns a value into a string`
            : `${node.operator} works on two numbers, not a ${left} and a ${right}`,
        );
        return undefined;
      }
    }
  }

  /** The object with this name, or undefined after reporting a mistake. */
  object(name: string, at: SourcePosition): EventSheetObject | undefined {
    const object = this.objects.get(name);
    if (object !== undefined) {
      if (this.providers.has(name)) {
        this.report(
          at,
          "event-reference",
          `"${name}" is both an object and a built-in: rename the object`,
        );
        return undefined;
      }
      return object;
    }
    this.report(
      at,
      "event-reference",
      this.providers.has(name)
        ? `${name} is a built-in, not an object: it has no variables`
        : this.unknownOwner(name),
    );
    return undefined;
  }

  private variable(
    node: { readonly name: string; readonly nameAt: SourcePosition },
    variables: Readonly<Record<string, VariableValue>> | undefined,
    where: string,
    hint: string,
    object?: EventSheetObject,
  ): ValueType | undefined {
    if (variables !== undefined && Object.hasOwn(variables, node.name)) {
      const type = typeof variables[node.name] as ValueType;
      return type;
    }
    const member =
      object === undefined
        ? undefined
        : (["condition", "value", "action"] as const).find((kind) => {
            const members = membersOf(this.types.get(object.type), kind);
            return members !== undefined && Object.hasOwn(members, node.name);
          });
    const known = Object.keys(variables ?? {});
    const message =
      member !== undefined
        ? `${where} has no variable named "${node.name}": ${node.name} is a ${member}, written ${node.name}()`
        : `${where} has no variable named "${node.name}". ${
            known.length === 0 ? hint : `Its variables: ${known.join(", ")}`
          }`;
    this.report(node.nameAt, "event-reference", message);
    return undefined;
  }

  private function(
    node: Extract<ExpressionNode, { kind: "function" }>,
    scope: ExpressionScope,
  ): ValueType | undefined {
    const definition = Object.hasOwn(FUNCTIONS, node.name) ? FUNCTIONS[node.name] : undefined;
    if (definition === undefined) {
      this.report(
        node.at,
        "event-reference",
        `There is no function named "${node.name}". Functions: ${FUNCTION_NAMES.join(", ")}`,
      );
      return undefined;
    }
    const count = definition.parameters === "any" ? 1 : definition.parameters.length;
    if (node.arguments.length !== count) {
      this.report(
        node.at,
        "invalid-value",
        `${node.name} takes ${count} value${count === 1 ? "" : "s"}, not ${node.arguments.length}`,
      );
      return undefined;
    }
    let ok = true;
    node.arguments.forEach((argument, index) => {
      const type = this.typeOf(argument, scope);
      const expected = definition.parameters === "any" ? type : definition.parameters[index];
      if (type === undefined) ok = false;
      else if (type !== expected) {
        this.report(
          argument.at,
          "invalid-value",
          `${node.name} takes a ${expected}, not a ${type}`,
        );
        ok = false;
      }
    });
    return ok ? definition.returns : undefined;
  }

  /** Checks the number and types of a call's arguments; returns false after a mistake. */
  private checkArguments(
    call: CallNode,
    parameters: readonly ParameterInfo[],
    scope: ExpressionScope,
  ): boolean {
    if (call.arguments.length !== parameters.length) {
      const names = parameters.map((parameter) => parameter.name).join(", ");
      const takes =
        parameters.length === 0
          ? "takes no value"
          : `takes ${parameters.length} value${parameters.length === 1 ? "" : "s"} (${names})`;
      this.report(
        call.openAt,
        "invalid-value",
        `${call.owner}.${call.member} ${takes}, not ${call.arguments.length}`,
      );
      return false;
    }
    let ok = true;
    call.arguments.forEach((argument, index) => {
      const parameter = parameters[index] as ParameterInfo;
      if (parameter.type === "object") {
        ok = this.objectArgument(argument, parameter) && ok;
        return;
      }
      const type = this.typeOf(argument, scope);
      if (type === undefined) {
        ok = false;
      } else if (type !== parameter.type) {
        const article = parameter.type === "boolean" ? "true or false" : `a ${parameter.type}`;
        this.report(
          argument.at,
          "invalid-value",
          `The value for ${parameter.name} must be ${article}, not a ${type}`,
        );
        ok = false;
      } else if (
        argument.kind === "literal" &&
        parameter.type === "string" &&
        parameter.choices !== undefined &&
        !parameter.choices.includes(argument.value as string)
      ) {
        this.report(
          argument.at,
          "invalid-value",
          `The value for ${parameter.name} must be one of ${parameter.choices.map((choice) => JSON.stringify(choice)).join(", ")}`,
        );
        ok = false;
      }
    });
    return ok;
  }

  /** An object parameter takes an object's name, bare or in quotes. */
  private objectArgument(argument: ExpressionNode, parameter: ParameterInfo): boolean {
    const name =
      argument.kind === "objectName"
        ? argument.owner
        : argument.kind === "literal" && typeof argument.value === "string"
          ? argument.value
          : undefined;
    if (name === undefined) {
      this.report(
        argument.at,
        "invalid-value",
        `The value for ${parameter.name} must be an object, such as Fennec`,
      );
      return false;
    }
    const object = this.object(name, argument.at);
    if (object === undefined) return false;
    this.resolutions.objects.set(argument as ObjectNameNode | LiteralNode, object);
    return true;
  }

  private owner(call: CallNode): Owner | undefined {
    const object = this.objects.get(call.owner);
    const provider = this.providers.get(call.owner);
    if (object !== undefined && provider !== undefined) {
      this.report(
        call.at,
        "event-reference",
        `"${call.owner}" is both an object and a built-in: rename the object`,
      );
      return undefined;
    }
    if (object !== undefined) {
      const type = this.types.get(object.type);
      if (type === undefined) {
        this.report(
          call.at,
          "event-reference",
          `The object "${object.name}" has the type ${object.type}, which no plugin gives here, so its conditions, actions and values are unknown`,
        );
        return undefined;
      }
      return {
        object,
        label: `The object "${object.name}" (${object.type})`,
        members: (kind) => membersOf(type, kind),
      };
    }
    if (provider !== undefined) {
      return {
        object: undefined,
        label: provider.name,
        members: (kind) => membersOf(provider, kind),
      };
    }
    this.report(call.at, "event-reference", this.unknownOwner(call.owner));
    return undefined;
  }

  private reportMissingMember(call: CallNode, kind: MemberKind, owner: Owner): void {
    const plural = `${kind}s`;
    const other = (["condition", "action", "value"] as const).find(
      (candidate) =>
        candidate !== kind && Object.hasOwn(owner.members(candidate) ?? {}, call.member),
    );
    const known = Object.keys(owner.members(kind) ?? {});
    const hint =
      other === "condition"
        ? `: ${call.member} is a condition, written after when`
        : other === "action"
          ? `: ${call.member} is an action, written after do`
          : other === "value"
            ? `: ${call.member} is a value, used in a comparison or as an argument`
            : known.length === 0
              ? `. It has no ${plural}`
              : `. Its ${plural}: ${known.join(", ")}`;
    this.report(
      call.memberAt,
      "event-reference",
      `${owner.label} has no ${kind} named "${call.member}"${hint}`,
    );
  }

  private unknownOwner(name: string): string {
    const names = [
      ...this.context.providers.map((provider) => provider.name),
      ...this.context.objects.map((object) => object.name),
    ];
    const lower = name.toLowerCase();
    const close = names.find((candidate) => candidate.toLowerCase() === lower);
    if (close !== undefined) {
      return `There is no object or built-in named "${name}". Did you mean ${close}?`;
    }
    const builtIns = this.context.providers.map((provider) => provider.name).join(", ");
    return `There is no object or built-in named "${name}". Built-ins: ${builtIns || "none"}; objects are in objects/`;
  }
}

interface Owner {
  readonly object: EventSheetObject | undefined;
  readonly label: string;
  readonly members: (kind: MemberKind) => Readonly<Record<string, EventMemberInfo>> | undefined;
}

function membersOf(
  owner: ObjectType | EventProvider | undefined,
  kind: MemberKind,
): Readonly<Record<string, EventMemberInfo>> | undefined {
  if (owner === undefined) return undefined;
  return kind === "condition" ? owner.conditions : kind === "action" ? owner.actions : owner.values;
}
