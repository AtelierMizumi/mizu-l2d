// Which zone is under a point: the drawable's own triangles instead of its
// bounding box, and what is drawn on top before what is smaller. Pure logic;
// points and vertices share one coordinate space.
(function (root) {
    'use strict';

    function cross(ax, ay, bx, by, px, py) {
        return (bx - ax) * (py - ay) - (by - ay) * (px - ax);
    }

    // vertices: flat [x, y, ...], indices: triangles. Edges count as inside, and
    // the winding does not matter: mirrored parts turn it round.
    function pointInMesh(x, y, vertices, indices) {
        for (let i = 0; i + 2 < indices.length; i += 3) {
            const a = indices[i] * 2, b = indices[i + 1] * 2, c = indices[i + 2] * 2;
            const ax = vertices[a], ay = vertices[a + 1];
            const bx = vertices[b], by = vertices[b + 1];
            const cx = vertices[c], cy = vertices[c + 1];
            if (cross(ax, ay, bx, by, cx, cy) === 0) continue; // collapsed triangle
            const d1 = cross(ax, ay, bx, by, x, y);
            const d2 = cross(bx, by, cx, cy, x, y);
            const d3 = cross(cx, cy, ax, ay, x, y);
            if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) return true;
        }
        return false;
    }

    function distanceToSegment(px, py, ax, ay, bx, by) {
        const dx = bx - ax, dy = by - ay;
        const len2 = dx * dx + dy * dy;
        const k = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
        return Math.hypot(px - ax - k * dx, py - ay - k * dy);
    }

    function distanceToMesh(x, y, vertices, indices) {
        let best = Infinity;
        for (let i = 0; i + 2 < indices.length; i += 3) {
            for (let e = 0; e < 3; e++) {
                const a = indices[i + e] * 2, b = indices[i + ((e + 1) % 3)] * 2;
                best = Math.min(best, distanceToSegment(x, y,
                    vertices[a], vertices[a + 1], vertices[b], vertices[b + 1]));
            }
        }
        return best;
    }

    function nearBox(x, y, vertices, pad) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < vertices.length; i += 2) {
            minX = Math.min(minX, vertices[i]); maxX = Math.max(maxX, vertices[i]);
            minY = Math.min(minY, vertices[i + 1]); maxY = Math.max(maxY, vertices[i + 1]);
        }
        return x >= minX - pad && x <= maxX + pad && y >= minY - pad && y <= maxY + pad;
    }

    // Higher render order wins. Skins put several zones on one mesh (a tap that
    // does something else per pose); there, `ready: false` steps aside.
    function above(a, b) {
        if (a.order !== b.order) return a.order > b.order;
        return a.ready !== false && b.ready === false;
    }

    // candidates: [{ zone, order, vertices, indices, ready? }]
    function pickZone(x, y, candidates, pad) {
        const near = candidates.filter(c => nearBox(x, y, c.vertices, pad));
        let hit = null;
        for (const c of near) {
            if ((!hit || above(c, hit)) && pointInMesh(x, y, c.vertices, c.indices)) hit = c;
        }
        if (hit) return hit.zone;
        let closest = null, distance = pad;
        for (const c of near) {
            const d = distanceToMesh(x, y, c.vertices, c.indices);
            if (d < distance || (d === distance && (!closest || above(c, closest)))) {
                closest = c;
                distance = d;
            }
        }
        return closest ? closest.zone : null;
    }

    const MIN_SHOWN = 0.1;

    // The part of a convex polygon inside the view (Sutherland-Hodgman).
    function clip(points, view) {
        const sides = [[0, view.x0, 1], [0, view.x1, -1], [1, view.y0, 1], [1, view.y1, -1]];
        for (const [axis, edge, sign] of sides) {
            const inside = p => (p[axis] - edge) * sign >= 0;
            points = points.flatMap((p, i) => {
                const q = points[(i + 1) % points.length];
                if (inside(p) === inside(q)) return inside(p) ? [p] : [];
                const t = (edge - p[axis]) / (q[axis] - p[axis]);
                const at = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
                at[axis] = edge;
                return inside(p) ? [p, at] : [at];
            });
        }
        return points;
    }

    // Area and centre of mass of a convex polygon.
    function middle(points) {
        let area = 0, x = 0, y = 0;
        for (let i = 1; i + 1 < points.length; i++) {
            const [a, b, c] = [points[0], points[i], points[i + 1]];
            const size = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
            area += size;
            x += size * (a[0] + b[0] + c[0]) / 3;
            y += size * (a[1] + b[1] + c[1]) / 3;
        }
        return { area, x: x / area, y: y / area };
    }

    // Where the hint of a mesh goes, both in the same coordinates as `view`
    // ({x0, y0, x1, y1}): the centre of its box when that is on the mesh and in
    // view, else the biggest triangle in view. null when nothing of it can be
    // seen: the game parks the touch meshes of other poses far off the canvas.
    function badgeAnchor(vertices, indices, view) {
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let i = 0; i < vertices.length; i += 2) {
            minX = Math.min(minX, vertices[i]); maxX = Math.max(maxX, vertices[i]);
            minY = Math.min(minY, vertices[i + 1]); maxY = Math.max(maxY, vertices[i + 1]);
        }
        const seen = (x, y) => x >= view.x0 && x <= view.x1 && y >= view.y0 && y <= view.y1;
        const x = (minX + maxX) / 2, y = (minY + maxY) / 2;
        if (seen(x, y) && pointInMesh(x, y, vertices, indices)) return { x, y };
        // The middle of the largest piece on screen. A mesh that only just reaches in gets no hint:
        // it would sit on the edge of the view, away from anything the eye can place it on.
        let best = null, largest = 0, whole = 0, shown = 0;
        for (let i = 0; i + 2 < indices.length; i += 3) {
            const corners = [0, 1, 2].map(k => [vertices[indices[i + k] * 2], vertices[indices[i + k] * 2 + 1]]);
            whole += middle(corners).area;
            const piece = middle(clip(corners, view));
            shown += piece.area;
            if (piece.area > largest) {
                largest = piece.area;
                best = { x: piece.x, y: piece.y };
            }
        }
        return shown >= whole * MIN_SHOWN ? best : null;
    }

    root.MizuEngine = root.MizuEngine || {};
    root.MizuEngine.badgeAnchor = badgeAnchor;
    root.MizuEngine.pointInMesh = pointInMesh;
    root.MizuEngine.pickZone = pickZone;
})(typeof window !== 'undefined' ? window : globalThis);
