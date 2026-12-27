/**
 * The plugin API for object types (docs/adr/0050). Built-in objects such as Active and
 * Backdrop use it, like any plugin will (docs/adr/0018).
 */
import type { InstanceAction, InstanceCondition, InstanceValue, PairCondition } from "./events.ts";
import type { System } from "./game.ts";
import type { GameObject, ImageSettings, JsonValue } from "./game-data.ts";
import type { Entity, World } from "./world.ts";

/** A problem in an object's properties. */
export interface PropertyIssue {
  /** Keys from `properties` down to the value, such as `["animations", "run", "fps"]`. */
  readonly path: readonly (string | number)[];
  /** Index of the behavior whose properties are wrong; none for the object's own. */
  readonly behavior?: number;
  /** What is wrong and how to fix it, as one sentence with no final period. */
  readonly message: string;
  /** `broken-reference` for a reference to something missing, such as an image. */
  readonly code: "invalid-value" | "broken-reference";
}

/** The result of reading an object's properties. */
export type ParseResult<Properties> =
  | { readonly ok: true; readonly properties: Properties }
  | { readonly ok: false; readonly issues: readonly PropertyIssue[] };

/** What an object type may look at while reading properties. */
export interface ObjectTypeContext {
  /** Settings of every image of the project, by path. */
  readonly images: ReadonlyMap<string, ImageSettings>;
}

/**
 * A type of object, given by a plugin. `Properties` is what `parse` makes of an object's
 * properties.
 */
export interface ObjectType<Properties = unknown> {
  /** The type's name in project files: lower-case words separated by dots. */
  readonly type: string;
  /**
   * Reads and checks an object's properties. Pure: the same input gives the same result.
   * Reports every problem it finds, never throws for bad data.
   */
  parse(
    properties: Readonly<Record<string, JsonValue>>,
    context: ObjectTypeContext,
  ): ParseResult<Properties>;
  /** Gives a new instance of an object of this type its components. */
  create(world: World, entity: Entity, properties: Properties): void;
  /**
   * How the sprite of an instance fills the size the instance has: it repeats, or it is
   * stretched (docs/adr/0071). Without it, instances of this type have no size of their own.
   */
  readonly resize?: "repeat" | "stretch";
  /**
   * The systems of this type, given the properties of every object of this type, by
   * object ID. They run each tick after the game's own systems.
   */
  systems?(objects: ReadonlyMap<string, Properties>): readonly System[];
  /** Conditions event sheets may test on instances of this type, by camelCase name. */
  readonly conditions?: Readonly<Record<string, InstanceCondition | PairCondition>>;
  /** Actions event sheets may run on instances of this type, by camelCase name. */
  readonly actions?: Readonly<Record<string, InstanceAction>>;
  /** Values event sheets may read from instances of this type, such as `x`. */
  readonly values?: Readonly<Record<string, InstanceValue>>;
}

/**
 * A type of behavior, given by a plugin (docs/adr/0062): logic added to the instances of
 * the objects that have it. Declared like an object type.
 */
export interface BehaviorType<Properties = unknown> {
  /** The type's name in project files: lower-case words separated by dots. */
  readonly type: string;
  /** Reads and checks a behavior's properties, like `ObjectType.parse`. */
  parse(
    properties: Readonly<Record<string, JsonValue>>,
    context: ObjectTypeContext,
  ): ParseResult<Properties>;
  /** Gives a new instance of an object that has the behavior its components. */
  create(world: World, entity: Entity, properties: Properties): void;
  /**
   * The systems of this type, given the properties of the behavior on each object that has
   * it, by object ID. They run each tick before the event sheet.
   */
  systems?(objects: ReadonlyMap<string, Properties>): readonly System[];
  /** Conditions event sheets may test, as `Object.Behavior.condition()`. */
  readonly conditions?: Readonly<Record<string, InstanceCondition | PairCondition>>;
  /** Actions event sheets may run, as `Object.Behavior.action()`. */
  readonly actions?: Readonly<Record<string, InstanceAction>>;
  /** Values event sheets may read, as `Object.Behavior.value()`. */
  readonly values?: Readonly<Record<string, InstanceValue>>;
}

/**
 * Checks an object's properties with the type that matches it, and the properties of each
 * of its behaviors. An object or behavior whose type is not among the types given gets no
 * issue: its plugin may simply not be loaded here.
 */
export function checkObjectProperties(
  objectTypes: readonly ObjectType[],
  object: GameObject,
  images: ReadonlyMap<string, ImageSettings>,
  behaviorTypes: readonly BehaviorType[] = [],
): readonly PropertyIssue[] {
  const issues: PropertyIssue[] = [];
  const objectType = objectTypes.find((candidate) => candidate.type === object.type);
  const result = objectType?.parse(object.properties, { images });
  if (result?.ok === false) issues.push(...result.issues);
  (object.behaviors ?? []).forEach((behavior, index) => {
    const behaviorType = behaviorTypes.find((candidate) => candidate.type === behavior.type);
    const parsed = behaviorType?.parse(behavior.properties, { images });
    if (parsed?.ok === false) {
      issues.push(...parsed.issues.map((issue) => ({ ...issue, behavior: index })));
    }
  });
  return issues;
}
