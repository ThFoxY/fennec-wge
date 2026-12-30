/**
 * What Fennec reads in a project folder and how it checks it with the built-in plugins.
 * Shared by the CLI and the editor, as `@fennec-wge/cli/project-rules`: nothing here
 * touches the disk or Node.js, so it also runs in a browser (docs/adr/0067).
 */
import { compileEventSheet, createEventsCheck, type EventPlugins } from "@fennec-wge/compiler";
import {
  ASSETS_FOLDER,
  type EventsCheck,
  FOLDERS_FOLDER,
  GENERATED_FILES,
  MANIFEST_PATH,
  MAX_FOLDER_LEVELS,
  MAX_JSON_LENGTH,
  type Project,
  type PropertiesCheck,
  REPLAYS_FOLDER,
  SHARED_FUNCTIONS_PATH,
  scenePaths,
} from "@fennec-wge/format";
import {
  CORE_BEHAVIOR_TYPES,
  CORE_EVENT_PROVIDERS,
  CORE_OBJECT_TYPES,
} from "@fennec-wge/plugins-core";
import { checkObjectProperties } from "@fennec-wge/runtime";

/** Limits that keep a huge or hostile project from hanging the CLI or using all memory. */
export interface ReadLimits {
  /** Most files and folders listed in the whole project. */
  readonly maxEntries: number;
  /** Largest project file read, in bytes. */
  readonly maxFileSize: number;
  /** Most bytes read from all project files together. */
  readonly maxTotalSize: number;
}

/** The limits `fennec` uses: 100,000 entries, 32 MiB per file (the parser's limit), 256 MiB. */
export const DEFAULT_READ_LIMITS: ReadLimits = {
  maxEntries: 100_000,
  maxFileSize: MAX_JSON_LENGTH,
  maxTotalSize: 256 * 1024 * 1024,
};

/** How many folder levels `assets/` may have, counting `assets/` itself. */
export const MAX_ASSET_LEVELS = 16;

/** Folders that hold project files, and how many folder levels each may have. */
export const PROJECT_FOLDERS: ReadonlyMap<string, number> = new Map([
  ["objects", 1],
  [FOLDERS_FOLDER, MAX_FOLDER_LEVELS],
  ["scenes", 2],
  [REPLAYS_FOLDER, 1],
  [ASSETS_FOLDER, MAX_ASSET_LEVELS],
]);

/** Every name Fennec reads at the top of a project folder. */
export const TOP_LEVEL_NAMES: readonly string[] = [
  MANIFEST_PATH,
  SHARED_FUNCTIONS_PATH,
  ...GENERATED_FILES,
  ...PROJECT_FOLDERS.keys(),
];

/** Prefix of the built-in object and behavior types, which all come with the CLI. */
const BUILT_IN_PREFIX = "fennec.";

/**
 * Checks object and behavior properties with the built-in plugins; other types are not
 * checked yet. A type in the built-in namespace that no built-in has is a typo, reported
 * here rather than when the game starts.
 */
export const checkProperties: PropertiesCheck = (object, images) => {
  const known = CORE_OBJECT_TYPES.some((objectType) => objectType.type === object.type);
  if (!known && object.type.startsWith(BUILT_IN_PREFIX)) {
    const names = CORE_OBJECT_TYPES.map((objectType) => objectType.type).join(", ");
    return [
      {
        path: [],
        code: "invalid-value",
        message: `There is no built-in object type "${object.type}". The built-in types are ${names}`,
      },
    ];
  }
  const typos = (object.behaviors ?? []).flatMap((behavior, index) =>
    behavior.type.startsWith(BUILT_IN_PREFIX) &&
    !CORE_BEHAVIOR_TYPES.some((behaviorType) => behaviorType.type === behavior.type)
      ? [
          {
            path: [],
            behavior: index,
            code: "invalid-value" as const,
            message: `There is no built-in behavior type "${behavior.type}". The built-in types are ${CORE_BEHAVIOR_TYPES.map((behaviorType) => behaviorType.type).join(", ")}`,
          },
        ]
      : [],
  );
  return [
    ...typos,
    ...checkObjectProperties(CORE_OBJECT_TYPES, object, images, CORE_BEHAVIOR_TYPES),
  ];
};

/** The built-in objects, behaviors and providers, which event sheets may use. */
export const EVENT_PLUGINS = {
  objectTypes: CORE_OBJECT_TYPES,
  providers: CORE_EVENT_PROVIDERS,
  behaviorTypes: CORE_BEHAVIOR_TYPES,
} satisfies EventPlugins;

/** Checks event sheets with the built-in objects and providers (docs/adr/0055). */
export const checkEvents: EventsCheck = createEventsCheck(EVENT_PLUGINS);

/**
 * Compiles the event sheet of a scene to a JavaScript module that imports nothing, for
 * `fennec test` and the editor's Play button (docs/adr/0076). Undefined when the scene has no
 * events. Throws an error with the first mistake.
 */
export function compileScene(project: Project, sceneId: string): string | undefined {
  const scene = project.scenes.find(({ definition }) => definition.id === sceneId);
  if (scene?.events === undefined) return undefined;
  const path = scenePaths(scene.definition.name).events;
  const { code, issues } = compileEventSheet(scene.events, {
    ...EVENT_PLUGINS,
    path,
    language: "javascript",
    ...(project.functions === undefined
      ? {}
      : { functions: { path: SHARED_FUNCTIONS_PATH, text: project.functions } }),
    objects: project.objects,
    gameVariables: project.manifest.variables,
    sceneVariables: scene.definition.variables,
  });
  if (code === undefined) {
    throw new Error(`${path} does not compile: ${issues[0]?.message ?? "unknown mistake"}`);
  }
  return code;
}

/** Tells whether a name at the top of a folder is one Fennec reads, or one in the wrong case. */
export function isProjectName(name: string): boolean {
  const lowerCase = name.toLowerCase();
  return TOP_LEVEL_NAMES.some((expected) => expected.toLowerCase() === lowerCase);
}
