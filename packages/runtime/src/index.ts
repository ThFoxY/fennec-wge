/**
 * @fennec-wge/runtime: the deterministic core of a Fennec game. A fixed 60-tick loop,
 * entities and components, a seeded random generator, keyboard input, state hashing, a
 * headless mode and a browser host. The same seed and inputs always give the same game.
 * It also starts a game from a project's scene, with object types given by plugins, and
 * runs its compiled event sheet. See docs/adr/0041 to 0046, 0050, 0054 and 0055.
 */
export { hashValue, type PlainValue } from "./canonical-encoding.ts";
export {
  EventLibrary,
  type EventMemberInfo,
  type EventProvider,
  EventSheetError,
  type EventSystemFactory,
  type EventValue,
  type GlobalAction,
  type GlobalCondition,
  type InstanceAction,
  type InstanceCondition,
  type ParameterInfo,
  type ParameterType,
  Picking,
} from "./events.ts";
export { FixedTimestep, MAX_TICKS_PER_FRAME } from "./fixed-timestep.ts";
export { Game, type GameOptions, type System, TICK_RATE, TICK_SECONDS } from "./game.ts";
export type {
  GameData,
  GameImage,
  GameInstance,
  GameObject,
  GameScene,
  ImageFiltering,
  ImageGrid,
  ImageSettings,
  JsonValue,
  TextureFiltering,
} from "./game-data.ts";
export { type HeadlessOptions, type HeadlessResult, runHeadless } from "./headless.ts";
export {
  type BrowserHost,
  type BrowserHostOptions,
  type HostKeyEvent,
  type HostWindow,
  SCROLL_KEYS,
  startBrowserHost,
} from "./host/browser-host.ts";
export { checkInputEvent, type InputEvent, type KeyInputEvent } from "./input.ts";
export { Keyboard, type KeyboardState, normalizeCharacter } from "./keyboard.ts";
export {
  checkObjectProperties,
  type ObjectType,
  type ObjectTypeContext,
  type ParseResult,
  type PropertyIssue,
} from "./object-type.ts";
export { Random, type RandomState } from "./random.ts";
export {
  Camera,
  type CreateGameOptions,
  createGame,
  GameDataError,
  Position,
  Scene,
  SceneInstance,
  Sprite,
  sceneEntity,
} from "./scene.ts";
export {
  type ComponentData,
  type ComponentType,
  defineComponent,
  type Entity,
  World,
} from "./world.ts";
