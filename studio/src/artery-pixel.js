// Pixel art at its real size, standing on its feet. Reads what `artery-tex-prep --pixel` writes.

const FILTERS = { nearest: 'NEAREST', 'nearest-mipmap-linear': 'NEAREST_MIPMAP_LINEAR' };

export async function loadPixelArt(url) {
  const get = async (address) => {
    const res = await fetch(address);
    if (!res.ok) throw new Error(`${address} answered ${res.status}`);
    return res;
  };
  const at = new URL(url, document.baseURI);
  const meta = await (await get(at)).json();
  if (meta.schema !== 'artery.pixel.v1') throw new Error(`${url} isn't pixel art. Pack it with artery-tex-prep --pixel.`);
  // The browser must not adjust colours on the way in
  const image = await createImageBitmap(await (await get(new URL(meta.image, at))).blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  return { meta, image };
}

// Hard pixels up close. Far away it blends between mip levels when the art was packed with --mips.
export function pixelTexture(gl, image, meta) {
  const texture = gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, image);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl[FILTERS[meta.minFilter]] ?? gl.NEAREST);
  const wrap = meta.transparent ? gl.CLAMP_TO_EDGE : gl.REPEAT;
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  if (meta.minFilter !== 'nearest') gl.generateMipmap(gl.TEXTURE_2D);
  return texture;
}

// One frame as a rectangle in metres around the feet, +Y up, with its texture coordinates (v grows
// down, as uploaded). `planted` pins each frame's own foot, for art that slides without it.
export function pixelQuad(meta, frame = 0, { planted = false, flip = false } = {}) {
  const count = meta.frames.length, i = ((frame % count) + count) % count;
  const [px, py] = planted ? meta.frames[i].pivot : meta.pivot;
  const m = 1 / meta.pixelsPerMetre;
  const left = -px * m, right = (meta.width - px) * m;
  const u0 = i / count, u1 = (i + 1) / count;
  return {
    left: flip ? -right : left, right: flip ? -left : right, top: py * m, bottom: (py - meta.height) * m,
    u0: flip ? u1 : u0, u1: flip ? u0 : u1, v0: 0, v1: 1,
  };
}

// The dark patch that makes a flat figure touch the floor. It shrinks and fades as the feet leave it.
export function contactShadow(meta, height = 0) {
  const near = Math.max(0, 1 - Math.max(0, height) / 1.2);
  return { radius: Math.max(0.08, meta.contactRadius * 1.25) * (0.6 + 0.4 * near), opacity: 0.55 * near };
}
