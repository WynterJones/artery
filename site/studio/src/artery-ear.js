// Where sounds sit around the player's head. No audio library needed, so a game with its own mixer
// can use it too.

// Where a sound sits for someone standing at `ear` and looking along ear.yaw. Yaw zero faces -Z and
// grows to the right, like artery-fps.js. `angle` is 0 straight ahead, positive to the right.
export function placeSound(ear, source, { near = 2.5, far = 28 } = {}) {
  const dx = source.x - ear.x, dz = source.z - ear.z;
  const distance = Math.hypot(dx, dz);
  const right = dx * Math.cos(ear.yaw) + dz * Math.sin(ear.yaw);
  const ahead = dx * Math.sin(ear.yaw) - dz * Math.cos(ear.yaw);
  const angle = distance ? Math.atan2(right, ahead) : 0;
  // Something right beside you is in both ears
  const width = Math.min(1, distance / 1.2);
  const behind = Math.max(0, -Math.cos(angle)) * width;
  const fall = distance <= near ? 1 : near / (near + (distance - near) * 0.75);
  const edge = Math.max(0, Math.min(1, (far - distance) / (far * 0.2)));
  return { distance, angle, pan: Math.sin(angle) * width * 0.82, gain: fall * edge * (1 - 0.2 * behind) };
}
