import { describe, expect, it } from "vitest";
import { defineComponent, World } from "./world.ts";

interface Position {
  x: number;
  y: number;
}

const Position = defineComponent<Position>("position");
const Speed = defineComponent<{ value: number }>("speed");
const Tag = defineComponent<Record<string, never>>("tag");

describe("World", () => {
  it("numbers entities from 1, in creation order, and never reuses a number", () => {
    const world = new World();
    expect([world.create(), world.create(), world.create()]).toEqual([1, 2, 3]);
    world.destroy(3);
    expect(world.create()).toBe(4);
    expect(world.query()).toEqual([1, 2, 4]);
    expect(world.size).toBe(3);
  });

  it("adds, replaces, reads and removes components", () => {
    const world = new World();
    const entity = world.create();
    world.add(entity, Position, { x: 1, y: 2 });
    expect(world.get(entity, Position)).toEqual({ x: 1, y: 2 });
    world.add(entity, Position, { x: 3, y: 4 });
    expect(world.get(entity, Position)).toEqual({ x: 3, y: 4 });
    expect(world.has(entity, Position)).toBe(true);
    expect(world.has(entity, Speed)).toBe(false);
    expect(world.remove(entity, Position)).toBe(true);
    expect(world.remove(entity, Position)).toBe(false);
    expect(world.get(entity, Position)).toBeUndefined();
  });

  it("destroys an entity and its components at once, and only once", () => {
    const world = new World();
    const entity = world.create();
    world.add(entity, Position, { x: 0, y: 0 });
    expect(world.destroy(entity)).toBe(true);
    expect(world.destroy(entity)).toBe(false);
    expect(world.isAlive(entity)).toBe(false);
    expect(world.get(entity, Position)).toBeUndefined();
    expect(world.query(Position)).toEqual([]);
    expect(world.destroy(99)).toBe(false);
    expect(world.destroyedCount).toBe(1);
  });

  it("refuses a component for an entity that does not exist", () => {
    const world = new World();
    expect(() => world.add(1, Position, { x: 0, y: 0 })).toThrow(
      "Cannot add position to entity 1: it does not exist",
    );
  });

  it("lists entities in creation order, even when components were added in another order", () => {
    const world = new World();
    const [first, second, third] = [world.create(), world.create(), world.create()];
    for (const entity of [third, first, second]) world.add(entity, Position, { x: 0, y: 0 });
    for (const entity of [second, third]) world.add(entity, Speed, { value: 1 });
    expect(world.query(Position)).toEqual([first, second, third]);
    expect(world.query(Position, Speed)).toEqual([second, third]);
    expect(world.query(Speed, Position, Tag)).toEqual([]);
  });

  it("lists in creation order when few entities match, whatever order components came in", () => {
    const world = new World();
    const entities = Array.from({ length: 40 }, () => world.create());
    // Few entities have a speed: the query walks that table, then sorts it if needed.
    for (const index of [30, 5, 17]) world.add(entities[index] as number, Speed, { value: 0 });
    expect(world.query(Speed)).toEqual([6, 18, 31]);
    world.add(entities[0] as number, Tag, {});
    world.add(entities[39] as number, Tag, {});
    expect(world.query(Tag)).toEqual([1, 40]);
    // A component removed then added again moves to the end of its table.
    world.remove(6, Speed);
    world.add(6, Speed, { value: 1 });
    expect(world.query(Speed)).toEqual([6, 18, 31]);
  });

  it("destroys thousands of entities in one tick, keeping the order of the others", () => {
    const world = new World();
    for (let index = 0; index < 5000; index++) world.add(world.create(), Speed, { value: index });
    for (let entity = 1; entity <= 5000; entity++) if (entity % 3 !== 0) world.destroy(entity);
    expect(world.size).toBe(1666);
    const left = world.query(Speed);
    expect(left).toHaveLength(1666);
    expect(left.slice(0, 3)).toEqual([3, 6, 9]);
    expect(world.query()).toEqual(left);
  });

  it("returns a new array, so the world can change during a loop", () => {
    const world = new World();
    for (let index = 0; index < 5; index++) world.add(world.create(), Speed, { value: index });
    const visited: [number, boolean][] = [];
    for (const entity of world.query(Speed)) {
      // An entity destroyed earlier in the loop is still in the array, without components.
      visited.push([entity, world.get(entity, Speed) !== undefined]);
      world.destroy(entity + 1);
      world.add(world.create(), Speed, { value: 0 });
    }
    expect(visited).toEqual([
      [1, true],
      [2, false],
      [3, false],
      [4, false],
      [5, false],
    ]);
    // Entities 2 to 6 were destroyed; 6 to 10 were created during the loop.
    expect(world.query(Speed)).toEqual([1, 7, 8, 9, 10]);
  });

  it("visits entities with their components, in creation order", () => {
    const world = new World();
    const Extra = defineComponent<{ name: string }>("extra");
    const Last = defineComponent<{ last: true }>("last");
    for (let index = 0; index < 4; index++) {
      const entity = world.create();
      world.add(entity, Speed, { value: index });
      if (index !== 1) world.add(entity, Position, { x: index, y: -index });
      world.add(entity, Tag, {});
      world.add(entity, Extra, { name: `e${index}` });
      world.add(entity, Last, { last: true });
    }
    world.add(1, Speed, { value: 10 });
    const one: [number, number][] = [];
    world.each([Speed], (entity, speed) => one.push([entity, speed.value]));
    expect(one).toEqual([
      [1, 10],
      [2, 1],
      [3, 2],
      [4, 3],
    ]);
    const two: string[] = [];
    world.each([Position, Speed], (entity, position, speed) => {
      two.push(`${entity}:${position.x},${position.y}:${speed.value}`);
    });
    expect(two).toEqual(["1:0,0:10", "3:2,-2:2", "4:3,-3:3"]);
    const three: number[] = [];
    world.each([Position, Speed, Tag], (entity) => three.push(entity));
    expect(three).toEqual([1, 3, 4]);
    const five: string[] = [];
    world.each([Position, Speed, Tag, Extra, Last], (entity, _position, _speed, _tag, extra) => {
      five.push(`${entity}${extra.name}`);
    });
    expect(five).toEqual(["1e0", "3e2", "4e3"]);
    const all: number[] = [];
    world.each([], (entity) => all.push(entity));
    expect(all).toEqual([1, 2, 3, 4]);
  });

  it("skips entities that lose a component during a visit, and visits no new ones", () => {
    const world = new World();
    for (let index = 0; index < 4; index++) world.add(world.create(), Speed, { value: index });
    const visited: number[] = [];
    world.each([Speed], (entity) => {
      visited.push(entity);
      if (entity === 1) world.destroy(2);
      if (entity === 3) world.remove(4, Speed);
      world.add(world.create(), Speed, { value: 0 });
    });
    expect(visited).toEqual([1, 3]);
  });

  it("refuses two component types with the same name", () => {
    const world = new World();
    world.add(world.create(), Position, { x: 0, y: 0 });
    const Other = defineComponent<Position>("position");
    expect(() => world.query(Other)).toThrow("Two component types are named position");
  });

  it("refuses a component type without a name", () => {
    expect(() => defineComponent("")).toThrow(TypeError);
  });

  it("gives its state as plain data, in creation order, with components by name", () => {
    const world = new World();
    const [first, second] = [world.create(), world.create()];
    world.create();
    world.add(second, Speed, { value: 2 });
    world.add(second, Position, { x: 1, y: 1 });
    world.add(first, Tag, {});
    world.destroy(3);
    expect(world.toPlain()).toEqual({
      nextEntity: 4,
      entities: [
        [1, { tag: {} }],
        [2, { position: { x: 1, y: 1 }, speed: { value: 2 } }],
      ],
    });
  });
});
