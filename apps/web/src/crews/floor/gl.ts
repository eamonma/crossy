// What more than one painter of the floor needs of WebGL 2.

export type Gl = WebGL2RenderingContext;
export interface Program {
  readonly program: WebGLProgram;
  readonly at: Readonly<Record<string, WebGLUniformLocation | undefined>>;
}

/** What a uniform takes, which is not told that nobody will write to it. */
export const floats = (v: readonly number[]): number[] => v as number[];

export function build(gl: Gl, vertex: string, fragment: string): Program {
  const program = gl.createProgram();
  for (const [type, source] of [
    [gl.VERTEX_SHADER, vertex],
    [gl.FRAGMENT_SHADER, fragment],
  ] as const) {
    const shader = gl.createShader(type)!;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) !== true)
      throw new Error(
        gl.getShaderInfoLog(shader) ?? "a shader did not compile",
      );
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (gl.getProgramParameter(program, gl.LINK_STATUS) !== true)
    throw new Error(gl.getProgramInfoLog(program) ?? "a program did not link");
  const at: Record<string, WebGLUniformLocation | undefined> = {};
  const count = gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS) as number;
  for (let i = 0; i < count; i += 1) {
    const name = gl.getActiveUniform(program, i)!.name;
    at[name.replace("[0]", "")] =
      gl.getUniformLocation(program, name) ?? undefined;
  }
  return { program, at };
}
