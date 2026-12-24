/**
 * One view of the render demo: the demo project, drawn with the graphics API that the
 * frame's `backend` query parameter names (`webgpu` or `webgl2`). The page's `scene`
 * parameter picks the scene: `cliffs`, or the desert by default. With `replay=<name>`, the
 * view plays that replay of the project instead of the keyboard; with `record`, it records
 * the session for the page's download button (docs/adr/0065).
 *
 * Each view runs in its own frame because PixiJS keeps some state per module (its default
 * batch shader), sized for the first renderer made: a WebGL2 and a WebGPU renderer cannot
 * share one document. An exported game has one renderer, so only this demo meets it. The
 * view listens to the keyboard of the page around it, so one keyboard drives both games.
 * Its state is written on its `[data-view]` element in that page, for the end-to-end test.
 */
import {
  formatProblem,
  hasErrors,
  loadProject,
  type Project,
  toCanonicalJson,
} from "@fennec-wge/format";
import { CORE_BEHAVIOR_TYPES, CORE_OBJECT_TYPES, PlatformState } from "@fennec-wge/plugins-core";
import { type BackendName, Renderer } from "@fennec-wge/renderer";
import { BackendUnavailableError, createPixiBackend } from "@fennec-wge/renderer/pixi";
import {
  checkObjectProperties,
  type EventSystemFactory,
  gameVariablesEntity,
  type InputEvent,
  Position,
  ReplayRecorder,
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

async function loadDemo(): Promise<Project> {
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

  const asked = pageParameters();
  const replayName = asked.get("replay");
  const replay = data.replays?.find((candidate) => candidate.name === replayName);
  if (replayName !== null && replay === undefined) {
    throw new Error(`The demo project has no replay named ${replayName} in replays/`);
  }
  const scene = data.scenes.find((candidate) =>
    replay === undefined
      ? candidate.definition.name === (asked.get("scene") === "cliffs" ? "Cliffs" : "Desert")
      : candidate.definition.id === replay.sceneId,
  );
  if (scene === undefined) throw new Error("The demo project has no such scene");
  const cliffs = scene.definition.name === "Cliffs";
  const sceneId = scene.definition.id;
  const seed = replay?.seed ?? 1;
  const events: EventSystemFactory = cliffs ? createCliffsEvents : createDesertEvents;
  const game = createDemoGame(data, events, { sceneId, seed });
  const renderer = new Renderer({ game, data, backend });
  const fennecId = data.objects.find(
    (object) => object.name === (cliffs ? "Climber" : "Fennec"),
  )?.id;
  const fennec = game.world
    .query(SceneInstance)
    .find((entity) => game.world.get(entity, SceneInstance)?.objectId === fennecId);
  const sceneHolder = sceneEntity(game.world);
  const resize = (): void => {
    renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  };
  window.addEventListener("resize", resize);
  resize();
  view.dataset["backend"] = renderer.backendName;
  const api = renderer.backendName === "webgpu" ? "WebGPU" : "WebGL2";
  show("running", `Running with ${api}.`);

  // A replay's events play instead of the keyboard; its last tick checks the state hash.
  const recorder = asked.has("record") ? new ReplayRecorder(game, { seed, sceneId }) : undefined;
  const onStep = (stepEvents: readonly InputEvent[]): void => {
    recorder?.record(stepEvents);
    if (replay === undefined || game.tick !== replay.ticks) return;
    const same = game.hash() === replay.hash;
    view.dataset["replay"] = same ? "match" : "differ";
    show(
      "running",
      `Replay ${replay.name} ended with ${same ? "the same" : "another"} state hash, with ${api}.`,
    );
  };
  if (replay !== undefined) show("running", `Playing replay ${replay.name} with ${api}.`);
  if (recorder !== undefined)
    show("running", `Recording with ${api}: play, then stop and download.`);

  let frames = 0;
  const host = startBrowserHost({
    game,
    // The page's keyboard, so that both views walk together. Same origin, so allowed.
    window: window.parent,
    onStep,
    ...(replay === undefined
      ? {}
      : { inputs: new Map(replay.inputs.map((input) => [input.tick, input.events])) }),
    onTick: () => renderer.capture(),
    onFrame: (alpha) => {
      renderer.draw(alpha);
      frames++;
      view.dataset["frames"] = String(frames);
      if (sceneHolder !== undefined) {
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

  // Every running view stops; the first one to hear the click saves the file.
  const button = window.parent.document.querySelector<HTMLButtonElement>("#download");
  button?.addEventListener("click", () => {
    if (recorder === undefined || game.tick === 0) return;
    host.stop();
    show("stopped", `Recording stopped after ${game.tick} ticks.`);
    if (button.dataset["saved"] !== undefined) return;
    button.dataset["saved"] = preference;
    const text = toCanonicalJson(recorder.finish());
    const link = window.parent.document.createElement("a");
    link.href = URL.createObjectURL(new Blob([text], { type: "application/json" }));
    link.download = `${replayFileName(scene.definition.name)}.replay.json`;
    link.click();
  });
}

/** A replay name made from a scene name: lower-case words joined by hyphens. */
function replayFileName(sceneName: string): string {
  const words = sceneName.toLowerCase().match(/[a-z0-9]+/g);
  return words === null ? "replay" : words.join("-");
}

/** The query parameters of the page around the views, such as `scene=cliffs`. */
function pageParameters(): URLSearchParams {
  return new URLSearchParams(window.parent.location.search);
}

/**
 * The views the page asks for, as in `index.html?views=webgl2`; every view by default. CI
 * uses it: its software WebGPU is too slow to test, and its errors would reach the page.
 */
function viewsAsked(): string[] | undefined {
  const views = pageParameters().get("views");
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
