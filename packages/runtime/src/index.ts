/**
 * @fennec-wge/runtime: the deterministic core of a Fennec game. A fixed 60-tick loop,
 * entities and components, a seeded random generator, keyboard input, state hashing, a
 * headless mode and a browser host. The same seed and inputs always give the same game.
 * See docs/adr/0041 to 0045.
 */
export { hashValue, type PlainValue } from "./canonical-encoding.ts";
export { FixedTimestep, MAX_TICKS_PER_FRAME } from "./fixed-timestep.ts";
export { Game, type GameOptions, type System, TICK_RATE, TICK_SECONDS } from "./game.ts";
export { type HeadlessOptions, type HeadlessResult, runHeadless } from "./headless.ts";
export {
  type BrowserHost,
  type BrowserHostOptions,
  type HostKeyEvent,
  type HostWindow,
  startBrowserHost,
} from "./host/browser-host.ts";
export { checkInputEvent, type InputEvent, type KeyInputEvent } from "./input.ts";
export { Keyboard, type KeyboardState, normalizeCharacter } from "./keyboard.ts";
export { Random, type RandomState } from "./random.ts";
export { type ComponentType, defineComponent, type Entity, World } from "./world.ts";
