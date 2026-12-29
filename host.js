// Reference JavaScript host for blood-webgl: the WebGL2 half of the contract
// described in src/host.blood. A consumer's page provides this import table to
// its wasm module under `env`, and the 30 `gl_*` symbols in src/gl.blood
// match these keys one-to-one (tools/host-table-check.mjs enforces that).
//
// Contract rules a host must not break:
// - Handles are u32 ids minted here, never WebGL* objects. 0 means failed or
//   none. Ids start at 1, one counter across kinds, never reused.
// - 0 and unknown handles are no-ops for unit calls and 0/false for handle or
//   bool calls; never a trap.
// - Slices cross as (ptr, len) into the wasm linear memory. The host wraps
//   them in a typed-array view over `memory.buffer` on demand and never caches
//   a view or `memory.buffer` itself, because `memory.grow` detaches any view.
// - Strings cross as NUL-terminated UTF-8 CStr; read up to the first NUL.
// - A failed compile or link returns 0/false and logs the info log through a
//   single path (the `onError` callback, default `console.error`).

/**
 * Build the `env` import table for a wasm instance.
 *
 * @param {WebGL2RenderingContext} gl  the context (or a stub for tests)
 * @param {() => WebAssembly.Memory} memory  the instance's memory, read fresh per call
 * @param {{ onError?: (kind: "shader" | "program", message: string) => void }} [options]
 * @returns {{ env: Record<string, Function> }}
 */
export function createHost(gl, memory, options = {}) {
  const onError = options.onError || ((kind, message) => console.error(`[webgl] ${kind} failed: ${message}`));

  let nextId = 1;
  const tables = {
    shader: new Map(),
    program: new Map(),
    buffer: new Map(),
    vao: new Map(),
    texture: new Map(),
  };

  // Fresh views on every call: memory.grow detaches any cached view. The
  // memory source is whatever the caller passed: a WebAssembly.Memory, a
  // getter returning one, or a function returning the current buffer.
  const view = (Ctor, ptr, len) => {
    const args = [bufOf(), ptr >>> 0];
    if (len !== undefined) args.push(len >>> 0);
    return new Ctor(...args);
  };
  const bufOf = () => {
    const b = typeof memory === "function" ? memory() : memory.buffer;
    return b instanceof ArrayBuffer ? b : b.buffer;
  };

  const decoder = new TextDecoder();
  function readCStr(ptr) {
    const bytes = view(Uint8Array, ptr);
    let end = 0;
    while (bytes[end] !== 0) end++;
    return decoder.decode(bytes.subarray(0, end));
  }

  function mint(kind, object) {
    const table = tables[kind];
    if (!table) throw new Error(`unknown handle kind: ${kind}`);
    const id = nextId++;
    table.set(id, object);
    return id;
  }

  const env = {
    gl_create_context() {
      return 1;
    },
    gl_make_shader(kind) {
      const s = gl.createShader(kind >>> 0);
      return s ? mint("shader", s) : 0;
    },
    gl_shader_source(shader, srcPtr) {
      const s = tables.shader.get(shader >>> 0);
      if (s) gl.shaderSource(s, readCStr(srcPtr));
    },
    gl_compile_shader(shader) {
      const s = tables.shader.get(shader >>> 0);
      if (!s) return 0;
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
        onError("shader", gl.getShaderInfoLog(s) || "");
        return 0;
      }
      return 1;
    },
    gl_make_program() {
      const p = gl.createProgram();
      return p ? mint("program", p) : 0;
    },
    gl_attach_shader(prog, shader) {
      const p = tables.program.get(prog >>> 0);
      const s = tables.shader.get(shader >>> 0);
      if (p && s) gl.attachShader(p, s);
    },
    gl_link_program(prog) {
      const p = tables.program.get(prog >>> 0);
      if (!p) return 0;
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
        onError("program", gl.getProgramInfoLog(p) || "");
        return 0;
      }
      return 1;
    },
    gl_use_program(prog) {
      const p = tables.program.get(prog >>> 0) || null;
      gl.useProgram(p);
    },
    gl_make_buffer() {
      const b = gl.createBuffer();
      return b ? mint("buffer", b) : 0;
    },
    gl_bind_buffer(kind, buffer) {
      gl.bindBuffer(kind >>> 0, tables.buffer.get(buffer >>> 0) || null);
    },
    gl_buffer_data_f32(kind, ptr, len) {
      const data = view(Float32Array, ptr, len);
      gl.bufferData(kind >>> 0, data, gl.STATIC_DRAW);
    },
    gl_buffer_data_u16(kind, ptr, len) {
      const data = view(Uint16Array, ptr, len);
      gl.bufferData(kind >>> 0, data, gl.STATIC_DRAW);
    },
    gl_buffer_data_u32(kind, ptr, len) {
      const data = view(Uint32Array, ptr, len);
      gl.bufferData(kind >>> 0, data, gl.STATIC_DRAW);
    },
    gl_make_vertex_array() {
      const v = gl.createVertexArray();
      return v ? mint("vao", v) : 0;
    },
    gl_bind_vertex_array(vao) {
      gl.bindVertexArray(tables.vao.get(vao >>> 0) || null);
    },
    gl_enable_attrib(index) {
      gl.enableVertexAttribArray(index >>> 0);
    },
    gl_attrib_pointer(index, size, stride, offset) {
      gl.vertexAttribPointer(index >>> 0, size >>> 0, gl.FLOAT, false, stride >>> 0, offset >>> 0);
    },
    gl_attrib_pointer_int(index, size, stride, offset) {
      gl.vertexAttribIPointer(index >>> 0, size >>> 0, gl.UNSIGNED_INT, stride >>> 0, offset >>> 0);
    },
    gl_viewport(w, h) {
      gl.viewport(0, 0, w >>> 0, h >>> 0);
    },
    gl_clear(r, g, b, a) {
      gl.clearColor(r, g, b, a);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    gl_draw_elements(count, kind, offset) {
      gl.drawElements(kind >>> 0, count >>> 0, gl.UNSIGNED_INT, offset >>> 0);
    },
    gl_draw_arrays(kind, first, count) {
      gl.drawArrays(kind >>> 0, first >>> 0, count >>> 0);
    },
    gl_uniform_matrix4fv(prog, namePtr, ptr, len) {
      const p = tables.program.get(prog >>> 0);
      if (!p) return;
      const data = view(Float32Array, ptr, len);
      gl.uniformMatrix4fv(gl.getUniformLocation(p, readCStr(namePtr)), false, data);
    },
    gl_uniform_4f(prog, namePtr, x, y, z, w) {
      const p = tables.program.get(prog >>> 0);
      if (!p) return;
      gl.uniform4f(gl.getUniformLocation(p, readCStr(namePtr)), x, y, z, w);
    },
    gl_uniform_4fv(prog, namePtr, ptr, len) {
      const p = tables.program.get(prog >>> 0);
      if (!p) return;
      const data = view(Float32Array, ptr, len);
      gl.uniform4fv(gl.getUniformLocation(p, readCStr(namePtr)), data);
    },
    gl_uniform_3f(prog, namePtr, x, y, z) {
      const p = tables.program.get(prog >>> 0);
      if (!p) return;
      gl.uniform3f(gl.getUniformLocation(p, readCStr(namePtr)), x, y, z);
    },
    gl_uniform_2f(prog, namePtr, x, y) {
      const p = tables.program.get(prog >>> 0);
      if (!p) return;
      gl.uniform2f(gl.getUniformLocation(p, readCStr(namePtr)), x, y);
    },
    gl_uniform_1f(prog, namePtr, x) {
      const p = tables.program.get(prog >>> 0);
      if (!p) return;
      gl.uniform1f(gl.getUniformLocation(p, readCStr(namePtr)), x);
    },
    gl_uniform_1i(prog, namePtr, x) {
      const p = tables.program.get(prog >>> 0);
      if (!p) return;
      gl.uniform1i(gl.getUniformLocation(p, readCStr(namePtr)), x | 0);
    },
    gl_active_texture(unit) {
      gl.activeTexture((unit >>> 0));
    },
    gl_bind_texture(target, texture) {
      gl.bindTexture(target >>> 0, tables.texture.get(texture >>> 0) || null);
    },
    gl_enable_depth() {
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
    },
    gl_enable_cull() {
      gl.enable(gl.CULL_FACE);
    },
    gl_disable_cull() {
      gl.disable(gl.CULL_FACE);
    },
    gl_enable_blend() {
      gl.enable(gl.BLEND);
    },
    gl_disable_blend() {
      gl.disable(gl.BLEND);
    },
    gl_blend_func(src, dst) {
      gl.blendFunc(src >>> 0, dst >>> 0);
    },
    gl_depth_mask(flag) {
      gl.depthMask(!!flag);
    },
  };

  return {
    env,
    // One handle counter per page: a consumer that creates GL objects from JS
    // (shader compile, mesh upload) registers them here so ids never collide
    // with the host's. `kind` is "shader" | "program" | "buffer" | "vao".
    mint,
  };
}
