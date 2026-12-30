/**
 * Conditions, actions and values of event sheets, as plugins declare them (docs/adr/0055,
 * docs/adr/0057), variables (docs/adr/0056), and implicit picking, which compiled event
 * sheets use to run them (docs/adr/0054).
 */
import type { Game, System } from "./game.ts";
import type { GameObject, VariableValue } from "./game-data.ts";
import type { BehaviorType, ObjectType } from "./object-type.ts";
import { SceneInstance, Variables } from "./scene-components.ts";
import { gameVariablesEntity, sceneEntity } from "./scene-entities.ts";
import type { Entity } from "./world.ts";

/** The type of a value: of a variable, of an expression, or that a plugin value returns. */
export type ValueType = "number" | "string" | "boolean";

/**
 * The type of a condition's or action's parameter. An `object` parameter gets the picked
 * instances of the object named, such as `Fennec` in `Gem.isNear(Fennec, 12)`.
 */
export type ParameterType = ValueType | "object";

/** A value given to a condition, an action or a value: picked instances for `object`. */
export type EventValue = VariableValue | readonly Entity[];

/** A parameter of a condition or an action. */
export interface ParameterInfo {
  /** A camelCase name, shown in error messages and in the docs. */
  readonly name: string;
  readonly type: ParameterType;
  /** One sentence for the docs and the editor. */
  readonly description: string;
  /** For a string parameter: the only values it accepts. */
  readonly choices?: readonly string[];
  /**
   * For a string parameter: the property of the object that holds the values it accepts, as
   * keys. `"animations"` accepts the names of the object's animations (docs/adr/0074).
   */
  readonly keysOf?: string;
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
/**
 * A condition on pairs of instances of two objects, such as `Fennec.collidesWith(Gem)`
 * (docs/adr/0061). Its first parameter is the other object; `args` are the values of the
 * others. It picks both sides: the instances of each object that are in a pair.
 */
export interface PairCondition extends EventMemberInfo {
  /**
   * The pairs that hold among picked instances: one of `owners` with one of `others`, in
   * creation order of `owners`. Pairs of an instance with itself are ignored.
   */
  readonly pairs: (
    game: Game,
    owners: readonly Entity[],
    others: readonly Entity[],
    args: readonly EventValue[],
  ) => Iterable<readonly [Entity, Entity]>;
}

export interface InstanceAction extends EventMemberInfo {
  /** Acts on one instance. Arguments match `parameters`. */
  readonly run: (game: Game, entity: Entity, args: readonly EventValue[]) => void;
}

/** A value of each instance of an object, such as its `x()`, read by expressions. */
export interface InstanceValue extends EventMemberInfo {
  /** The type of what `get` returns. */
  readonly returns: ValueType;
  /** Reads the value of one instance. Arguments match `parameters`. */
  readonly get: (game: Game, entity: Entity, args: readonly EventValue[]) => VariableValue;
}

/** A value of the game as a whole, read by expressions. */
export interface GlobalValue extends EventMemberInfo {
  readonly returns: ValueType;
  readonly get: (game: Game, args: readonly EventValue[]) => VariableValue;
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
  readonly values?: Readonly<Record<string, GlobalValue>>;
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

/** Most nested calls of event functions before the game stops (docs/adr/0060). */
export const MAX_CALL_DEPTH = 64;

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
  private readonly behaviorTypes: ReadonlyMap<string, BehaviorType>;
  private readonly providers: ReadonlyMap<string, EventProvider>;

  constructor(
    objects: readonly GameObject[],
    objectTypes: readonly ObjectType[],
    providers: readonly EventProvider[],
    behaviorTypes: readonly BehaviorType[] = [],
  ) {
    this.objects = new Map(objects.map((object) => [object.id, object]));
    this.types = new Map(objectTypes.map((objectType) => [objectType.type, objectType]));
    this.behaviorTypes = new Map(behaviorTypes.map((behavior) => [behavior.type, behavior]));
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

  /** The global value `provider.name`. */
  globalValue(provider: string, name: string): GlobalValue {
    return member(this.provider(provider).values, name, `${provider} has no value`);
  }

  /** The value `name` of the object with this ID, or of its behavior so named. */
  instanceValue(objectId: string, name: string, behavior?: string): InstanceValue {
    const { owner, type } = this.memberOwner(objectId, behavior);
    return member(type.values, name, `${owner} has no value`);
  }

  /** The variables of an instance, to read and change. */
  variables(game: Game, entity: Entity): Record<string, VariableValue> {
    return variablesOf(game, entity, `the instance ${entity}`);
  }

  /** The variables of the running scene. */
  sceneVariables(game: Game): Record<string, VariableValue> {
    return variablesOf(game, sceneEntity(game.world), "the scene");
  }

  /** The game's variables. */
  gameVariables(game: Game): Record<string, VariableValue> {
    return variablesOf(game, gameVariablesEntity(game.world), "the game");
  }

  /** The condition `name` of the object with this ID, or of its behavior so named. */
  instanceCondition(objectId: string, name: string, behavior?: string): InstanceCondition {
    const { owner, type } = this.memberOwner(objectId, behavior);
    const found = member(type.conditions, name, `${owner} has no condition`);
    if ("pairs" in found) {
      throw new EventSheetError(
        `${owner}'s condition "${name}" tests pairs. Compile the event sheet again`,
      );
    }
    return found;
  }

  /** The pair condition `name` of the object with this ID, or of its behavior so named. */
  pairCondition(objectId: string, name: string, behavior?: string): PairCondition {
    const { owner, type } = this.memberOwner(objectId, behavior);
    const found = member(type.conditions, name, `${owner} has no condition`);
    if (!("pairs" in found)) {
      throw new EventSheetError(
        `${owner}'s condition "${name}" does not test pairs. Compile the event sheet again`,
      );
    }
    return found;
  }

  /** The action `name` of the object with this ID, or of its behavior so named. */
  instanceAction(objectId: string, name: string, behavior?: string): InstanceAction {
    const { owner, type } = this.memberOwner(objectId, behavior);
    return member(type.actions, name, `${owner} has no action`);
  }

  /**
   * Stops the game with an `EventSheetError` when event functions nest deeper than
   * `MAX_CALL_DEPTH`. Compiled functions call it first, with their depth from 1.
   */
  checkDepth(depth: number, name: string): void {
    if (depth > MAX_CALL_DEPTH) {
      throw new EventSheetError(
        `Event functions are nested more than ${MAX_CALL_DEPTH} calls deep, at ${name}: check that its recursion stops`,
      );
    }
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

  /** What declares an instance member: the object's type, or the type of its behavior. */
  private memberOwner(
    objectId: string,
    behavior: string | undefined,
  ): { owner: string; type: ObjectType | BehaviorType } {
    const { object, type } = this.objectType(objectId);
    if (behavior === undefined) return { owner: `The object "${object.name}"`, type };
    const found = object.behaviors?.find((candidate) => candidate.name === behavior);
    const behaviorType = found === undefined ? undefined : this.behaviorTypes.get(found.type);
    if (behaviorType === undefined) {
      throw new EventSheetError(
        `The object "${object.name}" has no behavior named ${behavior} that a plugin gives. Compile the event sheet again`,
      );
    }
    return { owner: `The behavior ${behavior} of "${object.name}"`, type: behaviorType };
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

function variablesOf(
  game: Game,
  entity: Entity | undefined,
  owner: string,
): Record<string, VariableValue> {
  const variables = entity === undefined ? undefined : game.world.get(entity, Variables);
  if (variables === undefined) {
    throw new EventSheetError(
      `The event sheet reads variables of ${owner}, which has none. Compile it again`,
    );
  }
  return variables;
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

/**
 * The instances of each object, built when first needed in a tick, and the instances still
 * alive among those listed. Internal.
 */
export class InstanceIndex {
  private readonly game: Game;
  private byObject: Map<string, Entity[]> | undefined;
  /** `World.destroyedCount` when the lists were built: while equal, all are alive. */
  private builtAt = 0;
  /** Lists already filtered, with `World.destroyedCount` then: reads in loops stay O(1). */
  private readonly checked = new WeakMap<
    readonly Entity[],
    { readonly count: number; readonly alive: readonly Entity[] }
  >();

  constructor(game: Game) {
    this.game = game;
  }

  /** Every instance of an object, in entity order. */
  instancesOf(objectId: string): readonly Entity[] {
    if (this.byObject === undefined) {
      this.builtAt = this.game.world.destroyedCount;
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

  /**
   * The living entities of a list built this tick: the list itself until an entity is
   * destroyed, then a copy without the destroyed ones.
   */
  alive(list: readonly Entity[]): readonly Entity[] {
    const { world } = this.game;
    const count = world.destroyedCount;
    if (count === this.builtAt) return list;
    const known = this.checked.get(list);
    if (known !== undefined && known.count === count) return known.alive;
    let kept: Entity[] | undefined;
    for (let index = 0; index < list.length; index++) {
      const entity = list[index] as Entity;
      const living = world.isAlive(entity);
      if (kept !== undefined) {
        if (living) kept.push(entity);
      } else if (!living) {
        kept = list.slice(0, index);
      }
    }
    const alive = kept ?? list;
    this.checked.set(list, { count, alive });
    this.checked.set(alive, { count, alive });
    return alive;
  }

  /**
   * The first living entity of a list built this tick. Without a check of the list since
   * the last destroy, it looks only up to that entity: a `for each` that destroys, then
   * reads another object, would otherwise check that object's whole list on every turn.
   */
  firstAlive(list: readonly Entity[]): Entity | undefined {
    const { world } = this.game;
    const count = world.destroyedCount;
    if (count === this.builtAt) return list[0];
    const known = this.checked.get(list);
    if (known !== undefined && known.count === count) return known.alive[0];
    return list.find((entity) => world.isAlive(entity));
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

  /** A copy with only this instance of an object picked, for a call made for it. */
  only(objectId: string, entity: Entity): Picking {
    const picked = new Map(this.picked);
    picked.set(objectId, [entity]);
    return new Picking(this.game, this.index, picked);
  }

  /**
   * For `for each` (docs/adr/0059): a copy for each picked instance of an object, in
   * creation order, with only that instance picked. An instance destroyed by an earlier
   * turn is skipped.
   */
  *eachInstance(objectId: string): Generator<Picking, void, undefined> {
    const { world } = this.game;
    for (const entity of this.instances(objectId)) {
      if (world.isAlive(entity)) yield this.only(objectId, entity);
    }
  }

  /**
   * Tests the branches of an `or` group (docs/adr/0059), each on a copy of this picking.
   * Every branch is tested. Returns false when none holds; otherwise each object keeps the
   * instances the branches that held picked, together, in creation order.
   */
  any(branches: readonly ((pick: Picking) => boolean)[]): boolean {
    const held: Picking[] = [];
    for (const branch of branches) {
      const pick = this.child();
      if (branch(pick)) held.push(pick);
    }
    if (held.length === 0) return false;
    const objects = new Set<string>();
    for (const pick of held) for (const objectId of pick.picked.keys()) objects.add(objectId);
    for (const objectId of objects) {
      const lists: (readonly Entity[])[] = [];
      for (const pick of held) {
        const list = pick.picked.get(objectId);
        // A branch that picked nothing of the object leaves all its instances.
        if (list === undefined) break;
        lists.push(list);
      }
      if (lists.length < held.length) continue;
      this.picked.set(objectId, lists.reduce(mergeSorted));
    }
    return true;
  }

  /**
   * Tests the branches of an `xor` group (docs/adr/0079), each on a copy of this picking. Every
   * branch is tested. Without an object, holds when exactly one branch does. With the object the
   * branches are about, keeps its instances that exactly one branch picks, in creation order;
   * the picking of other objects does not change.
   */
  exactlyOne(branches: readonly ((pick: Picking) => boolean)[], objectId?: string): boolean {
    let held = 0;
    const once = new Set<Entity>();
    const more = new Set<Entity>();
    for (const branch of branches) {
      const pick = this.child();
      if (!branch(pick)) continue;
      held++;
      if (objectId === undefined) continue;
      for (const entity of pick.instances(objectId)) (once.has(entity) ? more : once).add(entity);
    }
    if (objectId === undefined) return held === 1;
    const kept = this.instances(objectId).filter((entity) => once.has(entity) && !more.has(entity));
    this.picked.set(objectId, kept);
    return kept.length > 0;
  }

  /**
   * The picked instances of an object that are still alive: all of them until a condition
   * picks some.
   */
  instances(objectId: string): readonly Entity[] {
    return this.index.alive(this.picked.get(objectId) ?? this.index.instancesOf(objectId));
  }

  /** The first picked instance of an object, in creation order, if any. */
  first(objectId: string): Entity | undefined {
    return this.index.firstAlive(this.picked.get(objectId) ?? this.index.instancesOf(objectId));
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

  /**
   * A variable of the first picked instance of an object, or `fallback` when none is
   * picked: how an expression reads an object other than the one it acts on.
   */
  variableOf(objectId: string, name: string, fallback: VariableValue): VariableValue {
    const entity = this.first(objectId);
    const variables = entity === undefined ? undefined : this.game.world.get(entity, Variables);
    return variables !== undefined && Object.hasOwn(variables, name)
      ? (variables[name] as VariableValue)
      : fallback;
  }

  /** A value of the first picked instance of an object, or `fallback` when none is picked. */
  valueOf(
    objectId: string,
    value: InstanceValue,
    args: readonly EventValue[],
    fallback: VariableValue,
  ): VariableValue {
    const entity = this.first(objectId);
    return entity === undefined ? fallback : value.get(this.game, entity, args);
  }

  /**
   * For a pair condition (docs/adr/0061): keeps the instances of an object that are in a
   * pair with a picked instance of the other, and the instances of the other in those
   * pairs. When `negated`, keeps the instances in no pair, and leaves the other alone.
   * Returns false when no instance of the object is left.
   */
  filterPair(
    objectId: string,
    otherId: string,
    condition: PairCondition,
    args: readonly EventValue[],
    negated: boolean,
  ): boolean {
    const owners = this.instances(objectId);
    const others = this.instances(otherId);
    const pairedOwners = new Set<Entity>();
    const pairedOthers = new Set<Entity>();
    for (const [owner, other] of condition.pairs(this.game, owners, others, args)) {
      if (owner === other) continue;
      pairedOwners.add(owner);
      pairedOthers.add(other);
    }
    if (negated) {
      const kept = owners.filter((entity) => !pairedOwners.has(entity));
      this.picked.set(objectId, kept);
      return kept.length > 0;
    }
    if (objectId === otherId) {
      // One object on both sides, such as balls that touch: each instance in a pair stays.
      const kept = owners.filter((entity) => pairedOwners.has(entity) || pairedOthers.has(entity));
      this.picked.set(objectId, kept);
      return kept.length > 0;
    }
    const kept = owners.filter((entity) => pairedOwners.has(entity));
    this.picked.set(objectId, kept);
    this.picked.set(
      otherId,
      others.filter((entity) => pairedOthers.has(entity)),
    );
    return kept.length > 0;
  }

  /**
   * Keeps the picked instances of an object for which `test` is true: for comparisons, and
   * for conditions whose arguments are computed for each instance. Returns false when none
   * is left.
   */
  filterWith(objectId: string, test: (entity: Entity) => boolean): boolean {
    const all = this.instances(objectId);
    let kept: Entity[] | undefined;
    for (let index = 0; index < all.length; index++) {
      const entity = all[index] as Entity;
      const keep = test(entity);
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

  /**
   * Runs an action on each picked instance of an object, in entity order. An instance
   * destroyed by the action on an earlier one is skipped.
   */
  act(objectId: string, action: InstanceAction, args: readonly EventValue[]): void {
    const { world } = this.game;
    for (const entity of this.instances(objectId)) {
      if (world.isAlive(entity)) action.run(this.game, entity, args);
    }
  }

  /** Runs `run` for each picked instance of an object, like `act`. */
  each(objectId: string, run: (entity: Entity) => void): void {
    const { world } = this.game;
    for (const entity of this.instances(objectId)) {
      if (world.isAlive(entity)) run(entity);
    }
  }
}

/**
 * The union of two lists of entities in creation order, in creation order. Picked lists are
 * always in that order, and entities are never reused, so a merge gives what a sort would.
 */
function mergeSorted(a: readonly Entity[], b: readonly Entity[]): readonly Entity[] {
  const merged: Entity[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const x = a[i] as Entity;
    const y = b[j] as Entity;
    if (x <= y) i++;
    if (y <= x) j++;
    merged.push(Math.min(x, y));
  }
  while (i < a.length) merged.push(a[i++] as Entity);
  while (j < b.length) merged.push(b[j++] as Entity);
  return merged;
}
