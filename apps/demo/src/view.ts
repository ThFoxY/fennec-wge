/**
 * One view of the render demo: the demo project, drawn with the graphics API that the
 * frame's `backend` query parameter names (`webgpu` or `webgl2`). The page's `scene`
 * parameter picks the scene: `cliffs`, or the desert by default.
 *
 * Each view runs in its own frame because PixiJS keeps some state per module (its default
 * batch shader), sized for the first renderer made: a WebGL2 and a WebGPU renderer cannot
 * share one document. An exported game has one renderer, so only this demo meets it. The
 * view listens to the keyboard of the page around it, so one keyboard drives both games.
 * Its state is written on its `[data-view]` element in that page, for the end-to-end test.
 */
import { formatProblem, hasErrors, loadProject } from "@fennec-wge/format";
import { CORE_BEHAVIOR_TYPES, CORE_OBJECT_TYPES, PlatformState } from "@fennec-wge/plugins-core";
import { type BackendName, Renderer } from "@fennec-wge/renderer";
import { BackendUnavailableError, createPixiBackend } from "@fennec-wge/renderer/pixi";
import {
  checkObjectProperties,
  type GameData,
  gameVariablesEntity,
  Position,
  SceneInstance,
  Sprite,
  sceneEntity,
  startBrowserHost,
  Variables,
} from "@fennec-wge/runtime";
import { createEventSystem as createCliffsEvents } from "../project/scenes/cliffs/cliffs.events";
import { createEventSystem as createDesertEvents } from "../project/scenes/desert/desert.events";
import { createDemoGame } from "./demo-game.ts";

const PROJECT_PREFIX = "../project/";

// Vite bundles the project: its text files as text, its images as URLs.
const texts = import.meta.glob<string>("../project/**/*.{json,jsonl,events}", {
  query: "?raw",
  import: "default",
  eager: true,
});
const imageUrls = import.meta.glob<string>("../project/assets/**/*.{png,jpg,jpeg,webp}", {
  query: "?url",
  import: "default",
  eager: true,
});

function projectFiles(): Map<string, string> {
  const files = new Map<string, string>();
  for (const [path, text] of Object.entries(texts))
    files.set(path.slice(PROJECT_PREFIX.length), text);
  for (const path of Object.keys(imageUrls)) files.set(path.slice(PROJECT_PREFIX.length), "");
  return files;
}

/** The first bytes of each image, where its size is written, which collisions need. */
async function imageHeaders(): Promise<Map<string, Uint8Array>> {
  const entries = Object.entries(imageUrls).map(async ([path, url]) => {
    const bytes = await (await fetch(url)).arrayBuffer();
    return [path.slice(PROJECT_PREFIX.length), new Uint8Array(bytes)] as const;
  });
  return new Map(await Promise.all(entries));
}

async function loadDemo(): Promise<GameData> {
  const { project, problems } = loadProject(projectFiles(), {
    checkProperties: (object, images) =>
      checkObjectProperties(CORE_OBJECT_TYPES, object, images, CORE_BEHAVIOR_TYPES),
    imageHeaders: await imageHeaders(),
  });
  if (project === undefined || hasErrors(problems)) {
    throw new Error(`The demo project has errors:\n${problems.map(formatProblem).join("\n")}`);
  }
  return project;
}

/** The element in the page around this frame that shows the view's status. */
function viewElement(): HTMLElement {
  const view = window.frameElement?.closest<HTMLElement>("[data-view]");
  if (view === null || view === undefined) {
    throw new Error("Open the demo's index.html: this view only runs inside it");
  }
  return view;
}

async function startView(view: HTMLElement, preference: BackendName): Promise<void> {
  const status = view.querySelector<HTMLElement>(".status");
  if (status === null) throw new Error("The page is missing the view's status line");
  const show = (state: string, message: string): void => {
    view.dataset["status"] = state;
    status.textContent = message;
  };
  try {
    await runView(view, preference, show);
  } catch (error) {
    if (error instanceof BackendUnavailableError) show("unavailable", `${error.message}.`);
    else show("failed", error instanceof Error ? error.message : String(error));
  }
}

async function runView(
  view: HTMLElement,
  preference: BackendName,
  show: (state: string, message: string) => void,
): Promise<void> {
  const data = await loadDemo();
  const canvas = document.createElement("canvas");
  document.body.append(canvas);
  const backend = await createPixiBackend({
    canvas,
    data,
    preference,
    imageUrl: (path) => imageUrls[`${PROJECT_PREFIX}${path}`] ?? path,
  });

  const cliffs = sceneAsked() === "cliffs";
  const sceneId = data.scenes.find(
    (scene) => scene.definition.name === (cliffs ? "Cliffs" : "Desert"),
  )?.definition.id;
  const game = createDemoGame(data, cliffs ? createCliffsEvents : createDesertEvents, {
    ...(sceneId === undefined ? {} : { sceneId }),
  });
  const renderer = new Renderer({ game, data, backend });
  const fennecId = data.objects.find(
    (object) => object.name === (cliffs ? "Climber" : "Fennec"),
  )?.id;
  const fennec = game.world
    .query(SceneInstance)
    .find((entity) => game.world.get(entity, SceneInstance)?.objectId === fennecId);
  const scene = sceneEntity(game.world);
  const resize = (): void => {
    renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  };
  window.addEventListener("resize", resize);
  resize();
  view.dataset["backend"] = renderer.backendName;
  show("running", `Running with ${renderer.backendName === "webgpu" ? "WebGPU" : "WebGL2"}.`);

  let frames = 0;
  startBrowserHost({
    game,
    // The page's keyboard, so that both views walk together. Same origin, so allowed.
    window: window.parent,
    onTick: () => renderer.capture(),
    onFrame: (alpha) => {
      renderer.draw(alpha);
      frames++;
      view.dataset["frames"] = String(frames);
      if (scene !== undefined) {
        const holder = gameVariablesEntity(game.world);
        view.dataset["score"] = String(holder && game.world.get(holder, Variables)?.["score"]);
      }
      if (fennec === undefined) return;
      view.dataset["fennecCell"] = String(game.world.get(fennec, Sprite)?.cell);
      view.dataset["fennecX"] = String(game.world.get(fennec, Position)?.x);
      view.dataset["fennecY"] = String(game.world.get(fennec, Position)?.y);
      const platform = game.world.get(fennec, PlatformState);
      if (platform !== undefined) view.dataset["onFloor"] = String(platform.onFloor);
    },
  });
}

/** The scene the page asks for, as in `index.html?scene=cliffs`. */
function sceneAsked(): string | null {
  return new URLSearchParams(window.parent.location.search).get("scene");
}

/**
 * The views the page asks for, as in `index.html?views=webgl2`; every view by default. CI
 * uses it: its software WebGPU is too slow to test, and its errors would reach the page.
 */
function viewsAsked(): string[] | undefined {
  const views = new URLSearchParams(window.parent.location.search).get("views");
  return views === null ? undefined : views.split(",");
}

const backend =
  new URLSearchParams(window.location.search).get("backend") === "webgpu" ? "webgpu" : "webgl2";
const asked = viewsAsked();
if (asked === undefined || asked.includes(backend)) {
  void startView(viewElement(), backend);
} else {
  const view = viewElement();
  view.dataset["status"] = "off";
  const status = view.querySelector(".status");
  if (status !== null) status.textContent = `Not started: this page shows ${asked.join(", ")}.`;
}
