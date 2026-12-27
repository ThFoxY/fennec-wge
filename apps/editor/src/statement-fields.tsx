/** The menus that say what a condition or an action does, and the fields of its values. */
import type { FunctionDeclarationNode } from "@fennec-wge/compiler";
import { For, Show, untrack } from "solid-js";
import {
  firstValue,
  type LineDraft,
  parametersOf,
  type Statement,
  type ValueDraft,
} from "./event-line.ts";
import { membersOf, menuOf, ownersOf, type SheetContext, variablesOf } from "./event-members.ts";
import { FormulaField, ValueField } from "./value-field.tsx";

/** What is not an object or a built-in, in the first menu. */
const OTHERS = {
  "#comparison": "Compare values",
  "#assignment": "Change a variable",
  "#function": "Call a function",
  "#return": "End the function",
} as const;

const COMPARISONS = {
  "=": "is equal to",
  "!=": "is not equal to",
  "<": "is less than",
  "<=": "is at most",
  ">": "is more than",
  ">=": "is at least",
  "": "is true",
} as const;

const ASSIGNMENTS = { "=": "becomes", "+=": "grows by", "-=": "goes down by" } as const;

/** The option of the first menu a statement is under. */
export const subjectOf = (statement: Statement): string =>
  statement.kind === "member" ? statement.owner : `#${statement.kind}`;

export function Options(props: {
  readonly of: Readonly<Record<string, string>>;
  readonly value: string;
}) {
  return (
    <For each={Object.entries(props.of)}>
      {([value, label]) => (
        <option value={value} selected={value === props.value}>
          {label}
        </option>
      )}
    </For>
  );
}

export function StatementFields(props: {
  readonly statement: Statement;
  readonly keyword: LineDraft["keyword"];
  /** The function the line is in, if any. */
  readonly inFunction: FunctionDeclarationNode | undefined;
  readonly context: SheetContext;
  readonly onChange: (statement: Statement) => void;
}) {
  // The dialog these are in is made anew for each line.
  const { context, inFunction, isAction } = untrack(() => ({
    context: props.context,
    inFunction: props.inFunction,
    isAction: props.keyword === "do",
  }));
  const kind = isAction ? "action" : "condition";
  const set = (next: Statement) => props.onChange(next);
  /** Chooses a member or a function, whose fields start again. */
  const start = (next: Statement) => {
    const owner = next.kind === "member" ? next.owner : undefined;
    const values = parametersOf(next, props.keyword, context).map((parameter) =>
      firstValue(parameter, owner, context),
    );
    set(next.kind === "member" || next.kind === "function" ? { ...next, values } : next);
  };

  const variables = variablesOf(context);
  const functions = context.functions;
  const [firstVariable] = variables.keys();
  const firstOf = (target: string): ValueDraft =>
    variables.get(target) === "string"
      ? { isCalculated: false, text: "" }
      : { isCalculated: true, text: variables.get(target) === "boolean" ? "true" : "1" };
  const chooseSubject = (subject: string) => {
    switch (subject) {
      case "#comparison":
        return set({ kind: "comparison", left: firstVariable ?? "0", operator: "=", right: "0" });
      case "#assignment": {
        const target = firstVariable ?? "";
        return set({ kind: "assignment", target, operator: "=", value: firstOf(target) });
      }
      case "#function":
        return start({ kind: "function", name: functions[0]?.name ?? "", values: [] });
      case "#return":
        return set({ kind: "return", value: "" });
      default:
        return set({ kind: "member", owner: subject, member: "", values: [] });
    }
  };
  const others = Object.fromEntries(
    Object.entries(OTHERS).filter(([key]) => {
      if (key === "#comparison") return !isAction;
      if (key === "#assignment") return isAction && variables.size > 0;
      if (key === "#function") return isAction && functions.length > 0;
      return isAction && inFunction !== undefined;
    }),
  );
  const owners = [...ownersOf(context, kind)];
  /** The object chosen: it stays in the menu, however long. */
  const chosenOwner = () => {
    const now = props.statement;
    return now.kind === "member" && !builtIns.includes(now.owner) ? now.owner : "";
  };
  const builtIns = context.providers
    .map(({ name }) => name)
    .filter((name) => membersOf(context, name, kind).length > 0);

  /** The fields of the values a condition, an action or a function takes. */
  const Values = (values: { readonly name: string; readonly of: readonly ValueDraft[] }) => {
    const owner = () => {
      const now = props.statement;
      return now.kind === "member" ? now.owner : undefined;
    };
    return (
      <Show when={values.name} keyed>
        <For each={parametersOf(props.statement, props.keyword, context)} keyed={false}>
          {(parameter, index) => (
            <ValueField
              parameter={parameter()}
              owner={context.objects.find(({ name }) => name === owner())}
              isKey={owner() === "Keyboard"}
              context={context}
              value={values.of[index] ?? firstValue(parameter(), owner(), context)}
              onChange={(value) => {
                const now = props.statement;
                if (now.kind !== "member" && now.kind !== "function") return;
                set({ ...now, values: now.values.toSpliced(index, 1, value) });
              }}
            />
          )}
        </For>
      </Show>
    );
  };

  const of = <Kind extends Statement["kind"]>(wanted: Kind) =>
    props.statement.kind === wanted
      ? (props.statement as Extract<Statement, { kind: Kind }>)
      : undefined;

  return (
    <>
      <label>
        {isAction ? "What acts" : "What to test"}
        <select required onChange={(event) => chooseSubject(event.currentTarget.value)}>
          <option value="" selected={subjectOf(props.statement) === ""}>
            Choose…
          </option>
          <For
            each={[
              { group: "Objects", names: menuOf(owners, chosenOwner()) },
              { group: "Built-in", names: builtIns },
            ].filter(({ names }) => names.length > 0)}
          >
            {({ group, names }) => (
              <optgroup label={group}>
                <For each={names}>
                  {(name) => (
                    <option value={name} selected={name === subjectOf(props.statement)}>
                      {name}
                    </option>
                  )}
                </For>
              </optgroup>
            )}
          </For>
          <optgroup label="Others">
            <Options of={others} value={subjectOf(props.statement)} />
          </optgroup>
        </select>
      </label>
      <Show when={props.statement.kind === "member" && of("member")?.owner !== "" && of("member")}>
        {(now) => (
          <>
            <label>
              {isAction ? "Action" : "Condition"}
              <select
                required
                aria-describedby="member-description"
                onChange={(event) => start({ ...now(), member: event.currentTarget.value })}
              >
                <option value="" selected={now().member === ""}>
                  Choose…
                </option>
                <For each={membersOf(context, now().owner, kind)}>
                  {({ name }) => (
                    <option value={name} selected={name === now().member}>
                      {name}
                    </option>
                  )}
                </For>
              </select>
            </label>
            <p id="member-description" class="hint">
              {
                membersOf(context, now().owner, kind).find(({ name }) => name === now().member)
                  ?.info.description
              }
            </p>
            <Values name={`${now().owner}.${now().member}`} of={now().values} />
          </>
        )}
      </Show>
      <Show when={of("comparison")}>
        {(now) => (
          <>
            <FormulaField
              label="Value"
              value={now().left}
              onChange={(left) => set({ ...now(), left })}
            />
            <label>
              Comparison
              <select onChange={(event) => set({ ...now(), operator: event.currentTarget.value })}>
                <Options of={COMPARISONS} value={now().operator} />
              </select>
            </label>
            <Show when={now().operator !== ""}>
              <FormulaField
                label="Compared with"
                value={now().right}
                onChange={(right) => set({ ...now(), right })}
              />
            </Show>
            <p class="hint">
              Write numbers as they are, texts in quotes, or choose a variable or value below.
            </p>
          </>
        )}
      </Show>
      <Show when={of("assignment")}>
        {(now) => (
          <>
            <label>
              Variable
              <select
                onChange={(event) => {
                  const target = event.currentTarget.value;
                  set({ kind: "assignment", target, operator: "=", value: firstOf(target) });
                }}
              >
                <For each={menuOf(variables.keys(), now().target)}>
                  {(name) => (
                    <option value={name} selected={name === now().target}>
                      {name}
                    </option>
                  )}
                </For>
              </select>
            </label>
            <label>
              Change
              <select onChange={(event) => set({ ...now(), operator: event.currentTarget.value })}>
                <Options
                  of={Object.fromEntries(
                    Object.entries(ASSIGNMENTS).filter(([operator]) => {
                      const type = variables.get(now().target);
                      return (
                        operator === "=" ||
                        type === "number" ||
                        (operator === "+=" && type === "string")
                      );
                    }),
                  )}
                  value={now().operator}
                />
              </select>
            </label>
            <Show when={now().target} keyed>
              {(target) => (
                <ValueField
                  parameter={{
                    name: "Value",
                    type: variables.get(target) ?? "number",
                    description: "",
                  }}
                  owner={undefined}
                  context={context}
                  value={now().value}
                  onChange={(value) => set({ ...now(), value })}
                />
              )}
            </Show>
          </>
        )}
      </Show>
      <Show when={of("function")}>
        {(now) => (
          <>
            <label>
              Function
              <select
                onChange={(event) =>
                  start({ kind: "function", name: event.currentTarget.value, values: [] })
                }
              >
                <For each={functions}>
                  {({ name }) => (
                    <option value={name} selected={name === now().name}>
                      {name}
                    </option>
                  )}
                </For>
              </select>
            </label>
            <Values name={now().name} of={now().values} />
          </>
        )}
      </Show>
      <Show when={inFunction?.returns !== undefined && of("return")}>
        {(now) => (
          <FormulaField
            label="Value it gives"
            value={now().value}
            onChange={(value) => set({ kind: "return", value })}
          />
        )}
      </Show>
    </>
  );
}
