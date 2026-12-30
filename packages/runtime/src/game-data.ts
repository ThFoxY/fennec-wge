/**
 * What a game needs from its project (docs/adr/0050). A project loaded by
 * `@fennec-wge/format` has this shape, so it can be given as is; the runtime never imports
 * the format, which sits in a higher layer.
 */

/** A JSON value, as read from a project file. */
export type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | { readonly [key: string]: JsonValue };

/** Texture filtering of a project: smooth, or pixel-perfect (nearest neighbor). */
export type TextureFiltering = "smooth" | "pixel";

/** Texture filtering of one image: the project's, or its own (docs/adr/0048). */
export type ImageFiltering = "project" | TextureFiltering;

/**
 * How a sprite sheet or tileset is cut into cells of equal size. Cells are numbered from 0,
 * left to right, then top to bottom.
 */
export interface ImageGrid {
  readonly cellWidth: number;
  readonly cellHeight: number;
  readonly columns: number;
  readonly rows: number;
  readonly offsetX: number;
  readonly offsetY: number;
  readonly spacingX: number;
  readonly spacingY: number;
}

/** Settings of an image: its filtering, and its grid, or null for a plain image. */
export interface ImageSettings {
  readonly filtering: ImageFiltering;
  readonly grid: ImageGrid | null;
}

/** An image of the project, such as `assets/sprites/hero.png`, and its settings. */
export interface GameImage {
  readonly path: string;
  readonly settings: ImageSettings;
  /** Size in pixels, read from the file: collisions need it for a plain image. */
  readonly width?: number;
  readonly height?: number;
}

/** A variable's value; its type is the type of its initial value (docs/adr/0056). */
export type VariableValue = number | string | boolean;

/** Variables by name, with their initial values. None when left out. */
export type GameVariables = Readonly<Record<string, VariableValue>>;

/** An object of the project: a kind of thing that scenes place instances of. */
export interface GameObject {
  readonly id: string;
  readonly name: string;
  /** Type of the object, given by a plugin, such as `fennec.active`. */
  readonly type: string;
  /** Settings of the object, checked by its plugin. */
  readonly properties: Readonly<Record<string, JsonValue>>;
  /** Variables each instance starts with. */
  readonly variables?: GameVariables;
  /** Its behaviors, in the order the user chose (docs/adr/0062). None when left out. */
  readonly behaviors?: readonly GameBehavior[];
}

/** A behavior of an object, such as `fennec.platform` (docs/adr/0062). */
export interface GameBehavior {
  /** PascalCase, unique in its object. */
  readonly name: string;
  /** Type of the behavior, given by a plugin. */
  readonly type: string;
  /** Settings of the behavior, checked by its plugin. */
  readonly properties: Readonly<Record<string, JsonValue>>;
}

/** An instance of an object, placed in a scene. */
export interface GameInstance {
  readonly id: string;
  readonly objectId: string;
  readonly layerId: string;
  readonly x: number;
  readonly y: number;
  /** Size, in pixels: both or neither. The picture's size when left out (docs/adr/0071). */
  readonly width?: number;
  readonly height?: number;
  /** Values that replace those of its object's variables. */
  readonly variables?: GameVariables;
}

/** A scene: its settings, and the instances it starts with. */
export interface GameScene {
  readonly definition: {
    readonly id: string;
    readonly name: string;
    /** Scene size, in pixels: the area the camera can show. */
    readonly width: number;
    readonly height: number;
    /** `#rrggbb`. */
    readonly backgroundColor: string;
    /**
     * Layers, from back to front. A layer whose `followsCamera` is false (true when left
     * out) is fixed to the screen.
     */
    readonly layers: readonly {
      readonly id: string;
      readonly name: string;
      readonly followsCamera?: boolean;
    }[];
    /** Variables the scene starts with. */
    readonly variables?: GameVariables;
  };
  readonly instances: readonly GameInstance[];
}

/** Everything a game needs from its project. */
export interface GameData {
  readonly manifest: {
    readonly name: string;
    readonly settings: {
      /** Game resolution, in pixels: the size of the screen in game pixels. */
      readonly width: number;
      readonly height: number;
      readonly textureFiltering: TextureFiltering;
    };
    /** Variables the game starts with. */
    readonly variables?: GameVariables;
  };
  readonly objects: readonly GameObject[];
  /** In their order: a game starts with the first one, unless told otherwise. */
  readonly scenes: readonly GameScene[];
  readonly images: readonly GameImage[];
}
