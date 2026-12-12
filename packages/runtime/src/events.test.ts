import { describe, expect, it } from "vitest";
import {
  EventLibrary,
  type EventProvider,
  EventSheetError,
  type InstanceAction,
  type InstanceCondition,
} from "./events.ts";
import type { GameData } from "./game-data.ts";
import type { ObjectType } from "./object-type.ts";
import { createGame, Position } from "./scene.ts";

/** Is the instance at least as far right as the given x? */
const AT_LEAST_X: InstanceCondition = {
  description: "Is the instance at or right of x?",
  parameters: [{ name: "x", type: "number", description: "The x." }],
  test: (game, entity, [x]) => (game.world.get(entity, Position)?.x ?? 0) >= (x as number),
};

/** Moves the instance right. */
const MOVE_RIGHT: InstanceAction = {
  description: "Moves the instance right.",
  parameters: [{ name: "distance", type: "number", description: "The distance." }],
  run: (game, entity, [distance]) => {
    const position = game.world.get(entity, Position);
    if (position !== undefined) position.x += distance as number;
  },
};

const DOT: ObjectType<null> = {
  type: "test.dot",
  parse: () => ({ ok: true, properties: null }),
  create: () => {},
  conditions: { atLeastX: AT_LEAST_X },
  actions: { moveRight: MOVE_RIGHT },
};

const CLOCK: EventProvider = {
  name: "Clock",
  description: "Game time.",
  conditions: {
    evenTick: {
      description: "Is the tick count even?",
      parameters: [],
      test: (game) => game.tick % 2 === 0,
    },
  },
  actions: {
    nothing: { description: "Does nothing.", parameters: [], run: () => {} },
  },
};

const instance = (id: string, objectId: string, x: number) => ({
  id,
  objectId,
  layerId: "layer0000001",
  x,
  y: 0,
});

const DATA: GameData = {
  manifest: {
    name: "Test",
    startSceneId: "scene0000001",
    settings: { width: 320, height: 180, textureFiltering: "pixel" },
  },
  objects: [
    { id: "dot000000001", name: "Dot", type: "test.dot", properties: {} },
    { id: "dot000000002", name: "Other", type: "test.dot", properties: {} },
    { id: "ghost0000001", name: "Ghost", type: "test.ghost", properties: {} },
  ],
  scenes: [
    {
      definition: {
        id: "scene0000001",
        name: "Main",
        width: 640,
        height: 360,
        backgroundColor: "#000000",
        layers: [{ id: "layer0000001", name: "Main" }],
      },
      instances: [
        instance("instance0001", "dot000000001", 0),
        instance("instance0002", "dot000000001", 10),
        instance("instance0003", "dot000000001", 20),
        instance("instance0004", "dot000000002", 5),
      ],
    },
  ],
  images: [],
};

const GHOST: ObjectType<null> = {
  type: "test.ghost",
  parse: () => ({ ok: true, properties: null }),
  create: () => {},
};

/** A game whose event sheet is `run`, given the library. */
function gameWith(
  run: (library: EventLibrary) => (game: Parameters<typeof AT_LEAST_X.test>[0]) => void,
) {
  return createGame({
    data: DATA,
    objectTypes: [DOT, GHOST],
    providers: [CLOCK],
    seed: 1,
    events: (library) => ({ name: "test.events", run: run(library) }),
  });
}

const xs = (game: ReturnType<typeof gameWith>): number[] =>
  game.world.query(Position).map((entity) => game.world.get(entity, Position)?.x ?? 0);

describe("EventLibrary", () => {
  const library = new EventLibrary(DATA.objects, [DOT, GHOST], [CLOCK]);

  it("finds global and instance conditions and actions", () => {
    expect(library.globalCondition("Clock", "evenTick")).toBe(CLOCK.conditions?.["evenTick"]);
    expect(library.globalAction("Clock", "nothing")).toBe(CLOCK.actions?.["nothing"]);
    expect(library.instanceCondition("dot000000001", "atLeastX")).toBe(AT_LEAST_X);
    expect(library.instanceAction("dot000000002", "moveRight")).toBe(MOVE_RIGHT);
  });

  it("explains what a module compiled for another game uses", () => {
    expect(() => library.globalCondition("Mouse", "clicked")).toThrow(
      new EventSheetError(
        "The event sheet uses Mouse, which no plugin gives. Compile it again with this game's plugins",
      ),
    );
    expect(() => library.globalAction("Clock", "stop")).toThrow('Clock has no action named "stop"');
    expect(() => library.instanceCondition("missing00001", "atLeastX")).toThrow(
      'the object with the ID "missing00001", which the project does not have',
    );
    expect(() => library.instanceAction("dot000000001", "jump")).toThrow(
      'The object "Dot" has no action named "jump"',
    );
    expect(() => library.instanceCondition("ghost0000001", "atLeastX")).toThrow(
      'The object "Ghost" has no condition named "atLeastX"',
    );
  });

  it("never finds inherited properties such as toString", () => {
    expect(() => library.instanceCondition("dot000000001", "toString")).toThrow(EventSheetError);
    expect(() => library.globalCondition("Clock", "constructor")).toThrow(EventSheetError);
  });

  it("refuses an object of a type no plugin gives", () => {
    const alone = new EventLibrary(DATA.objects, [DOT], []);
    expect(() => alone.instanceAction("ghost0000001", "moveRight")).toThrow(
      'The object "Ghost" has the type test.ghost, which no plugin gives',
    );
  });

  it("refuses badly named or duplicated providers", () => {
    expect(() => new EventLibrary([], [], [{ ...CLOCK, name: "clock" }])).toThrow(
      'The event provider "clock" needs a PascalCase name',
    );
    expect(() => new EventLibrary([], [], [CLOCK, CLOCK])).toThrow(
      "Two event providers are named Clock",
    );
  });
});

describe("Picking", () => {
  it("acts on every instance of an object no condition has picked", () => {
    const game = gameWith((library) => (current) => {
      library.startTick(current).child().act("dot000000001", MOVE_RIGHT, [1]);
    });
    game.step();
    expect(xs(game)).toEqual([1, 11, 21, 5]);
  });

  it("acts only on the instances a condition picked, and stops when none is left", () => {
    const acted: number[] = [];
    const game = gameWith((library) => (current) => {
      const pick = library.startTick(current).child();
      if (pick.filter("dot000000001", AT_LEAST_X, [10], false)) {
        acted.push(pick.instances("dot000000001").length);
        pick.act("dot000000001", MOVE_RIGHT, [100]);
      }
      const none = library.startTick(current).child();
      if (none.filter("dot000000001", AT_LEAST_X, [1000], false)) acted.push(-1);
    });
    game.step();
    expect(acted).toEqual([2]);
    expect(xs(game)).toEqual([0, 110, 120, 5]);
  });

  it("keeps the same list when every instance passes, and copies it when some do not", () => {
    const lists: (readonly number[])[] = [];
    const game = gameWith((library) => (current) => {
      const pick = library.startTick(current).child();
      const all = pick.instances("dot000000001");
      pick.filter("dot000000001", AT_LEAST_X, [0], false);
      lists.push(all, pick.instances("dot000000001"));
      pick.filter("dot000000001", AT_LEAST_X, [10], true);
      lists.push(pick.instances("dot000000001"), all);
    });
    game.step();
    expect(lists[1]).toBe(lists[0]);
    expect(lists[2]).toEqual([2]);
    expect(lists[3]).toHaveLength(3);
  });

  it("keeps the instances a negated condition is false for", () => {
    const game = gameWith((library) => (current) => {
      const pick = library.startTick(current).child();
      if (pick.filter("dot000000001", AT_LEAST_X, [10], true)) {
        pick.act("dot000000001", MOVE_RIGHT, [1]);
      }
    });
    game.step();
    expect(xs(game)).toEqual([1, 10, 20, 5]);
  });

  it("stops a negated condition on an object with no instance", () => {
    let ran = false;
    const game = gameWith((library) => (current) => {
      const pick = library.startTick(current).child();
      if (pick.filter("ghost0000001", AT_LEAST_X, [0], true)) ran = true;
    });
    game.step();
    expect(ran).toBe(false);
  });

  it("gives a sub-event a copy: what it picks never changes its parent's picking", () => {
    const game = gameWith((library) => (current) => {
      const parent = library.startTick(current).child();
      if (parent.filter("dot000000001", AT_LEAST_X, [10], false)) {
        const sub = parent.child();
        if (sub.filter("dot000000001", AT_LEAST_X, [20], false)) {
          sub.act("dot000000001", MOVE_RIGHT, [1000]);
        }
        parent.act("dot000000001", MOVE_RIGHT, [1]);
      }
    });
    game.step();
    expect(xs(game)).toEqual([0, 11, 1021, 5]);
  });

  it("gives sibling sub-events their parent's picking, not each other's", () => {
    const counts: number[] = [];
    const game = gameWith((library) => (current) => {
      const parent = library.startTick(current).child();
      parent.filter("dot000000001", AT_LEAST_X, [10], false);
      const first = parent.child();
      first.filter("dot000000001", AT_LEAST_X, [20], false);
      counts.push(first.instances("dot000000001").length);
      counts.push(parent.child().instances("dot000000001").length);
    });
    game.step();
    expect(counts).toEqual([1, 2]);
  });

  it("picks each object on its own", () => {
    const game = gameWith((library) => (current) => {
      const pick = library.startTick(current).child();
      if (pick.filter("dot000000001", AT_LEAST_X, [20], false)) {
        pick.act("dot000000002", MOVE_RIGHT, [1]);
      }
    });
    game.step();
    expect(xs(game)).toEqual([0, 10, 20, 6]);
  });

  it("starts each event from all instances, and reads each tick's instances", () => {
    const counts: number[] = [];
    const game = gameWith((library) => (current) => {
      const tick = library.startTick(current);
      const first = tick.child();
      first.filter("dot000000001", AT_LEAST_X, [20], false);
      counts.push(tick.child().instances("dot000000001").length);
    });
    game.step();
    const removed = game.world.query(Position)[0] as number;
    game.world.destroy(removed);
    game.step();
    expect(counts).toEqual([3, 2]);
  });
});

describe("createGame with an event sheet", () => {
  it("runs the event sheet first in each tick, before the game's systems", () => {
    const order: string[] = [];
    const game = createGame({
      data: DATA,
      objectTypes: [DOT, GHOST],
      seed: 1,
      systems: [{ name: "test.system", run: () => order.push("system") }],
      events: () => ({ name: "test.events", run: () => order.push("events") }),
    });
    game.step();
    expect(order).toEqual(["events", "system"]);
  });
});
