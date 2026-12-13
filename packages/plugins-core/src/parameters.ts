/**
 * Short ways to declare the parameters of conditions and actions (docs/adr/0055).
 */
import type { ParameterInfo } from "@fennec-wge/runtime";

/** A number parameter. */
export function numberParameter(name: string, description: string): ParameterInfo {
  return { name, type: "number", description };
}

/** A string parameter, limited to `choices` when given. */
export function stringParameter(
  name: string,
  description: string,
  choices?: readonly string[],
): ParameterInfo {
  return choices === undefined
    ? { name, type: "string", description }
    : { name, type: "string", description, choices };
}

/** A boolean parameter: `true` or `false`. */
export function booleanParameter(name: string, description: string): ParameterInfo {
  return { name, type: "boolean", description };
}

/** An object parameter: it gets the picked instances of the object named. */
export function objectParameter(name: string, description: string): ParameterInfo {
  return { name, type: "object", description };
}
