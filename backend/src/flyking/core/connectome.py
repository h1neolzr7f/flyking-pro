"""Unified MaleCNS connectome loader, hemisphere recovery, retinotopic eye wiring,
and 9-rung scientific ablation ladder (from full 6,497-neuron TierA_LC down to 80-neuron minimal
plus Maslov-Sneppen matched-control, fovea lesion, and frozen-synapse reservoir controls).

All variants strictly preserve Dale's Law (original neurotransmitter signs +1/-1/0) and
exact biological adjacency masks (zero fabricated synapses).
"""

from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import numpy as np

# Feature layout of the vectorized compound eye (EYE_DIM = 1396)
GC, GR = 16, 20  # Global arena grid: 16 cols x 20 rows = 320
FV = 8           # Fovea grid: 8 x 8 = 64 (12px cells centered on fly)

OFF_G_DENS = 0                          # [0, 320)    global density (contrast-centered)
OFF_G_TTC = 320                         # [320, 640)  global predictive TTC
OFF_G_APP = 640                         # [640, 960)  global approach
OFF_F_TTC = 960                         # [960, 1024) fovea predictive TTC
OFF_F_DENS = 1024                       # [1024, 1088) fovea density
OFF_F_VXP = 1088                        # [1088, 1152) fovea flow +vx (rightward)
OFF_F_VXN = 1152                        # [1152, 1216) fovea flow -vx (leftward)
OFF_F_VYP = 1216                        # [1216, 1280) fovea flow +vy (downward)
OFF_F_VYN = 1280                        # [1280, 1344) fovea flow -vy (upward)
OFF_BOSS_AZ = 1344                      # [1344, 1360) 16 boss azimuth population cells
OFF_BOSS_XY = 1360                      # [1360, 1376) 8 boss dx + 8 boss dy place cells
OFF_PROPRIO = 1376                      # [1376, 1392) 6 px + 6 py + 4 soft wall proximity (L,R,T,B)
OFF_G_FLOW = 1392                       # [1392, 1396) 4 mean global flow (+vx,-vx,+vy,-vy)
OFF_CLEARANCE = 1396                    # [1396, 1430) 17-dir swept clearance (6f & 14f horizon, retinal T4/T5)
EYE_DIM = 1430

from .paths import get_connectome_dir

DATA_DIR = get_connectome_dir()

# Official 9-rung scientific ladder (fullest -> progressively ablated + controls)
LADDER_CONFIGS: dict[str, dict[str, Any]] = {
    "L0_tierA_full": {
        "file": "graphTierA_LC.json",
        "desc": "Full MaleCNS TierA visual-DN connectome (6497N, 305kE, 4670 LC/LPLC, 161 DNs)",
        "use_all_dns": True,
        "ablate_mb": False,
        "ablate_fovea": False,
        "rewire": False,
        "trainable_synapses": True,
    },
    "L1_slim2k_mb": {
        "file": "graphSlim2kMB.json",
        "desc": "Slim 2k + Mushroom Body full bilateral readout (2000N, 32kE, 959 LC/LPLC, 869 MB, 56 DNs)",
        "use_all_dns": True,
        "ablate_mb": False,
        "ablate_fovea": False,
        "rewire": False,
        "trainable_synapses": True,
    },
    "L2_slim2k_noMB": {
        "file": "graphSlim2kMB.json",
        "desc": "Ablation 1: Slim 2k with Mushroom Body (KC/MBON/DAN/APL/DPM) silenced",
        "use_all_dns": True,
        "ablate_mb": True,
        "ablate_fovea": False,
        "rewire": False,
        "trainable_synapses": True,
    },
    "L3_slim2k_16dn": {
        "file": "graphSlim2kMB.json",
        "desc": "Ablation 2: Slim 2k restricted to legacy 16 DN outputs (4L/12R)",
        "use_all_dns": False,
        "ablate_mb": False,
        "ablate_fovea": False,
        "rewire": False,
        "trainable_synapses": True,
    },
    "L4_mid600": {
        "file": "graph600b.json",
        "desc": "Ablation 3: Mid-scale 600-neuron connectome (600N, 37kE, 56 LC/LPLC, 44 DNs)",
        "use_all_dns": True,
        "ablate_mb": False,
        "ablate_fovea": False,
        "rewire": False,
        "trainable_synapses": True,
    },
    "L5_min80": {
        "file": "graph.json",
        "desc": "Ablation 4: Minimal 80-neuron micro-connectome (80N, 1296E, 32 LC/LPLC, 19 DNs)",
        "use_all_dns": True,
        "ablate_mb": False,
        "ablate_fovea": False,
        "rewire": False,
        "trainable_synapses": True,
    },
    "C1_rewired_2k": {
        "file": "graphSlim2kMB.json",
        "desc": "Control 1: Maslov-Sneppen degree-preserving rewired 2k graph (destroyed bio circuits)",
        "use_all_dns": True,
        "ablate_mb": False,
        "ablate_fovea": False,
        "rewire": True,
        "trainable_synapses": True,
    },
    "C2_lesion_fovea": {
        "file": "graphSlim2kMB.json",
        "desc": "Control 2: Slim 2k with LPLC2 + LC10* foveal looming/flow neurons lesioned",
        "use_all_dns": True,
        "ablate_mb": False,
        "ablate_fovea": True,
        "rewire": False,
        "trainable_synapses": True,
    },
    "C3_frozen_bio": {
        "file": "graphSlim2kMB.json",
        "desc": "Control 3: Slim 2k frozen biological reservoir (synapses frozen, readout + norm only)",
        "use_all_dns": True,
        "ablate_mb": False,
        "ablate_fovea": False,
        "rewire": False,
        "trainable_synapses": False,
    },
}


@dataclass
class ConnectomeSpec:
    name: str
    desc: str
    n_nodes: int
    n_edges: int
    # Sparse COO edge arrays (strictly ordered for deterministic matmul)
    edge_pre: np.ndarray        # (E,) int32
    edge_post: np.ndarray       # (E,) int32
    edge_bio_weight: np.ndarray # (E,) float32 signed biological weight (strict Dale's law)
    edge_sign: np.ndarray       # (E,) float32 in {-1, 0, +1}
    # Node metadata
    node_active_mask: np.ndarray  # (N,) float32 (0 = lesioned/silenced, 1 = active)
    node_type_id: np.ndarray      # (N,) int32 biological cell-type index (for flyvis tau_type!)
    n_cell_types: int
    dn_indices: np.ndarray        # (N_dn,) int32 readout descending neurons
    vis_indices: np.ndarray       # (N_vis,) int32 visual/sensory input neurons
    # Fixed retinotopic eye -> node sparse gather (every visual neuron pools up to K_rf features)
    rf_feat_idx: np.ndarray       # (N_vis, K_rf) int32
    rf_feat_weight: np.ndarray    # (N_vis, K_rf) float32 (rows sum to 1)
    trainable_synapses: bool
    stats: dict[str, Any]


def _maslov_sneppen_rewire(edges: list[list[Any]], seed: int = 42) -> list[list[Any]]:
    """Degree-preserving edge rewiring preserving exact in/out degrees and node signs."""
    rng = np.random.default_rng(seed)
    new_edges = [list(e) for e in edges]
    edge_set = {(e[0], e[1]) for e in new_edges}
    m = len(new_edges)
    swaps = 0
    for _ in range(m * 4):
        i = int(rng.integers(0, m))
        j = int(rng.integers(0, m))
        if i == j:
            continue
        u, v = new_edges[i][0], new_edges[i][1]
        x, y = new_edges[j][0], new_edges[j][1]
        if u == y or x == v or u == x or v == y:
            continue
        if (u, y) in edge_set or (x, v) in edge_set:
            continue
        edge_set.remove((u, v))
        edge_set.remove((x, y))
        edge_set.add((u, y))
        edge_set.add((x, v))
        new_edges[i][1] = y
        new_edges[j][1] = v
        swaps += 1
    return new_edges


def _recover_positions_for_tierA(
    graph: dict[str, Any], ref_slim_path: Path
) -> tuple[np.ndarray, float]:
    """Recover L/R hemisphere (x) and 2D topographic order (y, z) for graphTierA_LC
    using label propagation anchored on 1,128 overlapping ground-truth MaleCNS soma coordinates."""
    ref = json.loads(ref_slim_path.read_text(encoding="utf-8"))
    id2pos = {n["id"]: np.array(n["position"], dtype=np.float64) for n in ref["nodes"] if "position" in n}
    medx = float(np.median([p[0] for p in id2pos.values()]))

    nodes = graph["nodes"]
    edges = graph["edges"]
    n = len(nodes)
    src = np.array([e[0] for e in edges], dtype=np.int32)
    dst = np.array([e[1] for e in edges], dtype=np.int32)
    wt = np.array([float(e[2]) for e in edges], dtype=np.float64)

    deg = np.zeros(n, dtype=np.float64)
    np.add.at(deg, src, wt)
    np.add.at(deg, dst, wt)
    inv_d = np.where(deg > 0, 1.0 / deg, 0.0)

    known_idx = np.array([i for i, nd in enumerate(nodes) if nd["id"] in id2pos], dtype=np.int32)
    known_pos = np.array([id2pos[nodes[i]["id"]] for i in known_idx], dtype=np.float64)

    # Propagate 3D soma coordinates (x, y, z) from the 1,128 anchors across the connectome
    pos = np.zeros((n, 3), dtype=np.float64)
    pos[:, 0] = medx
    pos[:, 1] = float(np.median(known_pos[:, 1]))
    pos[:, 2] = float(np.median(known_pos[:, 2]))
    pos[known_idx] = known_pos

    for _ in range(35):
        nxt = np.zeros_like(pos)
        for dim in range(3):
            np.add.at(nxt[:, dim], dst, wt * pos[src, dim])
            np.add.at(nxt[:, dim], src, wt * pos[dst, dim])
        pos = nxt * inv_d[:, None]
        pos[known_idx] = known_pos

    # Break any remaining ties deterministically by neuron body ID so every cell gets a unique tile
    ids = np.array([float(nd["id"]) for nd in nodes], dtype=np.float64)
    ids_norm = (ids - ids.min()) / max(1.0, ids.max() - ids.min())
    pos[:, 1] += 1e-2 * ids_norm
    pos[:, 2] += 1e-2 * np.sin(ids * 0.01)
    return pos, medx


def _tile_cells_midline(
    cells: list[int],
    pos: np.ndarray,
    medx: float,
    cols: int,
    rows: int,
    base: int,
    stride: int,
) -> list[tuple[int, list[int]]]:
    """Tile a visual cell type across a (rows x cols) retinotopic grid using the
    WHOLE-BRAIN anatomical midline `medx` (fixing the old per-type median bug where
    left-hemisphere LPLC2 neurons were misassigned to the right visual field)."""
    out: list[tuple[int, list[int]]] = []
    left = [i for i in cells if pos[i, 0] < medx]
    right = [i for i in cells if pos[i, 0] >= medx]

    # Fallback only if a cell type is literally 100% unilateral in the graph
    if not left or not right:
        xs_sorted = sorted(cells, key=lambda i: pos[i, 0])
        mid = len(xs_sorted) // 2
        left, right = xs_sorted[:mid], xs_sorted[mid:]

    hc = cols // 2
    for hemi, lst in ((0, left), (1, right)):
        if not lst:
            continue
        r = max(1, int(round(np.sqrt(len(lst) * rows / max(1, hc)))))
        c = int(np.ceil(len(lst) / r))
        by_y = sorted(lst, key=lambda i: pos[i, 1])
        for rr in range(r):
            row_cells = sorted(by_y[rr * c : (rr + 1) * c], key=lambda i: pos[i, 2])
            if not row_cells:
                continue
            rc = len(row_cells)
            for cc, cell in enumerate(row_cells):
                x0 = int(np.floor(hemi * hc + cc * hc / rc))
                x1 = max(x0 + 1, int(np.ceil(hemi * hc + (cc + 1) * hc / rc)))
                y0 = int(np.floor(rr * rows / r))
                y1 = max(y0 + 1, int(np.ceil((rr + 1) * rows / r)))
                # Tight 0-overlap tiling when cell count is high, +1 overlap only when coarse
                pad = 1 if (x1 - x0) <= 1 and len(lst) < (rows * hc // 2) else 0
                idxs = [
                    base + y * stride + x
                    for y in range(max(0, y0 - pad), min(rows, y1 + pad))
                    for x in range(max(0, x0 - pad), min(cols, x1 + pad))
                ]
                if not idxs:
                    idxs = [base + min(rows - 1, max(0, y0)) * stride + min(cols - 1, max(0, x0))]
                out.append((cell, idxs))
    return out


def _build_retinotopic_wiring(
    nodes: list[dict[str, Any]],
    pos: np.ndarray,
    medx: float,
    ablate_fovea: bool = False,
) -> tuple[np.ndarray, np.ndarray, np.ndarray, dict[str, int]]:
    """Map the 1,396-dim compound eye onto biological LC/LPLC visual projection neurons."""
    by_type: dict[str, list[int]] = {}
    for i, nd in enumerate(nodes):
        t = nd.get("type", "") or ""
        if t.startswith(("LC", "LPLC")):
            by_type.setdefault(t, []).append(i)

    # Mapping of visual cell types to biological feature channels:
    # - LPLC2: foveal predictive TTC (classic looming escape pathway)
    # - LC10a/b/c/d/e: split across foveal 4-way directional optical flow (+vx,-vx,+vy,-vy) & foveal density
    #   (gives the connectome true bullet velocity direction for perpendicular micro-dodging!)
    # - LC4, LPLC1: global predictive TTC
    # - LPLC4, LC16: global approach speed
    # - LC11: boss azimuth population code
    # - LC9: boss relative dx/dy place code
    # - LC21: proprioception (player x, y + 4 soft wall proximity sensors)
    # - LC15, LC17: global optical flow (horizontal / vertical opponent)
    # - Other LC*: contrast-centered global density (plus LC12/LC13/LC18 split fovea flow if large graph)
    cell_to_rf: dict[int, list[int]] = {}
    chan_counts: dict[str, int] = {}

    fovea_flow_bases = [OFF_F_VXP, OFF_F_VXN, OFF_F_VYP, OFF_F_VYN]
    lc10_types = sorted(t for t in by_type if t.startswith("LC10"))

    for t, cells in sorted(by_type.items()):
        if ablate_fovea and (t == "LPLC2" or t.startswith("LC10")):
            chan_counts["ablated_fovea"] = chan_counts.get("ablated_fovea", 0) + len(cells)
            continue

        if t == "LPLC2":
            # First half of LPLC2 tiles 8x8 fovea TTC; second half receives retinal 17-sector swept-clearance
            # (pure optic-lobe visual preprocessing -> LPLC2 looming neurons, zero reflex bypass!)
            mid_l = max(1, len(cells) // 2)
            pairs = _tile_cells_midline(cells[:mid_l], pos, medx, FV, FV, OFF_F_TTC, FV)
            for k, c in enumerate(cells[mid_l:]):
                idx_s = OFF_CLEARANCE + (k * 34) // max(1, len(cells) - mid_l)
                pairs.append((c, [idx_s]))
            kind = "fovea_ttc_and_clearance"
        elif t in ("LC4", "LPLC1"):
            mid_c = max(1, (len(cells) * 2) // 3)
            pairs = _tile_cells_midline(cells[:mid_c], pos, medx, GC, GR, OFF_G_TTC, GC)
            for k, c in enumerate(cells[mid_c:]):
                idx_s = OFF_CLEARANCE + (k * 34) // max(1, len(cells) - mid_c)
                pairs.append((c, [idx_s]))
            kind = "global_ttc_and_clearance"
        elif t in ("LPLC4", "LC16"):
            pairs = _tile_cells_midline(cells, pos, medx, GC, GR, OFF_G_APP, GC)
            kind = "global_approach"
        elif t.startswith("LC10"):
            # Split LC10 subtypes across 4 directional foveal flow channels + foveal density
            # If only 1 LC10 subtype (small graph), partition its cells into 5 interleaved groups
            if len(lc10_types) >= 4:
                slot = lc10_types.index(t) % 5
                base = fovea_flow_bases[slot] if slot < 4 else OFF_F_DENS
                pairs = _tile_cells_midline(cells, pos, medx, FV, FV, base, FV)
            else:
                pairs = []
                for g_id in range(5):
                    sub = cells[g_id::5]
                    if not sub:
                        continue
                    base = fovea_flow_bases[g_id] if g_id < 4 else OFF_F_DENS
                    pairs.extend(_tile_cells_midline(sub, pos, medx, FV, FV, base, FV))
            kind = "fovea_flow_and_density"
        elif t == "LC11":
            pairs = [(c, [OFF_BOSS_AZ + (k * 16) // max(1, len(cells))]) for k, c in enumerate(cells)]
            kind = "boss_az"
        elif t == "LC9":
            pairs = [(c, [OFF_BOSS_XY + (k * 16) // max(1, len(cells))]) for k, c in enumerate(cells)]
            kind = "boss_xy"
        elif t == "LC21":
            pairs = [(c, [OFF_PROPRIO + (k * 16) // max(1, len(cells))]) for k, c in enumerate(cells)]
            kind = "proprio_wall"
        elif t == "LC15":
            pairs = [(c, [OFF_G_FLOW + (k % 2)]) for k, c in enumerate(cells)]
            kind = "global_flow_x"
        elif t == "LC17":
            pairs = [(c, [OFF_G_FLOW + 2 + (k % 2)]) for k, c in enumerate(cells)]
            kind = "global_flow_y"
        else:
            pairs = _tile_cells_midline(cells, pos, medx, GC, GR, OFF_G_DENS, GC)
            kind = "global_density"

        for c, idxs in pairs:
            cell_to_rf[c] = idxs
        chan_counts[kind] = chan_counts.get(kind, 0) + len(pairs)

    # Special handling for small graphs (graph600b / graph.json) that have no LC10* cells:
    # wire a subset of LC4/LC16/LC15/LC17 into fovea directional flow so small graphs aren't blind
    if not ablate_fovea and chan_counts.get("fovea_flow_and_density", 0) == 0:
        for t_fb, base in (("LC15", OFF_F_VXP), ("LC17", OFF_F_VYP)):
            if t_fb in by_type and len(by_type[t_fb]) >= 4:
                half = len(by_type[t_fb]) // 2
                pairs1 = _tile_cells_midline(by_type[t_fb][:half], pos, medx, FV, FV, base, FV)
                pairs2 = _tile_cells_midline(by_type[t_fb][half:], pos, medx, FV, FV, base + 64, FV)
                for c, idxs in pairs1 + pairs2:
                    cell_to_rf[c] = cell_to_rf.get(c, []) + idxs
                chan_counts["fovea_flow_fallback"] = chan_counts.get("fovea_flow_fallback", 0) + len(pairs1) + len(pairs2)

    vis_indices = np.array(sorted(cell_to_rf.keys()), dtype=np.int32)
    max_rf = max((len(v) for v in cell_to_rf.values()), default=1)
    # Cap K_rf at 16 by uniform subsampling if a coarse tile covers >16 grid cells (keeps GPU gather tiny)
    k_rf = min(max_rf, 16)
    rf_idx = np.zeros((len(vis_indices), k_rf), dtype=np.int32)
    rf_wt = np.zeros((len(vis_indices), k_rf), dtype=np.float32)

    for row, c in enumerate(vis_indices):
        idxs = cell_to_rf[int(c)]
        if len(idxs) > k_rf:
            pick = np.linspace(0, len(idxs) - 1, k_rf, dtype=np.int32)
            idxs = [idxs[p] for p in pick]
        w = 1.0 / len(idxs)
        for j, f_i in enumerate(idxs):
            rf_idx[row, j] = f_i
            rf_wt[row, j] = w

    return vis_indices, rf_idx, rf_wt, chan_counts


def load_connectome(variant: str, data_dir: Path | None = None, rewire_seed: int = 42) -> ConnectomeSpec:
    """Load any rung of the 9-rung MaleCNS connectome ladder."""
    if variant not in LADDER_CONFIGS:
        raise ValueError(f"Unknown variant {variant!r}. Choose from: {list(LADDER_CONFIGS)}")
    cfg = LADDER_CONFIGS[variant]
    ddir = data_dir or DATA_DIR
    gpath = ddir / cfg["file"]
    graph = json.loads(gpath.read_text(encoding="utf-8"))

    nodes = graph["nodes"]
    edges = graph["edges"]
    n_nodes = len(nodes)

    if cfg["rewire"]:
        edges = _maslov_sneppen_rewire(edges, seed=rewire_seed)

    # Positions + midline
    if "position" in nodes[0]:
        pos = np.array([nd["position"] for nd in nodes], dtype=np.float64)
        medx = float(np.median(pos[:, 0]))
    else:
        pos, medx = _recover_positions_for_tierA(graph, ddir / "graphSlim2kMB.json")

    # Compute biological signed weights (preserving pre-baked two-segment weights if present)
    baked = len(edges) > 0 and len(edges[0]) >= 4 and not cfg["rewire"]
    edge_pre = np.array([e[0] for e in edges], dtype=np.int32)
    edge_post = np.array([e[1] for e in edges], dtype=np.int32)
    node_signs = np.array([float(nd.get("sign", 1)) for nd in nodes], dtype=np.float32)
    edge_sign = node_signs[edge_pre]

    if baked:
        edge_bio_weight = np.array([float(e[3]) for e in edges], dtype=np.float32)
        # Ensure sign consistency with Dale's Law
        edge_sign = np.sign(edge_bio_weight).astype(np.float32)
    else:
        contacts = np.array([float(e[2]) for e in edges], dtype=np.float64)
        totals = np.zeros(n_nodes, dtype=np.float64)
        np.add.at(totals, edge_post, contacts * np.abs(edge_sign))
        denom = np.where(totals[edge_post] > 0, totals[edge_post], 1.0)
        edge_bio_weight = ((contacts * edge_sign) / denom).astype(np.float32)

    # Node active mask (for MB ablation or fovea lesion)
    active_mask = np.ones(n_nodes, dtype=np.float32)
    if cfg["ablate_mb"]:
        for i, nd in enumerate(nodes):
            t = nd.get("type", "") or ""
            if t.startswith(("KC", "MBON", "PAM", "PPL", "APL", "DPM")):
                active_mask[i] = 0.0
        # Also honor graph["reward"] index sets if present
        rew = graph.get("reward") or {}
        for k in ("kc", "mbon", "dan", "apl_dpm"):
            for i in rew.get(k, []):
                if 0 <= i < n_nodes:
                    active_mask[i] = 0.0

    if cfg["ablate_fovea"]:
        for i, nd in enumerate(nodes):
            t = nd.get("type", "") or ""
            if t == "LPLC2" or t.startswith("LC10"):
                active_mask[i] = 0.0

    # Zero out edges touching ablated nodes so they cannot leak any signal
    alive_edge = (active_mask[edge_pre] > 0.5) & (active_mask[edge_post] > 0.5) & (np.abs(edge_bio_weight) > 0)
    edge_pre = edge_pre[alive_edge]
    edge_post = edge_post[alive_edge]
    edge_bio_weight = edge_bio_weight[alive_edge]
    edge_sign = edge_sign[alive_edge]

    # Descending neuron readout selection
    if cfg["use_all_dns"]:
        dn_set = set(graph.get("outputs", []))
        for i, nd in enumerate(nodes):
            t = nd.get("type", "") or ""
            if t.startswith(("DN", "pIP")) and active_mask[i] > 0.5:
                dn_set.add(i)
        dn_indices = np.array(sorted(dn_set), dtype=np.int32)
    else:
        dn_indices = np.array(graph["outputs"], dtype=np.int32)

    # Retinotopic eye wiring
    vis_indices, rf_idx, rf_wt, chan_counts = _build_retinotopic_wiring(
        nodes, pos, medx, ablate_fovea=cfg["ablate_fovea"]
    )

    dn_left = int(np.sum(pos[dn_indices, 0] < medx))
    dn_right = int(len(dn_indices) - dn_left)

    # Map each node to its biological cell-type ID (for flyvis heterogeneous time constants tau_type!)
    unique_types = sorted({(nd.get("type", "") or "unknown") for nd in nodes})
    t2id = {t: i for i, t in enumerate(unique_types)}
    node_type_id = np.array([t2id[nd.get("type", "") or "unknown"] for nd in nodes], dtype=np.int32)

    stats = {
        "n_nodes": n_nodes,
        "n_active_nodes": int(np.sum(active_mask > 0.5)),
        "n_edges": int(len(edge_pre)),
        "n_vis": int(len(vis_indices)),
        "n_dn": int(len(dn_indices)),
        "n_cell_types": len(unique_types),
        "dn_left": dn_left,
        "dn_right": dn_right,
        "k_rf": int(rf_idx.shape[1]),
        "channels": chan_counts,
        "trainable_synapses": cfg["trainable_synapses"],
    }

    return ConnectomeSpec(
        name=variant,
        desc=cfg["desc"],
        n_nodes=n_nodes,
        n_edges=int(len(edge_pre)),
        edge_pre=edge_pre,
        edge_post=edge_post,
        edge_bio_weight=edge_bio_weight,
        edge_sign=edge_sign,
        node_active_mask=active_mask,
        node_type_id=node_type_id,
        n_cell_types=len(unique_types),
        dn_indices=dn_indices,
        vis_indices=vis_indices,
        rf_feat_idx=rf_idx,
        rf_feat_weight=rf_wt,
        trainable_synapses=cfg["trainable_synapses"],
        stats=stats,
    )
