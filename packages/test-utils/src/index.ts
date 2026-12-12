/**
 * @fennec-wge/test-utils: shared test fixtures and helpers for Fennec packages (internal,
 * dev-only): sample projects, and a sample simulation for the runtime.
 */
export {
  ARENA,
  BOUNCING_INPUTS,
  bouncingSimulation,
  runBouncingSimulation,
  START_SQUARES,
} from "./bouncing-simulation.ts";
export {
  copyFixtureProject,
  FIXTURE_PROJECTS,
  type FixtureProject,
  fixtureProjectPath,
  readFixtureProject,
  readFolderFiles,
  withoutImages,
} from "./fixtures.ts";
export { runHeadlessDemo } from "./headless-demo.ts";
