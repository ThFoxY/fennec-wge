/** A part of a panel, which folds. */
import { type Element, Show } from "solid-js";
import { Icon, type IconName } from "./icon.tsx";

/** Settings or lines of the same kind. */
export function Section(props: {
  readonly icon: IconName;
  readonly title: string;
  /** How many things it holds, beside its title. */
  readonly count?: number;
  readonly children: Element;
}) {
  return (
    <details class="section" open>
      <summary>
        <Icon name={props.icon} />
        <h3>{props.title}</h3>
        <span class="detail">
          <Show when={props.count !== undefined}>{props.count}</Show>
        </span>
        <Icon name="chevron-right" />
      </summary>
      <div class="fields">{props.children}</div>
    </details>
  );
}
