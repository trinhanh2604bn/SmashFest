---
name: smashfest-asset-workshop
description: Create, import, relight, reskin, or validate 3D game assets in the SmashFest workshop. Use for GLB creation, game lighting, camera feel, asset recipes, and MCP tools for this project.
---

# SmashFest Asset Workshop

Work from `lo-gom` and read [the workshop guide](../../../lo-gom/docs/asset-workshop.md) for supported formats and the MCP workflow.

- Preview against the game's camera and light before baking any changes. Use the same camera on both sides of the comparison. Studio lighting and camera sensitivity are preview settings.
- Use the Reskin draft for existing targets, cannon, ball, and table. Keep saved reskin IDs stable so earlier drafts and game data still load. A geometry change requires a compatible GLB and a separate review of collider fit and impact states.
- Export new geometry as glTF 2.0 binary. Preserve the model's pivot, scale, animations, and painted textures when replacing an existing asset. Check the normal game entry point and workshop import.
- When adding a prompt-edit field, use the shared validator in `src/editor/asset-edit.js` and keep the MCP tool and browser behavior consistent.
- Use local assets and document the source and license for third-party files. Run the production build and the Artifact packaging script when changing imported formats.
