import { describe, expect, it, vi } from "vitest";
import { Game, type System } from "../game.ts";
import { type HostKeyEvent, type HostWindow, startBrowserHost } from "./browser-host.ts";

/** A window whose frames, keys, focus and visibility the test drives. */
class FakeWindow implements HostWindow {
  private readonly listeners = new Map<string, Set<(event: HostKeyEvent) => void>>();
  private readonly visibilityListeners = new Set<() => void>();
  private pending = new Map<number, (time: number) => void>();
  private nextHandle = 1;
  visibilityState = "visible";
  readonly document = ((owner: FakeWindow) => ({
    get visibilityState(): string {
      return owner.visibilityState;
    },
    addEventListener: (_type: "visibilitychange", listener: () => void) =>
      owner.visibilityListeners.add(listener),
    removeEventListener: (_type: "visibilitychange", listener: () => void) =>
      owner.visibilityListeners.delete(listener),
  }))(this);

  requestAnimationFrame(callback: (time: number) => void): number {
    const handle = this.nextHandle++;
    this.pending.set(handle, callback);
    return handle;
  }

  cancelAnimationFrame(handle: number): void {
    this.pending.delete(handle);
  }

  addEventListener(type: string, listener: (event: HostKeyEvent) => void): void {
    const set = this.listeners.get(type) ?? new Set();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: (event: HostKeyEvent) => void): void {
    this.listeners.get(type)?.delete(listener);
  }

  /** Runs the frame callbacks waiting, as the browser does at `time`. */
  frame(time: number): void {
    const callbacks = [...this.pending.values()];
    this.pending = new Map();
    for (const callback of callbacks) callback(time);
  }

  get framesWaiting(): number {
    return this.pending.size;
  }

  get listenerCount(): number {
    let count = this.visibilityListeners.size;
    for (const set of this.listeners.values()) count += set.size;
    return count;
  }

  /** Sends a key event; returns true if the host stopped its default action. */
  key(
    type: "keydown" | "keyup",
    code: string,
    key: string,
    repeat = false,
    target: unknown = null,
  ): boolean {
    let prevented = false;
    const event: HostKeyEvent = {
      code,
      key,
      repeat,
      target,
      preventDefault: () => {
        prevented = true;
      },
    };
    for (const listener of this.listeners.get(type) ?? []) listener(event);
    return prevented;
  }

  blur(): void {
    for (const listener of this.listeners.get("blur") ?? []) {
      listener({ code: "", key: "", repeat: false, target: null, preventDefault: () => {} });
    }
  }

  hide(hidden: boolean): void {
    this.visibilityState = hidden ? "hidden" : "visible";
    for (const listener of this.visibilityListeners) listener();
  }
}

const TICK = 1000 / 60;

/** A game that records, for each tick, the keys pressed, released and held by position. */
function recordingGame(): { game: Game; log: string[] } {
  const log: string[] = [];
  const record: System = {
    name: "record",
    run: (game) => {
      const keys = ["KeyW", "Space"];
      const describe = (test: (code: string) => boolean) => keys.filter(test).join("+") || "-";
      log.push(
        `tick ${game.tick}: pressed ${describe((code) => game.keyboard.wasPositionPressed(code))}, released ${describe((code) => game.keyboard.wasPositionReleased(code))}, held ${describe((code) => game.keyboard.isPositionDown(code))}`,
      );
    },
  };
  return { game: new Game({ seed: 0, systems: [record] }), log };
}

describe("startBrowserHost", () => {
  it("runs one tick per sixtieth of a second of frames, and gives the alpha", () => {
    const window = new FakeWindow();
    const game = new Game({ seed: 0, systems: [] });
    const alphas: number[] = [];
    startBrowserHost({ game, window, onFrame: (alpha) => alphas.push(alpha) });
    window.frame(1000);
    expect(game.tick).toBe(0);
    window.frame(1000 + TICK / 2);
    expect(game.tick).toBe(0);
    window.frame(1000 + TICK * 2);
    expect(game.tick).toBe(2);
    expect(alphas.map((alpha) => Math.round(alpha * 10) / 10)).toEqual([0, 0.5, 0]);
  });

  it("calls onTick after each tick a frame may draw: the last two of a catch-up", () => {
    const window = new FakeWindow();
    const game = new Game({ seed: 0, systems: [] });
    const ticks: number[] = [];
    startBrowserHost({ game, window, onTick: () => ticks.push(game.tick) });
    window.frame(0);
    window.frame(TICK);
    window.frame(TICK * 2);
    expect(ticks).toEqual([1, 2]);
    window.frame(TICK * 6);
    expect(ticks).toEqual([1, 2, 5, 6]);
  });

  it("stops the keys that scroll the page, repeats included, but not others", () => {
    const window = new FakeWindow();
    startBrowserHost({ game: new Game({ seed: 0, systems: [] }), window });
    for (const code of ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "Space"]) {
      expect(window.key("keydown", code, code)).toBe(true);
    }
    for (const code of ["PageUp", "PageDown", "Home", "End"]) {
      expect(window.key("keydown", code, code)).toBe(true);
    }
    expect(window.key("keydown", "Space", " ", true)).toBe(true);
    expect(window.key("keydown", "KeyW", "w")).toBe(false);
    expect(window.key("keydown", "Tab", "Tab")).toBe(false);
    expect(window.key("keydown", "F5", "F5")).toBe(false);
    expect(window.key("keyup", "Space", " ")).toBe(false);
  });

  it("lets other focused elements keep their keys: fields, buttons, links, panels", () => {
    const window = new FakeWindow();
    startBrowserHost({ game: new Game({ seed: 0, systems: [] }), window });
    for (const tagName of ["INPUT", "TEXTAREA", "SELECT", "BUTTON", "A", "DIV", "svg"]) {
      expect(window.key("keydown", "Space", " ", false, { tagName })).toBe(false);
    }
    expect(window.key("keydown", "Space", " ", false, { isContentEditable: true })).toBe(false);
  });

  it("takes the keys sent to the page itself, a canvas, the window or the document", () => {
    const window = new FakeWindow();
    startBrowserHost({ game: new Game({ seed: 0, systems: [] }), window });
    for (const tagName of ["BODY", "HTML", "CANVAS", "canvas"]) {
      expect(window.key("keydown", "ArrowDown", "ArrowDown", false, { tagName })).toBe(true);
    }
    expect(window.key("keydown", "PageDown", "PageDown", false, {})).toBe(true);
    expect(window.key("keydown", "Home", "Home", false, null)).toBe(true);
  });

  it("runs at most 5 ticks in one frame", () => {
    const window = new FakeWindow();
    const game = new Game({ seed: 0, systems: [] });
    startBrowserHost({ game, window });
    window.frame(0);
    window.frame(10_000);
    expect(game.tick).toBe(5);
  });

  it("gives the first tick of a frame the keys pressed since the previous tick", () => {
    const window = new FakeWindow();
    const { game, log } = recordingGame();
    startBrowserHost({ game, window });
    window.frame(0);
    window.key("keydown", "KeyW", "z");
    window.key("keydown", "KeyW", "z", true);
    window.key("keydown", "Space", " ");
    window.key("keyup", "Space", " ");
    window.frame(TICK * 2);
    window.key("keyup", "KeyW", "z");
    window.key("keyup", "KeyW", "z");
    window.frame(TICK * 3);
    expect(log).toEqual([
      "tick 0: pressed KeyW+Space, released Space, held KeyW",
      "tick 1: pressed -, released -, held KeyW",
      "tick 2: pressed -, released KeyW, held -",
    ]);
  });

  it("reports each tick's events, to record a replay", () => {
    const window = new FakeWindow();
    const { game } = recordingGame();
    const steps: string[] = [];
    startBrowserHost({
      game,
      window,
      onStep: (events) => steps.push(events.map((event) => `${event.type} ${event.code}`).join()),
    });
    window.frame(0);
    window.key("keydown", "Space", " ");
    window.frame(TICK * 2);
    expect(steps).toEqual(["down Space", ""]);
  });

  it("plays the inputs given instead of the keyboard", () => {
    const window = new FakeWindow();
    const { game, log } = recordingGame();
    const down = { device: "keyboard", type: "down", code: "Space", key: " " } as const;
    startBrowserHost({ game, window, inputs: new Map([[1, [down]]]) });
    window.frame(0);
    window.key("keydown", "KeyW", "z");
    window.frame(TICK * 2);
    expect(log).toEqual([
      "tick 0: pressed -, released -, held -",
      "tick 1: pressed Space, released -, held Space",
    ]);
  });

  it("releases every held key when the window loses focus", () => {
    const window = new FakeWindow();
    const { game, log } = recordingGame();
    startBrowserHost({ game, window });
    window.frame(0);
    window.key("keydown", "KeyW", "w");
    window.frame(TICK);
    window.blur();
    window.frame(TICK * 2);
    expect(log.at(-1)).toBe("tick 1: pressed -, released KeyW, held -");
  });

  it("releases held keys and does not catch up the time the page was hidden", () => {
    const window = new FakeWindow();
    const { game, log } = recordingGame();
    startBrowserHost({ game, window });
    window.frame(0);
    window.key("keydown", "Space", " ");
    window.frame(TICK);
    window.hide(true);
    window.hide(false);
    window.frame(60_000);
    expect(game.tick).toBe(1);
    window.frame(60_000 + TICK);
    expect(log.at(-1)).toBe("tick 1: pressed -, released Space, held -");
  });

  it("runs no tick while the page is hidden, even if frames keep coming", () => {
    const window = new FakeWindow();
    const game = new Game({ seed: 0, systems: [] });
    const alphas: number[] = [];
    startBrowserHost({ game, window, onFrame: (alpha) => alphas.push(alpha) });
    window.frame(0);
    window.hide(true);
    window.frame(TICK * 10);
    window.frame(TICK * 20);
    expect(game.tick).toBe(0);
    expect(alphas).toHaveLength(1);
    expect(window.framesWaiting).toBe(1);
    window.hide(false);
    window.frame(TICK * 30);
    window.frame(TICK * 31);
    expect(game.tick).toBe(1);
  });

  it("ignores keys the browser cannot name, instead of stopping the game", () => {
    const window = new FakeWindow();
    const game = new Game({ seed: 0, systems: [] });
    startBrowserHost({ game, window });
    window.frame(0);
    window.key("keydown", "", "Unidentified");
    window.key("keydown", "KeyA", "");
    window.frame(TICK);
    window.frame(TICK * 2);
    expect(game.tick).toBe(2);
  });

  it("records the character in lower case, as the keyboard reads it", () => {
    const window = new FakeWindow();
    const game = new Game({ seed: 0, systems: [] });
    const steps = vi.spyOn(game, "step");
    startBrowserHost({ game, window });
    window.frame(0);
    window.key("keydown", "KeyA", "A");
    window.key("keyup", "KeyA", "a");
    window.frame(TICK);
    expect(steps).toHaveBeenCalledWith([
      { device: "keyboard", type: "down", code: "KeyA", key: "a" },
      { device: "keyboard", type: "up", code: "KeyA", key: "a" },
    ]);
  });

  it("releases every held key when a Meta key is released, as macOS sends no keyup then", () => {
    const window = new FakeWindow();
    const { game, log } = recordingGame();
    startBrowserHost({ game, window });
    window.frame(0);
    window.key("keydown", "MetaLeft", "Meta");
    window.key("keydown", "KeyW", "w");
    window.key("keyup", "MetaLeft", "Meta");
    window.frame(TICK);
    expect(log).toEqual(["tick 0: pressed KeyW, released KeyW, held -"]);
  });

  it("stops: no more frames, no more listeners", () => {
    const window = new FakeWindow();
    const game = new Game({ seed: 0, systems: [] });
    const host = startBrowserHost({ game, window });
    expect(window.listenerCount).toBe(4);
    host.stop();
    host.stop();
    expect(window.framesWaiting).toBe(0);
    expect(window.listenerCount).toBe(0);
  });

  it("asks no new frame when stopped during a frame", () => {
    const window = new FakeWindow();
    const game = new Game({ seed: 0, systems: [] });
    const host = startBrowserHost({ game, window, onFrame: () => host.stop() });
    window.frame(0);
    expect(window.framesWaiting).toBe(0);
  });

  it("stops when a system throws, instead of failing every frame", () => {
    const window = new FakeWindow();
    const game = new Game({
      seed: 0,
      systems: [
        {
          name: "broken",
          run: () => {
            throw new Error("broken system");
          },
        },
      ],
    });
    startBrowserHost({ game, window });
    window.frame(0);
    expect(() => window.frame(TICK)).toThrow("broken system");
    expect(window.framesWaiting).toBe(0);
    expect(window.listenerCount).toBe(0);
  });

  it("stops when drawing throws, and lets go of the keyboard", () => {
    const window = new FakeWindow();
    const game = new Game({ seed: 0, systems: [] });
    startBrowserHost({
      game,
      window,
      onFrame: () => {
        throw new Error("lost device");
      },
    });
    expect(() => window.frame(0)).toThrow("lost device");
    expect(window.framesWaiting).toBe(0);
    expect(window.listenerCount).toBe(0);
  });

  it("runs no more ticks once a system stops the host", () => {
    const window = new FakeWindow();
    let host: { stop(): void } | undefined;
    const game = new Game({
      seed: 0,
      systems: [{ name: "stop", run: () => host?.stop() }],
    });
    host = startBrowserHost({ game, window });
    window.frame(0);
    window.frame(TICK * 3);
    expect(game.tick).toBe(1);
    expect(window.framesWaiting).toBe(0);
  });

  it("needs a browser window when none is given", () => {
    const game = new Game({ seed: 0, systems: [] });
    expect(() => startBrowserHost({ game })).toThrow(
      "startBrowserHost needs a browser window. In Node.js, use runHeadless",
    );
  });
});
