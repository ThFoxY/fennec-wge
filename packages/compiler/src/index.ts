/**
 * @fennec-wge/compiler: reads event sheets written in the Fennec event syntax, checks them
 * against the project and its plugins, formats them, and compiles them to TypeScript or
 * JavaScript modules that run in the runtime (docs/adr/0014, docs/adr/0052 to 0057). Pure: it reads
 * no file, so it runs in Node and in the browser alike.
 */
export { FUNCTION_NAMES } from "./check-expressions.ts";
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
export {
  addEventIds,
  formatEventLine,
  formatEventSheet,
  formatExpression,
  formatObjectName,
  formatOwner,
} from "./format-sheet.ts";
export type { ModuleLanguage } from "./generate.ts";
export type { EventSheetIssue, EventSheetIssueCode } from "./issues.ts";
export { findObjectReferences, renameInSheet, type SheetRenames } from "./object-references.ts";
export { type EventLine, type ParseResult, parseEventLine, parseEventSheet } from "./parse.ts";
export { SECTION_ICONS } from "./section-icons.ts";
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
  ForEachNode,
  FunctionDeclarationNode,
  FunctionNode,
  GroupNode,
  LiteralNode,
  NegationNode,
  ObjectNameNode,
  ObjectVariableNode,
  OrNode,
  ParameterNode,
  ReturnNode,
  ScopeVariableNode,
  SectionColors,
  SectionItem,
  SectionNode,
  SheetItem,
  SourcePosition,
} from "./syntax-tree.ts";
