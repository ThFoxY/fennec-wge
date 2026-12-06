/**
 * Schemas of the project files, format version 1 (draft until v0.1.0, docs/adr/0039).
 * Unknown keys are errors: silently dropping them on save would lose data.
 */
import * as v from "valibot";
import type { JsonValue } from "./canonical-json.ts";
import { ID_PATTERN } from "./id.ts";
import { folderError, labelError, nameError } from "./names.ts";

/** Format version written by this version of Fennec. */
export const CURRENT_FORMAT_VERSION = 1;

/** Texture filtering modes (docs/adr/0027). */
export const TEXTURE_FILTERING_MODES = ["smooth", "pixel"] as const;

/** Default texture filtering of a project. */
export type TextureFiltering = (typeof TEXTURE_FILTERING_MODES)[number];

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
  readonly name: string;
  /** ID of the scene the game starts with. */
  readonly startSceneId: string;
  readonly settings: ProjectSettings;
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
}

/** A scene layer. Layers are drawn in array order, first at the back. */
export interface Layer {
  readonly id: string;
  readonly name: string;
}

/** A scene's settings, `scenes/<slug>/scene.json`. */
export interface SceneDefinition {
  readonly id: string;
  readonly name: string;
  readonly folder: string;
  /** Scene size, in pixels. */
  readonly width: number;
  readonly height: number;
  /** Background color, `#rrggbb` in lower case. */
  readonly backgroundColor: string;
  readonly layers: readonly Layer[];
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
}

/** Largest game resolution or scene size, in pixels. */
export const MAX_SIZE = 1_000_000;

/**
 * A strict object schema that also rejects arrays, which Valibot's object schemas accept.
 */
function jsonObject<const TEntries extends v.ObjectEntries>(entries: TEntries) {
  return v.pipe(
    v.custom<Record<string, unknown>>(isJsonObject, "Expected a JSON object { … }"),
    v.strictObject(entries),
  );
}

function isJsonObject(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const IdSchema = v.pipe(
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

/** Schema of `fennec.json`. */
export const ProjectManifestSchema: v.GenericSchema<unknown, ProjectManifest> = jsonObject({
  // Loading checks the version and migrates first (docs/adr/0039); here it only has to be valid.
  formatVersion: v.pipe(v.number(), v.integer(), v.minValue(1)),
  name: LabelSchema,
  startSceneId: IdSchema,
  settings: jsonObject({
    width: sizeSchema(16_384),
    height: sizeSchema(16_384),
    textureFiltering: v.picklist(
      TEXTURE_FILTERING_MODES,
      `Expected one of: ${TEXTURE_FILTERING_MODES.join(", ")}`,
    ),
  }),
});

/** Schema of an object file. */
export const ObjectDefinitionSchema: v.GenericSchema<unknown, ObjectDefinition> = jsonObject({
  id: IdSchema,
  name: NameSchema,
  folder: FolderSchema,
  type: v.pipe(
    v.string(),
    v.regex(
      /^[a-z][a-z0-9-]*(?:\.[a-z][a-z0-9-]*)+$/,
      'Expected a plugin type such as "fennec.active": lower-case words separated by dots',
    ),
  ),
  properties: PropertiesSchema,
});

/** Schema of `scene.json`. */
export const SceneDefinitionSchema: v.GenericSchema<unknown, SceneDefinition> = jsonObject({
  id: IdSchema,
  name: NameSchema,
  folder: FolderSchema,
  width: sizeSchema(MAX_SIZE),
  height: sizeSchema(MAX_SIZE),
  backgroundColor: v.pipe(
    v.string(),
    v.regex(
      /^#[0-9a-f]{6}$/,
      'Expected a color such as "#1a2b3c": "#" and six lower-case hex digits',
    ),
  ),
  layers: v.pipe(
    v.array(jsonObject({ id: IdSchema, name: LabelSchema })),
    v.minLength(1, "A scene needs at least one layer"),
  ),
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
export const InstanceSchema: v.GenericSchema<unknown, Instance> = jsonObject({
  id: IdSchema,
  objectId: IdSchema,
  layerId: IdSchema,
  x: CoordinateSchema,
  y: CoordinateSchema,
});
