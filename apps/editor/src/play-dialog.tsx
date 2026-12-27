/** The window that plays a scene, in an isolated page (docs/adr/0076). */
import { toPrintable } from "@fennec-wge/format";
import { createSignal, onSettled, Show, untrack } from "solid-js";
import { type PlayGame, readPlayMessage } from "./play-message.ts";

export function PlayDialog(props: { readonly game: PlayGame; readonly onClose: () => void }) {
  const { game } = untrack(() => props);
  const name = game.project.scenes.find(({ definition }) => definition.id === game.sceneId)
    ?.definition.name;
  let dialog: HTMLDialogElement | undefined;
  let frame: HTMLIFrameElement | undefined;
  /** Each start has its own page: nothing is left of the game before. */
  const [run, setRun] = createSignal(1);
  const [state, setState] = createSignal<"starting" | "running" | "stopped">("starting");
  const [reason, setReason] = createSignal("");

  onSettled(() => {
    const onMessage = (event: MessageEvent<unknown>) => {
      if (frame === undefined || event.source !== frame.contentWindow) return;
      const message = readPlayMessage(event.data);
      if (message?.type === "ready") {
        // An isolated page has no origin to name; only this frame gets the message.
        frame.contentWindow?.postMessage(game, "*");
      } else if (message?.type === "running") {
        setState("running");
        frame.focus();
      } else if (message?.type === "stopped") {
        setState("stopped");
        setReason(message.reason.split("\n").map(toPrintable).join("\n"));
      }
    };
    window.addEventListener("message", onMessage);
    dialog?.showModal();
    return () => window.removeEventListener("message", onMessage);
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
        <h2 id="dialog-title">Playing {name}</h2>
        <p role="status">
          {state() === "starting" ? "Starting" : state() === "running" ? "Running" : "Stopped"}
        </p>
        <button type="button" onClick={restart}>
          Restart
        </button>
        <button type="button" class="primary" onClick={() => dialog?.close()}>
          Stop
        </button>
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
            ref={(element) => {
              frame = element;
            }}
          />
        )}
      </Show>
    </dialog>
  );
}
