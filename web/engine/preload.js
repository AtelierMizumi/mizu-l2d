// Loads a model's motions before they are clicked: one at a time, in idle time,
// the likeliest first. Pure logic; loading and idle time are injected.
(function (root) {
    'use strict';

    // zones: [{ actions: [group names], usable }], groups: every motion group.
    // Skin data and model files disagree on letter case.
    function preloadOrder(zones, groups) {
        const byName = new Map(groups.map(g => [g.toLowerCase(), g]));
        const order = new Set();
        const add = (zone) => {
            for (const action of zone.actions || []) {
                const group = byName.get(String(action || '').toLowerCase());
                if (group !== undefined) order.add(group);
            }
        };
        zones.filter(z => z.usable).forEach(add);
        zones.filter(z => !z.usable).forEach(add);
        groups.forEach(g => order.add(g));
        return [...order];
    }

    // load(group) resolves to false (or rejects) when the motion did not load.
    function createPreloader({ order, load, idle } = {}) {
        let waiting = [...(order || [])];
        const loaded = new Set();
        let current = null;
        let scheduled = false;
        let running = false;
        let stopped = false;

        function schedule() {
            if (!running || stopped || scheduled || current !== null || !waiting.length) return;
            scheduled = true;
            idle(() => {
                scheduled = false;
                if (!stopped) loadNext();
            });
        }

        async function loadNext() {
            const group = waiting.shift();
            if (group === undefined) return;
            current = group;
            let ok = false;
            try { ok = (await load(group)) !== false; } catch { /* skipped; promote() asks again */ }
            if (stopped) return;
            current = null;
            if (ok) loaded.add(group);
            schedule();
        }

        return {
            start() {
                running = true;
                schedule();
            },
            promote(group) {
                if (loaded.has(group) || group === current) return;
                waiting = [group, ...waiting.filter(g => g !== group)];
                schedule();
            },
            // a new pose makes other zones usable
            reorder(next) {
                const still = new Set(waiting);
                waiting = next.filter(g => still.has(g));
            },
            stop() { stopped = true; },
            loaded: () => new Set(loaded),
        };
    }

    root.MizuEngine = root.MizuEngine || {};
    root.MizuEngine.preloadOrder = preloadOrder;
    root.MizuEngine.createPreloader = createPreloader;
})(typeof window !== 'undefined' ? window : globalThis);
