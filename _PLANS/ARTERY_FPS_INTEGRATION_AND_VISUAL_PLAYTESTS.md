# Artery FPS integration and visual playtests

**Status:** Complete

Approved scope, with Bell Street as the first consumer.

1. Extract reusable movement, lean clearance, weapon animation and attack timing from the playable case into the SDK. Keep bridge wave mode compatible. Check the SDK copies for drift (artery-0dn8).
2. Provide an articulated biped with authored attack, recovery and custody poses, weapon sockets, material presets and scene lighting. Bind the case art to this rig (artery-2ec8).
3. Add a repeatable mini Chrome playtest with a visual reviewer that can choose follow-up actions and return specific defects. Prove a bad capture fails. Check the same views after fixes (artery-j24l).

Use the existing SDK sync path and renderer injection. Verify the bridge FPS suite, new simulation and rig tests, and the actual playable case including surrender, projectile damage, replay and escort.

## Evidence

The SDK has three new modules. Studio and Bell Street pass sync checks. The engine gate runs Blood checks, both FPS suites and the visual runner tests. The runner rejects incomplete, blank and repeated captures. In the first Bell Street portrait pass a reviewer flagged the incoming blade. The path and model changed. In the final run the reviewer identified the muzzle, axe, blade and bottle at both sizes and verified an order stopped the axe attack. See [usage and review limits](../pipelines/playtest/README.md).
