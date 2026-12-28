# ADR-0091: Save every five minutes by default, and only what changed

- Status: Proposed
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

A crash or a closed page loses the edits since the last save. During a jam, an hour can be lost.
A save writes only the files that changed ([ADR-0067](0067-project-storage-per-platform.md)), so it
does not stop the user. Saving at each change would keep the disk and Git tools busy all the time.

## Decision

- **Every 5 minutes** by default. The user can choose 10, 15 or 30 minutes, or never.
- **Only when there is something to save**, with the rules of any save: refused while the project
  has errors, and stopped when another program changed a file.
- **Never in the way.** An automatic save waits for the end of a drag, of a text being typed, or of
  a dialog. It opens no window: the status bar says when it was made, or why it was not.
- **Zip projects** have no automatic save: each one would be a download.
- **It takes no picture** of the project ([ADR-0086](0086-project-picture.md)), makes no commit and
  keeps the undo steps ([ADR-0069](0069-undo-and-redo-keep-earlier-files.md)).

Rejected alternatives:

- Off by default: those who lose work are those who did not know the setting.
- 1 or 2 minutes: little to gain, more files changed under the eyes of Git tools.
- Hidden copies beside the project: a second truth to compare after a crash. It may come later,
  for projects with errors.

## Consequences

- A project with an error for an hour is not saved for an hour: the status bar must say it
  clearly.
- The setting belongs to the user, not to the project
  ([ADR-0094](0094-where-preferences-are-stored.md)).
