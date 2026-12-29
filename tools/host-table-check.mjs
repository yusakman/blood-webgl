#!/usr/bin/env node
// Asserts the JS host import table matches `src/gl.blood` one-to-one: every
// `extern service WebGl` member's bound `gl_*` symbol is a function in
// `host.js`'s `env`, and every `env` key is one of them. Also builds the table
// against a stub WebGL context and exercises the handle and view rules from
// src/host.blood, so the contract is checked, not just the names.
//
// Usage: node tools/host-table-check.mjs [packageDir]
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createHost } from "../host.js";

const root = process.argv[2] || join(dirname(fileURLToPath(import.meta.url)), "..");

export function symbolsFromGl() {
  const src = readFileSync(join(root, "src/gl.blood"), "utf8");
  const body = src.slice(src.indexOf("extern service WebGl"));
  const syms = [];
  for (const m of body.matchAll(/=\s*"([a-z0-9_]+)"/g)) syms.push(m[1]);
  return syms;
}

export function keysFromHost() {
  const src = readFileSync(join(root, "host.js"), "utf8");
  const start = src.indexOf("const env = {");
  if (start < 0) throw new Error("host.js: no `const env = {` table");
  const end = src.indexOf("\n  };", start);
  const body = src.slice(start, end);
  const keys = [];
  for (const m of body.matchAll(/^\s{4}(gl_[a-z0-9_]+)\s*\(/gm)) keys.push(m[1]);
  return keys;
}

export function compare(glSyms, hostKeys) {
  const missing = glSyms.filter((s) => !hostKeys.includes(s));
  const extra = hostKeys.filter((k) => !glSyms.includes(k));
  const dupes = hostKeys.filter((k, i) => hostKeys.indexOf(k) !== i);
  return { missing, extra, dupes };
}

// A stub WebGL2RenderingContext: every method records its call, and the
// compile/link status can be steered to exercise the error path.
function stubGl() {
  const calls = [];
  const st = { compileOk: true, linkOk: true };
  const rec = (name) => (...args) => { calls.push([name, ...args]); };
  const gl = new Proxy(
    {
      COMPILE_STATUS: 1, LINK_STATUS: 2, STATIC_DRAW: 3, FLOAT: 4, UNSIGNED_INT: 5,
      COLOR_BUFFER_BIT: 6, DEPTH_BUFFER_BIT: 7, DEPTH_TEST: 8, LEQUAL: 9,
      CULL_FACE: 10, BLEND: 11, ARRAY_BUFFER: 12, ELEMENT_ARRAY_BUFFER: 13,
      createShader: (k) => ({ kind: k }),
      createProgram: () => ({}),
      createBuffer: () => ({}),
      createVertexArray: () => ({}),
      getShaderParameter: () => st.compileOk,
      getProgramParameter: () => st.linkOk,
      getShaderInfoLog: () => "compile log",
      getProgramInfoLog: () => "link log",
      getUniformLocation: () => ({}),
      shaderSource: rec("shaderSource"),
      compileShader: rec("compileShader"),
      attachShader: rec("attachShader"),
      linkProgram: rec("linkProgram"),
      useProgram: rec("useProgram"),
      bindBuffer: rec("bindBuffer"),
      bufferData: rec("bufferData"),
      bindVertexArray: rec("bindVertexArray"),
      enableVertexAttribArray: rec("enableVertexAttribArray"),
      vertexAttribPointer: rec("vertexAttribPointer"),
      vertexAttribIPointer: rec("vertexAttribIPointer"),
      viewport: rec("viewport"),
      clearColor: rec("clearColor"),
      clear: rec("clear"),
      drawElements: rec("drawElements"),
      drawArrays: rec("drawArrays"),
      uniformMatrix4fv: rec("uniformMatrix4fv"),
      uniform3f: rec("uniform3f"),
      uniform1f: rec("uniform1f"),
      enable: rec("enable"),
      disable: rec("disable"),
      depthFunc: rec("depthFunc"),
    },
    { get: (t, p) => t[p] },
  );
  return { gl, calls, st };
}

function memWith(bytes) {
  return { buffer: bytes.buffer };
}

function checkContract() {
  const { gl, calls, st } = stubGl();
  const data = new ArrayBuffer(256);
  const errors = [];
  const host = createHost(gl, () => data, { onError: (kind, msg) => errors.push([kind, msg]) });
  const e = host.env;

  // Handles: ids start at 1, one counter across kinds, 0 on failure.
  const s1 = e.gl_make_shader(35633);
  const s2 = e.gl_make_shader(35632);
  const p = e.gl_make_program();
  const b = e.gl_make_buffer();
  const v = e.gl_make_vertex_array();
  if (!(s1 === 1 && s2 === 2 && p === 3 && b === 4 && v === 5)) {
    throw new Error(`handles not minted in one sequence: ${[s1, s2, p, b, v]}`);
  }

  // 0 and unknown handles are no-ops, not traps. 0 is also the WebGL unbind
  // for the bind calls (bindBuffer/bindVertexArray pass null), so those are
  // expected to reach GL; the unit calls with 0 or an unknown id are not.
  const before = calls.length;
  if (e.gl_compile_shader(0) !== 0) throw new Error("compile(0) did not return 0");
  if (e.gl_link_program(0) !== 0) throw new Error("link(0) did not return 0");
  if (e.gl_link_program(9999) !== 0) throw new Error("unknown handle did not return 0");
  e.gl_uniform_1f(9999, 0, 1.0);
  if (calls.length !== before) throw new Error("unknown handle produced a GL call");
  e.gl_bind_vertex_array(0);
  e.gl_bind_buffer(34962, 0);
  if (calls.length !== before + 2) throw new Error("0 did not unbind through bind_*");
  e.gl_use_program(0);
  e.gl_use_program(9999);
  if (calls.length !== before + 4) throw new Error("use_program did not unbind / no-op on unknown");
  if (calls[calls.length - 2][1] !== null || calls[calls.length - 1][1] !== null) {
    throw new Error("use_program(0/unknown) did not pass null");
  }

  // A failed compile returns 0 and logs once through the single path.
  st.compileOk = false;
  if (e.gl_compile_shader(s1) !== 0) throw new Error("failed compile did not return 0");
  if (errors.length !== 1 || errors[0][0] !== "shader") throw new Error(`compile error not logged once: ${JSON.stringify(errors)}`);
  st.compileOk = true;

  // Strings are NUL-terminated UTF-8; the view is rebuilt from memory.buffer.
  const bytes = new Uint8Array(data);
  const src = "void main(){}";
  for (let i = 0; i < src.length; i++) bytes[16 + i] = src.charCodeAt(i);
  bytes[16 + src.length] = 0;
  calls.length = 0;
  e.gl_shader_source(s1, 16);
  if (calls[0][0] !== "shaderSource" || calls[0][2] !== src) {
    throw new Error(`shader_source read wrong string: ${JSON.stringify(calls[0])}`);
  }

  // buffer_data_f32 wraps the slice as a Float32Array view of memory and hands
  // it to bufferData(target, data, usage); the recorded call's second arg is
  // the view.
  calls.length = 0;
  const f = new Float32Array(data, 64, 12);
  f.set([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  e.gl_buffer_data_f32(34962, 64, 12);
  const bd = calls[0];
  if (bd[0] !== "bufferData" || bd[1] !== 34962 || bd[3] !== 3 || !(bd[2] instanceof Float32Array) || bd[2].length !== 12 || bd[2][0] !== 1) {
    throw new Error(`buffer_data_f32 did not wrap a Float32Array view of memory: ${JSON.stringify(bd)}`);
  }

  // A replaced memory buffer (as after memory.grow) is honoured: the next call
  // must read the new buffer, not a cached view.
  const grown = new ArrayBuffer(512);
  const g = new Uint8Array(grown);
  for (let i = 0; i < src.length; i++) g[200 + i] = src.charCodeAt(i);
  g[200 + src.length] = 0;
  const host2 = createHost(gl, () => grown, { onError: (kind, msg) => errors.push([kind, msg]) });
  const s3 = host2.env.gl_make_shader(35633);
  calls.length = 0;
  host2.env.gl_shader_source(s3, 200);
  if (calls[0][0] !== "shaderSource" || calls[0][2] !== src) {
    throw new Error("host did not read the grown memory buffer");
  }

  // A failed link logs through the same path.
  errors.length = 0;
  st.linkOk = false;
  if (e.gl_link_program(p) !== 0) throw new Error("failed link did not return 0");
  if (errors.length !== 1 || errors[0][0] !== "program") throw new Error(`link error not logged once: ${JSON.stringify(errors)}`);

  // A page-created object registered through the exported mint shares the
  // host's counter: its id is never one the host already handed out, and the
  // host can bind it.
  const pageVao = { page: true };
  const pageId = host.mint("vao", pageVao);
  if (!(pageId > v)) throw new Error(`page mint did not advance the host counter: ${pageId} <= ${v}`);
  const nextShader = e.gl_make_shader(35633);
  if (nextShader <= pageId) throw new Error(`host reused a page-minted id: ${nextShader} <= ${pageId}`);
  calls.length = 0;
  e.gl_bind_vertex_array(pageId);
  if (calls[0][0] !== "bindVertexArray" || calls[0][1] !== pageVao) {
    throw new Error(`page-minted handle did not bind: ${JSON.stringify(calls[0])}`);
  }
  let threw = false;
  try { host.mint("nonsense", {}); } catch { threw = true; }
  if (!threw) throw new Error("mint accepted an unknown kind");
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const glSyms = symbolsFromGl();
  const hostKeys = keysFromHost();
  const { missing, extra, dupes } = compare(glSyms, hostKeys);
  let ok = true;
  if (missing.length) { ok = false; console.error(`host.js missing imports: ${missing.join(", ")}`); }
  if (extra.length) { ok = false; console.error(`host.js extra imports: ${extra.join(", ")}`); }
  if (dupes.length) { ok = false; console.error(`host.js duplicate imports: ${dupes.join(", ")}`); }
  if (glSyms.length !== hostKeys.length) {
    ok = false;
    console.error(`count mismatch: gl.blood ${glSyms.length}, host.js ${hostKeys.length}`);
  }
  try {
    checkContract();
  } catch (err) {
    ok = false;
    console.error(`host contract: ${err.message}`);
  }
  if (!ok) process.exit(1);
  console.log(`ok host-table: ${glSyms.length} imports match gl.blood one-to-one; contract rules hold`);
}
