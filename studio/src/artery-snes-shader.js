// Artery SDK v0.6 — Shimmer-Free 16-Bit SNES BGR555 + Inigo Quilez Sub-Pixel AA Post-Process Shader Helpers
// Usage: Render world at 320p widescreen (GL_LINEAR colorTex + GL_NEAREST normDepthTex, trilinear mipmapped world textures,
// zero Bayer checkerboard dithering), then sample colorTex via `arterySnesSubpixelUv()` and quantize via `arterySnesBgr555()`.

export const ARTERY_SNES_FBO_HEIGHT = 320;

export function computeArterySnesFboSize(clientWidth, clientHeight) {
  const cw = Math.max(1, clientWidth || 1280);
  const ch = Math.max(1, clientHeight || 720);
  const aspect = cw / ch;
  if (aspect >= 1.0) {
    const h = ARTERY_SNES_FBO_HEIGHT;
    const w = Math.max(320, Math.min(768, Math.round(h * aspect) & ~1));
    return [w, h];
  }
  const w = 288;
  const h = Math.max(320, Math.min(680, Math.round(w / Math.max(0.35, aspect)) & ~1));
  return [w, h];
}

export const GLSL_ARTERY_SNES_POST_SNIPPET = `
// Inigo Quilez analytical fwidth() sub-pixel anti-aliased pixel-art sampling (zero sub-pixel crawl during 3D camera rotation)
vec2 arterySnesSubpixelUv(vec2 uv, vec2 texSize, out vec2 outPix) {
  vec2 pix = uv * texSize;
  outPix = pix;
  vec2 seam = floor(pix + 0.5);
  vec2 dudv = max(fwidth(pix), vec2(1e-4));
  return (seam + clamp((pix - seam) / dudv, -0.5, 0.5)) / texSize;
}

// 15-bit SNES PPU BGR555 palette quantization (32 discrete levels/channel, zero checkerboard dithering) + 2.8% scanline warmth
vec3 arterySnesBgr555(vec3 col, vec2 pixCoord) {
  vec3 q = floor(clamp(col, 0.0, 1.0) * 31.0 + 0.5) / 31.0;
  return q * (0.986 + 0.014 * cos(pixCoord.y * 6.2831853));
}
`;
