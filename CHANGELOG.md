# Changelog

## 0.1.0 (unreleased, W0 scaffold only)

Not a release yet. What exists:

- `gl`: `extern service WebGl` with the 30 WebGL2 calls `blood-porto` uses, symbols
  unchanged from that package (`gl_create_context` … `gl_disable_blend`).
- `consts`: 17 `GL_*` constants. `blood-porto` ships 15 of them; the two added
  here are `GL_UNSIGNED_INT` and `GL_STATIC_DRAW`, which the 30 calls' arguments
  imply.

Still to come before this is a release (W1–W3, `plan/PLAN.md` §8):

- `src/record.blood` + `record_tests.blood` — the in-VM record/replay provider.
- `src/host.blood` — the JS host contract, and the reference `host.js`.
- `consts_tests.blood`, the JS import-table check, then `v0.1.0`.

