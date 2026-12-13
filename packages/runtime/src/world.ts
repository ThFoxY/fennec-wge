/**
 * Entities and components (docs/adr/0044). Entities are numbers given in creation order;
 * each component type has one table of plain data objects. Queries always list entities in
 * creation order, so game logic runs in the same order on every run.
 */
import type { PlainValue } from "./canonical-encoding.ts";

/** An entity: a number from 1, given in creation order, never reused within a game. */
export type Entity = number;

declare const componentData: unique symbol;

/**
 * A component type: a name, unique within a game, and the shape of its data. Its data
 * must be plain (numbers, strings, booleans, null, arrays and plain objects) so the game
 * state can be hashed and saved.
 */
export interface ComponentType<Data extends object> {
  readonly name: string;
  /** Carries the data type for TypeScript only; never set. */
  readonly [componentData]?: Data;
}

/** The data of each component type of a list, in the same order. */
export type ComponentData<Types extends readonly ComponentType<object>[]> = {
  [Index in keyof Types]: Types[Index] extends ComponentType<infer Data> ? Data : never;
};

/**
 * Defines a component type. Define each one once, and give each a different name. Its data
 * is checked only when the game state is hashed: a `Map`, a `Date` or a function in it
 * makes `game.hash()` throw, so keep to plain data from the start.
 */
export function defineComponent<Data extends object>(name: string): ComponentType<Data> {
  if (name === "") throw new TypeError("A component type needs a name");
  return { name };
}

/** The entities of a game and their components. */
export class World {
  private nextEntity = 1;
  /**
   * Entities in creation order (ascending). Destroyed ones stay until the next compaction,
   * so destroying many entities in one tick costs one pass, not one splice each.
   */
  private readonly living: Entity[] = [];
  private livingHasDead = false;
  private destroyedSoFar = 0;
  private readonly livingSet = new Set<Entity>();
  /** Each component type's table, by name, to refuse two types with one name. */
  private readonly tables = new Map<string, { type: object; rows: Map<Entity, object> }>();
  /** The same tables by type object, so a lookup skips the name check. */
  private readonly rowsByType = new Map<ComponentType<object>, Map<Entity, object>>();

  /** Creates an entity with no components. */
  create(): Entity {
    const entity = this.nextEntity++;
    this.living.push(entity);
    this.livingSet.add(entity);
    return entity;
  }

  /**
   * Destroys an entity and its components, at once. Returns false, and does nothing, if it
   * was already destroyed: two rules may destroy the same entity in one tick.
   */
  destroy(entity: Entity): boolean {
    if (!this.livingSet.delete(entity)) return false;
    this.livingHasDead = true;
    this.destroyedSoFar++;
    for (const table of this.tables.values()) table.rows.delete(entity);
    return true;
  }

  /** Tells whether an entity exists and was not destroyed. */
  isAlive(entity: Entity): boolean {
    return this.livingSet.has(entity);
  }

  /**
   * How many entities were destroyed so far. Not game state: a cache built from the world
   * compares it to see whether an entity it lists may be gone.
   */
  get destroyedCount(): number {
    return this.destroyedSoFar;
  }

  /** The number of living entities. */
  get size(): number {
    return this.livingSet.size;
  }

  /** Gives an entity a component, or replaces the one it has. */
  add<Data extends object>(entity: Entity, type: ComponentType<Data>, data: Data): void {
    if (!this.livingSet.has(entity)) {
      throw new RangeError(`Cannot add ${type.name} to entity ${entity}: it does not exist`);
    }
    this.table(type).set(entity, data);
  }

  /** An entity's component, or undefined if it has none of that type. */
  get<Data extends object>(entity: Entity, type: ComponentType<Data>): Data | undefined {
    return this.table(type).get(entity) as Data | undefined;
  }

  /** Tells whether an entity has a component of that type. */
  has(entity: Entity, type: ComponentType<object>): boolean {
    return this.table(type).has(entity);
  }

  /** Removes an entity's component. Returns false if it had none. */
  remove(entity: Entity, type: ComponentType<object>): boolean {
    return this.table(type).delete(entity);
  }

  /**
   * The living entities that have every component type given, in creation order, as a new
   * array: changing the world while going through it is safe. With no type, every living
   * entity.
   */
  query(...types: readonly ComponentType<object>[]): Entity[] {
    const living = this.compactLiving();
    if (types.length === 0) return living.slice();
    const tables: Map<Entity, object>[] = [];
    let smallest = this.table(types[0] as ComponentType<object>);
    for (const type of types) {
      const rows = this.table(type);
      tables.push(rows);
      if (rows.size < smallest.size) smallest = rows;
    }
    const entities: Entity[] = [];
    if (smallest.size * 4 >= living.length) {
      // Most entities match: walk them in creation order, with no sort.
      for (const entity of living) if (hasAll(tables, entity)) entities.push(entity);
      return entities;
    }
    // Few match: walk the smallest table. It keeps the order components were added in,
    // which is not always creation order, so sort only when it is not.
    let ascending = true;
    for (const entity of smallest.keys()) {
      if (!hasAll(tables, entity)) continue;
      if (entities.length > 0 && entity < (entities[entities.length - 1] as Entity)) {
        ascending = false;
      }
      entities.push(entity);
    }
    return ascending ? entities : entities.sort((a, b) => a - b);
  }

  /**
   * Calls `visit` for each living entity that has every component type given, in creation
   * order, with its components in the order of the types. It does the work of `query`
   * then `get` with fewer lookups, for systems that run over many entities. The entities
   * are listed before the first call, so changing the world during the visit is safe; an
   * entity that loses one of the components before its turn is skipped.
   */
  each<const Types extends readonly ComponentType<object>[]>(
    types: Types,
    visit: (entity: Entity, ...data: ComponentData<Types>) => void,
  ): void {
    const entities = this.query(...types);
    const tables = types.map((type) => this.table(type));
    const call = visit as unknown as (entity: Entity, ...data: object[]) => void;
    const data: object[] = [];
    for (const entity of entities) {
      let complete = true;
      for (let index = 0; index < tables.length; index++) {
        const row = (tables[index] as Map<Entity, object>).get(entity);
        if (row === undefined) {
          complete = false;
          break;
        }
        data[index] = row;
      }
      if (!complete) continue;
      // Direct calls for the usual counts: a spread would allocate for every entity.
      if (tables.length === 1) call(entity, data[0] as object);
      else if (tables.length === 2) call(entity, data[0] as object, data[1] as object);
      else if (tables.length === 3) {
        call(entity, data[0] as object, data[1] as object, data[2] as object);
      } else call(entity, ...data);
    }
  }

  /**
   * The world as plain data, for hashing: the next entity number, then each living entity
   * in creation order with its components by type name.
   */
  toPlain(): PlainValue {
    const tables = [...this.tables.entries()].sort(([a], [b]) => (a < b ? -1 : 1));
    const entities = this.compactLiving().map((entity) => {
      const components: Record<string, PlainValue> = {};
      for (const [name, { rows }] of tables) {
        const data = rows.get(entity);
        if (data !== undefined) components[name] = data as PlainValue;
      }
      return [entity, components];
    });
    return { nextEntity: this.nextEntity, entities };
  }

  /** Drops destroyed entities from the creation-order list, in one pass, keeping the order. */
  private compactLiving(): Entity[] {
    if (this.livingHasDead) {
      let kept = 0;
      for (const entity of this.living) {
        if (this.livingSet.has(entity)) this.living[kept++] = entity;
      }
      this.living.length = kept;
      this.livingHasDead = false;
    }
    return this.living;
  }

  private table(type: ComponentType<object>): Map<Entity, object> {
    const known = this.rowsByType.get(type);
    if (known !== undefined) return known;
    const table = this.tables.get(type.name);
    if (table !== undefined) {
      throw new TypeError(`Two component types are named ${type.name}: give each its own name`);
    }
    const rows = new Map<Entity, object>();
    this.tables.set(type.name, { type, rows });
    this.rowsByType.set(type, rows);
    return rows;
  }
}

/** Tells whether every table has a row for the entity. */
function hasAll(tables: readonly Map<Entity, object>[], entity: Entity): boolean {
  for (const rows of tables) if (!rows.has(entity)) return false;
  return true;
}
