# Changelog

## 0.1.0 (unreleased, W0–W2)

Not a release yet. What exists:

- `gl`: `extern service WebGl` with the 30 WebGL2 calls `blood-porto` uses, symbols
  unchanged from that package (`gl_create_context` … `gl_disable_blend`).
- `consts`: 17 `GL_*` constants. `blood-porto` ships 15 of them; the two added
  here are `GL_UNSIGNED_INT` and `GL_STATIC_DRAW`, which the 30 calls' arguments
  imply.
- `record`: `Call` (30 variants), `Log`, `service Record` (the same 30 members
  as `WebGl`), `layer Fake`, `replay` — the in-VM host the tests install.
- `host`: the JS host contract — handles, fresh views on `memory.grow`,
  NUL-terminated UTF-8 strings, one error path (`CheckLog`/`CheckKind` +
  the in-VM `LogErrors`).
- `host.js`: the reference JavaScript host (`createHost(gl, memory, { onError
  })`) implementing the 30 `gl_*` imports.
- `tools/host-table-check.mjs`: asserts `src/gl.blood` ↔ `host.js` one-to-one
  and drives the table against a stub context for the handle and view rules.

Still to come before a release (W3, `plan/PLAN.md` §8): tag `v0.1.0`,
`blood-porto/web/package.blood` depending on this package with its
`gl.blood` + `gl_consts.blood` deleted, and the three awesome-list PRs.

