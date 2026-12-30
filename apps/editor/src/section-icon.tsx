/** The icons of the sections of events (docs/adr/0078), which a file names. */
import { SECTION_ICONS } from "@fennec-wge/compiler";
import { Show } from "solid-js";

const FILES = import.meta.glob<string>("./icons/*.svg", {
  query: "?raw",
  import: "default",
  eager: true,
});
const ICONS: ReadonlyMap<string, string> = new Map(
  SECTION_ICONS.map((name) => [name, FILES[`./icons/${name}.svg`] ?? ""]),
);

/** The icon of a section; nothing for a name Fennec does not know. */
export function SectionIcon(props: { readonly name: string | undefined }) {
  return (
    <Show when={ICONS.get(props.name ?? "")}>
      {/* The files of this app, not text of a project. */}
      {(svg) => <span class="icon" aria-hidden="true" innerHTML={svg()} />}
    </Show>
  );
}
