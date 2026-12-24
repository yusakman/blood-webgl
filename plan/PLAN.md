# Plan: blood-webgl

WebGL2 bindings and a testable host contract for [Blood](https://github.com/anomalyco/blood):
an `extern service` for the WebGL2RenderingContext subset a 3D scene needs, a checked
constant table, and an in-VM record/replay host so bindings can be tested without a
browser.

Target compiler: Blood `v0.0.19` (same as `blood-math3d` and `blood-porto`).

Status: **plan — not started. Foundation release first, by design.**

---

## 1. Why this exists

Nothing in the Blood ecosystem exposes WebGL2. Verified against all three
awesome lists:

| List | Graphics entries | WebGL |
| --- | --- | --- |
| `neiii/awesome-blood` | none — no WebGL/OpenGL/WebGPU/Vulkan/SDL/canvas/GLSL at all | — |
| `rbobillot/awesome-blood` | `blood-of-duty` (WebGPU), `blood-gpu-lexer` (WebGPU), `bgpu` (wgpu port, currently ⚠️ failing), `vein` (Metal/Vulkan), `bloodmark` (PDF/HTML canvas) | none |
| `ExtraBinoss/awesome-blood` | the same WebGPU/Metal/SDL names, plus `blood-liquid-glass` (WebGL2 **adapter**, not a package) | none |

`blood-porto` had to hand-write the bindings to ship its scene:
`web/gl.blood` (30 `extern service` members), `web/gl_consts.blood` (15 of the
~1200 enum values), and the JavaScript host half in `site/static/app.js`
(handle tables, `readCStr`, `memory()` view rebuilds). Three problems:

1. **Untestable.** The binding layer only runs inside a browser. Nothing asserts
   that a draw emits the right call sequence, or that a constant has the right
   numeric value.
2. **Unchecked.** 15 hand-typed enum values, no reference to a spec table. One
   transposed digit (`GL_LEQUAL` vs `GL_LESS`) is a silent wrong render.
3. **Duplicated.** Every Blood browser-3D project would rewrite the same externs
   and the same JS host table.

Extracting it gives a package to depend on, a gap filled on the lists, and —
the actual point — a **contract that can be tested and then trusted**.

### What it is not

- Not a renderer, scene graph, glTF loader, shader compiler or math library.
  Those are `blood-math3d` (published: math), `blood-gltf`, `blood-render3d` (later).
- Not a complete mirror of the WebGL2 spec. See §3: this is a **foundation**,
  deliberately small, with the gaps named rather than hidden.
- Not WebGPU. `bgpu` is the wgpu-shaped path; this is WebGL2 because it is the
  ubiquitous target and the least binding surface (`PLAN.md` §13 in blood-porto).

---

## 2. What "foundation" means

Blood is pre-alpha (`v0.0.19`); APIs move between releases and `blood guide ffi`
warns to re-check the ffi shape each time. A package that tries to cover all of
WebGL2 at once would be:

- ~250 functions + ~1200 constants of surface to hand-verify, against a spec
  that only exists for a language that breaks;
- mostly *untestable* without a browser, so the volume buys unverified surface;
- wrong-footed the first time the `extern service`/`@export` shape changes.

So v0.1 does the two things that are hard and that every later layer needs:

1. **The host contract.** A record/replay host that proves the binding layer's
   behavior in the VM. This is the piece that makes everything after it cheap.
2. **The constant table.** Generated from the WebGL2 spec, checked in, so enum
   values stop being guesses.

The function list stays **the 30 the portfolio actually calls**. Additions are
driven by a consumer that needs them (M4 animation needs UBOs, M7 post needs
render targets), not by spec completeness. The README states the exact scope in
a "What's covered" table so no one assumes more.

---

## 3. Scope: the `Core` set for v0.1

### 3.1 Imported functions (30, from `blood-porto/web/gl.blood`)

| Group | Functions |
| --- | --- |
| Context | `create_context` |
| Shaders | `make_shader`, `shader_source`, `compile_shader`, `make_program`, `attach_shader`, `link_program`, `use_program` |
| Buffers | `make_buffer`, `bind_buffer`, `buffer_data_f32`, `buffer_data_u16`, `buffer_data_u32` |
| Geometry | `make_vertex_array`, `bind_vertex_array`, `enable_attrib`, `attrib_pointer`, `attrib_pointer_int` |
| Frame | `viewport`, `clear`, `draw_elements`, `draw_arrays` |
| Uniforms | `uniform_matrix4fv`, `uniform3f`, `uniform1f` |
| State | `enable_depth`, `enable_cull`, `disable_cull`, `enable_blend`, `disable_blend` |

(30 as written in `blood-porto`; the count is the call surface, not a promise of
completeness — see §3.3.)

### 3.2 Known gaps, named

Missing from v0.1 and needed later, each with an owner:

| Gap | Needed by | Notes |
| --- | --- | --- |
| UBOs: `bind_buffer_base`, `bind_buffer_range`, `get_uniform_block_index`, `uniform_block_binding` | M4 skinning (bone-matrix UBO ring) | additive; no existing call changes |
| Textures: `create_texture`, `bind_texture`, `tex_image_2d`, `tex_parameter_i`, `generate_mipmap`, `active_texture` | M2/M7 materials, IBL | additive |
| Framebuffers: `create_framebuffer`, `bind_framebuffer`, `framebuffer_texture_2d`, `renderbuffer_*` | M7 HDR target / post chain | additive |
| Attributes: `vertex_attrib_divisor`, `vertex_attrib_pointer` with an integer type | instancing, M4 | additive |
| Uniforms: `uniform1i`, `uniform2f`, `uniform4f`, `uniform_matrix3fv`, sampler + array variants | materials | additive |
| Draw: `draw_arrays_instanced`, `draw_elements_instanced` | instancing | additive |
| Program introspection: `get_attrib_location`, `get_active_uniform` | shader authoring | additive |
| Errors: `get_error`, `get_shader_info_log`, `get_program_info_log` | debugging | additive; the host currently `console.error`s these |
| Context loss: `is_context_lost`, `get_context_attributes` | production | additive |

Nothing in the list changes an existing signature, which is the test for whether
v0.1 chose the right contract.

### 3.3 The rule for adding a function

1. A consumer (`blood-porto` or a later package) calls it and cannot proceed.
2. The constant it needs is in `consts.blood`.
3. A record/replay test covers the call sequence it participates in.

No additions for symmetry, for "the spec has it", or for a hypothetical consumer.

---

## 4. Package shape

```
blood-webgl/
├── plan/PLAN.md         this document
├── package.blood        Package { name: "webgl", version: "0.1.0" }
├── README.md            usage + the "What's covered" table
├── AGENTS.md            from the package template
├── .gitignore           from the package template
├── .gitattributes       from the package template
├── src/
│   ├── gl.blood         extern service WebGl (the 30, plus later groups)
│   ├── consts.blood     checked WebGL2 constants
│   ├── host.blood       extern service WebGlHost (the JS host contract) — §5
│   └── record.blood     provide { WebGl.Record }: the in-VM fake
├── record_tests.blood   call-sequence tests
├── consts_tests.blood   constant-table spot checks
└── scratch.blood?_      not used; testing lives in *_tests.blood
```

Namespace: `webgl` everywhere. `src/` files share the parent namespace, like
`blood-math3d`.

### Manifest

```blood
Package {
    name: "webgl"
    version: "0.1.0"
    test_deps: [Dep { name: "verify", source: .Blood }]
}
```

No `deps`. FFI is declared as the guide requires — `extern service` needs
`ffi: Ffi { symbols: [...] }` naming the C/JS symbols (the `gl_*` imports):

```blood
Package {
    name: "webgl"
    version: "0.1.0"
    ffi: Ffi { symbols: ["gl_*"] }
    test_deps: [Dep { name: "verify", source: .Blood }]
}
```

(Exact `Ffi` field shape confirmed against `blood guide ffi` and the wasm notes:
`common: Link { ld_flags: ["--allow-undefined"] }` belongs in the **consumer's**
package, not here — the guide says a wasm-only `allow-undefined` build "needs its
own package". `blood-porto/web/package.blood` keeps that half.)

---

## 5. The host contract

The binding layer is one half of the pair. The other half is JavaScript, because
WebGL2 has no Blood-side implementation. v0.1 defines that boundary explicitly so
it stops being whatever `app.js` happened to do.

### 5.1 Handles and memory

- **Handles are `u32` ids minted by the host.** `0` means "failed / none".
  Blood never sees a `WebGL*` object. The host keeps `Map<u32, object>` tables
  per kind (buffers, shaders, programs, vaos, later textures/framebuffers).
- **Data crosses as slices.** `[f32]`/`[u32]`/`[u16]` or `[u8]` pass
  `(ptr, size_t)`; JS wraps them as a typed-array view over `memory.buffer`.
- **Views must be rebuilt after `memory.grow`.** The host holds `memory.buffer`
  fresh on every call rather than caching a view — the one rule a future host
  must not break (§9 risk).
- **Strings are `std.ffi.CStr`**; the host reads NUL-terminated bytes and decodes
  UTF-8. Static shader sources use `c"..."`.

### 5.2 Errors

The host returns `0`/`false` for failure and logs the GL info log through a
single `host_log` call rather than `console.error` buried in each import
(change from `blood-porto`, where six imports log independently). One path is
testable and replaceable.

### 5.3 The record/replay host (the piece that earns the package)

`provide { WebGl.Record }` makes the 30 imports recordable. A test asserts an
exact call sequence:

```blood
test "a textured draw emits the expected sequence" {
    provide { WebGl.Record } {
        # ... call the binding layer ...
        let log = WebGl.Record.calls()
        assert log.len() == 7
        assert log[0] == .make_program
        assert log[1] == .attach_shader(_, _)
        # ...
    }
}
```

Design:

- `WebGl.Record` is a `extern service`-shaped provider the tests install; it
  appends a `Call` value per invocation to a backing `Vec<Call>` it owns and
  exposes through `calls()`/`clear()`.
- Because a `provide` block's state cannot live in a global (Blood has no
  mutable globals — the same constraint `blood-porto` solved with the JS-owned
  arena), `Record` takes a `mut [u8]` arena the test allocates, exactly the way
  `web/state.blood` does. No `std.Unsafe`.
- Assertions are exact sequences, not "at least": a draw that silently gains an
  extra bind or loses a `useProgram` is a test failure. This is the property
  `blood-porto` could not check at all.
- `verify` properties where a sequence is parametric: "every draw is preceded by
  the matching `use_program`", "no handle is bound after it is deleted".

### 5.4 Record is a host, not a mock

`WebGl.Record` implements the **same** `extern service WebGl` shape as the real
host, so code under test does not know which it is running against. That is what
makes the tests meaningful: they exercise the real binding layer, not a stub of
it.

---

## 6. The constant table

`consts.blood` holds the `GL_*` values the `Core` functions need. v0.1 ships 17:
the 15 `blood-porto` uses, plus the two its function arguments imply but it never
declares — `GL_UNSIGNED_INT` (for `draw_elements`) and `GL_STATIC_DRAW` (for the
`buffer_data_*` calls, which hardcode it in JS today).

Values are checked against the Khronos WebGL2 spec table, not typed from memory.
A generator (`tools/gl-enums`-shaped) is what grows the table when it passes a
screen; hand-editing is the failure mode this avoids.

- Prefix: `GL_`. `u32` values (the spec's decimal values).
- `consts_tests.blood` spot-checks the values that are easy to transpose, and a
  generation script (`tools/gl-enums`-shaped, later) is how the table grows —
  hand-editing is the failure mode this avoids.
- Not all ~1200. The table grows with the function list, under §3.3.

---

## 7. Testing strategy

| Layer | Test | Engine |
| --- | --- | --- |
| Constant values | `consts_tests.blood` — spot-check the easily-transposed values | VM |
| Call sequences | `record_tests.blood` — draw emits exact sequence; failed compile returns false and logs once | VM |
| Handle semantics | record host: `0` is never bound; unknown handle is a no-op, not a trap | VM |
| Arena discipline | record host over a caller-allocated arena; no alloc in the hot path | VM |
| `verify` properties | sequence invariants (draw after use_program; no bind of deleted handle) | reference engine |
| Real host (JS) | a Node test with a stub `WebGL2RenderingContext`, asserting the import table matches `gl.blood` one-to-one | Node, in `blood-porto` |

The Node table check is the guard against the two halves drifting: every
`extern service` symbol must exist in the JS import table, and vice versa.

`blood check` and `blood test` after every edit, per `AGENTS.md`.

---

## 8. Milestones

**W0 — Scaffold (this plan lands here)**
- `package.blood`, `AGENTS.md`, `.gitignore`, `.gitattributes`, `README.md`.
- `src/consts.blood` + `consts_tests.blood` (the 15 + implied constants).
- `src/gl.blood`: the 30 `extern service` members, moved from `blood-porto`
  verbatim (names and symbols unchanged so the port is a drop-in).

**W1 — The record host**
- `src/record.blood` + `record_tests.blood`: the 30 calls recorded into a
  caller arena; one exact-sequence test per group (shader, buffer, geometry,
  frame); handle-edge tests.
- Gate: `blood test` passes, including the call-sequence assertions.

**W2 — Host contract doc + JS reference host**
- `src/host.blood` documents the JS side as a contract (handles, view rebuilds,
  one log path).
- A reference `host.js` in `blood-porto/site/static/` is refactored to match the
  contract; the Node table check (§7) is added there.
- Gate: portfolio still renders in headless Chrome (its M2/M3 checks).

**W3 — Publish**
- Tag `v0.1.0`, `blood-lang` topic, README with the "What's covered" table.
- `blood-porto/web/package.blood` depends on it and its `gl.blood` /
  `gl_consts.blood` are deleted.
- PRs to the three awesome lists (same shape as `blood-math3d`: `projects.json`
  for neiii, `Project` block for rbobillot, one README line for ExtraBinoss).

Later milestones (not v0.1, additive by §3.3): UBOs for M4, textures + FBOs for
M2/M7, introspection, context loss.

---

## 9. Risks and how we handle them

| Risk | Mitigation |
| --- | --- |
| Pre-alpha `extern service`/`@export` shape changes | pin `toolchain: "0.0.19"`; re-check `blood guide ffi` each release; keep the surface small (30, not 250) so a migration is cheap |
| Wasm `--allow-undefined` needs its own package | the consumer's `package.blood` carries `ffi.common`; this package declares only the import symbols |
| JS views invalidated by `memory.grow` | host rule: rebuild views from `memory.buffer` on every call (§5.1); Node table test cannot catch this — headless Chrome check does |
| `provide` state without mutable globals | `Record` uses a caller-allocated arena, same pattern as `web/state.blood`; no `std.Unsafe` |
| Scope creep to the full spec | §3.3 rule: a consumer must call it; the README lists what is covered, and a gap table lists what is not |
| Two halves (Blood + JS) drift | Node test asserts the import table matches `gl.blood` one-to-one (§7) |
| Testing only the mock | `Record` implements the same service shape as the real host, so the real binding layer is what runs (§5.4) |

---

## 10. Open decisions

1. **`Record` storage** — caller-allocated `mut [u8]` arena (recommended; matches
   `web/state.blood` and needs no `std.Unsafe`), or does `blood test` expose
   test-local storage that removes the manual arena entirely? Confirm against
   `blood guide` before W1.
2. **Generated vs checked table** — the 17 constants are checked by hand for v0.1
   and a generator is added in W3, or generate from the spec in W0?
   Recommendation: the former; the generator is only worth it once the table
   passes a screen.
3. **Host file location** — a reference `host.js` in this repo (for consumers too)
   or only in `blood-porto` as the first consumer?
   Recommendation: ship it here in W2 as `host.js`, since it is the contract.
4. **`blood-porto` migration** — delete `web/gl.blood` + `web/gl_consts.blood`
   in W3 (recommended; otherwise two sources of truth persist).

---

## 11. Implementation status (live log)

**W0 — done, mostly.**
- `package.blood` with `ffi: Ffi { symbols: ["gl_*"] }` and the `verify` test dep;
  `package.lock` generated by `blood pkg lock` on ext4.
- `src/gl.blood`: the 30 members moved from `blood-porto/web/gl.blood` verbatim.
- `src/consts.blood`: 17 constants — porto's 15 plus `GL_UNSIGNED_INT` and
  `GL_STATIC_DRAW`.
- `README.md` with the "What's covered" table and the "Why it stops here" note;
  `CHANGELOG.md`; `LICENSE`; `AGENTS.md`; `.gitignore`; `.gitattributes`.
- `blood check` → `ok: check`; `blood lint` has no findings in this package
  (the noise is all in the `verify` dependency).
- Not in W0: `consts_tests.blood` (W0 listed it; it is a test file, so it lands
  with W1's test pass instead — no test runner coverage exists yet).

**W1 — done.**
- `consts_tests.blood`: 11 tests — the 17 values one by one, the easily
  transposed pairs (`GL_LEQUAL`/`GL_LESS`, `GL_COLOR_BUFFER_BIT`/
  `GL_DEPTH_BUFFER_BIT`, `GL_UNSIGNED_SHORT`/`GL_UNSIGNED_INT`,
  `GL_VERTEX_SHADER`/`GL_FRAGMENT_SHADER`, `GL_ARRAY_BUFFER`/
  `GL_ELEMENT_ARRAY_BUFFER`), and one test that all 17 are distinct.
- `src/record.blood`: `Call` (30 variants, one per `WebGl` member, arguments as
  recorded scalars — a `CStr` as `(addr, len)`), `Log` (`calls()`/`clear()`/
  `used()`/`new_with_capacity`), `service Record` (the same 30 members and
  signatures as `WebGl`), `layer Fake(Shared<Mutex<Log>>) : Record`, and
  `replay(calls, n)`.
- `record_tests.blood`: 15 tests — one exact sequence per group (shader,
  buffer, geometry, frame, uniform, state, context), draw-after-use_program,
  0-never-minted / 0 recorded as given, unknown handle as a no-op, handle mint
  order, `clear()`, replay-with-no-allocation (`@budget(max_heap_allocs: 0)`),
  and two `verify.property` invariants (draw after a live `use_program`; one
  `Call` per invocation).
- `blood check` → `ok: check`; `blood test` → 27 picked, 27 passed; `blood lint`
  has no findings in this package.

**Corrections to the plan from writing W1 (the compiler decided these):**

1. **`layer Recording(...) : WebGl` is refused.** `blood check` rejects any
   layer over an `extern service` (`layer_service_mismatch`: "`webgl.WebGl` is
   an `extern service`, provided by the host at run time"). Neither
   `layer X : WebGl` nor `provide { WebGl = X }` compiles, so the record host
   could not be a layer over the real service as §5.4 assumed. It is a second
   `service Record` with the same 30 members, and the test body's service is
   `Record` (`fn build_program() needs { Record }`). A consumer's scene code
   keeps `needs { WebGl }`; the record layer is for testing, which is where
   `needs { Record }` is written. The real `WebGl` `extern` declarations stay
   the only ones with C symbols.
2. **Storage is not a `mut [u8]` arena.** The arena pattern from
   `web/state.blood` is a `[f32]` slice of numbers the host writes; it cannot
   hold a `Vec<Call>` or `Option<Call>`. What works (and is what the tests use)
   is a `Shared<Mutex<Log>>` handle: the caller allocates the `Mutex<Log>`,
   shares one handle into the layer, and reads the log back through it after
   the `provide` block. `Mutex` is `linear`, so the layer takes it by `move`
   and the test releases it. No `std.Unsafe`, no mutable global, no arena.
3. **`Log` is heap-backed, not an arena slice.** A fixed `[Call]` sink needs
   either an out-of-line pointer (refused without `std.Unsafe`) or a `Vec`
   anyway; the zero-allocation claim moved from "no arena" to the replay path:
   `replay` over a pre-sized `Log` runs under `@budget(max_heap_allocs: 0)`
   (asserted), while recording itself pushes into a `Vec` that grows once per
   capacity doubling.
4. **Not every `Call` compares by equality.** `Call` carries an address for
   each `CStr` argument, so two records of the same call differ by pointer.
   Tests assert the payload fields (shader id, length, floats count) and never
   the raw address; `c"..."` literals have their own `.rodata` address.
5. **`CStr.len` is the byte count without the NUL** (`std.ffi.CStr.len`), so
   `c"void main(){}"` records `src_len: 13`, not 14.
6. **`Record` cannot be the target of a natively-linked `replay`.** A test body
   that calls `WebGl.*` through `provide { WebGl }` does not link in the VM
   (undefined `gl_*`), so `replay` re-drives through `Record` wherever it is
   provided — which proves the recorded values are readable and re-sends them
   in order. Against the real host it will be the same loop once a browser
   provides `WebGl`.
7. **The "no handle bound after it is deleted" invariant has no subject.**
   The 30-call surface has no `delete_buffer`/`delete_program` (they are not in
   §3.1), so the property was dropped: there is nothing to delete. The
   neighbouring invariants that do exist are covered instead — `0` is never
   minted, an unknown handle is a no-op, handles are minted in call order.
8. **The action space is thin but real.** `verify.property` gets: draw ops
   (legal only while a `use_program` is live — the first, unconstrained
   generator correctly falsified itself) and a per-invocation call count. A
   wider generator would be a scene simulator, which is W2+ material.

**W2 — done.**
- `src/host.blood`: the JS host contract as prose — import table (one-to-one
  with `gl.blood`), handles (`u32` ids, 0 = failed or none, 0 binds unbind,
  unknown ids no-op), data crossing (fresh typed-array view per call, never
  cache `memory.buffer`), `CStr` UTF-8, and a single error path. Ships
  `CheckLog`/`CheckKind` + `LogErrors` (the in-VM shape of the log contract:
  one entry per failed compile/link, not one per import).
- `host.js`: the reference JS host — `createHost(gl, memory, { onError })`
  builds the `env` table for the 30 `gl_*` imports. `memory` is read fresh on
  every call, so `memory.grow` cannot leave a stale view.
- `tools/host-table-check.mjs`: parses `src/gl.blood` symbols and `host.js`
  keys, asserts the one-to-one match, then drives the table against a stub
  WebGL context to check the handle, unbind, view-freshness (grown buffer),
  and single-log paths. `node tools/host-table-check.mjs` → `ok host-table: 30
  imports match gl.blood one-to-one; contract rules hold`.
- `blood-porto/site/static/host.js` is the reference host copied in;
  `app.js` now imports `createHost` from it instead of its own 30-import table
  (its own shader-compile and mesh-upload helpers stay: they mint their own
  handles through `nextId`). The 30-import map lives in one place.
- `blood-porto/site/main.blood`: the script tag is now `type="module"`
  (needed for the `import` in `app.js`).
- `blood-porto/tools/host-table-check.mjs` asserts `web/gl.blood` ↔
  `site/static/host.js` one-to-one and that `app.js` does not redeclare any
  `gl_*` import: `ok porto-host-table: 30 imports match web/gl.blood
  one-to-one`.

**Corrections to the plan from writing W2:**

1. **A host does not own every handle in the consumer.** `blood-porto` mints
   program/buffer/vao ids in JS for its shader-compile and mesh-upload paths
   (`compileProgram`, `uploadGround`, `uploadCharacter`) and passes them into
   wasm; `host.js` mints ids only for calls that cross the boundary. Two
   counters (the host's and the page's) can collide on the same `Map`. This is
   recorded in W2 and closed in the W2 gap pass: `createHost` now returns
   `mint(kind, object)` from the one counter and `blood-porto/site/static/app.js`
   registers its own program/VAO/buffer objects through it (`nextId` and the
   four page `Map`s are gone). `tools/host-table-check.mjs` asserts a
   page-minted id is above every host-minted one, is bindable by the host,
   and that an unknown kind is refused.
2. **`create_host` returns 1 in the reference host** (a context is given to
   `createHost`), while the old `app.js` returned `0`. No Blood code reads the
   return.
3. **The `gl_attrib_pointer_int` import in the old `app.js` was a copy of the
   float path** (`gl.vertexAttribPointer(..., gl.FLOAT, ...)`); the reference
   host uses `vertexAttribIPointer(..., gl.UNSIGNED_INT, ...)`. No porto shader
   uses an integer attribute, so nothing changes visually today.
4. **`CheckLog.message` cannot be `Copy`** (Blood refuses `Copy` on `str`), so
   `LogErrors.entries()` clones the vector rather than viewing it, and
   `LogErrors.push` takes `move kind`.

**W2 gap pass (done, before W3).**
- Handle counter unified: the second counter in `blood-porto/site/static/app.js`
  is deleted in favour of the host's exported `mint()`; both copies of `host.js`
  are identical again and both table checks pass.
- Verified here: `node tools/host-table-check.mjs` → `ok host-table: 30 imports
  match gl.blood one-to-one; contract rules hold`;
  `blood-porto/tools/host-table-check.mjs` → `ok porto-host-table: 30 imports
  match web/gl.blood one-to-one`; `node --check` on both porto JS files.
- The headless-Chrome render gate now exists as `blood-porto/tools/verify-render.mjs`:
  boots the page over CDP, waits for the wasm island, clicks the CTA, samples
  the frame call sequence (`clear` + `drawArrays` + `drawElements` + 2
  `useProgram` per frame), screenshots to `tools/render-gate.png` and fails on
  any console error. It passed on the pre-package wasm and again after the
  W3 migration.
- The second counter is gone from `site/static/app.js` (`nextId` and the four
  page `Map`s deleted; `compileProgram`/`uploadGround`/`uploadCharacter` call
  the host's `mint`).

**W3 — done.**
- Published: <https://github.com/yusakman/blood-webgl>, tag `v0.1.0`, GitHub
  release `v0.1.0`, topics `blood`, `blood-lang`, `webgl2`, `graphics`.
- `blood-porto/web/package.blood` now depends on
  `Dep { name: "webgl", source: .Git { url: "https://github.com/yusakman/blood-webgl", tag: "v0.1.0" } }`.
  `web/gl.blood` and `web/gl_consts.blood` are deleted; `web/frame.blood` and
  `web/main.blood` call `webgl.WebGl.*` and `webgl.GL_*`.
- `blood-porto/tools/host-table-check.mjs` reads the dependency's
  `src/gl.blood` (sibling checkout, or `$WEBGL_GL`).
- `blood-porto/tools/run_local.sh` syncs the sibling `blood-webgl` into the
  workspace as a `.Path` dep; the porto web package builds and its 3 site tests
  pass.
- Verified: `node tools/host-table-check.mjs` → `ok host-table`; porto table
  check → `ok porto-host-table`; `node tools/verify-movement.mjs` → `PASS`;
  `node tools/verify-render.mjs` → `ok render-gate` (100+ frames, screenshot);
  wasm 19.5 KB, exports unchanged.
- README "What's covered" read against the release: 30 calls, 17 constants,
  27 tests, matching `src/gl.blood` / `src/consts.blood` counts.

**Next:** the three awesome-list PRs (below), then the §3.2 gap list driven by
the next consumer need (UBOs for M4 skinning).
