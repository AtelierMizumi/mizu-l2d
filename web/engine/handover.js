// What one motion leaves behind for the next. Motions write part opacities and
// parameters straight into the model, and nothing takes them back: a part that
// a motion hid stays hidden, and a parameter it was moving stays halfway when a
// click cuts it, unless the following motion also has a curve for it. Pure
// logic; the host injects how parts and parameters are written.
(function (root) {
    'use strict';

    const CURVE_MODEL = 0;        // CubismMotionCurveTarget_*
    const CURVE_PARAMETER = 1;
    const CURVE_PART_OPACITY = 2;

    // The runtime applies a motion in one walk, Model curves, then Parameter,
    // then PartOpacity, and stops at the first one out of that order. The game's
    // files are not sorted, so whatever follows a stray curve is lost. Model
    // curves that were behind stay unused, as before.
    function orderCurves(motionData) {
        if (!motionData) return;
        // the parser leaves every curve in the array twice; only the first
        // curveCount are walked
        const curves = motionData.curves.slice(0, motionData.curveCount);
        let lead = 0;
        while (lead < curves.length && curves[lead].type === CURVE_MODEL) lead++;
        const rest = curves.slice(lead);
        const of = (type) => rest.filter(c => c.type === type);
        motionData.curves = [...curves.slice(0, lead),
            ...of(CURVE_PARAMETER), ...of(CURVE_PART_OPACITY), ...of(CURVE_MODEL)];
    }

    const SEGMENT_BEZIER = 1; // CubismMotionSegmentType_Bezier

    // What a motion drives: its parts, and the value each parameter ends on.
    // motionData is the runtime's parsed motion3.json.
    function curvesOf(motionData) {
        const parts = new Set();
        const params = new Map();
        for (const c of (motionData && motionData.curves) || []) {
            if (c.type === CURVE_PART_OPACITY) parts.add(c.id);
            if (c.type !== CURVE_PARAMETER || !c.segmentCount) continue;
            const last = motionData.segments[c.baseSegmentIndex + c.segmentCount - 1];
            const end = last.basePointIndex + (last.segmentType === SEGMENT_BEZIER ? 3 : 1);
            params.set(c.id, motionData.points[end].value);
        }
        return { parts, params };
    }

    // resetPart(id) puts one part back to the opacity it has in the model file.
    function createHandover({ resetPart, readParam, writeParam, easeMs = 300 } = {}) {
        let previous = { parts: new Set(), params: new Map() };
        const easing = new Map(); // parameter -> { from, to, t0 }

        // Called when a motion starts, whatever ended the previous one. `cut`:
        // the previous one was still under way.
        function begin(next, { cut = false, now = 0 } = {}) {
            for (const id of previous.parts) if (!next.parts.has(id)) resetPart(id);
            if (cut) {
                for (const [id, to] of previous.params) easing.set(id, { from: readParam(id), to, t0: now });
            }
            for (const id of next.params.keys()) easing.delete(id);
            previous = next;
        }

        function tick(now) {
            for (const [id, e] of easing) {
                const k = Math.max(0, Math.min(1, (now - e.t0) / easeMs));
                writeParam(id, e.to + (e.from - e.to) * Math.pow(1 - k, 3)); // ease-out
                if (k === 1) easing.delete(id);
            }
        }

        function reset() {
            for (const id of previous.parts) resetPart(id);
            previous = { parts: new Set(), params: new Map() };
            easing.clear();
        }

        return { begin, tick, reset };
    }

    root.MizuEngine = root.MizuEngine || {};
    root.MizuEngine.orderCurves = orderCurves;
    root.MizuEngine.curvesOf = curvesOf;
    root.MizuEngine.createHandover = createHandover;
})(typeof window !== 'undefined' ? window : globalThis);
