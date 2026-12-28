/** The window that plays a scene, in an isolated page (docs/adr/0076). */
import { toPrintable } from "@fennec-wge/format";
import { createSignal, onSettled, Show, untrack } from "solid-js";
import { IconButton } from "./icon.tsx";
import { type PlayGame, readPlayMessage } from "./play-message.ts";

/** How long the page of the game may take to say it is ready, once loaded. */
const READY_DELAY = 5000;

export function PlayDialog(props: { readonly game: PlayGame; readonly onClose: () => void }) {
  const { game } = untrack(() => props);
  const name = game.project.scenes.find(({ definition }) => definition.id === game.sceneId)
    ?.definition.name;
  let dialog: HTMLDialogElement | undefined;
  let title: HTMLElement | undefined;
  let frame: HTMLIFrameElement | undefined;
  /** The frame that got the game: a page gets it once, whatever it asks. */
  let served: HTMLIFrameElement | undefined;
  /** Each start has its own page: nothing is left of the game before. */
  const [run, setRun] = createSignal(1);
  const [state, setState] = createSignal<"starting" | "running" | "stopped">("starting");
  const [reason, setReason] = createSignal("");

  const showStop = (why: string) => {
    setState("stopped");
    setReason(why.split("\n").map(toPrintable).join("\n"));
    // The game no longer needs the keyboard. Not a button: a key still held would act on it.
    title?.focus();
  };

  /** Says so when the page of the game cannot even start. */
  const onLoad = (loaded: HTMLIFrameElement) => {
    setTimeout(() => {
      if (frame === loaded && served !== loaded && state() === "starting") {
        showStop("its page did not load");
      }
    }, READY_DELAY);
  };

  onSettled(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (frame === undefined || event.source !== frame.contentWindow) return;
      const message = readPlayMessage(event.data);
      if (message?.type === "ready" && served !== frame) {
        served = frame;
        // An isolated page has no origin to name; only this frame gets the message.
        frame.contentWindow?.postMessage(game, "*");
      } else if (message?.type === "running" && state() === "starting") {
        setState("running");
        frame.focus();
      } else if (message?.type === "stopped" && state() !== "stopped") {
        showStop(message.reason);
      }
    };
    window.addEventListener("message", onMessage);
    dialog?.showModal();
    return () => {
      frame = undefined;
      window.removeEventListener("message", onMessage);
    };
  });

  const restart = () => {
    setState("starting");
    setReason("");
    setRun((count) => count + 1);
  };

  return (
    <dialog
      class="play"
      aria-labelledby="dialog-title"
      ref={(element) => {
        dialog = element;
      }}
      onClose={() => props.onClose()}
    >
      <header>
        <h2
          id="dialog-title"
          // First, not a button: Enter may still be held after it pressed Play.
          tabindex={-1}
          autofocus
          ref={(element) => {
            title = element;
          }}
        >
          Playing {name}
        </h2>
        <p role="status">
          {state() === "starting" ? "Starting" : state() === "running" ? "Running" : "Stopped"}
        </p>
        <IconButton icon="rotate-ccw" label="Restart" showLabel onClick={restart} />
        <IconButton
          icon="square"
          label="Stop"
          showLabel
          class="primary"
          onClick={() => dialog?.close()}
        />
      </header>
      <p role="alert" class="error">
        {reason() === "" ? "" : `The game stopped: ${reason()}`}
      </p>
      <Show when={run()} keyed>
        {(_run) => (
          <iframe
            title={`Game: ${name}`}
            // Without allow-same-origin: the page gets no origin, so nothing of the editor.
            sandbox="allow-scripts"
            src={`${import.meta.env.BASE_URL}play.html`}
            onLoad={(event) => onLoad(event.currentTarget)}
            ref={(element) => {
              frame = element;
            }}
          />
        )}
      </Show>
    </dialog>
  );
}
