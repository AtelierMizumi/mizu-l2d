// Probe environment helpers (PARITY-PLAN Task 1): starts scripts/serve.py on
// PROBE_PORT, opens ?model=<prefab> in headless CDP, waits for the model, runs the
// probe, always tears down. CLI mode: node tests/probe/_env.mjs <prefab> <expr>
import { spawn } from 'node:child_process';
import { connect } from 'node:net';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { launch as launchCdp } from './cdp.mjs';

const REPO = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// Not 8787: that one belongs to the live wallpaper, and a server already
// listening there would silently serve another checkout to the probe.
export const PROBE_PORT = Number(process.env.MIZU_PROBE_PORT) || 8791;

function portTaken(port) {
    return new Promise((resolve) => {
        const s = connect(port, '127.0.0.1');
        s.once('connect', () => { s.destroy(); resolve(true); });
        s.once('error', () => resolve(false));
    });
}

export async function startServer(port = PROBE_PORT) {
    if (await portTaken(port)) throw new Error(`port ${port} is already in use; set MIZU_PROBE_PORT`);
    const proc = spawn('python3', ['scripts/serve.py', String(port)], { cwd: REPO, stdio: 'ignore' });
    const t0 = Date.now();
    for (;;) {
        try {
            const r = await fetch(`http://127.0.0.1:${port}/index.html`);
            if (r.ok) return proc;
        } catch { /* not up yet */ }
        if (Date.now() - t0 > 10000) throw new Error('serve.py did not come up on :' + port);
        await new Promise(r => setTimeout(r, 200));
    }
}

// Runs `fn(page)` against a loaded model page and guarantees teardown.
export async function withPage(prefab, fn, { port = PROBE_PORT, query = '', width, height, before } = {}) {
    const server = await startServer(port);
    let page = null;
    try {
        page = await launchCdp({ url: `http://127.0.0.1:${port}/?model=${prefab}${query}`, width, height, before });
        // model load can take a while on first fetch of many textures
        await page.waitFor('window.__mizu && window.__mizu.model !== null', 60000);
        const gpu = await page.evaluate(`(() => { const gl = __mizu.app.renderer.gl;
            const e = gl.getExtension('WEBGL_debug_renderer_info');
            return e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'unknown'; })()`);
        if (/nvidia/i.test(gpu)) throw new Error('probe landed on the NVIDIA card: ' + gpu);
        page.gpu = gpu;
        return await fn(page);
    } finally {
        if (page) await page.close().catch(() => {});
        server.kill('SIGTERM');
        await new Promise(r => {
            if (server.exitCode !== null) return r();
            server.once('exit', () => r());
            setTimeout(r, 1000);
        });
    }
}

// CLI smoke mode: `node tests/probe/_env.mjs <prefab> <js-expression>`
if (import.meta.url === `file://${process.argv[1]}`) {
    const [prefab, expr = 'window.__mizu.model !== null'] = process.argv.slice(2);
    const result = await withPage(prefab, (page) => page.evaluate(expr));
    console.log(JSON.stringify(result));
    process.exit(0);
}
