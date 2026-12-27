/**
 * @fennec-wge/compiler: reads event sheets written in the Fennec event syntax, checks them
 * against the project and its plugins, formats them, and compiles them to TypeScript
 * modules that run in the runtime (docs/adr/0014, docs/adr/0052 to 0057). Pure: it reads
 * no file, so it runs in Node and in the browser alike.
 */
export type { EventSheetContext, EventSheetObject } from "./check-names.ts";
export {
  type CompileOptions,
  type CompileResult,
  checkEventSheet,
  compileEventSheet,
  createEventsCheck,
  type EventPlugins,
  type EventSheetCheck,
} from "./compile.ts";
export { addEventIds, formatEventSheet } from "./format-sheet.ts";
export type { EventSheetIssue, EventSheetIssueCode } from "./issues.ts";
export { findObjectReferences, renameInSheet, type SheetRenames } from "./object-references.ts";
export { type ParseResult, parseEventSheet } from "./parse.ts";
export type {
  ActionNode,
  AssignmentNode,
  AssignmentOperator,
  BinaryNode,
  BinaryOperator,
  BodyItem,
  CallNode,
  CommentNode,
  ComparisonNode,
  ComparisonOperator,
  ConditionNode,
  EventNode,
  EventSheet,
  ExpressionNode,
  FunctionNode,
  GroupNode,
  LiteralNode,
  NegationNode,
  ObjectNameNode,
  ObjectVariableNode,
  ScopeVariableNode,
  SourcePosition,
} from "./syntax-tree.ts";
