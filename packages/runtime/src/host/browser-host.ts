/**
 * Runs a game in a browser (docs/adr/0041, docs/adr/0045): turns animation frames into
 * ticks and keyboard events into input events. This is the only runtime code that sees
 * real time; it never changes game state itself, only steps the game.
 */
import { FixedTimestep } from "../fixed-timestep.ts";
import type { Game } from "../game.ts";
import type { InputEvent } from "../input.ts";
import { normalizeCharacter } from "../keyboard.ts";

/** The parts of a keyboard event the host reads. */
export interface HostKeyEvent {
  readonly code: string;
  readonly key: string;
  readonly repeat: boolean;
}

type WindowEventType = "keydown" | "keyup" | "blur";

/** The parts of a browser window the host uses, so tests can give a fake one. */
export interface HostWindow {
  readonly document: {
    readonly visibilityState: string;
    addEventListener(type: "visibilitychange", listener: () => void): void;
    removeEventListener(type: "visibilitychange", listener: () => void): void;
  };
  requestAnimationFrame(callback: (time: number) => void): number;
  cancelAnimationFrame(handle: number): void;
  addEventListener(type: WindowEventType, listener: (event: HostKeyEvent) => void): void;
  removeEventListener(type: WindowEventType, listener: (event: HostKeyEvent) => void): void;
}

/** What `startBrowserHost` needs: the game, and optionally a window and a frame callback. */
export interface BrowserHostOptions {
  readonly game: Game;
  /** The window to run in; the browser's own by default. */
  readonly window?: HostWindow;
  /**
   * Called after each frame's ticks, with how far the game is toward its next tick, from
   * 0 to 1, so the renderer can draw between the last two states.
   */
  readonly onFrame?: (alpha: number) => void;
}

/** A game running in a browser. */
export interface BrowserHost {
  /** Stops the game: no more ticks, no more frames, no more input. */
  stop(): void;
}

/**
 * Starts running a game in a browser window. Each frame runs the ticks due, at most 5
 * (docs/adr/0041); the first tick of a frame receives the input events queued since the
 * previous tick. Key repeats, and keys the browser cannot name (an empty code or key, as
 * some virtual keyboards send), are ignored. When the window loses focus, the page is
 * hidden or a Meta key is released, every held key is released. While the page is hidden,
 * no tick runs, and that time is not caught up. If a system throws, the game stops.
 */
export function startBrowserHost(options: BrowserHostOptions): BrowserHost {
  const { game, onFrame } = options;
  const view = options.window ?? browserWindow();
  const timestep = new FixedTimestep();
  const held = new Map<string, string>();
  let queue: InputEvent[] = [];
  let lastTime: number | undefined;
  let frame = 0;
  let stopped = false;

  const keyDown = (event: HostKeyEvent): void => {
    if (event.repeat || event.code === "" || event.key === "" || held.has(event.code)) return;
    // Recorded input holds the character as the keyboard reads it, whatever Shift did.
    const key = normalizeCharacter(event.key);
    held.set(event.code, key);
    queue.push({ device: "keyboard", type: "down", code: event.code, key });
  };
  const keyUp = (event: HostKeyEvent): void => {
    const key = held.get(event.code);
    if (key !== undefined) {
      held.delete(event.code);
      queue.push({ device: "keyboard", type: "up", code: event.code, key });
    }
    // On macOS, keys released while Meta (Cmd) is held send no keyup: release them now.
    if (event.code.startsWith("Meta")) releaseAll();
  };
  const releaseAll = (): void => {
    for (const [code, key] of held) queue.push({ device: "keyboard", type: "up", code, key });
    held.clear();
  };
  const pause = (): void => {
    lastTime = undefined;
    timestep.reset();
  };
  const visibilityChange = (): void => {
    if (view.document.visibilityState !== "hidden") return;
    // Browsers send no frame to a hidden page: forget the time now, so none is caught up.
    releaseAll();
    pause();
  };
  const stop = (): void => {
    if (stopped) return;
    stopped = true;
    view.cancelAnimationFrame(frame);
    view.removeEventListener("keydown", keyDown);
    view.removeEventListener("keyup", keyUp);
    view.removeEventListener("blur", releaseAll);
    view.document.removeEventListener("visibilitychange", visibilityChange);
  };
  const runFrame = (time: number): void => {
    if (view.document.visibilityState === "hidden") {
      // Some embedders keep sending frames to hidden pages: the game stays paused.
      pause();
    } else {
      const elapsed = lastTime === undefined ? 0 : time - lastTime;
      lastTime = time;
      const ticks = timestep.advance(elapsed);
      try {
        for (let tick = 0; tick < ticks && !stopped; tick++) {
          const events = queue;
          queue = [];
          game.step(events);
        }
      } catch (error) {
        stop();
        throw error;
      }
      if (!stopped) onFrame?.(timestep.alpha);
    }
    if (!stopped) frame = view.requestAnimationFrame(runFrame);
  };

  view.addEventListener("keydown", keyDown);
  view.addEventListener("keyup", keyUp);
  view.addEventListener("blur", releaseAll);
  view.document.addEventListener("visibilitychange", visibilityChange);
  frame = view.requestAnimationFrame(runFrame);

  return { stop };
}

function browserWindow(): HostWindow {
  const candidate = globalThis as Partial<HostWindow>;
  if (typeof candidate.requestAnimationFrame !== "function" || candidate.document === undefined) {
    throw new Error("startBrowserHost needs a browser window. In Node.js, use runHeadless");
  }
  return candidate as HostWindow;
}
