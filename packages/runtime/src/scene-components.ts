/**
 * The components of a running scene: its entity, its camera, and where and how each
 * instance is drawn (docs/adr/0046). Game state: renderers only read them.
 */
import type { VariableValue } from "./game-data.ts";
import { defineComponent } from "./world.ts";

/** Where an instance is, in scene pixels: the top-left corner of its sprite. */
export const Position = defineComponent<{ x: number; y: number }>("fennec.position");

/**
 * An image drawn at the entity's `Position`, on the layer of its `SceneInstance`. Object
 * types set it as game state; renderers only read it (docs/adr/0046).
 */
export const Sprite = defineComponent<{
  /** Path of the image, such as `assets/sprites/hero.png`. */
  image: string;
  /** Cell of the image's grid, from 0; null for a plain image, drawn whole. */
  cell: number | null;
  /** Mirrors the image left to right, in place. */
  flipX: boolean;
}>("fennec.sprite");

/**
 * The size of an instance that has its own (docs/adr/0071): its sprite fills it, whatever the
 * picture's size.
 */
export const Size = defineComponent<{
  /** In scene pixels. */
  width: number;
  height: number;
  /** True to repeat the picture from the top-left corner, false to stretch it. */
  repeat: boolean;
}>("fennec.size");

/** What an entity was placed in the scene as: its instance, object and layer. */
export const SceneInstance = defineComponent<{
  /** ID of the instance in the scene file. */
  id: string;
  /** ID of its object. */
  objectId: string;
  /** Index of its layer, from 0 at the back. */
  layer: number;
}>("fennec.scene-instance");

/** The running scene, on its own entity, created first. */
export const Scene = defineComponent<{
  id: string;
  width: number;
  height: number;
  /** `#rrggbb`. */
  backgroundColor: string;
  /** For each layer, from 0: false when the layer is fixed to the screen (docs/adr/0058). */
  layersFollowCamera: boolean[];
}>("fennec.scene");

/**
 * Text drawn at the entity's `Position`, its top-left corner, on the layer of its
 * `SceneInstance` (docs/adr/0058). Object types set it; renderers only read it.
 */
export const Label = defineComponent<{
  text: string;
  /** Font size, in game pixels. */
  size: number;
  /** `#rrggbb`. */
  color: string;
}>("fennec.label");

/**
 * Variables by name (docs/adr/0056): on each instance of an object that has some, on the
 * scene's entity, and on the entity that `GameVariablesHolder` marks.
 */
export const Variables = defineComponent<Record<string, VariableValue>>("fennec.variables");

/** Marks the entity that holds the game's variables, created when the game starts. */
export const GameVariablesHolder = defineComponent<Record<string, never>>("fennec.game-variables");

/**
 * The camera, on the scene's entity: the scene point at the center of the screen. The
 * renderer keeps the screen inside the scene.
 */
export const Camera = defineComponent<{ x: number; y: number }>("fennec.camera");
