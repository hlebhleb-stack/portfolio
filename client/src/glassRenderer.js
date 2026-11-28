import { vertexShader, blurShader, glassShader } from './glassShaders.js'

export const LENS_SIZE = 48
export const TILE_SIZE = 160

export function createGlassRenderer(canvas, options = {}) {
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: false, preserveDrawingBuffer: Boolean(options.preserveDrawingBuffer) })
  if (!gl) return null
  const dpr = Math.min(devicePixelRatio || 1, 3)
  const pixelWidth = Math.round((options.width ?? TILE_SIZE) * dpr)
  const pixelHeight = Math.round((options.height ?? TILE_SIZE) * dpr)
  canvas.width = pixelWidth
  canvas.height = pixelHeight
  const shaders = []
  const program = (fragment) => {
    const p = gl.createProgram()
    for (const [type, source] of [[gl.VERTEX_SHADER, vertexShader], [gl.FRAGMENT_SHADER, fragment]]) {
      const shader = gl.createShader(type)
      gl.shaderSource(shader, source)
      gl.compileShader(shader)
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader))
      gl.attachShader(p, shader)
      shaders.push(shader)
    }
    gl.linkProgram(p)
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p))
    return p
  }
  const optics = program(glassShader)
  const blur = program(blurShader)
  const uniforms = {}
  for (let i = 0; i < gl.getProgramParameter(optics, gl.ACTIVE_UNIFORMS); i++) {
    const { name } = gl.getActiveUniform(optics, i)
    uniforms[name] = gl.getUniformLocation(optics, name)
  }
  const blurU = Object.fromEntries(['uSrc', 'uDir', 'uSrcLod'].map(name => [name, gl.getUniformLocation(blur, name)]))
  const texture = gl.createTexture()
  const temporary = gl.createTexture()
  const framebuffer = gl.createFramebuffer()
  const vao = gl.createVertexArray()
  gl.bindVertexArray(vao)
  for (const target of [texture, temporary]) {
    gl.bindTexture(gl.TEXTURE_2D, target)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }
  const f = (name, value) => gl.uniform1f(uniforms[name] ?? null, value)
  const v2 = (name, x, y) => gl.uniform2f(uniforms[name] ?? null, x, y)
  const v4 = (name, x, y, z, w) => gl.uniform4f(uniforms[name] ?? null, x, y, z, w)
  // Same Clear preset as the reference. All dimensions scale with the 132px
  // reference square; motion stays in viewport-normalized coordinates.
  const unit = (options.opticalScale ?? LENS_SIZE / 132) * dpr
  gl.useProgram(optics)
  gl.uniform1i(uniforms.uBackdrop, 0)
  gl.uniform1i(uniforms.uLayout, 1)
  v2('uResolution', pixelWidth, pixelHeight)
  f('uDpr', unit)
  f('uOutlineWidth', (options.outlineWidth ?? 1) * dpr)
  f('uOutlineStrength', options.outlineStrength ?? 0.35)
  f('uCornerRadius', options.cornerRadius !== undefined ? options.cornerRadius * dpr : 44 * unit)
  f('uInnerRefractionAmount', 44 * unit)
  f('uInnerRefractionHeight', 34 * unit)
  f('uOuterRefractionAmount', 44 * 0.35 * unit)
  f('uOuterRefractionHeight', 34 * 0.28 * unit)
  f('uRefractionThreshold0', -8.5 * unit)
  f('uRefractionThreshold1', 0)
  f('uRefractionOpacity', 0.22)
  f('uBlurRadius', (options.blur ?? 0) * dpr)
  f('uEdgeBleedAmount', 44 * 1.1 * unit)
  f('uEdgeBleedHeight', 18.7 * unit)
  f('uEdgeBleedBlur', 5 * unit)
  f('uEdgeBleedOpacity', 0.30)
  v2('uBleedDarken', 0.45, 0.55)
  f('uAberrationAmount', 14 * unit)
  f('uAberrationHeight', 34 * 0.85 * unit)
  v2('uAberrationDir', 0.9659, 0.2588)
  f('uFaceOpacity', options.faceOpacity ?? 0.08)
  f('uFaceMaxLumaComp', 0.08)
  v4('uFaceCm0', 1.03, 0, 0, 0.03)
  v4('uFaceCm1', 0, 1.03, 0, 0.03)
  v4('uFaceCm2', 0, 0, 1.04, 0.04)
  v4('uBleedCm0', 1.14, 0, 0, 0.05)
  v4('uBleedCm1', 0, 1.14, 0, 0.05)
  v4('uBleedCm2', 0, 0, 1.18, 0.07)
  f('uKeyFillHeight', 2.8 * unit)
  f('uKeyFillSpread', 0.18)
  f('uKeyFillAmount', 1.4)
  f('uKeyFillEffectOffset', 0.5 * unit)
  f('uKeyFillColorBias', 1.0)
  f('uWantsHighlightBiasCorrection', 1)
  f('uShadowOpacity', 0)
  f('uRingShadowOpacity', 0)

  return {
    dpr,
    render(backdrop, stretchX, stretchY, now) {
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, backdrop)
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR)
      gl.generateMipmap(gl.TEXTURE_2D)
      // The reference's separable Gaussian mip pyramid, including blur used
      // by the outer rim and edge bleed even with Backdrop Blur set to zero.
      gl.useProgram(blur)
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer)
      gl.uniform1i(blurU.uSrc, 0)
      let pw = pixelWidth
      let ph = pixelHeight
      for (let level = 1; level < Math.min(7, Math.floor(Math.log2(Math.max(pixelWidth, pixelHeight))) + 1); level++) {
        const width = Math.max(1, pw >> 1)
        const height = Math.max(1, ph >> 1)
        gl.bindTexture(gl.TEXTURE_2D, temporary)
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, temporary, 0)
        gl.viewport(0, 0, width, height)
        gl.bindTexture(gl.TEXTURE_2D, texture)
        gl.uniform1f(blurU.uSrcLod, level - 1)
        gl.uniform2f(blurU.uDir, 1 / pw, 0)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texture, level)
        gl.bindTexture(gl.TEXTURE_2D, temporary)
        gl.uniform1f(blurU.uSrcLod, 0)
        gl.uniform2f(blurU.uDir, 0, 1 / height)
        gl.drawArrays(gl.TRIANGLES, 0, 3)
        pw = width
        ph = height
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null)
      gl.viewport(0, 0, pixelWidth, pixelHeight)
      gl.useProgram(optics)
      gl.bindTexture(gl.TEXTURE_2D, texture)
      const halfWidth = (options.lensWidth ?? LENS_SIZE) / 2 * dpr
      const halfHeight = (options.lensHeight ?? LENS_SIZE) / 2 * dpr
      v4('uShapeA', pixelWidth / 2, pixelHeight / 2, halfWidth * stretchX, halfHeight * stretchY)
      const angle = -0.68 + Math.sin(now * 0.00035) * 0.14
      v2('uKeyFillDir', Math.cos(angle), Math.sin(angle))
      gl.drawArrays(gl.TRIANGLES, 0, 3)
    },
    dispose() {
      gl.deleteTexture(texture)
      gl.deleteTexture(temporary)
      gl.deleteFramebuffer(framebuffer)
      gl.deleteVertexArray(vao)
      gl.deleteProgram(optics)
      gl.deleteProgram(blur)
      shaders.forEach(shader => gl.deleteShader(shader))
    },
  }
}
