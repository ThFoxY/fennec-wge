/**
 * The syntax tree of an event sheet (docs/adr/0053): what the parser gives, the formatter
 * writes back, and the compiler turns into code. It keeps comments and blank lines, so
 * formatting never loses them, and the line and column of everything, for errors.
 */
import type { EventValue } from "@fennec-wge/runtime";

/** Where something starts in the file: line and column, from 1. */
export interface SourcePosition {
  readonly line: number;
  readonly column: number;
}

/** A literal argument, such as `90`, `"run"` or `true`. */
export interface ArgumentNode {
  readonly value: EventValue;
  readonly at: SourcePosition;
}

/**
 * `Owner.member(arguments)`: a condition or an action of an object, such as `Fennec`, or
 * of a provider, such as `Keyboard`. Which one it is, the compiler decides from the names.
 */
export interface CallNode {
  /** The object's or provider's name, without quotes. */
  readonly owner: string;
  readonly ownerAt: SourcePosition;
  readonly member: string;
  readonly memberAt: SourcePosition;
  readonly arguments: readonly ArgumentNode[];
  /** The position of `(`, for errors about the number of arguments. */
  readonly openAt: SourcePosition;
}

/** What every line of the tree records. */
interface LineNode {
  /** The line it was read from, from 1. */
  readonly line: number;
  /** True when one or more blank lines come just before it. Formatting keeps one. */
  readonly blankLineBefore: boolean;
}

/** `# text`: a comment, on its own line. */
export interface CommentNode extends LineNode {
  readonly kind: "comment";
  /** The text after `#` and one space, without trailing spaces. */
  readonly text: string;
}

/** `when [not] Owner.member(…)`: a condition. */
export interface ConditionNode extends LineNode {
  readonly kind: "condition";
  readonly negated: boolean;
  readonly call: CallNode;
}

/** `do Owner.member(…)`: an action. */
export interface ActionNode extends LineNode {
  readonly kind: "action";
  readonly call: CallNode;
}

/**
 * `[disabled] event [id] ["name"]`, then its conditions, actions and sub-events, in that
 * order, each indented by two spaces more.
 */
export interface EventNode extends LineNode {
  readonly kind: "event";
  /** Its stable ID (docs/adr/0037), or undefined until `fennec format` adds one. */
  readonly id: string | undefined;
  readonly idAt: SourcePosition | undefined;
  /** Its name, for people and the editor; it changes nothing when the game runs. */
  readonly name: string | undefined;
  /** A disabled event and its sub-events do not run, and their names are not checked. */
  readonly disabled: boolean;
  /** Conditions, then actions, then sub-events, with comments anywhere between them. */
  readonly body: readonly BodyItem[];
}

/** A line inside an event. */
export type BodyItem = CommentNode | ConditionNode | ActionNode | EventNode;

/** A whole event sheet: its events and comments, top to bottom. */
export interface EventSheet {
  readonly items: readonly (EventNode | CommentNode)[];
}
