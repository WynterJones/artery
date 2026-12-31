# Fire, smoke and sparks

8,192 particles that sort, fade and light themselves in one draw call.

Every particle slot exists from startup. Particles die and get reused, so a big explosion doesn't make the browser stop to clean up memory. The target is 0.30 ms a frame for the solver.

## Each frame

```js
e.artery_vfx_step(world, dt);
const n = e.artery_vfx_pack(world, eye.x, eye.y, eye.z, ptr, 8192 * 12);
gl.bufferSubData(gl.ARRAY_BUFFER, 0, new Float32Array(e.memory.buffer, ptr, n * 12));
gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
```

Pass real screen time as `dt`. Particles aren't tied to the 60 Hz step.

## Why it's one draw call

Dark smoke has to cover what's behind it and fire has to glow over it. Artery uses one blend for both:

```js
gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
```

A hot flame writes color with almost no alpha, so it adds light. As it cools it gains alpha and turns into smoke.

## Sorting and soft edges

- **Sorting:** particles go into 16 groups by distance, back to front. Sparks and embers use the last group, so they always draw on top.
- **Soft edges:** the scene's depth is copied before particles draw. Each one fades out as it nears the ground or a wall, so you don't see a hard line.

Studio's `renderer.js` has the full shader. [See it running](https://artery.wynter.ai/studio/?fx=fx_inferno).
