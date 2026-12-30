import { describe, expect, it, vi } from "vitest";
import {
  EventLibrary,
  type EventProvider,
  EventSheetError,
  type InstanceAction,
  type InstanceCondition,
  MAX_CALL_DEPTH,
  type PairCondition,
} from "./events.ts";
import type { GameData } from "./game-data.ts";
import type { BehaviorType, ObjectType } from "./object-type.ts";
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

/** Pairs of instances at most `distance` apart along x. */
const NEAR_X: PairCondition = {
  description: "Is an instance of the other object this close along x?",
  parameters: [
    { name: "other", type: "object", description: "The other object." },
    { name: "distance", type: "number", description: "The largest distance." },
  ],
  pairs: function* (game, owners, others, [distance]) {
    const x = (entity: number) => game.world.get(entity, Position)?.x ?? 0;
    for (const owner of owners) {
      for (const other of others) {
        if (Math.abs(x(owner) - x(other)) <= (distance as number)) yield [owner, other];
      }
    }
  },
};

const DOT: ObjectType<null> = {
  type: "test.dot",
  parse: () => ({ ok: true, properties: null }),
  create: () => {},
  conditions: { atLeastX: AT_LEAST_X, nearX: NEAR_X },
  actions: {
    moveRight: MOVE_RIGHT,
    destroy: {
      description: "Destroys the instance.",
      parameters: [],
      run: (game, entity) => {
        game.world.destroy(entity);
      },
    },
  },
  values: {
    x: {
      description: "The instance's x.",
      parameters: [],
      returns: "number",
      get: (game, entity) => game.world.get(entity, Position)?.x ?? 0,
    },
  },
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
  values: {
    tick: {
      description: "The tick count.",
      parameters: [],
      returns: "number",
      get: (game) => game.tick,
    },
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
    settings: { width: 320, height: 180, textureFiltering: "pixel" },
    variables: { best: 7 },
  },
  objects: [
    { id: "dot000000001", name: "Dot", type: "test.dot", properties: {}, variables: { hits: 0 } },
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
        variables: { score: 0 },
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

describe("or groups, for each and function calls", () => {
  const DOT_ID = "dot000000001";

  it("adds up what the branches that held picked, and keeps all for a branch that picked none", () => {
    const seen: (readonly number[] | boolean)[] = [];
    const game = gameWith((library) => (current) => {
      const tick = library.startTick(current);
      const two = tick.child();
      seen.push(
        two.any([
          (pick) => pick.filter(DOT_ID, AT_LEAST_X, [20], false),
          (pick) => pick.filter(DOT_ID, AT_LEAST_X, [10], true),
          (pick) => pick.filter(DOT_ID, AT_LEAST_X, [1000], false),
        ]),
      );
      seen.push(two.instances(DOT_ID));
      const overlapping = tick.child();
      overlapping.any([
        (pick) => pick.filter(DOT_ID, AT_LEAST_X, [10], false),
        (pick) => pick.filter(DOT_ID, AT_LEAST_X, [20], false),
        (pick) => pick.filter(DOT_ID, AT_LEAST_X, [10], true),
      ]);
      seen.push(overlapping.instances(DOT_ID));
      const free = tick.child();
      free.any([(pick) => pick.filter(DOT_ID, AT_LEAST_X, [20], false), () => true]);
      seen.push(free.instances(DOT_ID));
      seen.push(
        tick.child().any([() => false, (pick) => pick.filter(DOT_ID, AT_LEAST_X, [99], false)]),
      );
    });
    game.step();
    expect(seen).toEqual([true, [2, 4], [2, 3, 4], [2, 3, 4], false]);
  });

  it("keeps what exactly one branch of an xor group picks, and leaves other objects alone", () => {
    const seen: (readonly number[] | boolean)[] = [];
    const game = gameWith((library) => (current) => {
      const tick = library.startTick(current);
      const pick = tick.child();
      seen.push(
        pick.exactlyOne(
          [
            (branch) => branch.filter(DOT_ID, AT_LEAST_X, [10], false),
            (branch) => branch.filter(DOT_ID, AT_LEAST_X, [20], false),
            (branch) => branch.filter(DOT_ID, AT_LEAST_X, [99], false),
            (branch) => branch.filterPair(DOT_ID, "dot000000002", NEAR_X, [5], false),
          ],
          DOT_ID,
        ),
        pick.instances(DOT_ID),
        pick.instances("dot000000002"),
      );
      const both = [0, 1].map(
        () => (branch: typeof tick) => branch.filter(DOT_ID, AT_LEAST_X, [0], false),
      );
      seen.push(tick.child().exactlyOne(both, DOT_ID));
      const [yes, no] = [() => true, () => false];
      seen.push(tick.child().exactlyOne([yes, no, no]), tick.child().exactlyOne([yes, yes, yes]));
    });
    game.step();
    // 0 is near the other, 10 is near it too and at least 10, and 20 is counted twice.
    expect(seen).toEqual([true, [2], [5], false, true, false]);
  });

  it("loops over each picked instance, alone, and skips one destroyed by an earlier turn", () => {
    const turns: (readonly number[])[] = [];
    const game = gameWith((library) => (current) => {
      for (const pick of library.startTick(current).eachInstance(DOT_ID)) {
        turns.push(pick.instances(DOT_ID));
        if (pick.first(DOT_ID) === 2) current.world.destroy(3);
      }
    });
    game.step();
    expect(turns).toEqual([[2], [4]]);
  });

  it("picks one instance for a call, and stops nesting past MAX_CALL_DEPTH", () => {
    const library = new EventLibrary(DATA.objects, [DOT, GHOST], [CLOCK]);
    const game = gameWith(() => () => {});
    const pick = library.startTick(game);
    expect(pick.only(DOT_ID, 3).instances(DOT_ID)).toEqual([3]);
    expect(pick.instances(DOT_ID)).toEqual([2, 3, 4]);
    expect(() => library.checkDepth(MAX_CALL_DEPTH, "spin")).not.toThrow();
    expect(() => library.checkDepth(MAX_CALL_DEPTH + 1, "spin")).toThrow(
      new EventSheetError(
        "Event functions are nested more than 64 calls deep, at spin: check that its recursion stops",
      ),
    );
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

describe("values and variables", () => {
  it("finds global and instance values, and explains missing ones", () => {
    const library = new EventLibrary(DATA.objects, [DOT, GHOST], [CLOCK]);
    expect(library.globalValue("Clock", "tick")).toBe(CLOCK.values?.["tick"]);
    expect(library.instanceValue("dot000000001", "x")).toBe(DOT.values?.["x"]);
    expect(() => library.globalValue("Clock", "hour")).toThrow('Clock has no value named "hour"');
    expect(() => library.instanceValue("ghost0000001", "x")).toThrow(
      'The object "Ghost" has no value named "x"',
    );
  });

  it("reads and changes the variables of instances, the scene and the game", () => {
    const game = gameWith((library) => (current) => {
      const tick = library.startTick(current);
      tick.each("dot000000001", (entity) => {
        const variables = library.variables(current, entity);
        variables["hits"] = (variables["hits"] as number) + 1;
      });
      library.sceneVariables(current)["score"] = current.tick + 1;
      library.gameVariables(current)["best"] = 8;
    });
    game.step();
    const { world } = game;
    const library = new EventLibrary(DATA.objects, [DOT, GHOST], [CLOCK]);
    expect(library.variables(game, 2)).toEqual({ hits: 1 });
    expect(library.sceneVariables(game)).toEqual({ score: 1 });
    expect(library.gameVariables(game)).toEqual({ best: 8 });
    expect(() => library.variables(game, 5)).toThrow(
      new EventSheetError(
        "The event sheet reads variables of the instance 5, which has none. Compile it again",
      ),
    );
    world.destroy(1);
    expect(() => library.sceneVariables(game)).toThrow("variables of the scene, which has none");
  });

  it("checks a list once after a destroy, however often a loop reads it", () => {
    let checks = 0;
    const game = gameWith((library) => (current) => {
      const pick = library.startTick(current).child();
      expect(pick.instances("dot000000001")).toEqual([2, 3, 4]);
      current.world.destroy(2);
      const isAlive = vi.spyOn(current.world, "isAlive");
      for (let read = 0; read < 100; read++) {
        expect(pick.instances("dot000000001")).toEqual([3, 4]);
        expect(pick.first("dot000000001")).toBe(3);
      }
      checks = isAlive.mock.calls.length;
      isAlive.mockRestore();
    });
    game.step();
    expect(checks).toBe(3);
  });

  it("reads the first instance of an object without checking all of it after each destroy", () => {
    let checks = 0;
    const game = gameWith((library) => (current) => {
      const pick = library.startTick(current).child();
      expect(pick.first("dot000000001")).toBe(2);
      const isAlive = vi.spyOn(current.world, "isAlive");
      // A loop that destroys its instance, then reads another object, on each turn.
      for (const entity of [4, 3]) {
        current.world.destroy(entity);
        expect(pick.first("dot000000001")).toBe(2);
      }
      checks = isAlive.mock.calls.length;
      isAlive.mockRestore();
    });
    game.step();
    expect(checks).toBe(2);
  });

  it("filters with a test, and reads the first picked instance", () => {
    const seen: (number | undefined)[] = [];
    const game = gameWith((library) => (current) => {
      const tick = library.startTick(current);
      const pick = tick.child();
      seen.push(pick.first("dot000000001"));
      expect(pick.filterWith("dot000000001", (entity) => entity !== 2)).toBe(true);
      seen.push(pick.first("dot000000001"));
      expect(pick.instances("dot000000001")).toEqual([3, 4]);
      expect(pick.filterWith("dot000000001", () => false)).toBe(false);
      seen.push(pick.first("dot000000001"));
      const all = tick.child();
      expect(all.filterWith("dot000000001", () => true)).toBe(true);
      expect(all.instances("dot000000001")).toBe(all.instances("dot000000001"));
    });
    game.step();
    expect(seen).toEqual([2, 3, undefined]);
  });

  it("leaves instances destroyed during the tick out of every picking", () => {
    const visited: number[] = [];
    const game = gameWith((library) => (current) => {
      const tick = library.startTick(current);
      const first = tick.child();
      const all = first.instances("dot000000001");
      expect(all).toEqual([2, 3, 4]);
      first.filter("dot000000001", AT_LEAST_X, [10], false);
      // Destroys the two instances at x 10 and 20.
      first.act("dot000000001", library.instanceAction("dot000000001", "destroy"), []);
      const second = tick.child();
      expect(second.instances("dot000000001")).toEqual([2]);
      second.each("dot000000001", (entity) => visited.push(entity));
      expect(second.first("dot000000002")).toBe(5);
      expect(all).toEqual([2, 3, 4]);
    });
    game.step();
    expect(visited).toEqual([2]);
    expect(game.world.destroyedCount).toBe(2);
  });

  it("skips an instance that an earlier one destroyed, in each and act", () => {
    const visited: number[] = [];
    const game = gameWith((library) => (current) => {
      const pick = library.startTick(current).child();
      pick.each("dot000000001", (entity) => {
        visited.push(entity);
        current.world.destroy(4);
      });
      pick.act(
        "dot000000001",
        {
          description: "Records.",
          parameters: [],
          run: (_, entity) => visited.push(-entity),
        },
        [],
      );
    });
    game.step();
    expect(visited).toEqual([2, 3, -2, -3]);
  });
});

describe("pair conditions and behaviors", () => {
  const DOT_ID = "dot000000001";
  const OTHER_ID = "dot000000002";

  it("picks both sides of the pairs, or with not the instances in none", () => {
    const seen: (readonly number[] | boolean)[] = [];
    const game = gameWith((library) => {
      const near = library.pairCondition(DOT_ID, "nearX");
      return (current) => {
        const tick = library.startTick(current);
        const both = tick.child();
        seen.push(both.filterPair(DOT_ID, OTHER_ID, near, [5], false));
        seen.push(both.instances(DOT_ID), both.instances(OTHER_ID));
        const alone = tick.child();
        seen.push(alone.filterPair(DOT_ID, OTHER_ID, near, [5], true));
        seen.push(alone.instances(DOT_ID), alone.instances(OTHER_ID));
        const same = tick.child();
        seen.push(same.filterPair(DOT_ID, DOT_ID, near, [10], false), same.instances(DOT_ID));
        seen.push(tick.child().filterPair(DOT_ID, OTHER_ID, near, [1], false));
      };
    });
    game.step();
    // Dots at x 0, 10 and 20 are entities 2, 3 and 4; the Other, at x 5, is 5.
    expect(seen).toEqual([true, [2, 3], [5], true, [4], [5], true, [2, 3, 4], false]);
  });

  it("finds members of an object's behaviors, and tells pair conditions apart", () => {
    const WINGS: BehaviorType<null> = {
      type: "test.wings",
      parse: () => ({ ok: true, properties: null }),
      create: () => {},
      conditions: { flying: AT_LEAST_X, near: NEAR_X },
      actions: { flap: MOVE_RIGHT },
      values: DOT.values ?? {},
    };
    const objects = DATA.objects.map((object) =>
      object.id === DOT_ID
        ? { ...object, behaviors: [{ name: "Wings", type: "test.wings", properties: {} }] }
        : object,
    );
    const library = new EventLibrary(objects, [DOT, GHOST], [CLOCK], [WINGS]);
    expect(library.instanceCondition(DOT_ID, "flying", "Wings")).toBe(AT_LEAST_X);
    expect(library.pairCondition(DOT_ID, "near", "Wings")).toBe(NEAR_X);
    expect(library.instanceAction(DOT_ID, "flap", "Wings")).toBe(MOVE_RIGHT);
    expect(library.instanceValue(DOT_ID, "x", "Wings")).toBe(DOT.values?.["x"]);
    expect(() => library.instanceCondition(DOT_ID, "near", "Wings")).toThrow(
      'The behavior Wings of "Dot"\'s condition "near" tests pairs',
    );
    expect(() => library.pairCondition(DOT_ID, "atLeastX")).toThrow(
      'The object "Dot"\'s condition "atLeastX" does not test pairs',
    );
    expect(() => library.instanceAction(DOT_ID, "flap", "Fins")).toThrow(
      'The object "Dot" has no behavior named Fins that a plugin gives',
    );
    expect(() =>
      new EventLibrary(objects, [DOT], []).instanceAction(DOT_ID, "flap", "Wings"),
    ).toThrow(EventSheetError);
    expect(() => library.instanceAction(DOT_ID, "fly", "Wings")).toThrow(
      'The behavior Wings of "Dot" has no action named "fly"',
    );
  });
});
