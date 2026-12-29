# Changelog

## 0.2.0 — 2026-12-29

- `gl`: +7 calls for the water scene — `uniform4f`, `uniform2f`, `uniform1i`,
  `active_texture`, `bind_texture`, `blend_func`, `depth_mask` (37 total).
- `consts`: +18 `GL_*` constants (`GL_SRC_ALPHA`, `GL_ONE_MINUS_SRC_ALPHA`,
  `GL_ONE`, `GL_ZERO`, `GL_FUNC_ADD`, `GL_TEXTURE_2D`, `GL_TEXTURE0`,
  `GL_TEXTURE1`, `GL_TEXTURE_WRAP_S`, `GL_TEXTURE_WRAP_T`,
  `GL_TEXTURE_MIN_FILTER`, `GL_TEXTURE_MAG_FILTER`, `GL_REPEAT`, `GL_LINEAR`,
  `GL_LINEAR_MIPMAP_LINEAR`, `GL_RGBA`, `GL_RGBA8`, `GL_UNSIGNED_BYTE`, 35 total).
- toolchain: `package.lock` `verify` dep bumped to Blood `v0.0.26`; `blood check`
  and the full test suite pass on 0.0.26 (the lock moved with the toolchain).
- `record`: `Call` variants for the 7 calls (38 total; `CALL_KINDS` = 38),
  `Fake` implementations, `replay` arms, and tests.
- `host.js`: the matching `gl_*` entries plus a `texture` handle table.
- `tools/host-table-check.mjs`: the "unknown kind" probe now uses `nonsense`
  since `texture` is a real kind.

## 0.1.0 — 2026-12-24

First release: the WebGL2 binding subset a Blood 3D scene uses, a checked
constant table, and a host contract that can be tested without a browser.

- `gl`: `extern service WebGl` with the 30 WebGL2 calls `blood-porto` uses,
  symbols unchanged from that package (`gl_create_context` … `gl_disable_blend`).
- `consts`: 17 `GL_*` constants. `blood-porto` shipped 15 of them; the two added
  here are `GL_UNSIGNED_INT` and `GL_STATIC_DRAW`, which the 30 calls' arguments
  imply.
- `record`: `Call` (30 variants), `Log`, `service Record` (the same 30 members
  as `WebGl`), `layer Fake`, `replay` — the in-VM host the tests install.
- `host`: the JS host contract — handles, fresh views on `memory.grow`,
  NUL-terminated UTF-8 strings, one error path (`CheckLog`/`CheckKind` +
  the in-VM `LogErrors`), and the one-counter rule (`mint(kind, object)`).
- `host.js`: the reference JavaScript host (`createHost(gl, memory, { onError
  })`, also returning `mint(kind, object)`) implementing the 30 `gl_*` imports.
- `tools/host-table-check.mjs`: asserts `src/gl.blood` ↔ `host.js` one-to-one
  and drives the table against a stub context for the handle, unbind,
  `memory.grow` view, single-log and page-mint rules.
- Tests: 27 across `consts_tests.blood` (11) and `record_tests.blood` (16),
  including two `verify.property` invariants. `blood check` clean.
- Consumed by `blood-porto`: its `web/gl.blood` and `web/gl_consts.blood` are
  deleted in favour of this package, and its page verifies the binding in
  headless Chrome (`tools/verify-render.mjs`).
