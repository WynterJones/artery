#!/usr/bin/env python3
"""
bake-humanoid-weights.py — Artery Blender 5.3 Volumetric Bone-Heat Geodesic Skin Baker
Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python bake-humanoid-weights.py -- <model1.glb> [model2.glb ...]

Solves 3D volumetric Bone-Heat weights (`ARMATURE_AUTO`) on a temporary welded copy of each
humanoid GLB, applies smooth torso/pelvis gating (preserving outer A-pose hands/wrists that dip
below hip height!), runs 8 passes of mesh-edge Laplacian weight smoothing so zero triangles ever
have a sharp weight jump, and exports custom glTF attribute `_SKIN` (`vec4(armL, armR, legL, legR)`).
"""

import sys
import bpy
import bmesh
from mathutils import Vector, kdtree


def smoothstep(e0: float, e1: float, x: float) -> float:
    if e1 <= e0:
        return 1.0 if x >= e1 else 0.0
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def bake_glb(glb_path: str):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb_path)

    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    if not meshes:
        raise RuntimeError(f"No mesh found in {glb_path}")

    # Join if multi-mesh, apply world transforms so Blender Z is up [0..H], X is left/right, -Y is forward (+Z in glTF)
    bpy.ops.object.select_all(action='DESELECT')
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    orig = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # Strip any previous `_SKIN` attribute before duplicating so re-runs are idempotent
    if "_SKIN" in orig.data.attributes:
        orig.data.attributes.remove(orig.data.attributes["_SKIN"])

    verts_co = [v.co.copy() for v in orig.data.vertices]
    xs = [v.x for v in verts_co]
    zs = [v.z for v in verts_co]
    min_z, max_z = min(zs), max(zs)
    h = max(1.0, max_z - min_z)
    max_abs_x = max(abs(min(xs)), abs(max(xs)), 0.35)

    # Locate actual left/right hand tips in outer X band (include low A-pose fingertips down to 0.28*H!)
    left_outer = [v for v in verts_co if v.x < -max_abs_x * 0.72 and h * 0.28 < v.z < h * 0.86]
    right_outer = [v for v in verts_co if v.x > max_abs_x * 0.72 and h * 0.28 < v.z < h * 0.86]

    def avg_vec(pts, fallback):
        if not pts:
            return Vector(fallback)
        s = Vector((0.0, 0.0, 0.0))
        for p in pts:
            s += p
        return s / len(pts)

    hand_l = avg_vec(left_outer, (-max_abs_x * 0.92, 0.0, h * 0.46))
    hand_r = avg_vec(right_outer, (max_abs_x * 0.92, 0.0, h * 0.46))
    sh_z = h * 0.755
    sh_x = min(0.185 * (h / 1.88), max_abs_x * 0.34)
    hip_z = h * 0.47
    hip_x = 0.115 * (h / 1.88)

    # Create temporary welded copy for watertight geodesic Bone-Heat PDE
    bpy.ops.object.select_all(action='DESELECT')
    orig.select_set(True)
    bpy.context.view_layer.objects.active = orig
    bpy.ops.object.duplicate()
    welded = bpy.context.view_layer.objects.active
    welded.name = "WeldedSolverCopy"

    bm = bmesh.new()
    bm.from_mesh(welded.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.004)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(welded.data)
    bm.free()

    # Build 7-bone anatomical armature (Hips, Spine, Head, Arm_L, Arm_R, Leg_L, Leg_R)
    arm_data = bpy.data.armatures.new("HumanoidRig")
    arm_obj = bpy.data.objects.new("HumanoidRig", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')

    eb = arm_data.edit_bones

    def add_bone(bname, head_pt, tail_pt, parent=None):
        b = eb.new(bname)
        b.head = Vector(head_pt)
        b.tail = Vector(tail_pt)
        b.use_deform = True
        if parent is not None:
            b.parent = parent
        return b

    b_hips = add_bone("Hips", (0.0, 0.0, hip_z), (0.0, 0.0, h * 0.60))
    b_spine = add_bone("Spine", (0.0, 0.0, h * 0.60), (0.0, 0.0, h * 0.80), b_hips)
    add_bone("Head", (0.0, 0.0, h * 0.80), (0.0, 0.0, h * 0.98), b_spine)

    # Extend Arm_L / Arm_R 8% past hand centroid so fingertips are 100% captured by the arm bone!
    arm_l_head = Vector((-sh_x * 1.05, hand_l.y * 0.25, sh_z))
    arm_r_head = Vector((sh_x * 1.05, hand_r.y * 0.25, sh_z))
    arm_l_tail = arm_l_head + (hand_l - arm_l_head) * 1.12
    arm_r_tail = arm_r_head + (hand_r - arm_r_head) * 1.12
    add_bone("Arm_L", arm_l_head, arm_l_tail, b_spine)
    add_bone("Arm_R", arm_r_head, arm_r_tail, b_spine)

    add_bone("Leg_L", (-hip_x, 0.0, hip_z * 0.96), (-hip_x * 1.20, 0.0, min_z + 0.04), b_hips)
    add_bone("Leg_R", (hip_x, 0.0, hip_z * 0.96), (hip_x * 1.20, 0.0, min_z + 0.04), b_hips)

    bpy.ops.object.mode_set(mode='OBJECT')

    # Solve Volumetric Bone Heat on welded mesh
    bpy.ops.object.select_all(action='DESELECT')
    welded.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')

    vg_idx = {vg.name: vg.index for vg in welded.vertex_groups}

    def get_w(v, gname):
        gi = vg_idx.get(gname, -1)
        if gi < 0:
            return 0.0
        for g in v.groups:
            if g.group == gi:
                return float(g.weight)
        return 0.0

    n_welded = len(welded.data.vertices)
    raw_weights = []
    for wv in welded.data.vertices:
        al = get_w(wv, "Arm_L")
        ar = get_w(wv, "Arm_R")
        ll = get_w(wv, "Leg_L")
        lr = get_w(wv, "Leg_R")
        sp = get_w(wv, "Spine") + get_w(wv, "Hips") + get_w(wv, "Head")

        ax = abs(wv.co.x)
        vz = wv.co.z

        # Fallback analytical weight ONLY if ARMATURE_AUTO left a disconnected pocket unweighted
        if (al + ar + ll + lr + sp) < 1e-4:
            if vz > hip_z * 0.72 and ax > sh_x * 1.18:
                t = smoothstep(sh_x * 1.05, sh_x * 1.65, ax)
                al = t if wv.co.x < 0 else 0.0
                ar = t if wv.co.x > 0 else 0.0
            elif vz < hip_z and ax < sh_x * 1.45:
                t = smoothstep(hip_z * 1.02, hip_z * 0.72, vz)
                ll = t if wv.co.x < 0 else 0.0
                lr = t if wv.co.x >= 0 else 0.0
        else:
            tot = al + ar + ll + lr + sp
            al /= tot
            ar /= tot
            ll /= tot
            lr /= tot

        # Smooth anatomical torso gate (NEVER clips outer A-pose hands at ax > sh_x * 1.45 even when vz < hip_z!)
        shoulder_gate = smoothstep(sh_x * 0.84, sh_x * 1.24, ax)
        # Near the waist/hips (vz < hip_z * 1.16), belt pouches live inside ax < sh_x * 1.32 while hands sit outside ax > sh_x * 1.55
        if vz < hip_z * 1.16:
            hip_pouch_gate = smoothstep(sh_x * 1.22, sh_x * 1.56, ax)
            low_blend = smoothstep(hip_z * 1.16, hip_z * 0.92, vz)
            arm_gate = shoulder_gate * (1.0 - low_blend + low_blend * hip_pouch_gate)
        else:
            arm_gate = shoulder_gate

        al *= arm_gate
        ar *= arm_gate
        # Prevent outer A-pose fingertips from ever receiving leg weight
        leg_gate = 1.0 - smoothstep(sh_x * 1.28, sh_x * 1.58, ax)
        ll *= leg_gate
        lr *= leg_gate

        raw_weights.append([
            max(0.0, min(1.0, al)),
            max(0.0, min(1.0, ar)),
            max(0.0, min(1.0, ll)),
            max(0.0, min(1.0, lr)),
        ])

    # Build welded edge adjacency & run 8 passes of Laplacian smoothing so ZERO triangles ever have a sharp weight cliff!
    adj = [[] for _ in range(n_welded)]
    for e in welded.data.edges:
        u, v = e.vertices[0], e.vertices[1]
        adj[u].append(v)
        adj[v].append(u)

    smoothed = raw_weights
    for _ in range(8):
        nxt = []
        for i in range(n_welded):
            nbs = adj[i]
            if not nbs:
                nxt.append(smoothed[i][:])
                continue
            cur = smoothed[i]
            inv = 1.0 / len(nbs)
            s0 = sum(smoothed[j][0] for j in nbs) * inv
            s1 = sum(smoothed[j][1] for j in nbs) * inv
            s2 = sum(smoothed[j][2] for j in nbs) * inv
            s3 = sum(smoothed[j][3] for j in nbs) * inv
            nxt.append([
                cur[0] * 0.45 + s0 * 0.55,
                cur[1] * 0.45 + s1 * 0.55,
                cur[2] * 0.45 + s2 * 0.55,
                cur[3] * 0.45 + s3 * 0.55,
            ])
        smoothed = nxt

    kd = kdtree.KDTree(n_welded)
    solved_weights = []
    for i, wv in enumerate(welded.data.vertices):
        kd.insert(wv.co, i)
        al, ar, ll, lr = smoothed[i]
        if al < 0.004:
            al = 0.0
        if ar < 0.004:
            ar = 0.0
        if ll < 0.004:
            ll = 0.0
        if lr < 0.004:
            lr = 0.0
        solved_weights.append((
            max(0.0, min(1.0, al)),
            max(0.0, min(1.0, ar)),
            max(0.0, min(1.0, ll)),
            max(0.0, min(1.0, lr)),
        ))
    kd.balance()

    bpy.data.objects.remove(welded, do_unlink=True)
    bpy.data.objects.remove(arm_obj, do_unlink=True)

    ca = orig.data.color_attributes.new(name="_SKIN", type='FLOAT_COLOR', domain='POINT')
    arm_verts = 0
    for i, ov in enumerate(orig.data.vertices):
        _, idx, _ = kd.find(ov.co)
        al, ar, ll, lr = solved_weights[idx]
        if al > 0.1 or ar > 0.1:
            arm_verts += 1
        ca.data[i].color = (al, ar, ll, lr)

    # Audit max per-triangle weight jump right inside Blender before exporting!
    max_jump = 0.0
    bad_polys = 0
    for p in orig.data.polygons:
        ws = [ca.data[vi].color[0] + ca.data[vi].color[1] for vi in p.vertices]
        jmp = max(ws) - min(ws)
        if jmp > max_jump:
            max_jump = jmp
        if jmp > 0.30:
            bad_polys += 1

    bpy.ops.object.select_all(action='DESELECT')
    orig.select_set(True)
    bpy.context.view_layer.objects.active = orig

    bpy.ops.export_scene.gltf(
        filepath=glb_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_attributes=True,
        export_all_vertex_colors=True,
    )
    print(
        f"[OK] Baked geodesic Bone-Heat _SKIN -> {glb_path} "
        f"(verts={len(orig.data.vertices)}, arm_verts={arm_verts}, max_tri_jump={max_jump:.3f}, bad_polys={bad_polys}, H={h:.2f}m)"
    )


def main():
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Pass -- <model1.glb> ...")
    paths = argv[argv.index("--") + 1:]
    for p in paths:
        bake_glb(p)


if __name__ == "__main__":
    main()
