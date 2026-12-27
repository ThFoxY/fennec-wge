/**
 * Reads what follows `when` and `do` on a line (docs/adr/0057): expressions, comparisons,
 * calls and assignments. Precedence, from the lowest: comparisons, `+ -`, `* / %`, then
 * unary `-`. A mistake throws a `LineError`, which the line loop reports.
 */
import type {
  AssignmentNode,
  BinaryOperator,
  CallNode,
  ComparisonNode,
  ComparisonOperator,
  ExpressionNode,
  FunctionNode,
  SourcePosition,
} from "./syntax-tree.ts";

/** A mistake on one line, thrown inside the line reader and reported by the loop. */
export class LineError extends Error {
  readonly column: number;
  constructor(column: number, message: string) {
    super(message);
    this.column = column;
  }
}

const WORD = /[\p{L}_][\p{L}\p{N}_]*/uy;
/** Condition, action and value names are camelCase (docs/adr/0055), so they make valid code. */
const MEMBER = /^[a-z][A-Za-z0-9]*$/;
/** A behavior's name, between an object and a member: `Fennec.Platform.jump()`. */
const BEHAVIOR = /^[A-Z][A-Za-z0-9]*$/;
/** Variable names start with a letter (docs/adr/0056). */
const VARIABLE = /^\p{L}[\p{L}\p{N}_]*$/u;
const NUMBER = /-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/y;
const COMPARISON = /!=|<=|>=|=|<|>/y;
const ASSIGNMENT = /\+=|-=|=/y;
const VALUE_HINT =
  'a number such as 90, a string such as "run", true or false, a variable such as scene.score, or a value such as Fennec.x()';

/** Reads the condition after `when` and `not`, to the end of the line. */
export function readConditionTest(reader: LineReader): ExpressionNode | ComparisonNode {
  const left = readSum(reader);
  reader.spaces();
  const operatorAt = reader.position();
  const operator = reader.match(COMPARISON) as ComparisonOperator | undefined;
  if (operator === undefined) {
    expectEnd(reader, left);
    return left;
  }
  reader.spaces();
  const right = readSum(reader);
  expectEnd(reader, right);
  return { kind: "comparison", operator, left, right, at: left.at, operatorAt };
}

/** Reads a value to the end of the line, as after `return`. */
export function readValue(reader: LineReader): ExpressionNode {
  const value = readSum(reader);
  expectEnd(reader, value);
  return value;
}

/** Reads an object's name, bare or in quotes, to the end of the line. */
export function readObjectName(reader: LineReader): { owner: string; quoted: boolean } {
  const at = reader.position();
  const value = readPrimary(reader);
  if (value.kind === "objectName") {
    expectEnd(reader, value);
    return { owner: value.owner, quoted: false };
  }
  if (value.kind === "literal" && typeof value.value === "string") {
    expectEnd(reader, value);
    return { owner: value.value, quoted: true };
  }
  throw new LineError(at.column, 'Expected an object\'s name, such as Gem or "Big coin"');
}

/**
 * Reads the action after `do`, to the end of the line: a call, an assignment, or a call of
 * an event function.
 */
export function readStatement(reader: LineReader): CallNode | AssignmentNode | FunctionNode {
  const target = readPrimary(reader);
  reader.spaces();
  const operatorAt = reader.position();
  const operator = reader.match(ASSIGNMENT) as AssignmentNode["operator"] | undefined;
  if (operator !== undefined) {
    if (target.kind !== "scopeVariable" && target.kind !== "objectVariable") {
      throw new LineError(
        target.at.column,
        "Only a variable can be changed with =, += or -=, such as scene.score += 1",
      );
    }
    reader.spaces();
    const value = readSum(reader);
    expectEnd(reader, value);
    return { kind: "assignment", target, operator, value, operatorAt };
  }
  if (target.kind === "function") {
    expectEnd(reader, target);
    return target;
  }
  if (target.kind !== "call") {
    if (target.kind === "objectName") {
      throw new LineError(
        target.at.column + target.owner.length,
        `Expected a dot after ${target.owner}, then an action or a variable: ${target.owner}.name()`,
      );
    }
    if (target.kind === "objectVariable" || target.kind === "scopeVariable") {
      throw reader.error(
        `Expected =, += or -= to change ${target.name}, or ( to call an action: ${target.name}()`,
      );
    }
    throw new LineError(
      target.at.column,
      "An action is a call, such as Fennec.moveBy(2, 0) or addScore(10), or a change of a variable, such as scene.score += 1",
    );
  }
  expectEnd(reader, target);
  return target;
}

function expectEnd(reader: LineReader, last: ExpressionNode): void {
  reader.spaces();
  if (reader.atEnd()) return;
  throw reader.error(
    last.kind === "call"
      ? "Nothing comes after the closing ). A comment goes on its own line, starting with #"
      : "Expected an operator such as + or -, or the end of the line. A comment goes on its own line, starting with #",
  );
}

function readSum(reader: LineReader): ExpressionNode {
  return readBinary(reader, ["+", "-"], () => readProduct(reader));
}

function readProduct(reader: LineReader): ExpressionNode {
  return readBinary(reader, ["*", "/", "%"], () => readUnary(reader));
}

function readBinary(
  reader: LineReader,
  operators: readonly BinaryOperator[],
  operand: () => ExpressionNode,
): ExpressionNode {
  let left = operand();
  for (;;) {
    const before = reader.save();
    reader.spaces();
    const operator = reader.peek() as BinaryOperator;
    // `+=` and `-=` end an expression: they belong to an assignment.
    if (!operators.includes(operator) || reader.peekAt(1) === "=") {
      reader.restore(before);
      return left;
    }
    const operatorAt = reader.position();
    reader.next();
    reader.spaces();
    const right = operand();
    left = { kind: "binary", operator, left, right, at: left.at, operatorAt };
  }
}

function readUnary(reader: LineReader): ExpressionNode {
  if (reader.peek() !== "-") return readPrimary(reader);
  const at = reader.position();
  if (/[0-9]/.test(reader.peekAt(1))) return readNumber(reader);
  reader.next();
  reader.spaces();
  return { kind: "negation", operand: readUnary(reader), at };
}

function readNumber(reader: LineReader): ExpressionNode {
  const at = reader.position();
  const text = reader.match(NUMBER);
  if (text === undefined) throw reader.error(`Expected a value: ${VALUE_HINT}`);
  const value = Number(text);
  if (!Number.isFinite(value)) throw new LineError(at.column, "This number is too large");
  return { kind: "literal", value, at };
}

function readPrimary(reader: LineReader): ExpressionNode {
  const at = reader.position();
  const first = reader.peek();
  if (first === '"') {
    const text = reader.string();
    return reader.peek() === "." ? readMember(reader, text, true, at) : literal(text, at);
  }
  if (first === "(") {
    reader.next();
    reader.spaces();
    const expression = readSum(reader);
    reader.spaces();
    if (reader.peek() !== ")") {
      throw reader.error(`Expected ) to close the ( at column ${at.column}`);
    }
    reader.next();
    return { kind: "group", expression, at };
  }
  if (/[0-9-]/.test(first)) return readNumber(reader);
  const word = reader.match(WORD);
  if (word === undefined) throw reader.error(`Expected a value: ${VALUE_HINT}`);
  if (reader.peek() === ".") return readMember(reader, word, false, at);
  if (word === "true" || word === "false") return literal(word === "true", at);
  const before = reader.save();
  reader.spaces();
  if (reader.peek() === "(") {
    if (!MEMBER.test(word)) {
      throw new LineError(
        at.column,
        `A function has a camelCase name, such as str or addScore, not ${word}`,
      );
    }
    return { kind: "function", name: word, at, arguments: readArguments(reader) };
  }
  reader.restore(before);
  return { kind: "objectName", owner: word, quoted: false, at };
}

function literal(value: string | boolean, at: SourcePosition): ExpressionNode {
  return { kind: "literal", value, at };
}

/** Reads `.name` after an owner, then `(…)` for a call, or nothing for a variable. */
function readMember(
  reader: LineReader,
  owner: string,
  quoted: boolean,
  at: SourcePosition,
): ExpressionNode {
  reader.next();
  const memberAt = reader.position();
  const member = reader.match(WORD);
  if (member === undefined) {
    throw reader.error(
      "Expected a name after the dot: a condition, an action, a value or a variable",
    );
  }
  const scope = !quoted && (owner === "game" || owner === "scene") ? owner : undefined;
  if (scope === undefined && reader.peek() === "." && BEHAVIOR.test(member)) {
    return readBehaviorMember(reader, owner, quoted, at, { name: member, at: memberAt });
  }
  const before = reader.save();
  reader.spaces();
  if (reader.peek() === "(") {
    if (scope !== undefined) {
      throw reader.error(`${scope} holds variables only: write ${scope}.${member}, with no ( )`);
    }
    if (!MEMBER.test(member)) {
      throw new LineError(
        memberAt.column,
        "A condition, an action or a value has a camelCase name: letters and digits, starting with a lower-case letter",
      );
    }
    const openAt = reader.position();
    const args = readArguments(reader);
    return { kind: "call", owner, quoted, at, member, memberAt, arguments: args, openAt };
  }
  reader.restore(before);
  if (!VARIABLE.test(member)) {
    throw new LineError(memberAt.column, "A variable's name starts with a letter");
  }
  return scope !== undefined
    ? { kind: "scopeVariable", scope, name: member, at, nameAt: memberAt }
    : { kind: "objectVariable", owner, quoted, at, name: member, nameAt: memberAt };
}

/** Reads `.member(…)` after `Owner.Behavior` (docs/adr/0062); the reader is on the dot. */
function readBehaviorMember(
  reader: LineReader,
  owner: string,
  quoted: boolean,
  at: SourcePosition,
  behavior: { readonly name: string; readonly at: SourcePosition },
): ExpressionNode {
  reader.next();
  const memberAt = reader.position();
  const member = reader.match(WORD);
  if (member === undefined || !MEMBER.test(member)) {
    throw new LineError(
      memberAt.column,
      `Expected a condition, an action or a value of ${behavior.name} after the dot: a camelCase name, such as ${owner}.${behavior.name}.isMoving()`,
    );
  }
  reader.spaces();
  if (reader.peek() !== "(") {
    throw reader.error(
      `A behavior has no variables: write ${member}() for its condition, action or value`,
    );
  }
  const openAt = reader.position();
  const args = readArguments(reader);
  return { kind: "call", owner, quoted, at, behavior, member, memberAt, arguments: args, openAt };
}

/** Reads `(value, value)`; the reader is on `(`. */
function readArguments(reader: LineReader): ExpressionNode[] {
  reader.next();
  const args: ExpressionNode[] = [];
  reader.spaces();
  if (reader.peek() === ")") {
    reader.next();
    return args;
  }
  for (;;) {
    args.push(readSum(reader));
    reader.spaces();
    const separator = reader.peek();
    if (separator === ")") {
      reader.next();
      return args;
    }
    if (separator !== ",") {
      throw reader.error("Expected a comma between values, or ) after the last one");
    }
    reader.next();
    reader.spaces();
  }
}

/** Reads the tokens of one line, after its indentation. */
export class LineReader {
  private readonly text: string;
  private readonly line: number;
  private readonly firstColumn: number;
  private index = 0;

  constructor(text: string, line: number, firstColumn: number) {
    this.text = text;
    this.line = line;
    this.firstColumn = firstColumn;
  }

  atEnd(): boolean {
    return this.index >= this.text.length;
  }

  peek(): string {
    return this.text.charAt(this.index);
  }

  /** The character `offset` places after the current one. */
  peekAt(offset: number): string {
    return this.text.charAt(this.index + offset);
  }

  next(): void {
    this.index++;
  }

  save(): number {
    return this.index;
  }

  restore(index: number): void {
    this.index = index;
  }

  position(): SourcePosition {
    return { line: this.line, column: this.firstColumn + this.index };
  }

  error(message: string): LineError {
    return new LineError(this.firstColumn + this.index, message);
  }

  /** Skips spaces and tabs; returns how many. */
  spaces(): number {
    const start = this.index;
    while (this.peek() === " " || this.peek() === "\t") this.index++;
    return this.index - start;
  }

  /** Reads text matching a sticky pattern, or nothing. */
  match(pattern: RegExp): string | undefined {
    pattern.lastIndex = this.index;
    const found = pattern.exec(this.text)?.[0];
    if (found !== undefined) this.index += found.length;
    return found;
  }

  peekWord(): string | undefined {
    WORD.lastIndex = this.index;
    return WORD.exec(this.text)?.[0];
  }

  /** The character after the word here. */
  peekAfterWord(): string {
    return this.text.charAt(this.index + (this.peekWord()?.length ?? 0));
  }

  word(): string {
    return this.match(WORD) ?? "";
  }

  /** Reads a string in double quotes, with JSON escapes such as \" and \n. */
  string(): string {
    const start = this.index;
    this.index++;
    while (!this.atEnd() && this.peek() !== '"') {
      this.index += this.peek() === "\\" ? 2 : 1;
    }
    if (this.atEnd()) {
      throw new LineError(this.firstColumn + start, "This string has no closing quote");
    }
    this.index++;
    try {
      return JSON.parse(this.text.slice(start, this.index)) as string;
    } catch {
      throw new LineError(
        this.firstColumn + start,
        'This string is not valid: write \\" for a quote, \\\\ for a backslash and \\n for a new line',
      );
    }
  }
}
