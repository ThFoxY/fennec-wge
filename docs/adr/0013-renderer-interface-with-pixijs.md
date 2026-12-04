# ADR-0013: Render with PixiJS v8 behind a Fennec renderer interface

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D13 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

Fennec wants modern GPU APIs today and the freedom to change backend later, including for 3D.

## Decision

Rendering goes through a Fennec renderer interface. The first backend uses PixiJS v8 with WebGPU and a WebGL2 fallback.

## Consequences

- No package other than `@fennec-wge/renderer` imports PixiJS.
- The interface is specified in an ADR during M3.
