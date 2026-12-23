// What one motion leaves behind for the next. Motions write part opacities and
// parameters straight into the model, and nothing takes them back: a part that
// a motion hid stays hidden, unless the following motion also has a curve for
// it. Pure logic; the host injects how parts are written.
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

    // motionData: the runtime's parsed motion3.json ({ curves: [{ type, id }] })
    function curvesOf(motionData) {
        const parts = new Set();
        for (const c of (motionData && motionData.curves) || []) {
            if (c && c.type === CURVE_PART_OPACITY) parts.add(c.id);
        }
        return { parts };
    }

    // resetPart(id) puts one part back to the opacity it has in the model file.
    function createHandover({ resetPart } = {}) {
        let driven = new Set();

        // Called when a motion starts, whatever ended the previous one.
        function begin(next) {
            const parts = (next && next.parts) || new Set();
            for (const id of driven) if (!parts.has(id)) resetPart(id);
            driven = new Set(parts);
        }

        function reset() {
            for (const id of driven) resetPart(id);
            driven = new Set();
        }

        return { begin, reset };
    }

    root.MizuEngine = root.MizuEngine || {};
    root.MizuEngine.orderCurves = orderCurves;
    root.MizuEngine.curvesOf = curvesOf;
    root.MizuEngine.createHandover = createHandover;
})(typeof window !== 'undefined' ? window : globalThis);
