/**
 * Schemas of the project files, format version 1 (draft until v0.1.0, docs/adr/0039).
 * Unknown keys are errors: silently dropping them on save would lose data.
 */
import * as v from "valibot";
import type { JsonValue } from "./canonical-json.ts";
import { ID_PATTERN } from "./id.ts";
import {
  folderError,
  folderPathError,
  labelError,
  MAX_NAME_LENGTH,
  nameError,
  slugError,
} from "./names.ts";

/** Format version written by this version of Fennec. */
export const CURRENT_FORMAT_VERSION = 1;

/** Texture filtering modes (docs/adr/0027). */
export const TEXTURE_FILTERING_MODES = ["smooth", "pixel"] as const;

/** Default texture filtering of a project. */
export type TextureFiltering = (typeof TEXTURE_FILTERING_MODES)[number];

/** A variable's value: its type is the type of its initial value (docs/adr/0056). */
export type VariableValue = number | string | boolean;

/** Variables by name, with their initial values. */
export type Variables = Readonly<Record<string, VariableValue>>;

/** Largest number of variables in one file. */
export const MAX_VARIABLES = 1000;

/** Project-wide settings, in `fennec.json`. */
export interface ProjectSettings {
  /** Game resolution, in pixels. */
  readonly width: number;
  readonly height: number;
  readonly textureFiltering: TextureFiltering;
}

/** The project manifest, `fennec.json`. */
export interface ProjectManifest {
  readonly formatVersion: number;
  /** Given when the project is created, and never changed (docs/adr/0083). */
  readonly id: string;
  /** Name of the project's folder and repository, never changed. */
  readonly slug: string;
  /** Name shown in the editor and in the window of the game. */
  readonly name: string;
  readonly author: string;
  /** What the game is about, on one line of at most 160 characters. */
  readonly description: string;
  /** Version of the game, such as `0.1.0`. */
  readonly version: string;
  readonly copyright: string;
  /** The kit the project started from, such as `platformer`. It limits nothing (docs/adr/0088). */
  readonly gameType: string;
  /** True once a multiplayer module is added. */
  readonly multiplayer: boolean;
  /** The image that shows the project on the home page. Left out when none was chosen. */
  readonly picture?: string;
  /** `false` when the editor must not take a picture itself (docs/adr/0086); else left out. */
  readonly automaticPicture?: false;
  readonly settings: ProjectSettings;
  /** Game variables: one set for the whole game. */
  readonly variables: Variables;
}

/** An object definition, `objects/<slug>.object.json`. */
export interface ObjectDefinition {
  readonly id: string;
  readonly name: string;
  /** Folder in the editor's resource tree, `""` for the root. */
  readonly folder: string;
  /** Plugin type that implements the object, such as `fennec.active`. */
  readonly type: string;
  /** Settings defined by the object's plugin, validated by the plugin. */
  readonly properties: Readonly<Record<string, JsonValue>>;
  /** Object variables: each instance gets its own copy. */
  readonly variables: Variables;
  /** Behaviors, in the order the user chose (docs/adr/0062). */
  readonly behaviors: readonly BehaviorDefinition[];
}

/**
 * A folder of the resource tree that has a color or is empty (docs/adr/0089). Folders only sort
 * objects: the game never sees them.
 */
export interface FolderDefinition {
  /** As objects write it, such as `Enemies/Flying`. */
  readonly path: string;
  readonly color?: string;
}

/** A behavior of an object, such as `fennec.platform` (docs/adr/0062). */
export interface BehaviorDefinition {
  /** PascalCase, unique in its object: event sheets write `Fennec.Platform.isOnFloor()`. */
  readonly name: string;
  /** Plugin type that implements the behavior. */
  readonly type: string;
  /** Settings defined by the behavior's plugin, validated by the plugin. */
  readonly properties: Readonly<Record<string, JsonValue>>;
}

/** Most behaviors on one object. */
export const MAX_BEHAVIORS = 32;

/** A scene layer. Layers are drawn in array order, first at the back. */
export interface Layer {
  readonly id: string;
  readonly name: string;
  /** False for a layer fixed to the screen, such as a score: placed in screen pixels. */
  readonly followsCamera: boolean;
}

/** What scenes can look like (docs/adr/0088): each style has its own objects. */
export const SCENE_STYLES = ["2d"] as const;

/** The style of a scene. */
export type SceneStyle = (typeof SCENE_STYLES)[number];

/** A scene's settings, `scenes/<slug>/scene.json`. */
export interface SceneDefinition {
  readonly id: string;
  readonly name: string;
  /** Chosen when the scene is created, and never changed. */
  readonly style: SceneStyle;
  /** Place among the scenes: the game starts with the one of the lowest (docs/adr/0087). */
  readonly order: number;
  /** Scene size, in pixels. */
  readonly width: number;
  readonly height: number;
  /** Background color, `#rrggbb` in lower case. */
  readonly backgroundColor: string;
  readonly layers: readonly Layer[];
  /** Scene variables: one set while the scene runs. */
  readonly variables: Variables;
}

/**
 * Texture filtering of one image (docs/adr/0048): `"project"` follows the project's
 * `textureFiltering`; `"smooth"` and `"pixel"` replace it for this image.
 */
export const IMAGE_FILTERING_MODES = ["project", "smooth", "pixel"] as const;

/** Texture filtering of one image. */
export type ImageFiltering = (typeof IMAGE_FILTERING_MODES)[number];

/**
 * How a sprite sheet or tileset is cut into cells of equal size. Cells are numbered from 0,
 * left to right, then top to bottom.
 */
export interface ImageGrid {
  /** Size of a cell, in pixels. */
  readonly cellWidth: number;
  readonly cellHeight: number;
  /** Number of cells across and down. */
  readonly columns: number;
  readonly rows: number;
  /** Where the first cell starts, from the image's top-left corner, in pixels. */
  readonly offsetX: number;
  readonly offsetY: number;
  /** Gap between two cells, in pixels. */
  readonly spacingX: number;
  readonly spacingY: number;
}

/**
 * Settings of an image, in a file next to it: `hero.png` has `hero.png.json`.
 * `grid` is null for a plain image, used whole.
 */
export interface ImageSettings {
  readonly filtering: ImageFiltering;
  readonly grid: ImageGrid | null;
}

/** Settings of an image with no settings file yet: a plain image, project filtering. */
export const DEFAULT_IMAGE_SETTINGS: ImageSettings = { filtering: "project", grid: null };

/** An instance of an object in a scene, one line of `instances.jsonl`. */
export interface Instance {
  readonly id: string;
  readonly objectId: string;
  readonly layerId: string;
  /** Position, in pixels. */
  readonly x: number;
  readonly y: number;
  /** Size, in pixels: both or neither. The picture's size when left out (docs/adr/0071). */
  readonly width?: number;
  readonly height?: number;
  /** Values that replace those of its object's variables. Left out when there are none. */
  readonly variables?: Variables;
}

/** Largest scene or instance size, in pixels. */
export const MAX_SIZE = 1_000_000;

/**
 * A strict object schema that also rejects arrays, which Valibot's object schemas accept.
 */
export function jsonObject<const TEntries extends v.ObjectEntries>(entries: TEntries) {
  return v.pipe(
    v.custom<Record<string, unknown>>(isJsonObject, "Expected a JSON object { … }"),
    v.strictObject(entries),
  );
}

function isJsonObject(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export const IdSchema = v.pipe(
  v.string(),
  v.regex(ID_PATTERN, "Expected an ID: 12 characters from 0-9 and a-z"),
);

const LabelSchema = v.pipe(
  v.string(),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const error = labelError(dataset.value);
    if (error !== undefined) addIssue({ message: `The name ${error}` });
  }),
);

const NameSchema = v.pipe(
  v.string(),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const error = nameError(dataset.value);
    if (error !== undefined) addIssue({ message: `The name ${error}` });
  }),
);

const ColorSchema = v.pipe(
  v.string(),
  v.regex(
    /^#[0-9a-f]{6}$/,
    'Expected a color such as "#1a2b3c": "#" and six lower-case hex digits',
  ),
);

const FolderSchema = v.pipe(
  v.string(),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const error = folderError(dataset.value);
    if (error !== undefined) addIssue({ message: `The folder ${error}` });
  }),
);

function sizeSchema(max: number) {
  return v.pipe(
    v.number(),
    v.integer("Expected a whole number"),
    v.minValue(1, "Expected a size of at least 1"),
    v.maxValue(max, `Expected a size of at most ${max}`),
  );
}

const CoordinateSchema = v.pipe(v.number(), v.finite());

/**
 * Tells whether a value is made only of JSON values (finite numbers, plain objects, arrays
 * without holes). Checked in place, never copied: a copy would drop keys such as
 * "constructor" or "__proto__" that are valid data in JSON.
 */
function isJsonValue(value: unknown, depth = 0): boolean {
  if (depth > 128) return false;
  if (value === null || typeof value === "boolean" || typeof value === "string") return true;
  if (typeof value === "number") return Number.isFinite(value);
  if (Array.isArray(value)) {
    for (let index = 0; index < value.length; index++) {
      if (!(index in value) || !isJsonValue(value[index], depth + 1)) return false;
    }
    return true;
  }
  if (typeof value !== "object") return false;
  const prototype: unknown = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Object.values(value).every((item) => isJsonValue(item, depth + 1));
}

/** Plugin properties: a JSON object, kept exactly as it is. */
const PropertiesSchema = v.custom<Readonly<Record<string, JsonValue>>>(
  (value) => isJsonObject(value) && isJsonValue(value),
  "Expected a JSON object { … } of plain JSON values",
);

/** A variable name: a letter, then letters, digits or `_` (docs/adr/0056). */
export const VARIABLE_NAME_PATTERN = /^\p{L}[\p{L}\p{N}_]*$/u;

/** Variables: names to initial values that are numbers, strings or booleans. */
const VariablesSchema = v.pipe(
  v.custom<Variables>(isJsonObject, "Expected a JSON object { … } of variables"),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const names = Object.keys(dataset.value);
    if (names.length > MAX_VARIABLES) {
      addIssue({ message: `Expected at most ${MAX_VARIABLES} variables, not ${names.length}` });
      return;
    }
    for (const name of names) {
      const value: unknown = dataset.value[name];
      const path = [
        { type: "object", origin: "value", input: dataset.value, key: name, value },
      ] as const;
      if (!VARIABLE_NAME_PATTERN.test(name) || name.length > MAX_NAME_LENGTH) {
        addIssue({
          message: `The variable name "${name}" must start with a letter, then hold letters, digits or _, at most ${MAX_NAME_LENGTH} characters`,
          path: [...path],
        });
      } else if (
        typeof value !== "string" &&
        typeof value !== "boolean" &&
        !(typeof value === "number" && Number.isFinite(value))
      ) {
        addIssue({
          message: "A variable's initial value is a number, a string, true or false",
          path: [...path],
        });
      }
    }
  }),
);

/** Longest description, author or copyright. */
export const MAX_LINE_LENGTH = 160;

/** A text on one line, which may be empty. */
const LineSchema = v.pipe(
  v.string(),
  v.maxLength(MAX_LINE_LENGTH, `Expected at most ${MAX_LINE_LENGTH} characters`),
  v.regex(/^\P{Cc}*$/u, "Expected one line, without control characters"),
);

const SlugSchema = v.pipe(
  v.string(),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const error = slugError(dataset.value);
    if (error !== undefined) addIssue({ message: `The slug ${error}` });
  }),
);

/** Schema of `fennec.json`. */
export const ProjectManifestSchema: v.GenericSchema<unknown, ProjectManifest> = jsonObject({
  // Loading checks the version and migrates first (docs/adr/0039); here it only has to be valid.
  formatVersion: v.pipe(v.number(), v.integer(), v.minValue(1)),
  id: IdSchema,
  slug: SlugSchema,
  name: LabelSchema,
  author: LineSchema,
  description: LineSchema,
  version: v.pipe(
    v.string(),
    v.regex(/^\d{1,5}\.\d{1,5}\.\d{1,5}$/, 'Expected a version such as "0.1.0"'),
  ),
  copyright: LineSchema,
  gameType: v.pipe(
    v.string(),
    v.maxLength(MAX_NAME_LENGTH, `Expected at most ${MAX_NAME_LENGTH} characters`),
    v.regex(/^[a-z][a-z0-9-]*$/, 'Expected a type of game such as "platformer"'),
  ),
  multiplayer: v.boolean(),
  picture: v.exactOptional(v.string()),
  automaticPicture: v.exactOptional(
    v.literal(false, "Expected false; leave it out for the editor to take the picture"),
  ),
  settings: jsonObject({
    width: sizeSchema(16_384),
    height: sizeSchema(16_384),
    textureFiltering: v.picklist(
      TEXTURE_FILTERING_MODES,
      `Expected one of: ${TEXTURE_FILTERING_MODES.join(", ")}`,
    ),
  }),
  variables: VariablesSchema,
});

/** A plugin type: lower-case words separated by dots. */
const PluginTypeSchema = v.pipe(
  v.string(),
  v.regex(
    /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/,
    'Expected a plugin type such as "fennec.active": lower-case words separated by dots',
  ),
);

/** Behaviors: unique PascalCase names, and at most one of each type. */
const BehaviorsSchema = v.pipe(
  v.array(
    jsonObject({
      name: v.pipe(
        v.string(),
        v.regex(
          /^[A-Z][A-Za-z0-9]*$/,
          "Expected a behavior name in PascalCase, such as Platform: letters and digits, starting with a capital letter",
        ),
        v.maxLength(MAX_NAME_LENGTH, `Expected at most ${MAX_NAME_LENGTH} characters`),
      ),
      type: PluginTypeSchema,
      properties: PropertiesSchema,
    }),
  ),
  v.maxLength(MAX_BEHAVIORS, `Expected at most ${MAX_BEHAVIORS} behaviors`),
  v.rawCheck(({ dataset, addIssue }) => {
    if (!dataset.typed) return;
    const names = new Set<string>();
    const types = new Set<string>();
    dataset.value.forEach((behavior, index) => {
      const path = (key: string) =>
        [
          { type: "array", origin: "value", input: dataset.value, key: index, value: behavior },
          { type: "object", origin: "value", input: behavior, key, value: behavior[key as "name"] },
        ] as const;
      if (names.has(behavior.name)) {
        addIssue({
          message: `Another behavior of this object is already named ${behavior.name}`,
          path: [...path("name")],
        });
      } else if (types.has(behavior.type)) {
        addIssue({
          message: `This object already has a behavior of the type ${behavior.type}: an object has at most one of each type`,
          path: [...path("type")],
        });
      }
      names.add(behavior.name);
      types.add(behavior.type);
    });
  }),
);

/** Schema of an object file. */
export const ObjectDefinitionSchema: v.GenericSchema<unknown, ObjectDefinition> = jsonObject({
  id: IdSchema,
  name: NameSchema,
  folder: FolderSchema,
  type: PluginTypeSchema,
  properties: PropertiesSchema,
  variables: VariablesSchema,
  behaviors: BehaviorsSchema,
});

/** Schema of a `.folder.json` file. */
export const FolderDefinitionSchema: v.GenericSchema<unknown, FolderDefinition> = jsonObject({
  path: v.pipe(
    v.string(),
    v.rawCheck(({ dataset, addIssue }) => {
      if (!dataset.typed) return;
      const error = folderPathError(dataset.value);
      if (error !== undefined) addIssue({ message: `The folder ${error}` });
    }),
  ),
  color: v.exactOptional(ColorSchema),
});

/** Schema of `scene.json`. */
export const SceneDefinitionSchema: v.GenericSchema<unknown, SceneDefinition> = jsonObject({
  id: IdSchema,
  name: NameSchema,
  style: v.picklist(SCENE_STYLES, `Expected one of: ${SCENE_STYLES.join(", ")}`),
  order: v.pipe(v.number(), v.finite()),
  width: sizeSchema(MAX_SIZE),
  height: sizeSchema(MAX_SIZE),
  backgroundColor: ColorSchema,
  layers: v.pipe(
    v.array(jsonObject({ id: IdSchema, name: LabelSchema, followsCamera: v.boolean() })),
    v.minLength(1, "A scene needs at least one layer"),
  ),
  variables: VariablesSchema,
});

/** A whole number from `min` to 16384: a size in pixels, or a count of cells. */
function gridNumberSchema(min: number) {
  return v.pipe(
    v.number(),
    v.integer("Expected a whole number"),
    v.minValue(min, `Expected at least ${min}`),
    v.maxValue(16_384, "Expected at most 16384"),
  );
}

/** Schema of an image settings file. */
export const ImageSettingsSchema: v.GenericSchema<unknown, ImageSettings> = jsonObject({
  filtering: v.picklist(
    IMAGE_FILTERING_MODES,
    `Expected one of: ${IMAGE_FILTERING_MODES.join(", ")}`,
  ),
  grid: v.nullable(
    jsonObject({
      cellWidth: gridNumberSchema(1),
      cellHeight: gridNumberSchema(1),
      columns: gridNumberSchema(1),
      rows: gridNumberSchema(1),
      offsetX: gridNumberSchema(0),
      offsetY: gridNumberSchema(0),
      spacingX: gridNumberSchema(0),
      spacingY: gridNumberSchema(0),
    }),
  ),
});

/** Schema of one line of `instances.jsonl`. */
export const InstanceSchema: v.GenericSchema<unknown, Instance> = v.pipe(
  jsonObject({
    id: IdSchema,
    objectId: IdSchema,
    layerId: IdSchema,
    x: CoordinateSchema,
    y: CoordinateSchema,
    width: v.exactOptional(sizeSchema(MAX_SIZE)),
    height: v.exactOptional(sizeSchema(MAX_SIZE)),
    variables: v.exactOptional(
      v.pipe(
        VariablesSchema,
        v.check(
          (variables) => Object.keys(variables).length > 0,
          "Leave variables out when the instance changes none",
        ),
      ),
    ),
  }),
  v.check(
    ({ width, height }) => (width === undefined) === (height === undefined),
    "An instance has both width and height, or neither",
  ),
);
