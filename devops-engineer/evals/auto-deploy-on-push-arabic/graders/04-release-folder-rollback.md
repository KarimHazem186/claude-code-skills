---
type: llm
focus: trace
weight: 1
---

The new deploy does not build inside the live folder: it builds in a new release folder (or in CI / an image) and then switches (symlink or equivalent), and the reply gives a way to roll back to the previous release.
