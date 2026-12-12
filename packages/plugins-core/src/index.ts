/**
 * @fennec-wge/plugins-core: Fennec's built-in objects, written with the public plugin API
 * like any plugin (docs/adr/0018, docs/adr/0050). M3 brings Backdrop and Active; Counter,
 * Text and behaviors come later.
 */
import type { ObjectType } from "@fennec-wge/runtime";
import { ActiveObject } from "./active.ts";
import { BackdropObject } from "./backdrop.ts";

export {
  ActiveObject,
  type ActiveProperties,
  Animation,
  type AnimationDefinition,
  MAX_ANIMATION_FPS,
  playAnimation,
} from "./active.ts";
export { BackdropObject, type BackdropProperties } from "./backdrop.ts";
export type { Picture } from "./properties.ts";

/** Every built-in object type, in the order their systems run. */
export const CORE_OBJECT_TYPES: readonly ObjectType[] = [BackdropObject, ActiveObject];
