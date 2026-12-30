#!/usr/bin/env python3
"""
bake-humanoid-rig12.py — Artery Blender 5.3 12-Bone Volumetric Geodesic Auto-Rigger
Usage:
  /Applications/Blender.app/Contents/MacOS/Blender --background --python bake-humanoid-rig12.py -- \
    --pivots-out /path/to/enemy-rig-pivots.js <model1.glb> [model2.glb ...]

Solves 3D volumetric Bone-Heat weights (`ARMATURE_AUTO`) across an 11-deform-bone anatomical
humanoid skeleton (`Pelvis, Spine, Head, Thigh_R, Shin_R, Thigh_L, Shin_L, Arm_R, Fore_R, Arm_L, Fore_L`),
applies smooth anatomical torso/hip gating + 6 passes of mesh-edge Laplacian weight smoothing,
packs top-4 normalized bone influences into custom glTF attributes `_JOINTS` & `_WEIGHTS`,
and writes exact glTF-space (`+Y` up, `+Z` forward, `-X` character right, `+X` character left)
joint pivots into `enemy-rig-pivots.js` for zero-drift Dual-Quaternion GPU skinning & 2-Bone Arm IK!
"""

import os
import sys
import json
import bpy
import bmesh
from mathutils import Vector, kdtree

# Canonical 12-Bone Slot IDs (glTF space: +Y up, +Z forward, -X char-right, +X char-left)
BONE_NAMES = [
    "Pelvis",   # 0
    "Spine",    # 1
    "Head",     # 2
    "Thigh_R",  # 3 (-X)
    "Shin_R",   # 4 (-X)
    "Thigh_L",  # 5 (+X)
    "Shin_L",   # 6 (+X)
    "Arm_R",    # 7 (-X upper arm)
    "Fore_R",   # 8 (-X forearm & hand)
    "Arm_L",    # 9 (+X upper arm)
    "Fore_L",   # 10 (+X forearm & hand)
]


def smoothstep(e0: float, e1: float, x: float) -> float:
    if e1 <= e0:
        return 1.0 if x >= e1 else 0.0
    t = max(0.0, min(1.0, (x - e0) / (e1 - e0)))
    return t * t * (3.0 - 2.0 * t)


def bl_to_gltf(v: Vector):
    # Blender Z-up (X, Y, Z) -> glTF Y-up (X, Z, -Y)
    return [round(float(v.x), 4), round(float(v.z), 4), round(float(-v.y), 4)]


def bake_rig12(glb_path: str):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=glb_path)

    meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    if not meshes:
        raise RuntimeError(f"No mesh found in {glb_path}")

    bpy.ops.object.select_all(action='DESELECT')
    for m in meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = meshes[0]
    if len(meshes) > 1:
        bpy.ops.object.join()
    orig = bpy.context.view_layer.objects.active
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    for attr_name in list(orig.data.attributes.keys()):
        if attr_name in ("_SKIN", "_JOINTS", "_WEIGHTS") or attr_name.startswith("COLOR_"):
            orig.data.attributes.remove(orig.data.attributes[attr_name])

    verts_co = [v.co.copy() for v in orig.data.vertices]
    xs = [v.x for v in verts_co]
    zs = [v.z for v in verts_co]
    min_z, max_z = min(zs), max(zs)
    h = max(1.0, max_z - min_z)
    max_abs_x = max(abs(min(xs)), abs(max(xs)), 0.35)

    # Character Right is X < 0, Character Left is X > 0
    right_outer = [v for v in verts_co if v.x < -max_abs_x * 0.76 and h * 0.28 < v.z < h * 0.86]
    left_outer = [v for v in verts_co if v.x > max_abs_x * 0.76 and h * 0.28 < v.z < h * 0.86]

    def avg_vec(pts, fallback):
        if not pts:
            return Vector(fallback)
        s = Vector((0.0, 0.0, 0.0))
        for p in pts:
            s += p
        return s / len(pts)

    hand_r = avg_vec(right_outer, (-max_abs_x * 0.90, 0.0, h * 0.48))
    hand_l = avg_vec(left_outer, (max_abs_x * 0.90, 0.0, h * 0.48))

    sh_z = h * 0.76
    sh_x = min(0.185 * (h / 1.88), max_abs_x * 0.33)
    hip_z = h * 0.47
    knee_z = h * 0.255
    ankle_z = min_z + h * 0.035
    hip_x = 0.112 * (h / 1.88)

    pelvis_head = Vector((0.0, 0.0, hip_z))
    spine_head = Vector((0.0, 0.0, h * 0.59))
    head_head = Vector((0.0, 0.0, h * 0.81))
    head_tail = Vector((0.0, 0.0, h * 0.985))

    thigh_r_head = Vector((-hip_x, 0.0, hip_z * 0.97))
    shin_r_head = Vector((-hip_x * 1.08, -0.015, knee_z))
    shin_r_tail = Vector((-hip_x * 1.15, 0.0, ankle_z))

    thigh_l_head = Vector((hip_x, 0.0, hip_z * 0.97))
    shin_l_head = Vector((hip_x * 1.08, -0.015, knee_z))
    shin_l_tail = Vector((hip_x * 1.15, 0.0, ankle_z))

    sh_r = Vector((-sh_x, hand_r.y * 0.20, sh_z))
    el_r = sh_r.lerp(hand_r, 0.48) + Vector((0.0, 0.018, 0.0))  # +Y_bl = -Z_gltf (slight natural backward elbow bend!)
    hand_r_tail = sh_r + (hand_r - sh_r) * 1.10

    sh_l = Vector((sh_x, hand_l.y * 0.20, sh_z))
    el_l = sh_l.lerp(hand_l, 0.48) + Vector((0.0, 0.018, 0.0))
    hand_l_tail = sh_l + (hand_l - sh_l) * 1.10

    # Duplicate welded manifold solver mesh
    bpy.ops.object.select_all(action='DESELECT')
    orig.select_set(True)
    bpy.context.view_layer.objects.active = orig
    bpy.ops.object.duplicate()
    welded = bpy.context.view_layer.objects.active
    welded.name = "WeldedRig12Copy"

    bm = bmesh.new()
    bm.from_mesh(welded.data)
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=0.004)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(welded.data)
    bm.free()

    arm_data = bpy.data.armatures.new("HumanoidRig12")
    arm_obj = bpy.data.objects.new("HumanoidRig12", arm_data)
    bpy.context.collection.objects.link(arm_obj)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.mode_set(mode='EDIT')
    eb = arm_data.edit_bones

    def add_bone(bname, h_pt, t_pt, parent=None, connect=False):
        b = eb.new(bname)
        b.head = h_pt
        b.tail = t_pt
        b.use_deform = True
        if parent is not None:
            b.parent = parent
            b.use_connect = connect
        return b

    b_pelvis = add_bone("Pelvis", pelvis_head, spine_head)
    b_spine = add_bone("Spine", spine_head, head_head, b_pelvis, True)
    add_bone("Head", head_head, head_tail, b_spine, True)

    b_tr = add_bone("Thigh_R", thigh_r_head, shin_r_head, b_pelvis)
    add_bone("Shin_R", shin_r_head, shin_r_tail, b_tr, True)

    b_tl = add_bone("Thigh_L", thigh_l_head, shin_l_head, b_pelvis)
    add_bone("Shin_L", shin_l_head, shin_l_tail, b_tl, True)

    b_ar = add_bone("Arm_R", sh_r, el_r, b_spine)
    add_bone("Fore_R", el_r, hand_r_tail, b_ar, True)

    b_al = add_bone("Arm_L", sh_l, el_l, b_spine)
    add_bone("Fore_L", el_l, hand_l_tail, b_al, True)

    bpy.ops.object.mode_set(mode='OBJECT')

    bpy.ops.object.select_all(action='DESELECT')
    welded.select_set(True)
    arm_obj.select_set(True)
    bpy.context.view_layer.objects.active = arm_obj
    bpy.ops.object.parent_set(type='ARMATURE_AUTO')

    vg_idx = {vg.name: vg.index for vg in welded.vertex_groups}

    def get_vg(v, bname):
        gi = vg_idx.get(bname, -1)
        if gi < 0:
            return 0.0
        for g in v.groups:
            if g.group == gi:
                return float(g.weight)
        return 0.0

    n_welded = len(welded.data.vertices)
    weights_11 = []
    for wv in welded.data.vertices:
        w = [get_vg(wv, bn) for bn in BONE_NAMES]
        ax = abs(wv.co.x)
        vz = wv.co.z

        # Fallback analytical weights if ARMATURE_AUTO missed an isolated non-manifold island
        if sum(w) < 1e-4:
            if vz > hip_z * 0.72 and ax > sh_x * 1.18:
                is_fore = ax > abs(el_l.x)
                if wv.co.x < 0:
                    w[8 if is_fore else 7] = 1.0
                else:
                    w[10 if is_fore else 9] = 1.0
            elif vz < hip_z and ax < sh_x * 1.45:
                is_shin = vz < knee_z
                if wv.co.x < 0:
                    w[4 if is_shin else 3] = 1.0
                else:
                    w[6 if is_shin else 5] = 1.0
            elif vz > h * 0.80:
                w[2] = 1.0
            elif vz > h * 0.56:
                w[1] = 1.0
            else:
                w[0] = 1.0

        # Smooth torso/pelvis + height arm gate:
        # - Below 0.34*H (knees/shins/wide combat boots!), arm weights are strictly 0.0!
        # - Waist pouches stay on Pelvis/Spine while outer A-pose hands (z ~ 0.46..0.56*H, ax > 1.5*sh_x) stay 100% on Fore_L/R!
        height_arm_gate = smoothstep(h * 0.34, h * 0.43, vz)
        sh_gate = smoothstep(sh_x * 0.82, sh_x * 1.24, ax) * height_arm_gate
        if vz < hip_z * 1.16:
            pouch_gate = smoothstep(sh_x * 1.20, sh_x * 1.54, ax)
            low_b = smoothstep(hip_z * 1.16, hip_z * 0.92, vz)
            arm_gate = sh_gate * (1.0 - low_b + low_b * pouch_gate)
        else:
            arm_gate = sh_gate

        removed_arm = (w[7] + w[8] + w[9] + w[10]) * (1.0 - arm_gate)
        w[7] *= arm_gate
        w[8] *= arm_gate
        w[9] *= arm_gate
        w[10] *= arm_gate
        if vz >= h * 0.56:
            w[1] += removed_arm
        elif vz >= h * 0.34:
            w[0] += removed_arm
        else:
            if wv.co.x < 0:
                w[4] += removed_arm
            else:
                w[6] += removed_arm

        # Prevent outer A-pose hands (ONLY above 0.40*H — NEVER wide boots on the floor!) from picking up thigh weight
        if vz > h * 0.40:
            hand_zone = smoothstep(h * 0.40, h * 0.46, vz)
            leg_gate = 1.0 - hand_zone * smoothstep(sh_x * 1.32, sh_x * 1.62, ax)
            removed_leg = (w[3] + w[4] + w[5] + w[6]) * (1.0 - leg_gate)
            w[3] *= leg_gate
            w[4] *= leg_gate
            w[5] *= leg_gate
            w[6] *= leg_gate
            if removed_leg > 0:
                if wv.co.x < 0:
                    w[8] += removed_leg
                else:
                    w[10] += removed_leg

        tot = sum(w)
        if tot > 1e-6:
            w = [x / tot for x in w]
        else:
            w[0] = 1.0
        weights_11.append(w)

    # 6 passes of mesh-edge Laplacian smoothing across all 11 bones -> zero sharp triangle weight cliffs!
    adj = [[] for _ in range(n_welded)]
    for e in welded.data.edges:
        u, v = e.vertices[0], e.vertices[1]
        adj[u].append(v)
        adj[v].append(u)

    smoothed = weights_11
    for _ in range(6):
        nxt = []
        for i in range(n_welded):
            nbs = adj[i]
            if not nbs:
                nxt.append(smoothed[i][:])
                continue
            cur = smoothed[i]
            inv = 1.0 / len(nbs)
            row = []
            for b in range(11):
                avg_nb = sum(smoothed[j][b] for j in nbs) * inv
                row.append(cur[b] * 0.48 + avg_nb * 0.52)
            s = sum(row) or 1.0
            nxt.append([x / s for x in row])
        smoothed = nxt

    kd = kdtree.KDTree(n_welded)
    top4_per_vert = []
    for i, wv in enumerate(welded.data.vertices):
        kd.insert(wv.co, i)
        pairs = sorted(enumerate(smoothed[i]), key=lambda kv: kv[1], reverse=True)[:4]
        s4 = sum(wt for _, wt in pairs) or 1.0
        js = [float(bi) for bi, _ in pairs]
        ws = [float(wt / s4) for _, wt in pairs]
        while len(js) < 4:
            js.append(0.0)
            ws.append(0.0)
        top4_per_vert.append((tuple(js), tuple(ws)))
    kd.balance()

    bpy.data.objects.remove(welded, do_unlink=True)
    bpy.data.objects.remove(arm_obj, do_unlink=True)

    ca_j = orig.data.color_attributes.new(name="_JOINTS", type='FLOAT_COLOR', domain='POINT')
    ca_w = orig.data.color_attributes.new(name="_WEIGHTS", type='FLOAT_COLOR', domain='POINT')

    for i, ov in enumerate(orig.data.vertices):
        _, idx, _ = kd.find(ov.co)
        js, ws = top4_per_vert[idx]
        ca_j.data[i].color = js
        ca_w.data[i].color = ws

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

    key = os.path.splitext(os.path.basename(glb_path))[0]
    pivots = {
        "height": round(float(h), 4),
        "0": bl_to_gltf(pelvis_head),
        "1": bl_to_gltf(spine_head),
        "2": bl_to_gltf(head_head),
        "3": bl_to_gltf(thigh_r_head),
        "4": bl_to_gltf(shin_r_head),
        "5": bl_to_gltf(thigh_l_head),
        "6": bl_to_gltf(shin_l_head),
        "7": bl_to_gltf(sh_r),
        "8": bl_to_gltf(el_r),
        "9": bl_to_gltf(sh_l),
        "10": bl_to_gltf(el_l),
        "handR": bl_to_gltf(hand_r),
        "handL": bl_to_gltf(hand_l),
    }
    print(f"[OK] Baked 12-bone _JOINTS + _WEIGHTS -> {glb_path} (verts={len(orig.data.vertices)}, H={h:.2f}m)")
    return key, pivots


def main():
    argv = sys.argv
    if "--" not in argv:
        raise SystemExit("Pass -- [--pivots-out out.js] <model1.glb> ...")
    args = argv[argv.index("--") + 1:]
    pivots_out = None
    paths = []
    i = 0
    while i < len(args):
        if args[i] == "--pivots-out" and i + 1 < len(args):
            pivots_out = args[i + 1]
            i += 2
        else:
            paths.append(args[i])
            i += 1

    all_pivots = {}
    for p in paths:
        k, piv = bake_rig12(p)
        all_pivots[k] = piv

    if pivots_out:
        os.makedirs(os.path.dirname(os.path.abspath(pivots_out)), exist_ok=True)
        with open(pivots_out, "w", encoding="utf-8") as f:
            f.write("// Auto-generated by Artery `bake-humanoid-rig12.py` — Blender 5.3 Calibrated 12-Bone Humanoid Pivots\n")
            f.write(f"export const ENEMY_RIG_PIVOTS = {json.dumps(all_pivots, indent=2)};\n")
        print(f"[OK] Wrote calibrated 12-bone rig pivots -> {pivots_out}")


if __name__ == "__main__":
    main()
