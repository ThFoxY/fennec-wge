/**
 * The Text (`fennec.text`) and Counter (`fennec.counter`) objects: text drawn on screen
 * through the runtime's `Label` component (docs/adr/0058). A Counter keeps a number and
 * shows it.
 */
import {
  defineComponent,
  type Entity,
  type Game,
  type InstanceAction,
  type InstanceValue,
  type JsonValue,
  Label,
  type ObjectType,
} from "@fennec-wge/runtime";
import { numberParameter, stringParameter } from "./parameters.ts";
import {
  INSTANCE_ACTIONS,
  POSITION_ACTIONS,
  POSITION_CONDITIONS,
  POSITION_VALUES,
} from "./position-events.ts";
import { IssueList, type PropertyPath, readNumber, readObject } from "./properties.ts";

/** Largest font size, in game pixels. */
export const MAX_FONT_SIZE = 512;
/** Longest text a Text object starts with, in UTF-16 code units. */
export const MAX_TEXT_LENGTH = 10_000;

const DEFAULT_SIZE = 16;
const DEFAULT_COLOR = "#ffffff";
const COLOR_PATTERN = /^#[0-9a-f]{6}$/;

/** How a text looks: its font size and color. */
export interface TextStyle {
  /** Font size, in game pixels. Default 16. */
  readonly size: number;
  /** `#rrggbb`, lowercase. Default white. */
  readonly color: string;
}

/** Properties of a Text: `{ "text": "Score", "size": 16, "color": "#ffffff" }`, all optional. */
export interface TextProperties extends TextStyle {
  /** The text every new instance shows. Default empty. */
  readonly text: string;
}

/** Properties of a Counter: `{ "value": 0, "size": 16, "color": "#ffffff" }`, all optional. */
export interface CounterProperties extends TextStyle {
  /** The number every new instance starts with. Default 0. */
  readonly value: number;
}

/** The number a Counter keeps. */
export const CounterValue = defineComponent<{ value: number }>("fennec.counter-value");

/** The Text object type. */
export const TextObject: ObjectType<TextProperties> = {
  type: "fennec.text",
  parse(properties) {
    const issues = new IssueList();
    const root = readObject(properties, [], { text: false, size: false, color: false }, issues);
    if (root === undefined) return { ok: false, issues: issues.issues };
    const text = readText(root["text"], ["text"], issues);
    const style = readStyle(root, issues);
    if (issues.issues.length > 0 || text === undefined || style === undefined) {
      return { ok: false, issues: issues.issues };
    }
    return { ok: true, properties: { text, ...style } };
  },
  create(world, entity, properties) {
    world.add(entity, Label, {
      text: properties.text,
      size: properties.size,
      color: properties.color,
    });
  },
  conditions: POSITION_CONDITIONS,
  values: {
    ...POSITION_VALUES,
    text: {
      description: "The text shown.",
      parameters: [],
      returns: "string",
      get: (game, entity) => labelOf(game, entity).text,
    },
  } satisfies Record<string, InstanceValue>,
  actions: {
    ...POSITION_ACTIONS,
    ...INSTANCE_ACTIONS,
    setText: {
      description: "Shows another text.",
      parameters: [stringParameter("text", "The text to show.")],
      run: (game, entity, [text]) => {
        labelOf(game, entity).text = text as string;
      },
    },
  } satisfies Record<string, InstanceAction>,
};

/** The Counter object type. */
export const CounterObject: ObjectType<CounterProperties> = {
  type: "fennec.counter",
  parse(properties) {
    const issues = new IssueList();
    const root = readObject(properties, [], { value: false, size: false, color: false }, issues);
    if (root === undefined) return { ok: false, issues: issues.issues };
    const value = root["value"] ?? 0;
    if (typeof value !== "number" || !Number.isFinite(value)) {
      issues.invalid(["value"], "Expected a number");
    }
    const style = readStyle(root, issues);
    if (issues.issues.length > 0 || style === undefined) {
      return { ok: false, issues: issues.issues };
    }
    return { ok: true, properties: { value: value as number, ...style } };
  },
  create(world, entity, properties) {
    world.add(entity, CounterValue, { value: properties.value });
    world.add(entity, Label, {
      text: showNumber(properties.value),
      size: properties.size,
      color: properties.color,
    });
  },
  conditions: POSITION_CONDITIONS,
  values: {
    ...POSITION_VALUES,
    value: {
      description: "The counter's number.",
      parameters: [],
      returns: "number",
      get: (game, entity) => counterOf(game, entity).value,
    },
  } satisfies Record<string, InstanceValue>,
  actions: {
    ...POSITION_ACTIONS,
    ...INSTANCE_ACTIONS,
    setValue: {
      description: "Sets the counter's number.",
      parameters: [numberParameter("value", "The new number.")],
      run: (game, entity, [value]) => setCounter(game, entity, value as number),
    },
    add: {
      description: "Adds to the counter's number; a negative amount takes away.",
      parameters: [numberParameter("amount", "The amount to add.")],
      run: (game, entity, [amount]) =>
        setCounter(game, entity, counterOf(game, entity).value + (amount as number)),
    },
  } satisfies Record<string, InstanceAction>,
};

function setCounter(game: Game, entity: Entity, value: number): void {
  // Arithmetic can overflow to an infinity, then give NaN: the counter stays a number.
  const finite = Number.isFinite(value) ? value : 0;
  counterOf(game, entity).value = finite;
  labelOf(game, entity).text = showNumber(finite);
}

/** Shows a number as `str()` does in event sheets, without `-0`. */
function showNumber(value: number): string {
  return String(value === 0 ? 0 : value);
}

function labelOf(game: Game, entity: Entity): { text: string } {
  const label = game.world.get(entity, Label);
  if (label === undefined) throw new Error(`Instance ${entity} has no Label`);
  return label;
}

function counterOf(game: Game, entity: Entity): { value: number } {
  const counter = game.world.get(entity, CounterValue);
  if (counter === undefined) throw new Error(`Instance ${entity} has no CounterValue`);
  return counter;
}

function readText(
  value: JsonValue | undefined,
  path: PropertyPath,
  issues: IssueList,
): string | undefined {
  if (value === undefined) return "";
  if (typeof value !== "string" || value.length > MAX_TEXT_LENGTH) {
    return issues.invalid(path, `Expected a text of at most ${MAX_TEXT_LENGTH} characters`);
  }
  return value;
}

function readStyle(
  root: Readonly<Record<string, JsonValue>>,
  issues: IssueList,
): TextStyle | undefined {
  const size =
    root["size"] === undefined
      ? DEFAULT_SIZE
      : readNumber(root["size"], ["size"], 0, MAX_FONT_SIZE, issues);
  const color = root["color"] ?? DEFAULT_COLOR;
  if (typeof color !== "string" || !COLOR_PATTERN.test(color)) {
    issues.invalid(["color"], 'Expected a color "#rrggbb", lowercase, such as "#ffcc00"');
    return undefined;
  }
  return size === undefined ? undefined : { size, color };
}
