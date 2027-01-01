// A model's own skeleton has to land on Artery's sixteen bones, fingers and toes included.
import test from 'node:test'
import assert from 'node:assert/strict'
import { boneSlots, namedArteryBone } from '../sdk/artery-clips.js'
import { parseGlbBuffer } from '../sdk/glb-rig.js'

const tree = (spec) => {
  const nodes = []
  const add = ([name, ...kids]) => {
    const i = nodes.push({ name }) - 1
    if (kids.length) nodes[i].children = kids.map(add)
    return i
  }
  add(spec)
  return nodes
}
const arm = (s) => [`clavicle_${s}`, [`upperarm_${s}`, [`lowerarm_${s}`, [`hand_${s}`, [`index_01_${s}`, [`index_02_${s}`]], [`thumb_01_${s}`]]]]]
const leg = (s) => [`thigh_${s}`, [`calf_${s}`, [`foot_${s}`, [`ball_${s}`]]]]
const body = tree(['root', ['pelvis', ['spine_01', ['spine_03', ['neck_01', ['Head']], arm('l'), arm('r')]], leg('l'), leg('r')]])
const all = (nodes) => new Set(nodes.keys())
const slot = Object.fromEntries(boneSlots(body, all(body)).map((s, i) => [body[i].name, s]))

test('fingers follow the hand, toes the foot and collarbones the chest', () => {
  assert.equal(slot.index_02_l, slot.hand_l)
  assert.equal(slot.thumb_01_r, slot.hand_r)
  assert.equal(slot.ball_l, slot.foot_l)
  assert.equal(slot.clavicle_r, slot.spine_03)
  assert.notEqual(slot.hand_l, slot.hand_r)
  assert.ok(Object.values(slot).every((s) => s !== 15), 'nothing but a weapon may use the weapon bone')
})

test('a skeleton with no names we know says so', () => {
  const plain = tree(['a', ['b', ['c']]])
  assert.deepEqual(boneSlots(plain, all(plain)), [null, null, null])
  assert.equal(namedArteryBone('gun'), 15)
  assert.equal(namedArteryBone(''), null)
})

test('a folder above the skeleton, or one lucky name, never claims every bone', () => {
  for (const top of ['RootNode', 'Gunner', 'Armature']) {
    const nodes = tree([top, ['joint_0', ['joint_1', ['joint_2']]]])
    assert.deepEqual(boneSlots(nodes, new Set([1, 2, 3])).slice(1), [null, null, null], top)
  }
  const one = tree(['Root', ['Bone.001', ['Bone.002']]])
  assert.deepEqual(boneSlots(one, all(one)), [0, null, null])
})

const glb = (json, bin) => {
  const text = Buffer.from(JSON.stringify(json)), pad = Buffer.alloc((4 - (text.length % 4)) % 4, 32)
  const head = Buffer.alloc(20), mid = Buffer.alloc(8), body = Buffer.concat([text, pad])
  head.write('glTF', 0), head.writeUInt32LE(2, 4), head.writeUInt32LE(28 + body.length + bin.length, 8)
  head.writeUInt32LE(body.length, 12), head.writeUInt32LE(0x4e4f534a, 16)
  mid.writeUInt32LE(bin.length, 0), mid.writeUInt32LE(0x004e4942, 4)
  const all = Buffer.concat([head, body, mid, bin])
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length)
}

test('a triangle skinned to a fingertip moves with that hand', () => {
  const tip = body.findIndex((n) => n.name === 'index_02_r')
  const bin = Buffer.concat([
    Buffer.from(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]).buffer),
    Buffer.from(new Uint16Array([tip, 0, 0, 0, tip, 0, 0, 0, tip, 0, 0, 0]).buffer),
    Buffer.from(new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]).buffer),
  ])
  const nodes = [...structuredClone(body), { name: 'skin', mesh: 0, skin: 0 }]
  const view = (byteOffset, byteLength) => ({ buffer: 0, byteOffset, byteLength })
  const groups = parseGlbBuffer(glb({
    asset: { version: '2.0' }, scenes: [{ nodes: [0, nodes.length - 1] }], nodes,
    skins: [{ joints: body.map((_, i) => i) }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 } }] }],
    buffers: [{ byteLength: bin.length }], bufferViews: [view(0, 36), view(36, 24), view(60, 48)],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' },
      { bufferView: 1, componentType: 5123, count: 3, type: 'VEC4' },
      { bufferView: 2, componentType: 5126, count: 3, type: 'VEC4' },
    ],
  }, bin))
  assert.equal(groups.hasNativeSkin, true)
  assert.equal(groups[0].joints[0], slot.hand_r)
})
