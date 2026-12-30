/** An event sheet as its file has it, to read or to copy. */
import { For } from "solid-js";
import { toVisible } from "./event-tree.ts";

const FIRST_WORDS =
  /^(\s*)(#.*|(?:disabled )?(?:event|section)\b|function\b|(?:when|or|xor)\b(?: not\b)?|do\b|for each\b|return\b)?(.*)$/;
const STRINGS = /("(?:\\.|[^"\\])*")/;

/** The text of a sheet, with the number of each line. */
export function EventText(props: { readonly text: string }) {
  return (
    <pre class="event-text">
      <For each={props.text.replace(/\n$/, "").split("\n")} keyed={false}>
        {(line) => {
          const parts = () => {
            const [, space = "", first = "", rest = ""] = FIRST_WORDS.exec(line()) ?? [];
            return [
              { style: "", text: space },
              { style: first.startsWith("#") ? "remark" : "keyword", text: first },
              ...rest
                .split(STRINGS)
                .map((text, index) => ({ style: index % 2 === 1 ? "string" : "", text })),
            ];
          };
          return (
            <span class="text-line">
              <For each={parts()} keyed={false}>
                {(part) => <span class={part().style}>{toVisible(part().text)}</span>}
              </For>
              {"\n"}
            </span>
          );
        }}
      </For>
    </pre>
  );
}
