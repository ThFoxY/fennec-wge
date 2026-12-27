/**
 * The page that plays a game for the editor (docs/adr/0076), in a frame of its own. It runs code
 * made from the project, so it must have no access to the editor: `public/play.html` forbids it
 * everything but its own files, and it plays nothing outside an isolated frame.
 */
import {
  CORE_BEHAVIOR_TYPES,
  CORE_EVENT_PROVIDERS,
  CORE_OBJECT_TYPES,
} from "@fennec-wge/plugins-core";
import { Renderer } from "@fennec-wge/renderer";
import { createPixiBackend } from "@fennec-wge/renderer/pixi";
import {
  createGame,
  type EventSystemFactory,
  type HostWindow,
  startBrowserHost,
} from "@fennec-wge/runtime";
import type { PlayGame, PlayMessage } from "./play-message.ts";

// An isolated page has no origin: there is none to name.
const tell = (message: PlayMessage) => window.parent.postMessage(message, "*");

const stop = (error: unknown) => {
  tell({ type: "stopped", reason: error instanceof Error ? error.message : String(error) });
};

/** Loads the events. The module imports nothing. */
async function loadEvents(code: string): Promise<EventSystemFactory> {
  const url = URL.createObjectURL(new Blob([code], { type: "text/javascript" }));
  try {
    const module: { readonly createEventSystem: EventSystemFactory } = await import(
      /* @vite-ignore */ url
    );
    return module.createEventSystem;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** This window, except that an error in a frame of the game is told to the editor. */
const hostWindow: HostWindow = {
  document,
  requestAnimationFrame: (callback) =>
    window.requestAnimationFrame((time) => {
      try {
        callback(time);
      } catch (error) {
        stop(error);
      }
    }),
  cancelAnimationFrame: (handle) => window.cancelAnimationFrame(handle),
  addEventListener: (type, listener) => window.addEventListener(type, listener as () => void),
  removeEventListener: (type, listener) => window.removeEventListener(type, listener as () => void),
};

/** Tells about an error that nothing else catches, such as one of the renderer. */
window.addEventListener("error", ({ error, message }) => stop(error ?? message));
window.addEventListener("unhandledrejection", ({ reason }) => stop(reason));

async function play({ project, sceneId, images, events }: PlayGame): Promise<void> {
  const urls = new Map([...images].map(([path, blob]) => [path, URL.createObjectURL(blob)]));
  const canvas = document.body.appendChild(document.createElement("canvas"));
  canvas.style.display = "block";
  const backend = await createPixiBackend({
    canvas,
    data: project,
    imageUrl: (path) => urls.get(path) ?? "",
  });
  for (const url of urls.values()) URL.revokeObjectURL(url);
  const game = createGame({
    data: project,
    objectTypes: CORE_OBJECT_TYPES,
    behaviorTypes: CORE_BEHAVIOR_TYPES,
    providers: CORE_EVENT_PROVIDERS,
    // Each game has its own chance, unlike a replay.
    seed: crypto.getRandomValues(new Uint32Array(1))[0] ?? 0,
    sceneId,
    ...(events === undefined ? {} : { events: await loadEvents(events) }),
  });
  const renderer = new Renderer({ game, data: project, backend });
  const resize = () =>
    renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio);
  window.addEventListener("resize", resize);
  resize();
  let isDrawn = false;
  startBrowserHost({
    game,
    window: hostWindow,
    onTick: () => renderer.capture(),
    onFrame: (alpha) => {
      renderer.draw(alpha);
      if (!isDrawn) tell({ type: "running" });
      isDrawn = true;
    },
  });
}

// With an origin, this page would run the code it is sent with the rights of the editor: another
// site could put it in a frame, and send its own.
if (window.origin === "null" && window.parent !== window) {
  // Here, so that the page has one file to load.
  Object.assign(document.body.style, { margin: "0", overflow: "hidden", background: "#000" });
  const onMessage = (event: MessageEvent<PlayGame>) => {
    if (event.source !== window.parent) return;
    window.removeEventListener("message", onMessage);
    play(event.data).catch(stop);
  };
  window.addEventListener("message", onMessage);
  tell({ type: "ready" });
} else {
  document.body.textContent = "This page plays games inside the Fennec editor only.";
}
