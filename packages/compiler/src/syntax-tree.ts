/**
 * The syntax tree of an event sheet (docs/adr/0053, docs/adr/0057, docs/adr/0059,
 * docs/adr/0060): what the parser gives,
 * the formatter writes back, and the compiler turns into code. It keeps comments, blank
 * lines and parentheses, so formatting never loses them, and the line and column of
 * everything, for errors.
 */
import type { ValueType, VariableValue } from "@fennec-wge/runtime";

/** Where something starts in the file: line and column, from 1. */
export interface SourcePosition {
  readonly line: number;
  readonly column: number;
}

/** A literal value, such as `90`, `"run"` or `true`. */
export interface LiteralNode {
  readonly kind: "literal";
  readonly value: VariableValue;
  readonly at: SourcePosition;
}

/**
 * `Owner.member(arguments)`: a condition, an action or a value of an object, such as
 * `Fennec`, or of a provider, such as `Keyboard`. Which one it is, the compiler decides
 * from the names and from where the call is.
 */
export interface CallNode {
  readonly kind: "call";
  /** The object's or provider's name, without quotes. */
  readonly owner: string;
  /** True when the owner was written in quotes: it is then always an object. */
  readonly quoted: boolean;
  readonly at: SourcePosition;
  /** The behavior whose member this is, as in `Fennec.Platform.jump()` (docs/adr/0062). */
  readonly behavior?: { readonly name: string; readonly at: SourcePosition };
  readonly member: string;
  readonly memberAt: SourcePosition;
  readonly arguments: readonly ExpressionNode[];
  /** The position of `(`, for errors about the number of arguments. */
  readonly openAt: SourcePosition;
}

/** `game.name` or `scene.name`: a game or scene variable. */
export interface ScopeVariableNode {
  readonly kind: "scopeVariable";
  readonly scope: "game" | "scene";
  readonly name: string;
  readonly at: SourcePosition;
  readonly nameAt: SourcePosition;
}

/** `Owner.name`, with no parentheses: a variable of an object. */
export interface ObjectVariableNode {
  readonly kind: "objectVariable";
  readonly owner: string;
  readonly quoted: boolean;
  readonly at: SourcePosition;
  readonly name: string;
  readonly nameAt: SourcePosition;
}

/** A bare object name, such as `Fennec` in `Gem.isNear(Fennec, 12)`. */
export interface ObjectNameNode {
  readonly kind: "objectName";
  readonly owner: string;
  readonly quoted: boolean;
  readonly at: SourcePosition;
}

/** `name(arguments)`: a built-in function, such as `str`, or an event function. */
export interface FunctionNode {
  readonly kind: "function";
  readonly name: string;
  readonly at: SourcePosition;
  readonly arguments: readonly ExpressionNode[];
}

/** `-operand`. */
export interface NegationNode {
  readonly kind: "negation";
  readonly operand: ExpressionNode;
  readonly at: SourcePosition;
}

/** The operators of expressions, from the lowest precedence. */
export type BinaryOperator = "+" | "-" | "*" | "/" | "%";

/** `left operator right`. */
export interface BinaryNode {
  readonly kind: "binary";
  readonly operator: BinaryOperator;
  readonly left: ExpressionNode;
  readonly right: ExpressionNode;
  readonly at: SourcePosition;
  /** The position of the operator, for type errors. */
  readonly operatorAt: SourcePosition;
}

/** `(expression)`, kept so formatting writes the parentheses back. */
export interface GroupNode {
  readonly kind: "group";
  readonly expression: ExpressionNode;
  readonly at: SourcePosition;
}

/** A value computed when the event runs. */
export type ExpressionNode =
  | LiteralNode
  | CallNode
  | ScopeVariableNode
  | ObjectVariableNode
  | ObjectNameNode
  | FunctionNode
  | NegationNode
  | BinaryNode
  | GroupNode;

/** Comparison operators, only at the top of a condition. */
export type ComparisonOperator = "=" | "!=" | "<" | "<=" | ">" | ">=";

/** `left operator right` after `when`. */
export interface ComparisonNode {
  readonly kind: "comparison";
  readonly operator: ComparisonOperator;
  readonly left: ExpressionNode;
  readonly right: ExpressionNode;
  readonly at: SourcePosition;
  readonly operatorAt: SourcePosition;
}

/** Assignment operators. */
export type AssignmentOperator = "=" | "+=" | "-=";

/** `variable operator value` after `do`. */
export interface AssignmentNode {
  readonly kind: "assignment";
  readonly target: ScopeVariableNode | ObjectVariableNode;
  readonly operator: AssignmentOperator;
  readonly value: ExpressionNode;
  readonly operatorAt: SourcePosition;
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

/**
 * `when [not] …`: a condition of a plugin, written as a call, or a comparison, or a
 * boolean value.
 */
export interface ConditionNode extends LineNode {
  readonly kind: "condition";
  readonly negated: boolean;
  readonly test: ExpressionNode | ComparisonNode;
}

/**
 * `or [not] …` or `xor [not] …`: another test of the group of the line above it. The group holds
 * when one of its tests does; with `xor`, when exactly one does (docs/adr/0079).
 */
export interface OrNode extends LineNode {
  readonly kind: "or" | "xor";
  readonly negated: boolean;
  readonly test: ExpressionNode | ComparisonNode;
}

/** `for each Object`, first in an event: the event runs once per picked instance. */
export interface ForEachNode extends LineNode {
  readonly kind: "forEach";
  readonly owner: string;
  readonly quoted: boolean;
  readonly at: SourcePosition;
}

/**
 * `do …`: an action of a plugin, written as a call, an assignment, or a call of an event
 * function.
 */
export interface ActionNode extends LineNode {
  readonly kind: "action";
  readonly statement: CallNode | AssignmentNode | FunctionNode;
}

/** `return [value]`, inside a function. */
export interface ReturnNode extends LineNode {
  readonly kind: "return";
  readonly value: ExpressionNode | undefined;
  readonly at: SourcePosition;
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

/** A parameter of an event function: `points: number`. */
export interface ParameterNode {
  readonly name: string;
  readonly type: ValueType;
  readonly at: SourcePosition;
}

/**
 * `function name(parameters)[: type]`, at the top level, then a body like an event's, with
 * `return` lines.
 */
export interface FunctionDeclarationNode extends LineNode {
  readonly kind: "functionDeclaration";
  readonly name: string;
  readonly nameAt: SourcePosition;
  readonly parameters: readonly ParameterNode[];
  /** The type it returns, or undefined when it returns nothing. */
  readonly returns: ValueType | undefined;
  readonly body: readonly BodyItem[];
}

/** A line inside an event or a function. */
export type BodyItem =
  | CommentNode
  | ForEachNode
  | ConditionNode
  | OrNode
  | ActionNode
  | ReturnNode
  | EventNode;

/** The two colors of a section, as `#rrggbb`. */
export interface SectionColors {
  readonly background: string;
  readonly text: string;
}

/**
 * `[disabled] section [id] "name" [icon name] [colors background text]`, then what it holds,
 * indented by two spaces more. It changes nothing when the game runs (docs/adr/0078).
 */
export interface SectionNode extends LineNode {
  readonly kind: "section";
  /** Its stable ID, or undefined until `fennec format` adds one. */
  readonly id: string | undefined;
  readonly idAt: SourcePosition | undefined;
  readonly name: string;
  /** Nothing in a disabled section runs, and the names inside are not checked. */
  readonly disabled: boolean;
  readonly icon: { readonly name: string; readonly at: SourcePosition } | undefined;
  readonly colors: SectionColors | undefined;
  readonly body: readonly SectionItem[];
}

/** What a section holds. */
export type SectionItem = EventNode | CommentNode | SectionNode;

/** What a sheet holds at its top level. */
export type SheetItem = SectionItem | FunctionDeclarationNode;

/** A whole event sheet: its events, sections, functions and comments, top to bottom. */
export interface EventSheet {
  readonly items: readonly SheetItem[];
}
