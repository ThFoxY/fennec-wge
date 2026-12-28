# ADR-0092: Ask GitHub for new versions and release notes

- Status: Proposed
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

The home screen offers an update and shows release notes, with a mark on those not read yet. Today
the editor asks the network for nothing: its Content Security Policy forbids it.

## Decision

- **One source:** the releases of Fennec's repository, through GitHub's public API, without an
  account or a token.
- **When:** once at each start, at most once an hour. A setting turns it off. Without a network,
  the last notes read are shown, and nothing complains.
- **Nothing is sent** about the user or their projects. GitHub sees the address of the computer, as
  for any site; the setting says so.
- **The policy** of the editor allows `https://api.github.com`, and no other address. The isolated page
  of the game ([ADR-0076](0076-play-in-an-isolated-page.md)) still allows none.
- **Notes are text from outside.** They are shown from a small set of Markdown (titles, lists, bold,
  code, links), built as elements, never as HTML. Links open in the browser.
- **On the web**, there is no update button: the page is always the latest version.
- **On the desktop**, "Update now" installs a signed package. Until packages are signed (M12), it
  opens the page of the release.

Rejected alternatives:

- A server of our own: one to pay for and protect.
- Notes shipped with the editor: they cannot announce the next version.
- Updating without asking: never in the middle of a jam.

## Consequences

- GitHub limits calls without an account to 60 an hour for each address: enough here, but a
  school may share one. A refusal is treated like no network.
- The security audit covers the Markdown reader and the policy.
