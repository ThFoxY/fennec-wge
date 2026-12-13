/**
 * @fennec-wge/plugins-core: Fennec's built-in objects, written with the public plugin API
 * like any plugin (docs/adr/0018, docs/adr/0050), with their conditions and actions for
 * event sheets, and the Keyboard and Scene providers (docs/adr/0055). Behaviors come later.
 */
import type { EventProvider, ObjectType } from "@fennec-wge/runtime";
import { ActiveObject } from "./active.ts";
import { BackdropObject } from "./backdrop.ts";
import { KEYBOARD_EVENTS } from "./keyboard-events.ts";
import { SCENE_EVENTS } from "./scene-events.ts";
import { CounterObject, TextObject } from "./text.ts";

export {
  ActiveObject,
  type ActiveProperties,
  Animation,
  type AnimationDefinition,
  MAX_ANIMATION_FPS,
  playAnimation,
} from "./active.ts";
export { BackdropObject, type BackdropProperties } from "./backdrop.ts";
export { KEYBOARD_EVENTS } from "./keyboard-events.ts";
export {
  COMPARISONS,
  INSTANCE_ACTIONS,
  POSITION_ACTIONS,
  POSITION_CONDITIONS,
  POSITION_VALUES,
} from "./position-events.ts";
export type { Picture } from "./properties.ts";
export { SCENE_EVENTS } from "./scene-events.ts";
export {
  CounterObject,
  type CounterProperties,
  CounterValue,
  MAX_FONT_SIZE,
  MAX_TEXT_LENGTH,
  TextObject,
  type TextProperties,
  type TextStyle,
} from "./text.ts";

/** Every built-in object type, in the order their systems run. */
export const CORE_OBJECT_TYPES: readonly ObjectType[] = [
  BackdropObject,
  ActiveObject,
  TextObject,
  CounterObject,
];

/** Every built-in event provider. */
export const CORE_EVENT_PROVIDERS: readonly EventProvider[] = [KEYBOARD_EVENTS, SCENE_EVENTS];
