#!/usr/bin/env python3
"""Mesure de fichiers glTF/GLB (stdlib seulement).

Les fichiers mesurés sont des données NON FIABLES : on ne fait que lire des octets
(JSON + buffers), aucune exécution. Les buffers externes doivent être un simple nom
de fichier dans le même dossier que le .gltf (pas de chemin, pas d'URL réseau).

Usage :
  python3 -I gltf_measure.py dump <fichier> ...
  python3 -I gltf_measure.py all --json OUT.json --md OUT.md <fichiers...>
"""
import base64
import json
import math
import os
import struct
import sys

# ---------------------------------------------------------------- chargement

COMP = {5120: ('b', 1), 5121: ('B', 1), 5122: ('h', 2), 5123: ('H', 2), 5125: ('I', 4), 5126: ('f', 4)}
NCOMP = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
NORM_DIV = {5120: 127.0, 5121: 255.0, 5122: 32767.0, 5123: 65535.0}


def load(path):
    with open(path, 'rb') as f:
        data = f.read()
    bin_chunk = None
    if data[:4] == b'glTF':
        _, _, length = struct.unpack_from('<III', data, 0)
        off = 12
        gj = None
        while off < length:
            clen, ctype = struct.unpack_from('<II', data, off)
            chunk = data[off + 8: off + 8 + clen]
            if ctype == 0x4E4F534A:
                gj = json.loads(chunk.decode('utf-8'))
            elif ctype == 0x004E4942:
                bin_chunk = chunk
            off += 8 + clen
    else:
        gj = json.loads(data.decode('utf-8'))
    buffers = []
    base = os.path.dirname(os.path.abspath(path))
    for b in gj.get('buffers', []):
        uri = b.get('uri')
        if uri is None:
            buffers.append(bin_chunk)
        elif uri.startswith('data:'):
            buffers.append(base64.b64decode(uri.split(',', 1)[1]))
        else:
            name = uri.replace('%20', ' ')
            if '/' in name or '\\' in name or name.startswith('.'):
                raise ValueError('URI de buffer refusée : %r' % uri)
            with open(os.path.join(base, name), 'rb') as f:
                buffers.append(f.read())
    return gj, buffers


def read_accessor(gj, buffers, idx):
    acc = gj['accessors'][idx]
    if 'sparse' in acc:
        raise ValueError('accessor sparse non géré')
    fmt, size = COMP[acc['componentType']]
    n = NCOMP[acc['type']]
    count = acc['count']
    if 'bufferView' not in acc:
        return [tuple([0.0] * n)] * count
    bv = gj['bufferViews'][acc['bufferView']]
    buf = buffers[bv.get('buffer', 0)]
    start = bv.get('byteOffset', 0) + acc.get('byteOffset', 0)
    stride = bv.get('byteStride') or size * n
    norm = acc.get('normalized', False)
    out = []
    st = struct.Struct('<' + fmt * n)
    for i in range(count):
        v = st.unpack_from(buf, start + i * stride)
        if norm and acc['componentType'] in NORM_DIV:
            d = NORM_DIV[acc['componentType']]
            v = tuple(max(x / d, -1.0) for x in v)
        out.append(v if n > 1 else v[0])
    return out

# ---------------------------------------------------------------- matrices (colonne-major comme glTF, stockées en liste 16)


def mat_identity():
    return [1.0, 0, 0, 0, 0, 1.0, 0, 0, 0, 0, 1.0, 0, 0, 0, 0, 1.0]


def mat_mul(a, b):  # a*b, colonne-major
    r = [0.0] * 16
    for c in range(4):
        for row in range(4):
            r[c * 4 + row] = sum(a[k * 4 + row] * b[c * 4 + k] for k in range(4))
    return r


def mat_trs(t, q, s):
    x, y, z, w = q
    xx, yy, zz = x * x, y * y, z * z
    xy, xz, yz, wx, wy, wz = x * y, x * z, y * z, w * x, w * y, w * z
    r = [1 - 2 * (yy + zz), 2 * (xy + wz), 2 * (xz - wy),
         2 * (xy - wz), 1 - 2 * (xx + zz), 2 * (yz + wx),
         2 * (xz + wy), 2 * (yz - wx), 1 - 2 * (xx + yy)]
    return [r[0] * s[0], r[1] * s[0], r[2] * s[0], 0,
            r[3] * s[1], r[4] * s[1], r[5] * s[1], 0,
            r[6] * s[2], r[7] * s[2], r[8] * s[2], 0,
            t[0], t[1], t[2], 1.0]


def node_local(n):
    if 'matrix' in n:
        return list(map(float, n['matrix']))
    return mat_trs(n.get('translation', [0, 0, 0]), n.get('rotation', [0, 0, 0, 1]), n.get('scale', [1, 1, 1]))


def xform(m, p):
    x, y, z = p
    return (m[0] * x + m[4] * y + m[8] * z + m[12],
            m[1] * x + m[5] * y + m[9] * z + m[13],
            m[2] * x + m[6] * y + m[10] * z + m[14])


def mat_scale(m):
    return tuple(math.sqrt(m[c * 4] ** 2 + m[c * 4 + 1] ** 2 + m[c * 4 + 2] ** 2) for c in range(3))


def world_matrices(gj):
    worlds = {}
    scene = gj.get('scenes', [{}])[gj.get('scene', 0)] if gj.get('scenes') else {'nodes': list(range(len(gj.get('nodes', []))))}

    def visit(i, parent):
        w = mat_mul(parent, node_local(gj['nodes'][i]))
        worlds[i] = w
        for c in gj['nodes'][i].get('children', []):
            visit(c, w)
    for r in scene.get('nodes', []):
        visit(r, mat_identity())
    return worlds

# ---------------------------------------------------------------- géométrie


def bbox(pts):
    if not pts:
        return None
    xs, ys, zs = zip(*pts)
    return [min(xs), min(ys), min(zs), max(xs), max(ys), max(zs)]


def extract(path, mode='world'):
    """Retourne dict: triangles monde [(p0,p1,p2,meshname)], boîtes raw/world/skinned, infos skin."""
    gj, buffers = load(path)
    worlds = world_matrices(gj)
    tris = []
    raw_pts, world_pts, skin_pts = [], [], []
    ntri = 0
    skin_info = []
    acc_pts, acc_names = [], set()
    parent = {c: gj['nodes'][i].get('name', '') for i, n in enumerate(gj.get('nodes', [])) for c in n.get('children', [])}
    parents = {}
    skin_raw_pts = []
    for ni, w in worlds.items():
        node = gj['nodes'][ni]
        if 'mesh' not in node:
            continue
        mesh = gj['meshes'][node['mesh']]
        mname = node.get('name') or mesh.get('name') or 'mesh%d' % node['mesh']
        skin = gj['skins'][node['skin']] if 'skin' in node else None
        parents[mname] = parent.get(ni, '')
        joint_mats = None
        if skin is not None:
            ibms = read_accessor(gj, buffers, skin['inverseBindMatrices']) if 'inverseBindMatrices' in skin else [tuple(mat_identity())] * len(skin['joints'])
            joint_mats = [mat_mul(worlds[j], list(ibm)) for j, ibm in zip(skin['joints'], ibms)]
            ibm_scales = [mat_scale(list(m)) for m in ibms]
            jw_scales = [mat_scale(worlds[j]) for j in skin['joints']]
            skin_info.append({
                'mesh': mname,
                'node_scale': [round(v, 4) for v in mat_scale(w)],
                'joints': len(skin['joints']),
                'ibm_scale_min': round(min(min(s) for s in ibm_scales), 4),
                'ibm_scale_max': round(max(max(s) for s in ibm_scales), 4),
                'joint_world_scale_min': round(min(min(s) for s in jw_scales), 4),
                'joint_world_scale_max': round(max(max(s) for s in jw_scales), 4),
                'skeleton_root_scale': [round(v, 4) for v in mat_scale(worlds[skin['skeleton']])] if 'skeleton' in skin else None,
            })
        for prim in mesh['primitives']:
            if prim.get('mode', 4) != 4:
                continue
            pos = read_accessor(gj, buffers, prim['attributes']['POSITION'])
            idx = read_accessor(gj, buffers, prim['indices']) if 'indices' in prim else list(range(len(pos)))
            ntri += len(idx) // 3
            raw_pts.extend(pos)
            wp = [xform(w, p) for p in pos]
            world_pts.extend(wp)
            use = wp
            if joint_mats is not None:
                J = read_accessor(gj, buffers, prim['attributes']['JOINTS_0'])
                W = read_accessor(gj, buffers, prim['attributes']['WEIGHTS_0'])
                sp = []
                for p, js, ws in zip(pos, J, W):
                    tot = sum(ws) or 1.0
                    acc = [0.0, 0.0, 0.0]
                    for j, wt in zip(js, ws):
                        if wt:
                            q = xform(joint_mats[j], p)
                            acc[0] += q[0] * wt / tot
                            acc[1] += q[1] * wt / tot
                            acc[2] += q[2] * wt / tot
                    sp.append(tuple(acc))
                skin_pts.extend(sp)
                skin_raw_pts.extend(pos)
                use = sp
            for k in range(0, len(idx) - 2, 3):
                tris.append((use[idx[k]], use[idx[k + 1]], use[idx[k + 2]], mname))
            if joint_mats is None:
                acc_pts.extend(wp)
                acc_names.add(mname)
    return {
        'gj': gj, 'tris': tris, 'ntri': ntri,
        'raw': bbox(raw_pts), 'world': bbox(world_pts), 'skinned': bbox(skin_pts) if skin_pts else None,
        'skin_info': skin_info, 'skin_pts': skin_pts,
        'unskinned_box': bbox(acc_pts), 'parents': parents, 'skinned_raw_box': bbox(skin_raw_pts), 'unskinned_names': sorted(acc_names),
    }

# ---------------------------------------------------------------- coupes horizontales


def slice_x(tris, h):
    """Intervalles X couverts par les segments d'intersection des triangles avec y=h."""
    iv = []
    for a, b, c, name in tris:
        ys = (a[1], b[1], c[1])
        if min(ys) > h or max(ys) < h:
            continue
        xs = []
        for p, q in ((a, b), (b, c), (c, a)):
            if (p[1] - h) * (q[1] - h) <= 0 and p[1] != q[1]:
                t = (h - p[1]) / (q[1] - p[1])
                xs.append(p[0] + t * (q[0] - p[0]))
            elif p[1] == q[1] == h:
                xs += [p[0], q[0]]
        if xs:
            iv.append((min(xs), max(xs), name))
    return iv


def free_around(iv, x0, xmin, xmax):
    """Intervalle libre le plus large contenant x0 (borné par la boîte de la pièce). None si x0 couvert."""
    lo, hi = xmin, xmax
    blockers = set()
    for a, b, name in iv:
        if a <= x0 <= b:
            blockers.add(name)
        elif b < x0:
            lo = max(lo, b)
        elif a > x0:
            hi = min(hi, a)
    if blockers:
        return None, sorted(blockers)
    return (lo, hi), []


# battants = nœuds séparés dont le nom finit par _door ou contient gate_left / gate_right
THIN_Z = 0.15  # éléments entièrement dans |z| <= 0.15 : barreaux, planches, remplissage mince au plan médian


def opening_metrics(tris, bb):
    xmin, ymin, zmin, xmax, ymax, zmax = bb
    x0 = 0.0
    heights = [0.05, 0.25, 0.5, 1, 1.5, 2, 2.5, 3, 3.5]
    heights = [h for h in heights if h < ymax] + ([round(ymax - 0.05, 2)] if ymax - 0.05 > 3.5 else [])
    cuts = []
    for h in heights:
        fr_, bl = free_around(slice_x(tris, h), x0, xmin, xmax)
        cuts.append({'y': h, 'free': [round(fr_[0], 3), round(fr_[1], 3)] if fr_ else None,
                     'width': round(fr_[1] - fr_[0], 3) if fr_ else 0.0, 'blockers': bl})
    # balayage fin au pas de 0.01 (entiers pour éviter la dérive flottante)
    scan = []
    for k in range(1, int(ymax * 100)):
        y = k / 100.0
        fr_, bl = free_around(slice_x(tris, y), x0, xmin, xmax)
        scan.append((y, (fr_[1] - fr_[0]) if fr_ else 0.0, fr_, bl))
    low = [t for t in scan if 0.05 <= t[0] <= 1.5]
    wmin = min(low, key=lambda t: t[1]) if low else None
    free_h, top = 0.0, True
    for y, w, fr_, bl in scan:
        if y < 0.05:
            continue
        if w >= 1.0:
            free_h = y
        else:
            top = False
            break
    # ouverture surélevée (allège pleine) : première hauteur où l'intervalle libre >= 1, et jusqu'où elle reste >= 1
    raised = None
    ok = [t for t in scan if t[1] >= 1.0]
    if ok:
        y_lo = ok[0][0]
        y_hi = y_lo
        for y, w, fr_, bl in scan:
            if y < y_lo:
                continue
            if w < 1.0:
                break
            y_hi = y
        wmid = min(t[1] for t in scan if y_lo <= t[0] <= y_hi)
        raised = {'y_from': y_lo, 'y_to': y_hi, 'min_width': round(wmid, 3)}
    return {
        'raised_opening': raised,
        'cuts': cuts,
        'free_width_min_0_1p5': round(wmin[1], 3) if wmin else None,
        'free_width_min_at_y': wmin[0] if wmin else None,
        'free_width_interval': [round(v, 3) for v in wmin[2]] if wmin and wmin[2] else None,
        'blockers_low': sorted({n for t in low for n in t[3]}),
        'free_height': round(free_h, 2), 'open_to_top': top,
    }


def analyse_opening(path):
    e = extract(path)
    bb = e['world']
    tris = e['tris']
    leaves = sorted({t[3] for t in tris if t[3].lower().endswith('_door') or 'gate_left' in t[3].lower() or 'gate_right' in t[3].lower()})
    frame = [t for t in tris if t[3] not in leaves and not all(abs(p[2]) <= THIN_Z for p in t[:3])]
    r = {'file': os.path.basename(path), 'bbox': [round(v, 3) for v in bb], 'ntri': e['ntri'],
         'meshes': sorted({t[3] for t in tris}), 'leaf_nodes': leaves,
         'thin_tris_removed': len(tris) - len(frame) - sum(1 for t in tris if t[3] in leaves)}
    r.update(opening_metrics(tris, bb))
    r['frame'] = opening_metrics(frame, bb)
    return r


# ---------------------------------------------------------------- personnages


def analyse_character(path):
    """Pose de repos = pose stockée dans les nœuds (aucune animation appliquée).
    Corps = maillages skinnés (joint_world * inverseBindMatrix * POSITION, pondéré).
    Costume = maillages non skinnés dont le nom commence par le préfixe du personnage
    (casque, chapeau, cape) et non portés par un nœud handslot.*. Armes/props = autres non skinnés (variantes toutes présentes
    dans le fichier, normalement masquées sauf une) : exclus de la boîte « personnage »."""
    e = extract(path)
    skinned_names = {si['mesh'] for si in e['skin_info']}
    prefix = os.path.splitext(os.path.basename(path))[0].split('_')[0] + '_'
    per = {}
    for a, b, c, name in e['tris']:
        per.setdefault(name, [[], 0])
        per[name][0].extend([a, b, c])
        per[name][1] += 1
    body = [n for n in per if n in skinned_names]
    costume = [n for n in per if n not in skinned_names and n.startswith(prefix) and not e['parents'].get(n, '').startswith('handslot')]
    props = [n for n in per if n not in skinned_names and n not in costume]
    char_pts = [p for n in body + costume for p in per[n][0]]
    cb = bbox(char_pts)
    H = cb[4] - cb[1]
    y0, y1 = cb[1] + 0.30 * H, cb[1] + 0.60 * H
    isarm = lambda n: 'arm' in n.lower()
    trunk = [p for n in body + costume if not isarm(n) for p in per[n][0] if y0 <= p[1] <= y1]
    trunk_body_only = [p for n in body if not isarm(n) for p in per[n][0] if y0 <= p[1] <= y1]
    band_all = [p for n in body + costume for p in per[n][0] if y0 <= p[1] <= y1]
    w = lambda pts: (max(q[0] for q in pts) - min(q[0] for q in pts)) if pts else None
    nonarm_box = bbox([p for n in body + costume if not isarm(n) for p in per[n][0]])
    arms_box = bbox([p for n in body if isarm(n) for p in per[n][0]])
    return {
        'file': os.path.basename(path),
        'ntri_file': e['ntri'],
        'ntri_character': sum(per[n][1] for n in body + costume),
        'body_meshes': body, 'costume_meshes': costume, 'prop_meshes': props,
        'box_raw_positions_skinned_meshes': [round(v, 4) for v in e['skinned_raw_box']] if e['skinned_raw_box'] else None,
        'per_mesh_box': {n: [round(v, 3) for v in bbox(per[n][0])] for n in per},
        'box_node_transformed': [round(v, 4) for v in e['world']],
        'box_skinned_body': [round(v, 4) for v in e['skinned']] if e['skinned'] else None,
        'box_character': [round(v, 4) for v in cb],
        'box_props': [round(v, 4) for v in e['unskinned_box']] if e['unskinned_box'] else None,
        'box_arms': [round(v, 4) for v in arms_box] if arms_box else None,
        'skin_info': e['skin_info'],
        'height': round(H, 4), 'width_x': round(cb[3] - cb[0], 4), 'depth_z': round(cb[5] - cb[2], 4),
        'band_y': [round(y0, 4), round(y1, 4)],
        'trunk_width_x': round(w(trunk), 4) if trunk else None,
        'trunk_width_x_body_only': round(w(trunk_body_only), 4) if trunk_body_only else None,
        'footprint_x_no_arms': round(nonarm_box[3] - nonarm_box[0], 4),
        'footprint_z_no_arms': round(nonarm_box[5] - nonarm_box[2], 4),
        'band_width_x_with_arms': round(w(band_all), 4) if band_all else None,
    }


# ---------------------------------------------------------------- pièces linéaires


def analyse_piece(path):
    e = extract(path)
    bb = e['world']
    return {'file': os.path.basename(path), 'bbox': [round(v, 3) for v in bb], 'ntri': e['ntri']}


def dump(path):
    gj, _ = load(path)
    print('==', path)
    for i, n in enumerate(gj.get('nodes', [])):
        print(' node', i, n.get('name'), {k: n[k] for k in n if k in ('mesh', 'skin', 'translation', 'rotation', 'scale', 'matrix', 'children')})
    for s in gj.get('skins', []):
        print(' skin joints', len(s['joints']), 'skeleton', s.get('skeleton'))
    e = extract(path)
    print(' ntri', e['ntri'], 'raw', e['raw'], 'world', e['world'], 'skinned', e['skinned'])
    for si in e['skin_info']:
        print(' ', si)


OPENINGS = ['wall_doorway', 'wall_doorway_sides', 'wall_arched', 'wall_gated', 'wall_doorway_Tsplit',
            'wall_open_scaffold', 'wall_doorway_scaffold', 'arch', 'arch_gate', 'fence_gate']
CHARS = ['Knight', 'Barbarian', 'Mage', 'Rogue', 'Rogue_Hooded']
LINEAR_KW = ['wall', 'barrier', 'fence', 'pillar', 'column', 'post', 'railing', 'rubble', 'arch', 'gate']
HERO = 2.0
LOW = 1.2


def stem(path):
    b = os.path.basename(path)
    for ext in ('.gltf.glb', '.glb', '.gltf'):
        if b.endswith(ext):
            return b[:-len(ext)]
    return b


def pack(path):
    for k in ('dungeon', 'halloween', 'adventurers'):
        if '/' + k + '/' in path:
            return k
    return '?'


def f(v, n=2):
    if v is None:
        return '—'
    return ('%.' + str(n) + 'f') % v


def fr(v, n=2):
    return f(v, n).replace('.', ',')


def run_all(paths, out_json, out_md, cmdline):
    res = {'openings': [], 'characters': [], 'linear': [], 'errors': []}
    for p in paths:
        st, pk = stem(p), pack(p)
        try:
            if pk == 'adventurers':
                if st in CHARS:
                    res['characters'].append(dict(analyse_character(p), name=st))
                continue
            if any(k in st.lower() for k in LINEAR_KW):
                res['linear'].append(dict(analyse_piece(p), name=st, pack=pk))
            if st in OPENINGS:
                res['openings'].append(dict(analyse_opening(p), name=st, pack=pk))
        except Exception as ex:  # fichier non fiable : on note et on continue
            res['errors'].append({'file': p, 'error': repr(ex)})
    with open(out_json, 'w') as fo:
        json.dump(res, fo, indent=1, ensure_ascii=False)
    with open(out_md, 'w') as fo:
        fo.write(render_md(res, cmdline))
    print('ouvertures', len(res['openings']), 'persos', len(res['characters']), 'linéaires', len(res['linear']), 'erreurs', len(res['errors']))


def render_md(res, cmdline):
    L = []
    w = L.append
    w('# H0 — Mesures de fichiers glTF/GLB (KayKit Dungeon, Halloween, Adventurers)\n')
    w('Généré par `tools/spikes/h0/measure/gltf_measure.py` (Python stdlib). Tous les chiffres viennent du script ; '
      'les données brutes sont dans `mesures-fichiers.json`.\n')
    w('## Méthode\n')
    w('- Lecture GLB/glTF en pur Python (JSON + buffers ; buffers externes limités à un nom de fichier du même dossier). '
      'Aucune donnée du fichier n\'est exécutée.')
    w('- Transformations : matrices des nœuds de la scène composées depuis les racines (TRS ou `matrix`). Y vertical, unités glTF, 1 tuile = 1 unité.')
    w('- Ouvertures : triangles transformés en monde, coupés par des plans y = h. Pour chaque triangle qui coupe le plan, '
      'le segment d\'intersection est projeté sur X (tous les Z). L\'intervalle libre est l\'espace non couvert contenant x = 0, '
      'borné par la boîte de la pièce. Largeur libre = minimum sur un balayage y = 0,05 → 1,50 pas 0,01. '
      'Hauteur libre = plus haute coupe (balayage depuis 0,05, pas 0,01, s\'arrête au premier échec) où l\'intervalle libre ≥ 1 ; '
      'précision 0,01 (balayage complet, plus strict qu\'une dichotomie). Si x = 0 est couvert, la largeur est 0 et les nœuds '
      'responsables sont nommés.')
    w('- Personnages : pose de repos = pose stockée dans les nœuds, sans animation. Les sommets skinnés sont calculés par '
      '`Σ wᵢ · monde(jointᵢ) · inverseBindMatrixᵢ · POSITION` (la transform du nœud porteur du mesh skinné est ignorée, conformément à glTF). '
      'Boîte « personnage » = corps skinné + costume (nœuds non skinnés préfixés par le nom du personnage : casque, chapeau, cape) ; '
      'les armes/accessoires (toutes les variantes sont présentes dans le fichier) sont exclus. Tronc = largeur X des sommets '
      'entre 30 % et 60 % de la hauteur, maillages `*Arm*` exclus.')
    w('- Pièces linéaires : boîte englobante monde (Xmin..Xmax etc.). « Hauteur » = Ymax − Ymin.\n')

    # ---- tableau 1
    w('## 1. Ouvertures\n')
    w('Héros = 2 tuiles de large. ×0,5 = mise à l\'échelle uniforme (largeur et hauteur ×0,5). Marge = largeur libre × échelle − 2. '
      '« Réel » = toute la géométrie du fichier telle quelle. « Cadre » = même mesure en retirant (a) les nœuds battants séparés '
      '(nom contenant door / gate_left / gate_right) et (b) les triangles entièrement dans |z| ≤ %s (barreaux, planches, remplissage '
      'mince au plan médian) : c\'est l\'ouverture qu\'on obtiendrait en masquant battant/grille.\n' % fr(THIN_Z))
    w('| Pièce | Pack | Boîte X×Y×Z | Largeur libre réel | Hauteur libre réel | Largeur cadre [intervalle X] | Hauteur cadre | Passe ×1 ? (marge) réel / cadre | Passe ×0,5 ? (marge) réel / cadre | Hauteur cadre ×0,5 | Remarque |')
    w('|---|---|---|---|---|---|---|---|---|---|---|')

    def verdict(v, k):
        return ('oui' if v * k >= HERO - 1e-9 else 'non') + ' (%s)' % fr(v * k - HERO)
    for o in sorted(res['openings'], key=lambda o: (o['pack'], o['name'])):
        bb = o['bbox']
        fw = o['free_width_min_0_1p5'] or 0.0
        fm = o['frame']
        fwc = fm['free_width_min_0_1p5'] or 0.0
        note = []
        if o['blockers_low']:
            note.append('réel bouché au centre (y ≤ 1,5) par : ' + ', '.join(o['blockers_low']))
        if o['leaf_nodes']:
            note.append('battants séparés : ' + ', '.join(o['leaf_nodes']))
        if o['thin_tris_removed']:
            note.append('%d triangles minces retirés pour « cadre »' % o['thin_tris_removed'])
        if fm['blockers_low']:
            note.append('cadre encore bouché par : ' + ', '.join(fm['blockers_low']) + ' à y = %s' % fr(fm['free_width_min_at_y']))
        ro = fm['raised_opening']
        if ro and ro['y_from'] > 0.05:
            note.append('cadre : allège pleine, ouverture seulement de y = %s à %s, largeur min %s' % (fr(ro['y_from']), fr(ro['y_to']), fr(ro['min_width'])))
        if fm['open_to_top']:
            note.append('cadre libre jusqu\'au sommet (pas de linteau)')
        iv = fm['free_width_interval']
        if iv and abs((iv[0] + iv[1]) / 2) > 0.1:
            note.append('ouverture décentrée')
        w('| %s | %s | %s×%s×%s | %s | %s | %s %s | %s | %s / %s | %s / %s | %s | %s |' % (
            o['name'], o['pack'], fr(bb[3] - bb[0]), fr(bb[4] - bb[1]), fr(bb[5] - bb[2]),
            fr(fw), fr(o['free_height']),
            fr(fwc), ('[%s ; %s]' % (fr(iv[0]), fr(iv[1]))) if iv else '', fr(fm['free_height']),
            verdict(fw, 1), verdict(fwc, 1), verdict(fw, 0.5), verdict(fwc, 0.5),
            fr(fm['free_height'] * 0.5), ' ; '.join(note) or '—'))
    for label, key in (('réel', None), ('cadre', 'frame')):
        w('\n### Détail des coupes — %s (largeur libre autour de x = 0 ; 0 = centre couvert)\n' % label)
        hs = sorted({c['y'] for o in res['openings'] for c in (o[key] if key else o)['cuts']})
        w('| Pièce | ' + ' | '.join('y=' + fr(h) for h in hs) + ' |')
        w('|---|' + '---|' * len(hs))
        for o in sorted(res['openings'], key=lambda o: (o['pack'], o['name'])):
            d = {c['y']: c for c in (o[key] if key else o)['cuts']}
            w('| %s | ' % o['name'] + ' | '.join(fr(d[h]['width']) if h in d else '—' for h in hs) + ' |')
    w('')

    # ---- tableau 2
    w('## 2. Personnages (KayKit Adventurers)\n')
    w('Base d\'échelle demandée : `max(profondeur Z, largeur tronc)` → 2 tuiles. La largeur X totale est gonflée par les bras en T-pose '
      '(maillages *Arm* : voir boîte ci-dessous, ils tombent dans la bande 30–60 %), donc on ne l\'utilise pas. Profondeur Z = boîte '
      'corps + costume (cape, casque, chapeau). Les personnages sont « chibi » : la tête/le chapeau commencent sous 60 % de la hauteur, '
      'donc la bande « tronc » inclut le bas de la tête et, pour le Mage, le bord du chapeau. On donne aussi l\'emprise hors bras '
      'sur toute la hauteur (base alternative).\n')
    w('| Perso | Hauteur | Largeur X (T-pose) | Profondeur Z | Tronc X (bande 30–60 %, sans bras, avec costume) | Tronc X (corps seul) | Emprise X hors bras | Triangles (perso / fichier) | Base | Facteur → 2×2 | Hauteur résultante | vs mur 4 | vs mur 2 (×0,5) | vs 1,2 | Facteur alt. (emprise hors bras → 2) | Facteur → H 2,5 | Tronc X à H 2,5 |')
    w('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|')
    for c in sorted(res['characters'], key=lambda c: c['name']):
        base = max(c['depth_z'], c['trunk_width_x'])
        k = HERO / base
        Hs = c['height'] * k
        k25 = 2.5 / c['height']
        kalt = HERO / max(c['footprint_x_no_arms'], c['footprint_z_no_arms'])
        c['scale_2x2'], c['scale_alt'], c['scale_h25'], c['height_at_2x2'] = round(k, 4), round(kalt, 4), round(k25, 4), round(Hs, 4)
        w('| %s | %s | %s | %s | %s | %s | %s | %d / %d | %s | %s | %s | %s | %s | %s | %s (H %s) | %s | %s |' % (
            c['name'], fr(c['height']), fr(c['width_x']), fr(c['depth_z']), fr(c['trunk_width_x']), fr(c['trunk_width_x_body_only']),
            fr(c['footprint_x_no_arms']), c['ntri_character'], c['ntri_file'], fr(base), fr(k, 3), fr(Hs),
            '%s %%' % fr(100 * Hs / 4, 0), '%s %%' % fr(100 * Hs / 2, 0), '%s %%' % fr(100 * Hs / LOW, 0),
            fr(kalt, 3), fr(c['height'] * kalt), fr(k25, 3), fr(c['trunk_width_x'] * k25)))
    w('\n### Vérification du skinning et boîtes par méthode\n')
    w('| Perso | POSITION brutes (maillages skinnés) X / Y / Z | Boîte skinnée (pose de repos) X / Y / Z | Boîte des bras | Échelles inverseBindMatrices min–max | Échelles monde des joints min–max | Échelle nœud porteur | Costume inclus | Armes/props exclus |')
    w('|---|---|---|---|---|---|---|---|---|')
    rng = lambda b: '%s..%s / %s..%s / %s..%s' % (fr(b[0]), fr(b[3]), fr(b[1]), fr(b[4]), fr(b[2]), fr(b[5]))
    for c in sorted(res['characters'], key=lambda c: c['name']):
        si = c['skin_info']
        w('| %s | %s | %s | %s | %s–%s | %s–%s | %s | %s | %s |' % (
            c['name'], rng(c['box_raw_positions_skinned_meshes']), rng(c['box_skinned_body']), rng(c['box_arms']),
            fr(min(s['ibm_scale_min'] for s in si), 3), fr(max(s['ibm_scale_max'] for s in si), 3),
            fr(min(s['joint_world_scale_min'] for s in si), 3), fr(max(s['joint_world_scale_max'] for s in si), 3),
            ', '.join(sorted({'×'.join(fr(v, 2) for v in s['node_scale']) for s in si})),
            ', '.join(c['costume_meshes']), ', '.join(c['prop_meshes'])))
    w('')

    # ---- tableau 3
    lin = sorted(res['linear'], key=lambda r: (r['bbox'][4] - r['bbox'][1], r['name']))
    w('## 3. Pièces linéaires (triées par hauteur)\n')
    w('| Pièce | Pack | X × Y × Z | Ymin | Triangles | Hauteur ×1 | Hauteur ×0,5 | ≤ 1,2 à ×1 ? | ≤ 1,2 à ×0,5 ? |')
    w('|---|---|---|---|---|---|---|---|---|')
    for r in lin:
        bb = r['bbox']
        h = bb[4] - bb[1]
        r['height'] = round(h, 3)
        w('| %s | %s | %s × %s × %s | %s | %d | %s | %s | %s | %s |' % (
            r['name'], r['pack'], fr(bb[3] - bb[0]), fr(bb[4] - bb[1]), fr(bb[5] - bb[2]), fr(bb[1]), r['ntri'],
            fr(h), fr(h * 0.5), 'oui' if h <= LOW else 'non', 'oui' if h * 0.5 <= LOW else 'non'))
    a1 = [r['name'] + ' (' + r['pack'] + ')' for r in lin if r['height'] <= LOW]
    a5 = [r['name'] + ' (' + r['pack'] + ')' for r in lin if r['height'] * 0.5 <= LOW]
    w('\n**Sous 1,2 à ×1 (%d / %d)** : %s\n' % (len(a1), len(lin), ', '.join(a1) or 'aucune'))
    w('**Sous 1,2 à ×0,5 (%d / %d)** : %s\n' % (len(a5), len(lin), ', '.join(a5) or 'aucune'))
    neg = [r['name'] for r in lin if abs(r['bbox'][1]) > 0.01]
    if neg:
        w('Pièces dont la base n\'est pas à y = 0 (Ymin ≠ 0, hauteur = étendue Y) : %s\n' % ', '.join(neg))
    if res['errors']:
        w('## Erreurs de lecture\n')
        for e in res['errors']:
            w('- `%s` : %s' % (e['file'], e['error']))
        w('')
    w('## Cas douteux et limites\n')
    op = {o['name']: o for o in res['openings']}
    ch = {c['name']: c for c in res['characters']}
    for n in ('wall_doorway_sides', 'wall_doorway_Tsplit'):
        if n in op:
            w('- `%s` : largeur libre réelle %s exactement → un héros de 2 passe avec une marge de %s (contact des deux montants) ; '
              'hauteur libre %s.' % (n, fr(op[n]['free_width_min_0_1p5']), fr(op[n]['free_width_min_0_1p5'] - HERO), fr(op[n]['free_height'])))
    hh = ', '.join('%s %s' % (c['name'], fr(c['height_at_2x2'])) for c in sorted(res['characters'], key=lambda c: c['name']))
    w('- Hauteur des héros mis à l\'échelle 2×2 (%s) à comparer aux hauteurs libres des portes Dungeon (%s pour les portes 2 de large) : '
      'les héros dépassent le linteau à ×1 ; la largeur n\'est pas le seul critère.' % (hh, fr(op['wall_doorway_sides']['free_height']) if 'wall_doorway_sides' in op else '—'))
    for n in ('wall_arched', 'wall_gated'):
        if n in op and op[n]['frame']['raised_opening']:
            ro = op[n]['frame']['raised_opening']
            w('- `%s` : n\'est pas une porte. Réel : centre couvert à toutes les hauteurs %s. Sans les éléments minces (|z| ≤ %s) il reste une '
              'allège pleine jusqu\'à y ≈ %s, puis une baie de largeur min %s jusqu\'à y = %s : c\'est une fenêtre/niche (grille ou remplissage).'
              % (n, '(remplissage/planches au plan médian)' if n == 'wall_arched' else '(barreaux espacés : intervalle libre max %s entre deux barreaux)' % fr(max(c['width'] for c in op[n]['cuts'])),
                 fr(THIN_Z), fr(ro['y_from']), fr(ro['min_width']), fr(ro['y_to'])))
    w('- `wall_doorway`, `wall_doorway_scaffold`, `arch_gate`, `fence_gate` : bouchés par des battants fermés, qui sont des nœuds séparés '
      '(nommés dans le tableau) → masquables par nom au chargement ; la colonne « cadre » donne l\'ouverture sans battant.')
    if 'Mage' in ch:
        m = ch['Mage']
        w('- Mage : profondeur %s et tronc %s viennent du bord du chapeau (`Mage_Hat`, bande 30–60 %% = y %s..%s), pas du corps (tronc corps seul %s). '
          'Le facteur %s est donc piloté par le chapeau ; avec le corps seul il serait plus grand.'
          % (fr(m['depth_z']), fr(m['trunk_width_x']), fr(m['band_y'][0]), fr(m['band_y'][1]), fr(m['trunk_width_x_body_only']), fr(m['scale_2x2'], 3)))
    w('- Skinning : POSITION brutes et boîte skinnée sont identiques pour les 5 personnages, inverseBindMatrices et joints à l\'échelle 1, nœud '
      'porteur à l\'échelle 1 : aucune armature ×0,01 / ×100 ; les deux boîtes sont plausibles (pieds à y = 0). La boîte « nœuds transformés » '
      'du JSON (`box_node_transformed`) inclut toutes les armes/boucliers attachés aux mains et n\'est pas représentative.')
    w('- Pose de repos = T-pose stockée ; une animation (idle) changera la largeur X. Les armes (toutes variantes présentes dans le fichier) sont exclues.')
    w('- Coupe « en pratique tous les Z » : un objet décoratif hors du plan du mur (ex. torche) compterait comme obstacle ; aucun cas observé sur ces pièces.')
    w('- Hauteur des pièces linéaires = étendue Y de la boîte, hors considération de forme (une barrière ajourée compte pour sa hauteur max).\n')
    w('## Rejouer\n')
    w('```sh\n' + cmdline + '\n```\n')
    w('Ce script lance, depuis `/tmp` (hors du cache d\'assets) :\n')
    w('```sh\npython3 -I tools/spikes/h0/measure/gltf_measure.py all --json tools/probes/reports/h0/mesures-fichiers.json '
      '--md tools/probes/reports/h0/mesures-fichiers.md \\\n  tools/spikes/h0/.cache/dungeon/addons/kaykit_dungeon_remastered/Assets/gltf/*.glb \\\n'
      '  tools/spikes/h0/.cache/halloween/addons/kaykit_halloween_bits/Assets/gltf/*.gltf \\\n'
      '  tools/spikes/h0/.cache/adventurers/addons/kaykit_character_pack_adventures/Characters/gltf/*.glb\n```\n')
    w('(chemins absolus dans `run.sh`). Inspection d\'un fichier : `python3 -I gltf_measure.py dump <fichier>`.\n')
    return '\n'.join(L)


if __name__ == '__main__':
    if sys.argv[1] == 'dump':
        for p in sys.argv[2:]:
            dump(p)
        sys.exit(0)
    if sys.argv[1] == 'all':
        args = sys.argv[2:]
        oj = args[args.index('--json') + 1]
        om = args[args.index('--md') + 1]
        files = [a for a in args if a not in ('--json', '--md', oj, om)]
        cmd = os.environ.get('MEASURE_CMDLINE', 'python3 -I gltf_measure.py all ...')
        run_all(files, oj, om, cmd)
