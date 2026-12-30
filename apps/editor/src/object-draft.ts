/**
 * An object while its dialog changes it: the properties of the built-in types, in a form that
 * fields can show, and back (docs/adr/0074).
 */
import type { BehaviorDefinition, JsonValue, ObjectDefinition } from "@fennec-wge/format";
import type { ObjectChange } from "./manage-project.ts";
import { ProjectStorageError } from "./project-storage.ts";
import {
  MAX_ROWS,
  type NamedRow,
  refuseSameNames,
  renamedRows,
  toRows,
  type VariableRow,
} from "./variable-rows.ts";

/** An image, or one cell of its grid, as object files write it. */
export interface PictureValue {
  readonly image: string;
  readonly cell?: number;
}

/** An animation in the dialog. */
export interface AnimationRow extends NamedRow {
  readonly fps: number;
  readonly loop: boolean;
  readonly frames: readonly PictureValue[];
}

/** What the dialog changes. Which fields count depends on the type of the object. */
export interface ObjectDraft {
  readonly name: string;
  readonly folder: string;
  readonly behaviors: readonly BehaviorDefinition[];
  readonly variables: readonly VariableRow[];
  /** Of an Active. */
  readonly animations: readonly AnimationRow[];
  /** Key of the animation instances start with. */
  readonly start: string | undefined;
  /** Of a Backdrop. */
  readonly picture: PictureValue | undefined;
  /** Properties of a Text, a Counter or a type the editor does not know, as they are. */
  readonly properties: ObjectDefinition["properties"];
}

interface ActiveValue {
  readonly animations: Readonly<Record<string, Omit<AnimationRow, keyof NamedRow>>>;
  readonly startAnimation: string;
}

/** Tells whether an object holds more than its dialog can show, as a hostile project may. */
export function isTooLarge({ type, properties, variables }: ObjectDefinition): boolean {
  const active = type === "fennec.active" ? (properties as unknown as ActiveValue) : undefined;
  const animations = Object.values(active?.animations ?? {});
  return [variables, animations, ...animations.map(({ frames }) => frames)].some(
    (rows) => Object.keys(rows).length > MAX_ROWS,
  );
}

/** Starts from an object of a project without errors: its plugin accepted its properties. */
export function toDraft(object: ObjectDefinition): ObjectDraft {
  const { name, folder, type, properties, behaviors, variables } = object;
  const active = type === "fennec.active" ? (properties as unknown as ActiveValue) : undefined;
  return {
    name,
    folder,
    behaviors,
    variables: toRows(variables),
    animations: Object.entries(active?.animations ?? {}).map(([from, animation]) => ({
      key: from,
      from,
      name: from,
      ...animation,
    })),
    start: active?.startAnimation,
    picture: type === "fennec.backdrop" ? (properties as unknown as PictureValue) : undefined,
    properties,
  };
}

/** The change to make in the project. Refuses what the format cannot say, or not clearly. */
export function toChange(
  draft: ObjectDraft,
  { type, properties }: Pick<ObjectDefinition, "type" | "properties">,
): ObjectChange {
  const { folder, animations, behaviors, variables, picture, start } = draft;
  const name = draft.name.trim();
  const change = { name, folder, behaviors, variables };
  if (type === "fennec.backdrop" && picture !== undefined) {
    return { ...change, properties: toJson(picture) };
  }
  if (type !== "fennec.active") return { ...change, properties: draft.properties };
  // The dialog checks the fields of the animation it shows only.
  if (animations.some((animation) => animation.name.trim() === "")) {
    throw new ProjectStorageError("An animation has no name: give it one");
  }
  refuseSameNames(animations, "animations");
  const empty = animations.find(({ frames }) => frames.length === 0);
  if (empty !== undefined) {
    throw new ProjectStorageError(`The animation "${empty.name}" has no frame: add one`);
  }
  const entries = animations.map(({ name: key, fps, loop, frames }) => [
    key,
    { fps, loop, frames: frames.map(toJson) },
  ]);
  return {
    ...change,
    properties: {
      animations: Object.fromEntries(entries),
      startAnimation: animations.find(({ key }) => key === start)?.name ?? "",
    },
    renamedAnimations: renamedRows(
      animations,
      Object.keys((properties as unknown as ActiveValue).animations),
    ),
  };
}

function toJson({ image, cell }: PictureValue): Record<string, JsonValue> {
  return cell === undefined ? { image } : { image, cell };
}
