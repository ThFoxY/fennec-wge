/**
 * @fennec-wge/plugins-core: Fennec's built-in objects, written with the public plugin API
 * like any plugin (docs/adr/0018, docs/adr/0050), with their conditions and actions for
 * event sheets, and the Keyboard and Scene providers (docs/adr/0055). Counter, Text and
 * behaviors come later.
 */
import type { EventProvider, ObjectType } from "@fennec-wge/runtime";
import { ActiveObject } from "./active.ts";
import { BackdropObject } from "./backdrop.ts";
import { KEYBOARD_EVENTS } from "./keyboard-events.ts";
import { SCENE_EVENTS } from "./scene-events.ts";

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
export { COMPARISONS, POSITION_ACTIONS, POSITION_CONDITIONS } from "./position-events.ts";
export type { Picture } from "./properties.ts";
export { SCENE_EVENTS } from "./scene-events.ts";

/** Every built-in object type, in the order their systems run. */
export const CORE_OBJECT_TYPES: readonly ObjectType[] = [BackdropObject, ActiveObject];

/** Every built-in event provider. */
export const CORE_EVENT_PROVIDERS: readonly EventProvider[] = [KEYBOARD_EVENTS, SCENE_EVENTS];
