# ADR-0086: Show a 16:9 picture for each project, taken by the editor or chosen

- Status: Proposed
- Date: 2026-12-28
- Deciders: @ThFoxY (maintainer)

## Context

The home screen shows projects as cards. A picture is easier to recognize than a name, but few users
will make one, and an image that changes at each save would fill the Git history.

## Decision

- **By default**, the icon of the style of the first scene.
- **Taken by the editor.** On a manual save, never an automatic one, the editor draws the scene
  shown, without its grid and guides, at 640×360 at most. The picture stays with the recent
  projects of the device ([ADR-0085](0085-recent-projects.md)), never in the project. A setting of
  the project turns it off.
- **Chosen by the user.** A PNG, JPEG or WebP image is copied to `assets/`, and `picture` in
  `fennec.json` holds its path. Fennec never replaces it. Removing it brings the automatic one back.
- **Never cropped.** A picture that is not 16:9 is shown whole, over a blurred copy of itself.
  1280×720 is advised.
- **WebP** where the browser can write it, JPEG elsewhere.

Rejected alternatives:

- The automatic picture in the project: a changed binary file in many commits, and conflicts.
- Cropping to fill the card: it hides the title or the hero.

## Consequences

- A teammate who clones the project sees the icon until their first save, unless a picture was
  chosen.
- The capture is made after the save, so it cannot delay or fail it.
