# ADR-0025: Support the latest two versions of major browsers

- Status: Accepted
- Date: 2026-11-29
- Deciders: @ThFoxY
- Source: decision D25 of the [project brief](https://github.com/ThFoxY/fennec-wge/blob/main/docs/archive/2026-11-29-project-brief.md)

## Context

The File System Access API, which lets the editor open a project folder directly, exists only in Chromium browsers.

## Decision

Fennec supports the latest two versions of Chrome, Edge, Firefox and Safari. Chromium browsers open project folders directly; other browsers use zip import and export, or the desktop app.

## Consequences

- End-to-end tests run on Chromium, Firefox and WebKit.
