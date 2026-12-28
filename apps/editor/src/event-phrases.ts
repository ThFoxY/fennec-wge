/**
 * Conditions and actions as sentences (docs/adr/0077): `Gem.isNear(Fennec, 12)` reads "Gem is
 * within 12 px of Fennec", with a picture in the place of each object. A sentence is only for
 * the eyes: what is edited and written back is the line.
 */
import {
  type EventLine,
  type ExpressionNode,
  type ForEachNode,
  formatEventLine,
  formatExpression,
  formatObjectName,
} from "@fennec-wge/compiler";
import { type LineDraft, parametersOf, toDraft, type ValueField } from "./event-line.ts";
import { type SheetContext, variablesOf } from "./event-members.ts";
import { toVisible } from "./event-tree.ts";
import type { IconName } from "./icon.tsx";

/** A piece of a sentence. */
export type Part =
  | { readonly kind: "text"; readonly text: string }
  /** An object of the project, shown by its picture. */
  | { readonly kind: "object"; readonly name: string }
  /** A value; one with a field can be changed in its place. */
  | { readonly kind: "value"; readonly text: string; readonly field?: ValueField }
  /** A line as the file has it, when there is no sentence for it. */
  | { readonly kind: "code"; readonly text: string };

export interface Phrase {
  readonly icon: IconName;
  readonly parts: readonly Part[];
}

/** How a comparison reads, in sentences and in menus. */
export const COMPARISONS = {
  "=": "is equal to",
  "!=": "is not equal to",
  "<": "is less than",
  "<=": "is at most",
  ">": "is more than",
  ">=": "is at least",
  "": "is true",
} as const;

/** How a change of a variable reads, in sentences and in menus. */
export const ASSIGNMENTS = { "=": "becomes", "+=": "grows by", "-=": "goes down by" } as const;

type Sentence = readonly [icon: IconName, text: string];

/**
 * The sentences of the members Fennec has, after the picture of their object: `{distance}` is
 * the value of a parameter. A member of another plugin is named as it is.
 * shortcut: plugins cannot give theirs, until they can come from outside of Fennec.
 */
const CONDITIONS: Readonly<Record<string, Sentence>> = {
  collidesWith: ["scan", "touches {other}"],
  compareX: ["move", "position X {operator} {value}"],
  compareY: ["move", "position Y {operator} {value}"],
  isNear: ["scan", "is within {distance} px of {other}"],
  isFlipped: ["flip-vertical-2", "is flipped"],
  animationIs: ["film", "is playing {name}"],
  animationFinished: ["film", "has finished its animation"],
  isMoving: ["move", "is moving"],
  isOnFloor: ["arrow-down-to-line", "is on the floor"],
  isJumping: ["arrow-up-to-line", "is jumping"],
  isFalling: ["arrow-down", "is falling"],
  keyHeldByPosition: ["keyboard", "Key {code} is held"],
  keyPressedByPosition: ["keyboard", "Key {code} was just pressed"],
  keyReleasedByPosition: ["keyboard", "Key {code} was just released"],
  keyHeldByCharacter: ["keyboard", "Key {character} is held"],
  keyPressedByCharacter: ["keyboard", "Key {character} was just pressed"],
  keyReleasedByCharacter: ["keyboard", "Key {character} was just released"],
  justStarted: ["clapperboard", "The scene just started"],
};

const ACTIONS: Readonly<Record<string, Sentence>> = {
  setPosition: ["move", "goes to {x}, {y}"],
  moveBy: ["move", "moves by {x}, {y}"],
  moveAtSpeed: ["move", "moves at {x}, {y} px per second"],
  keepInScene: ["scan", "stays in the scene, with a size of {width}, {height}"],
  centerCamera: ["camera", "is followed by the camera, off by {offsetX}, {offsetY}"],
  destroy: ["trash-2", "is destroyed"],
  playAnimation: ["film", "plays {name}"],
  setFlipped: ["flip-vertical-2", "is flipped: {flipped}"],
  setText: ["type", "shows {text}"],
  setValue: ["hash", "becomes {value}"],
  add: ["hash", "grows by {amount}"],
  simulateControl: ["gamepad-2", "acts as if {control} was held"],
  setMaxSpeed: ["gauge", "top speed becomes {speed}"],
  stop: ["circle-stop", "stops"],
  setJumpSpeed: ["arrow-up-to-line", "jump speed becomes {speed}"],
  setGravity: ["arrow-down", "gravity becomes {gravity}"],
};

const VALUES: Readonly<Record<string, string>> = {
  x: "position X",
  y: "position Y",
  speedX: "horizontal speed",
  speedY: "vertical speed",
  text: "text",
  value: "number",
};

const text = (written: string): Part => ({ kind: "text", text: written });
const value = (written: string, field?: ValueField): Part =>
  field === undefined
    ? { kind: "value", text: toVisible(written) }
    : { kind: "value", text: toVisible(written), field };

/** A yes or no as a word; anything else as it is written. */
const spoken = (written: string, type: string | undefined): string =>
  type === "boolean" && /^(true|false)$/.test(written)
    ? written === "true"
      ? "yes"
      : "no"
    : written;

/** `isOnFloor`, for the member `Platform.isOnFloor` of a behavior. */
const ownName = (member: string): string => member.slice(member.indexOf(".") + 1);

/** The object an expression names, such as `"Big hero"`. */
const objectNamed = (context: SheetContext, written: string): string | undefined =>
  context.objects.find(({ name }) => formatObjectName(name) === written)?.name;

/** What a comparison starts with: a variable, a value of an object, or a calculation. */
function leftParts(node: ExpressionNode, context: SheetContext): Part[] {
  if (node.kind === "scopeVariable") {
    return [text(node.scope === "game" ? "Game variable" : "Scene variable"), value(node.name)];
  }
  if (node.kind === "objectVariable") {
    return [{ kind: "object", name: node.owner }, text("variable"), value(node.name)];
  }
  if (node.kind === "call" && node.arguments.length === 0 && Object.hasOwn(VALUES, node.member)) {
    const isObject = context.objects.some(({ name }) => name === node.owner);
    if (isObject) return [{ kind: "object", name: node.owner }, text(VALUES[node.member] ?? "")];
  }
  return [value(formatExpression(node), "left")];
}

function memberPhrase(
  { keyword, statement }: LineDraft & { statement: { kind: "member" } },
  context: SheetContext,
): Phrase {
  const { owner, member, values } = statement;
  const isObject = context.objects.some(({ name }) => name === owner);
  const subject: Part[] = isObject ? [{ kind: "object", name: owner }] : [];
  const parameters = parametersOf(statement, keyword, context);
  const sentences = keyword === "do" ? ACTIONS : CONDITIONS;
  const name = ownName(member);
  const partOf = (parameterName: string): Part => {
    const index = parameters.findIndex((parameter) => parameter.name === parameterName);
    const written = values[index]?.text ?? "";
    const type = parameters[index]?.type;
    if (type === "object") {
      const object = objectNamed(context, written);
      return object === undefined ? value(written) : { kind: "object", name: object };
    }
    if (parameterName === "operator") {
      const operator = written === "==" ? "=" : written;
      if (Object.hasOwn(COMPARISONS, operator)) {
        return text(COMPARISONS[operator as keyof typeof COMPARISONS]);
      }
    }
    // A key is chosen by pressing it: that takes the dialog.
    return value(spoken(written, type), owner === "Keyboard" ? undefined : index);
  };
  const [icon, sentence] = Object.hasOwn(sentences, name) ? (sentences[name] ?? []) : [];
  const pieces = sentence?.split(/\{(\w+)\}/) ?? [];
  // The pieces between braces, at odd places, are the parameters of this very member.
  const names = pieces.filter((_, index) => index % 2 === 1);
  const isKnown =
    icon !== undefined &&
    names.length === parameters.length &&
    names.every((wanted) => parameters.some((parameter) => parameter.name === wanted));
  if (isKnown) {
    const parts = pieces.flatMap((piece, index) =>
      index % 2 === 1 ? [partOf(piece)] : piece.trim() === "" ? [] : [text(piece.trim())],
    );
    return { icon, parts: [...subject, ...parts] };
  }
  return {
    icon: "puzzle",
    parts: [
      ...subject,
      text(isObject ? member : `${owner}.${member}`),
      ...parameters.map((parameter) => partOf(parameter.name)),
    ],
  };
}

/** The sentence of a line. `not`, `and` and `or` are beside it. */
export function phraseOf(line: EventLine | ForEachNode, context: SheetContext): Phrase {
  if (line.kind === "forEach") {
    return { icon: "repeat", parts: [text("For each"), { kind: "object", name: line.owner }] };
  }
  const draft = toDraft(line, context);
  const asCode: Phrase = {
    icon: "code",
    parts: [
      {
        kind: "code",
        text: toVisible(formatEventLine(line).replace(/^(when|or|do) (not )?/, "")),
      },
    ],
  };
  if (draft === undefined) return asCode;
  const { statement } = draft;
  switch (statement.kind) {
    case "member":
      return memberPhrase({ ...draft, statement }, context);
    case "comparison": {
      if (line.kind !== "condition" && line.kind !== "or") return asCode;
      const left = line.test.kind === "comparison" ? line.test.left : line.test;
      const operator = COMPARISONS[statement.operator as keyof typeof COMPARISONS];
      const right = statement.operator === "" ? [] : [value(statement.right, "right")];
      const isVariable = left.kind === "scopeVariable" || left.kind === "objectVariable";
      return {
        icon: isVariable ? "variable" : "sliders-horizontal",
        parts: [...leftParts(left, context), text(operator), ...right],
      };
    }
    case "assignment": {
      if (line.kind !== "action" || line.statement.kind !== "assignment") return asCode;
      const change = ASSIGNMENTS[statement.operator as keyof typeof ASSIGNMENTS];
      return {
        icon: "variable",
        parts: [
          ...leftParts(line.statement.target, context),
          text(change),
          value(spoken(statement.value.text, variablesOf(context).get(statement.target)), "value"),
        ],
      };
    }
    case "function":
      return {
        icon: "square-function",
        parts: [
          text("Call"),
          value(statement.name),
          ...(statement.values.length > 0 ? [text("with")] : []),
          ...statement.values.map(({ text: written }, index) => value(written, index)),
        ],
      };
    case "return":
      return {
        icon: "corner-down-left",
        parts:
          statement.value === ""
            ? [text("End the function")]
            : [text("Give back"), value(statement.value, "value")],
      };
  }
}

/** True when a space comes before a piece: not when it starts with a comma. */
export const hasSpaceBefore = (part: Part): boolean =>
  part.kind !== "text" || !part.text.startsWith(",");

/** A sentence as text, for names that are read out. */
export const phraseText = ({ parts }: Phrase): string =>
  parts
    .map((part) => {
      const shown = part.kind === "object" ? toVisible(part.name) : part.text;
      return hasSpaceBefore(part) ? ` ${shown}` : shown;
    })
    .join("")
    .trim();
