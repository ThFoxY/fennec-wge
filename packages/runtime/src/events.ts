/**
 * Conditions and actions of event sheets, as plugins declare them (docs/adr/0055), and
 * implicit picking, which compiled event sheets use to run them (docs/adr/0054).
 */
import type { Game, System } from "./game.ts";
import type { GameObject } from "./game-data.ts";
import type { ObjectType } from "./object-type.ts";
import { SceneInstance } from "./scene-components.ts";
import type { Entity } from "./world.ts";

/** The type of a condition's or action's parameter. */
export type ParameterType = "number" | "string" | "boolean";

/** A value given to a condition or an action. */
export type EventValue = number | string | boolean;

/** A parameter of a condition or an action. */
export interface ParameterInfo {
  /** A camelCase name, shown in error messages and in the docs. */
  readonly name: string;
  readonly type: ParameterType;
  /** One sentence for the docs and the editor. */
  readonly description: string;
  /** For a string parameter: the only values it accepts. */
  readonly choices?: readonly string[];
}

/** What every condition and action declares, as data the compiler and the editor read. */
export interface EventMemberInfo {
  /** One sentence for the docs and the editor, such as "Is the key held down?". */
  readonly description: string;
  /** Its parameters, in order. The compiler checks every argument against them. */
  readonly parameters: readonly ParameterInfo[];
}

/** A condition on each instance of an object: it picks the instances it is true for. */
export interface InstanceCondition extends EventMemberInfo {
  /** Tells whether the condition is true for one instance. Arguments match `parameters`. */
  readonly test: (game: Game, entity: Entity, args: readonly EventValue[]) => boolean;
}

/** An action on each picked instance of an object. */
export interface InstanceAction extends EventMemberInfo {
  /** Acts on one instance. Arguments match `parameters`. */
  readonly run: (game: Game, entity: Entity, args: readonly EventValue[]) => void;
}

/** A condition that tests the game as a whole, such as a key being held. */
export interface GlobalCondition extends EventMemberInfo {
  readonly test: (game: Game, args: readonly EventValue[]) => boolean;
}

/** An action on the game as a whole. */
export interface GlobalAction extends EventMemberInfo {
  readonly run: (game: Game, args: readonly EventValue[]) => void;
}

/**
 * A named set of global conditions and actions, such as `Keyboard`: event sheets write
 * `Keyboard.keyHeldByPosition("ArrowUp")`.
 */
export interface EventProvider {
  /** A PascalCase name. Objects cannot use it in event sheets. */
  readonly name: string;
  /** One sentence for the docs and the editor. */
  readonly description: string;
  readonly conditions?: Readonly<Record<string, GlobalCondition>>;
  readonly actions?: Readonly<Record<string, GlobalAction>>;
}

/** Creates the system that runs a compiled event sheet: what a compiled module exports. */
export type EventSystemFactory = (library: EventLibrary) => System;

/** Thrown when a compiled event sheet does not match the game it runs in. */
export class EventSheetError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventSheetError";
  }
}

/** Matches the name of an event provider. */
const PROVIDER_NAME = /^[A-Z][A-Za-z0-9]*$/;

/**
 * Finds the conditions and actions a compiled event sheet uses, once, when the game
 * starts, and starts the picking of each tick. The compiler checks every name before;
 * these checks catch a module compiled for other plugins or another project.
 */
export class EventLibrary {
  private readonly objects: ReadonlyMap<string, GameObject>;
  private readonly types: ReadonlyMap<string, ObjectType>;
  private readonly providers: ReadonlyMap<string, EventProvider>;

  constructor(
    objects: readonly GameObject[],
    objectTypes: readonly ObjectType[],
    providers: readonly EventProvider[],
  ) {
    this.objects = new Map(objects.map((object) => [object.id, object]));
    this.types = new Map(objectTypes.map((objectType) => [objectType.type, objectType]));
    const byName = new Map<string, EventProvider>();
    for (const provider of providers) {
      if (!PROVIDER_NAME.test(provider.name)) {
        throw new TypeError(
          `The event provider "${provider.name}" needs a PascalCase name, such as Keyboard`,
        );
      }
      if (byName.has(provider.name)) {
        throw new TypeError(`Two event providers are named ${provider.name}: give each its own`);
      }
      byName.set(provider.name, provider);
    }
    this.providers = byName;
  }

  /** The global condition `provider.name`. */
  globalCondition(provider: string, name: string): GlobalCondition {
    return member(this.provider(provider).conditions, name, `${provider} has no condition`);
  }

  /** The global action `provider.name`. */
  globalAction(provider: string, name: string): GlobalAction {
    return member(this.provider(provider).actions, name, `${provider} has no action`);
  }

  /** The condition `name` of the object with this ID. */
  instanceCondition(objectId: string, name: string): InstanceCondition {
    const { object, type } = this.objectType(objectId);
    return member(type.conditions, name, `The object "${object.name}" has no condition`);
  }

  /** The action `name` of the object with this ID. */
  instanceAction(objectId: string, name: string): InstanceAction {
    const { object, type } = this.objectType(objectId);
    return member(type.actions, name, `The object "${object.name}" has no action`);
  }

  /** Starts one tick of the event sheet: every event picks from here. */
  startTick(game: Game): Picking {
    return new Picking(game, new InstanceIndex(game), new Map());
  }

  private provider(name: string): EventProvider {
    const provider = this.providers.get(name);
    if (provider === undefined) {
      throw new EventSheetError(
        `The event sheet uses ${name}, which no plugin gives. Compile it again with this game's plugins`,
      );
    }
    return provider;
  }

  private objectType(objectId: string): { object: GameObject; type: ObjectType } {
    const object = this.objects.get(objectId);
    if (object === undefined) {
      throw new EventSheetError(
        `The event sheet uses the object with the ID "${objectId}", which the project does not have. Compile it again`,
      );
    }
    const type = this.types.get(object.type);
    if (type === undefined) {
      throw new EventSheetError(
        `The object "${object.name}" has the type ${object.type}, which no plugin gives`,
      );
    }
    return { object, type };
  }
}

/** Reads an own property only, so names such as `toString` are never found by accident. */
function member<T>(
  members: Readonly<Record<string, T>> | undefined,
  name: string,
  missing: string,
): T {
  if (members === undefined || !Object.hasOwn(members, name)) {
    throw new EventSheetError(`${missing} named "${name}". Compile the event sheet again`);
  }
  return members[name] as T;
}

/** The instances of each object at the start of a tick, built when first needed. Internal. */
export class InstanceIndex {
  private readonly game: Game;
  private byObject: Map<string, Entity[]> | undefined;

  constructor(game: Game) {
    this.game = game;
  }

  /** Every instance of an object, in entity order. */
  instancesOf(objectId: string): readonly Entity[] {
    if (this.byObject === undefined) {
      const byObject = new Map<string, Entity[]>();
      this.game.world.each([SceneInstance], (entity, instance) => {
        const list = byObject.get(instance.objectId);
        if (list === undefined) byObject.set(instance.objectId, [entity]);
        else list.push(entity);
      });
      this.byObject = byObject;
    }
    return this.byObject.get(objectId) ?? [];
  }
}

/**
 * Which instances an event has picked, by object (docs/adr/0054). An object no condition
 * has picked yet stands for all its instances. A sub-event starts from a copy of its
 * parent's picking, so what it picks never changes its parent's.
 */
export class Picking {
  private readonly game: Game;
  private readonly index: InstanceIndex;
  private readonly picked: Map<string, readonly Entity[]>;

  /** Use `EventLibrary.startTick` and `child` instead. */
  constructor(game: Game, index: InstanceIndex, picked: Map<string, readonly Entity[]>) {
    this.game = game;
    this.index = index;
    this.picked = picked;
  }

  /** A copy, for an event or a sub-event. */
  child(): Picking {
    return new Picking(this.game, this.index, new Map(this.picked));
  }

  /** The picked instances of an object: all of them until a condition picks some. */
  instances(objectId: string): readonly Entity[] {
    return this.picked.get(objectId) ?? this.index.instancesOf(objectId);
  }

  /**
   * Keeps the instances of an object for which the condition is true, or false when
   * `negated`. Returns false when none is left: the event stops there.
   */
  filter(
    objectId: string,
    condition: InstanceCondition,
    args: readonly EventValue[],
    negated: boolean,
  ): boolean {
    // Copies only from the first instance left out: when every instance is kept, the list
    // itself is stored. Stored lists are never changed afterwards, so they can be shared.
    const all = this.instances(objectId);
    let kept: Entity[] | undefined;
    for (let index = 0; index < all.length; index++) {
      const entity = all[index] as Entity;
      const keep = condition.test(this.game, entity, args) !== negated;
      if (kept !== undefined) {
        if (keep) kept.push(entity);
      } else if (!keep) {
        kept = all.slice(0, index);
      }
    }
    const result = kept ?? all;
    this.picked.set(objectId, result);
    return result.length > 0;
  }

  /** Runs an action on each picked instance of an object, in entity order. */
  act(objectId: string, action: InstanceAction, args: readonly EventValue[]): void {
    for (const entity of this.instances(objectId)) action.run(this.game, entity, args);
  }
}
