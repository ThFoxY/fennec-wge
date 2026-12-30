/**
 * Generates the module of an event sheet, in TypeScript or JavaScript (docs/adr/0053, docs/adr/0057,
 * docs/adr/0059, docs/adr/0060, docs/adr/0076). The code is meant to be read and stepped through in a debugger: one block per event, one
 * `if` for its conditions, one statement per action, and a comment with the event's line
 * in the sheet. It imports types only, so the JavaScript one imports nothing.
 */
import { SHARED_FUNCTIONS_PATH } from "@fennec-wge/format";
import type { ValueType } from "@fennec-wge/runtime";
import { type EventSheetObject, groupTests, type NameCheck } from "./check-names.ts";
import type {
  ActionNode,
  BodyItem,
  CallNode,
  ConditionNode,
  EventNode,
  EventSheet,
  ExpressionNode,
  FunctionDeclarationNode,
  FunctionNode,
  OrNode,
  ParameterNode,
  SectionNode,
  SheetItem,
} from "./syntax-tree.ts";

/** Where an expression is written: its picking, and the instance it is on, if any. */
interface Place {
  readonly pick: string;
  readonly subject: EventSheetObject | undefined;
  /** The name holding the subject's variables, inside an assignment. */
  readonly variables?: string;
}

/** Helper functions a module defines when it uses them. */
const HELPERS = {
  divide: [
    "/** Division by zero gives 0 (docs/adr/0057). */",
    "function divide(a: number, b: number): number {",
    "  return b === 0 ? 0 : a / b;",
    "}",
  ],
  remainder: [
    "/** The remainder of a division by zero is 0 (docs/adr/0057). */",
    "function remainder(a: number, b: number): number {",
    "  return b === 0 ? 0 : a % b;",
    "}",
  ],
  randomBelow: [
    "/** A whole number from 0 to n - 1, from the game's seeded generator; else 0. */",
    "function randomBelow(game: Game, n: number): number {",
    "  const count = Math.min(Math.floor(n), 4294967296);",
    "  return count >= 1 ? game.random.nextInt(0, count - 1) : 0;",
    "}",
  ],
} as const;

const MATH_FUNCTIONS: Readonly<Record<string, string>> = {
  floor: "Math.floor",
  round: "Math.round",
  abs: "Math.abs",
  min: "Math.min",
  max: "Math.max",
};

/** The language of a compiled module: JavaScript is the same code, without its types. */
export type ModuleLanguage = "typescript" | "javascript";

/** Builds the module's code. `check` must come from `checkNames` on the same sheet. */
export function generateModule(
  sheet: EventSheet,
  check: NameCheck,
  source: string,
  language: ModuleLanguage = "typescript",
): string {
  const isTyped = language === "typescript";
  /** The type of a name declared. */
  const typed = (type: string): string => (isTyped ? `: ${type}` : "");
  /** An expression whose type TypeScript cannot know. */
  const cast = (code: string, type: ValueType): string =>
    `(${code}${isTyped ? ` as ${type}` : ""})`;
  const names = new Names();
  const gameVariables = names.claim("gameVariables");
  const sceneVariables = names.claim("sceneVariables");
  names.claim("randomBelow");
  const declarations: string[] = [];
  const objectConstants = new Map<string, string>();
  const handles = new Map<string, string>();
  const helpers = new Set<keyof typeof HELPERS>();
  /** The scopes whose variables the code being written reads: per function, or `run`. */
  let scopes = new Set<"game" | "scene">();
  /** The depth a call passes: 1 from `run`, one more from inside a function. */
  let depthArgument = "1";
  const functionNames = new Map<FunctionDeclarationNode, string>();
  const parameterNames = new Map<ParameterNode, string>();
  for (const declaration of check.functions) {
    functionNames.set(declaration, names.claim(`fn${capitalize(declaration.name)}`));
    for (const parameter of declaration.parameters) {
      parameterNames.set(parameter, names.claim(`${parameter.name}Arg`));
    }
  }

  const objectConstant = (object: EventSheetObject): string => {
    let constant = objectConstants.get(object.id);
    if (constant === undefined) {
      constant = names.claim(`${identifierFrom(object.name)}Id`);
      objectConstants.set(object.id, constant);
      declarations.push(`const ${constant} = ${jsString(object.id)}; // ${jsString(object.name)}`);
    }
    return constant;
  };
  const resolve = (call: CallNode) => {
    const resolved = check.calls.get(call);
    if (resolved === undefined) {
      throw new Error(
        `The call ${call.owner}.${call.member} was not checked: run checkNames first`,
      );
    }
    return resolved;
  };
  const handle = (call: CallNode, kind: "Condition" | "Action" | "Value"): string => {
    const resolved = resolve(call);
    const owner =
      resolved.kind === "global" ? jsString(resolved.provider) : objectConstant(resolved.object);
    const behavior = resolved.kind === "instance" ? resolved.behavior : undefined;
    const key = `${kind} ${owner} ${behavior ?? ""} ${call.member}`;
    let name = handles.get(key);
    if (name === undefined) {
      const ownerName = resolved.kind === "global" ? resolved.provider : resolved.object.name;
      name = names.claim(identifierFrom(ownerName) + (behavior ?? "") + capitalize(call.member));
      handles.set(key, name);
      const method =
        resolved.kind === "global"
          ? `global${kind}`
          : resolved.pair === true
            ? "pairCondition"
            : `instance${kind}`;
      const args = [
        owner,
        jsString(call.member),
        ...(behavior === undefined ? [] : [jsString(behavior)]),
      ];
      declarations.push(`const ${name} = library.${method}(${args.join(", ")});`);
    }
    return name;
  };
  const objectOf = (node: ExpressionNode): EventSheetObject => {
    const object = check.objects.get(node as never);
    if (object === undefined) throw new Error("An object name was not checked");
    return object;
  };
  const typeOf = (node: ExpressionNode): ValueType => {
    const type = check.types.get(node);
    if (type === undefined) throw new Error("A variable or value was not checked");
    return type;
  };

  const expression = (node: ExpressionNode, place: Place): string => {
    switch (node.kind) {
      case "literal":
        if (check.objects.has(node))
          return `${place.pick}.instances(${objectConstant(objectOf(node))})`;
        return typeof node.value === "string" ? jsString(node.value) : String(node.value);
      case "objectName": {
        const parameter = check.parameters.get(node);
        if (parameter !== undefined) return parameterNames.get(parameter) as string;
        return `${place.pick}.instances(${objectConstant(objectOf(node))})`;
      }
      case "group":
        return `(${expression(node.expression, place)})`;
      case "scopeVariable": {
        scopes.add(node.scope);
        const holder = node.scope === "game" ? gameVariables : sceneVariables;
        return cast(property(holder, node.name), typeOf(node));
      }
      case "objectVariable": {
        const object = objectOf(node);
        const type = typeOf(node);
        if (object === place.subject) {
          const holder = place.variables ?? "library.variables(game, entity)";
          return cast(property(holder, node.name), type);
        }
        return cast(
          `${place.pick}.variableOf(${objectConstant(object)}, ${jsString(node.name)}, ${fallback(type)})`,
          type,
        );
      }
      case "call": {
        const resolved = resolve(node);
        const name = handle(node, "Value");
        const args = argumentList(node, place);
        const type = typeOf(node);
        if (resolved.kind === "global") return cast(`${name}.get(game, ${args})`, type);
        if (resolved.object === place.subject) {
          return cast(`${name}.get(game, entity, ${args})`, type);
        }
        return cast(
          `${place.pick}.valueOf(${objectConstant(resolved.object)}, ${name}, ${args}, ${fallback(type)})`,
          type,
        );
      }
      case "function": {
        const declaration = check.functionCalls.get(node);
        if (declaration !== undefined) return functionCall(node, declaration, place);
        const args = node.arguments.map((argument) => expression(argument, place));
        if (node.name === "str") return `String(${args[0]})`;
        if (node.name === "random") {
          helpers.add("randomBelow");
          return `randomBelow(game, ${args[0]})`;
        }
        return `${MATH_FUNCTIONS[node.name]}(${args.join(", ")})`;
      }
      case "negation":
        return `-(${expression(node.operand, place)})`;
      case "binary": {
        const left = expression(node.left, place);
        const right = expression(node.right, place);
        if (node.operator === "/" || node.operator === "%") {
          const helper = node.operator === "/" ? "divide" : "remainder";
          helpers.add(helper);
          return `${helper}(${left}, ${right})`;
        }
        return `${left} ${node.operator} ${right}`;
      }
    }
  };
  /** A call of an event function: for one instance when written on one. */
  const functionCall = (
    node: FunctionNode,
    declaration: FunctionDeclarationNode,
    place: Place,
  ): string => {
    const caller =
      place.subject === undefined
        ? place.pick
        : `${place.pick}.only(${objectConstant(place.subject)}, entity)`;
    const args = node.arguments.map((argument) => expression(argument, place));
    return `${functionNames.get(declaration)}(${["game", caller, depthArgument, ...args].join(", ")})`;
  };
  const argumentList = (call: CallNode, place: Place): string =>
    `[${call.arguments.map((argument) => expression(argument, place)).join(", ")}]`;
  /** Literal arguments only: the list is the same for every instance. */
  const isConstant = (call: CallNode): boolean =>
    call.arguments.every((argument) => argument.kind === "literal" && !check.objects.has(argument));

  const condition = (item: ConditionNode | OrNode, pick: string): string => {
    const not = item.negated ? "!" : "";
    const plan = check.conditions.get(item);
    if (plan === undefined) throw new Error(`The condition at line ${item.line} was not checked`);
    const { test } = item;
    if (plan.kind === "plugin" && test.kind === "call") {
      const resolved = resolve(test);
      const name = handle(test, "Condition");
      if (resolved.kind === "global") {
        return `${not}${name}.test(game, ${argumentList(test, { pick, subject: undefined })})`;
      }
      const object = objectConstant(resolved.object);
      if (resolved.pair === true) {
        // The first argument names the other object; the others are computed once.
        const [other, ...rest] = test.arguments;
        const place: Place = { pick, subject: undefined };
        const args = `[${rest.map((argument) => expression(argument, place)).join(", ")}]`;
        return `${pick}.filterPair(${object}, ${objectConstant(objectOf(other as ExpressionNode))}, ${name}, ${args}, ${item.negated})`;
      }
      if (isConstant(test)) {
        return `${pick}.filter(${object}, ${name}, ${argumentList(test, { pick, subject: undefined })}, ${item.negated})`;
      }
      const args = argumentList(test, { pick, subject: resolved.object });
      return `${pick}.filterWith(${object}, (entity) => ${not}${name}.test(game, entity, ${args}))`;
    }
    const object = plan.kind === "expression" ? plan.object : undefined;
    const place: Place = { pick, subject: object };
    const code =
      test.kind === "comparison"
        ? `${expression(test.left, place)} ${COMPARISONS[test.operator]} ${expression(test.right, place)}`
        : expression(test, place);
    const tested = item.negated ? `!(${code})` : code;
    return object === undefined
      ? tested
      : `${pick}.filterWith(${objectConstant(object)}, (entity) => ${tested})`;
  };

  const action = (item: ActionNode, pick: string): string[] => {
    const { statement } = item;
    if (statement.kind === "function") {
      const declaration = check.functionCalls.get(statement);
      if (declaration === undefined) throw new Error("A function call was not checked");
      return [`${functionCall(statement, declaration, { pick, subject: undefined })};`];
    }
    if (statement.kind === "call") {
      const resolved = resolve(statement);
      const name = handle(statement, "Action");
      if (resolved.kind === "global") {
        return [`${name}.run(game, ${argumentList(statement, { pick, subject: undefined })});`];
      }
      const object = objectConstant(resolved.object);
      if (isConstant(statement)) {
        return [
          `${pick}.act(${object}, ${name}, ${argumentList(statement, { pick, subject: undefined })});`,
        ];
      }
      const args = argumentList(statement, { pick, subject: resolved.object });
      return [`${pick}.each(${object}, (entity) => ${name}.run(game, entity, ${args}));`];
    }
    const { target, operator, value } = statement;
    const type = typeOf(target);
    const assign = (place: Place, holder: string): string => {
      const right = expression(value, place);
      const wrapped = value.kind === "binary" ? `(${right})` : right;
      const current = cast(property(holder, target.name), type);
      const computed =
        operator === "=" ? right : `${current} ${operator === "+=" ? "+" : "-"} ${wrapped}`;
      return `${property(holder, target.name)} = ${computed};`;
    };
    if (target.kind === "scopeVariable") {
      scopes.add(target.scope);
      const holder = target.scope === "game" ? gameVariables : sceneVariables;
      return [assign({ pick, subject: undefined }, holder)];
    }
    const object = objectOf(target);
    return [
      `${pick}.each(${objectConstant(object)}, (entity) => {`,
      "  const variables = library.variables(game, entity);",
      `  ${assign({ pick, subject: object, variables: "variables" }, "variables")}`,
      "});",
    ];
  };

  /**
   * Writes the body of an event or a function into `out`: its picking, made from `parent`,
   * its conditions as one `if`, its actions, then its sub-events. A `for each` line makes
   * a loop with one picking per instance.
   */
  const emitBody = (
    out: string[],
    items: readonly BodyItem[],
    depth: number,
    indentation: string,
    parent: string,
    owner: FunctionDeclarationNode | undefined,
  ): void => {
    const pick = `pick${depth}`;
    const inner = `${indentation}  `;
    const loop = items.find((item) => item.kind === "forEach");
    if (loop?.kind === "forEach") {
      const object = check.loops.get(loop);
      if (object === undefined)
        throw new Error(`The for each at line ${loop.line} was not checked`);
      out.push(
        `${indentation}for (const ${pick} of ${parent}.eachInstance(${objectConstant(object)})) {`,
      );
    } else {
      out.push(`${indentation}{`);
      out.push(`${inner}const ${pick} = ${parent}.child();`);
    }
    const lines: string[] = [];
    const children: EventNode[] = [];
    const tests = groupTests(items).map((group) => {
      const [first, second] = group;
      if (first !== undefined && second === undefined) return condition(first, pick);
      const branches = group
        .map((branch) => `${inner}    (branch) => ${condition(branch, "branch")},`)
        .join("\n");
      const isExclusive = second?.kind === "xor";
      const object = isExclusive && first && check.exclusive.get(first);
      return `${pick}.${isExclusive ? "exactlyOne" : "any"}([\n${branches}\n${inner}  ]${object ? `, ${objectConstant(object)}` : ""})`;
    });
    for (const item of items) {
      if (item.kind === "action") lines.push(...action(item, pick));
      else if (item.kind === "return") {
        lines.push(
          item.value === undefined
            ? owner?.returns === undefined
              ? "return;"
              : `return ${fallback(owner.returns)};`
            : `return ${expression(item.value, { pick, subject: undefined })};`,
        );
      } else if (item.kind === "event") children.push(item);
    }
    let actionsIndentation = inner;
    if (tests.length > 0) {
      out.push(
        tests.length === 1
          ? `${inner}if (${tests[0]}) {`
          : `${inner}if (\n${tests.map((test) => `${inner}  ${test}`).join(" &&\n")}\n${inner}) {`,
      );
      actionsIndentation = `${inner}  `;
    }
    for (const line of lines) out.push(actionsIndentation + line);
    for (const child of children) emitEvent(out, child, depth + 1, actionsIndentation, pick, owner);
    if (tests.length > 0) out.push(`${inner}}`);
    out.push(`${indentation}}`);
  };
  const emitHeader = (
    out: string[],
    { kind, id, name, disabled, line }: EventNode | SectionNode,
    indentation: string,
  ): void => {
    const header = [
      ...(disabled ? ["disabled"] : []),
      kind,
      ...(id === undefined ? [] : [id]),
      ...(name === undefined ? [] : [jsString(name)]),
    ].join(" ");
    out.push(`${indentation}// Line ${line}: ${header}${disabled ? ": it does not run." : ""}`);
  };
  const emitEvent = (
    out: string[],
    event: EventNode,
    depth: number,
    indentation: string,
    parent: string,
    owner: FunctionDeclarationNode | undefined,
  ): void => {
    emitHeader(out, event, indentation);
    if (event.disabled) return;
    emitBody(out, event.body, depth, indentation, parent, owner);
  };

  const variableLines = (indentation: string): string[] => [
    ...(scopes.has("game")
      ? [`${indentation}const ${gameVariables} = library.gameVariables(game);`]
      : []),
    ...(scopes.has("scene")
      ? [`${indentation}const ${sceneVariables} = library.sceneVariables(game);`]
      : []),
  ];

  const functionLines: string[] = [];
  for (const declaration of check.functions) {
    scopes = new Set();
    depthArgument = "depth + 1";
    const lines: string[] = [];
    emitBody(lines, declaration.body, 1, "    ", "caller", declaration);
    if (declaration.returns !== undefined)
      lines.push(`    return ${fallback(declaration.returns)};`);
    const parameters = declaration.parameters.map(
      (parameter) => `${parameterNames.get(parameter)}${typed(parameter.type)}`,
    );
    const signature = declaration.parameters
      .map((parameter) => `${parameter.name}: ${parameter.type}`)
      .join(", ");
    functionLines.push(
      `// ${sheet.items.includes(declaration) ? "Line" : `${SHARED_FUNCTIONS_PATH}, line`} ${declaration.line}: function ${declaration.name}(${signature})${declaration.returns === undefined ? "" : `: ${declaration.returns}`}`,
      `const ${functionNames.get(declaration)} = (${[`game${typed("Game")}`, `caller${typed("Picking")}`, `depth${typed("number")}`, ...parameters].join(", ")})${typed(declaration.returns ?? "void")} => {`,
      `  library.checkDepth(depth, ${jsString(declaration.name)});`,
      ...variableLines("  "),
      ...lines.map((line) => line.slice(2)),
      "};",
    );
  }

  scopes = new Set();
  depthArgument = "1";
  const body: string[] = [];
  const indentation = "      ";
  /** The events of a section run as if they were in its place (docs/adr/0078). */
  const emitItem = (item: SheetItem): void => {
    if (item.kind === "event") emitEvent(body, item, 1, indentation, "tick", undefined);
    if (item.kind !== "section") return;
    emitHeader(body, item, indentation);
    if (!item.disabled) item.body.forEach(emitItem);
  };
  sheet.items.forEach(emitItem);
  const runs = body.some((line) => !line.trimStart().startsWith("//"));
  const run = runs
    ? [
        "    run(game) {",
        "      const tick = library.startTick(game);",
        ...variableLines("      "),
        ...body,
        "    },",
      ]
    : ["    run() {", ...body, "    },"];
  const hasFunctions = check.functions.length > 0;
  const types = [
    "EventLibrary",
    ...(helpers.has("randomBelow") || hasFunctions ? ["Game"] : []),
    ...(hasFunctions ? ["Picking"] : []),
    "System",
  ];
  const helperLines = (Object.keys(HELPERS) as (keyof typeof HELPERS)[])
    .filter((name) => helpers.has(name))
    .flatMap((name) => [...HELPERS[name], ""])
    // The helpers above write their types only where a name is declared.
    .map((line) => (isTyped ? line : line.replace(/: (?:number|Game)\b/g, "")));
  return [
    `// Generated by the Fennec compiler from ${jsString(source)}.`,
    "// Do not edit: change the event sheet, and this module is generated again.",
    ...(isTyped ? [`import type { ${types.join(", ")} } from "@fennec-wge/runtime";`, ""] : []),
    "/** The event sheet this module was compiled from. */",
    `export const EVENT_SHEET_PATH = ${jsString(source)};`,
    "",
    ...helperLines,
    "/** Creates the system that runs the event sheet once per tick, top to bottom. */",
    `export function createEventSystem(library${typed("EventLibrary")})${typed("System")} {`,
    ...declarations.map((line) => `  ${line}`),
    ...functionLines.map((line) => `  ${line}`),
    "  return {",
    '    name: "fennec.events",',
    ...run,
    "  };",
    "}",
    "",
  ].join("\n");
}

const COMPARISONS: Readonly<Record<string, string>> = {
  "=": "===",
  "!=": "!==",
  "<": "<",
  "<=": "<=",
  ">": ">",
  ">=": ">=",
};

/** The value an expression reads from an object with no picked instance. */
function fallback(type: ValueType): string {
  return type === "number" ? "0" : type === "string" ? '""' : "false";
}

/** `holder.name`, or `holder["name"]` when the name is not a plain ASCII identifier. */
function property(holder: string, name: string): string {
  return /^[A-Za-z_$][\w$]*$/.test(name) ? `${holder}.${name}` : `${holder}[${jsString(name)}]`;
}

/**
 * A string literal. JSON is valid JavaScript, but the line and paragraph separators end a
 * `//` comment, so they are escaped too.
 */
function jsString(value: string): string {
  return JSON.stringify(value).replace(/[\u2028\u2029]/g, (separator) =>
    separator === "\u2028" ? "\\u2028" : "\\u2029",
  );
}

/** A camelCase identifier from a display name: `Big coin` → `bigCoin`, `Épée` → `epee`. */
function identifierFrom(name: string): string {
  const words = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .split(/[^A-Za-z0-9]+/)
    .filter((word) => word !== "");
  const joined = words
    .map(
      (word, index) =>
        (index === 0 ? word.charAt(0).toLowerCase() : capitalize(word.charAt(0))) + word.slice(1),
    )
    .join("");
  return joined === "" || /^[0-9]/.test(joined) ? `object${capitalize(joined)}` : joined;
}

function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

/**
 * Hands out unique identifiers: `fennecId`, then `fennecId2`. Every name it gives holds an
 * upper-case letter or a digit after its first letter, so none is a JavaScript keyword,
 * and none is `game`, `library`, `tick`, `entity`, `variables`, a helper or `pickN`.
 */
class Names {
  private readonly used = new Set<string>();

  claim(wanted: string): string {
    let name = wanted;
    for (let suffix = 2; this.used.has(name); suffix++) name = `${wanted}${suffix}`;
    this.used.add(name);
    return name;
  }
}
