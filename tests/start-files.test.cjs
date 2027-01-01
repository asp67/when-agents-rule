// start-windows.cmd, start-mac.command, start-linux.sh: the ways to play without Node. Each
// small server behind them has to hold what serve.cjs holds (tests/serve.test.cjs): the whole
// game, this computer only, nothing outside the folder and no hidden folders.
const test = require('node:test'), assert = require('node:assert/strict');
const fs = require('node:fs'), net = require('node:net'), os = require('node:os'), path = require('node:path');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const ROOT = path.resolve(__dirname, '..'), win = process.platform === 'win32';
const PS = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32\\WindowsPowerShell\\v1.0\\powershell.exe');
const perl = ['perl', 'C:\\Program Files\\Git\\usr\\bin\\perl.exe'].find(p => spawnSync(p, ['-MIO::Socket::INET', '-MCwd', '-MPOSIX', '-e', '1']).status === 0);
const SERVERS = [
    ['serve.ps1', win && fs.existsSync(PS), (dir, port) => [PS, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', path.join(dir, 'tools/start/serve.ps1'), '-Port', String(port), '-NoOpen']]],
    ['serve.pl', !!perl, (dir, port) => [perl, [path.join(dir, 'tools/start/serve.pl').replace(/\\/g, '/'), '--port', String(port), '--no-open']]],
];
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
// Starts a server and waits until it says that it runs.
async function start(command, dir, port) {
    const [exe, args] = command(dir, port), child = spawn(exe, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let said = ''; child.stderr.on('data', d => said += d);
    const ended = new Promise(r => child.on('exit', code => r(code)));
    await new Promise((resolve, reject) => { child.stdout.on('data', d => { said += d; if (/WAR is running at/.test(said)) resolve(); }); ended.then(c => reject(new Error('ended with ' + c + ': ' + said))); });
    return { said: () => said, stop: async () => { child.kill(); await ended; } };
}
// A raw request, so the path and the host reach the server exactly as written.
const raw = (port, target, { host = 'localhost:' + port, method = 'GET', at = '127.0.0.1' } = {}) => new Promise((resolve, reject) => {
    const s = net.connect(port, at, () => s.write(`${method} ${target} HTTP/1.1\r\nHost: ${host}\r\nContent-Length: 0\r\nConnection: close\r\n\r\n`));
    const parts = []; s.on('data', d => parts.push(d)); s.on('error', reject);
    s.on('end', () => { const all = Buffer.concat(parts).toString('latin1'); resolve({ status: Number(all.split(' ')[1]), all }); });
});

for (const [name, here, command] of SERVERS) {
    test(name + ' serves the whole game', { skip: !here && 'not on this machine' }, async () => {
        const port = await freePort(), server = await start(command, ROOT, port), origin = 'http://localhost:' + port;
        try {
            const index = await fetch(origin + '/'), html = await index.text();
            assert.equal(index.status, 200); assert.match(index.headers.get('content-type'), /text\/html/); assert.match(html, /<title>When Agents Rule/);
            const files = [...html.matchAll(/(?:src|href)="((?:js|css)\/[^"]+|favicon[^"]+)"/g)].map(m => m[1]);
            assert.ok(files.length > 50, 'the page names its files');
            for (const f of files.concat('rules/checkpoints.json', 'samples/index.json', 'logos/OpenAI.png').filter(f => f === 'rules/checkpoints.json' || fs.existsSync(path.join(ROOT, f.split('?')[0])))) {
                const r = await fetch(origin + '/' + f), sent = Buffer.from(await r.arrayBuffer());
                assert.equal(r.status, 200, f); assert.ok(sent.equals(fs.readFileSync(path.join(ROOT, f.split('?')[0]))), f + ' arrives byte for byte');
                if (/\.js\b/.test(f)) assert.match(r.headers.get('content-type'), /javascript/, f);
                assert.equal(r.headers.get('cache-control'), 'no-cache');
            }
            // A browser opens connections ahead of time and says nothing on them: they hold nobody up.
            const silent = net.connect(port, '127.0.0.1'); await new Promise(r => silent.on('connect', r));
            assert.equal((await raw(port, '/js/game.js')).status, 200); silent.destroy();
            const head = await raw(port, '/index.html', { method: 'HEAD' }); assert.equal(head.status, 200); assert.ok(head.all.endsWith('\r\n\r\n'));
            assert.equal((await raw(port, '/index.html', { method: 'POST' })).status, 405);
            assert.equal((await raw(port, '/no-such-file.js')).status, 404);
            // Another site's name that points at this computer reads nothing.
            const foreign = await raw(port, '/', { host: 'evil.example' }); assert.ok(foreign.status >= 400); assert.doesNotMatch(foreign.all, /When Agents Rule/);
            // Nor does another device, even one that says "localhost": this computer's own network address stands in for it.
            for (const at of Object.values(os.networkInterfaces()).flat().filter(a => a.family === 'IPv4' && !a.internal).map(a => a.address)) {
                const r = await raw(port, '/', { at }).catch(() => ({ status: 403, all: '' })); assert.ok(r.status >= 400, 'from the network: ' + r.status); assert.doesNotMatch(r.all, /When Agents Rule/);
            }
            // Started a second time, it finds the first one and ends well.
            const [exe, args] = command(ROOT, port), second = spawnSync(exe, args, { encoding: 'utf8' });
            assert.match(second.stdout, /already running/); assert.equal(second.status, 0);
        } finally { await server.stop(); }
    });

    test(name + ' serves nothing outside the folder and nothing hidden', { skip: !here && 'not on this machine' }, async () => {
        // A folder with a blank and a bracket in its name, as people have them, and a secret beside it.
        const base = fs.mkdtempSync(path.join(os.tmpdir(), 'war-start-')), root = path.join(base, 'my [games]');
        for (const d of ['tools/start', 'js', '.git']) fs.mkdirSync(path.join(root, d), { recursive: true });
        fs.mkdirSync(path.join(base, 'outside')); fs.mkdirSync(path.join(base, 'my [games]2'));
        for (const f of ['serve.ps1', 'serve.pl']) fs.copyFileSync(path.join(ROOT, 'tools/start', f), path.join(root, 'tools/start', f));
        fs.writeFileSync(path.join(root, 'index.html'), 'ok'); fs.writeFileSync(path.join(root, 'js/a b.js'), 'ok');
        for (const f of ['my [games]/.git/config', 'secret.txt', 'outside/secret.txt', 'my [games]2/secret.txt']) fs.writeFileSync(path.join(base, f), 'secret');
        const targets = ['/../secret.txt', '/..%2fsecret.txt', '/..%5csecret.txt', '/%2e%2e/secret.txt', '/js/%2e%2e/%2e%2e/secret.txt', '/../my%20[games]2/secret.txt',
            '/.git/config', '/js/..%2f.git/config', '/js/../.git/config', '/GIT~1/config', '/git~1/config', '/index.html::$DATA', '/index.html:x', '/index.html%00.js', '/js', '/js/'];
        try { fs.symlinkSync(path.join(root, '.git'), path.join(root, 'visible'), 'junction'); fs.symlinkSync(path.join(base, 'outside'), path.join(root, 'out'), 'junction'); targets.push('/visible/config', '/out/secret.txt'); }
        catch (e) { /* no right to make links here */ }
        const port = await freePort(), server = await start(command, root, port);
        try {
            assert.equal((await raw(port, '/index.html')).status, 200); assert.equal((await raw(port, '/js/a%20b.js?v=1')).status, 200);
            for (const t of targets) { const r = await raw(port, t); assert.ok(r.status >= 400 && r.status < 500, t + ' gave ' + r.status); assert.doesNotMatch(r.all, /secret/, t); }
        } finally { await server.stop(); fs.rmSync(base, { recursive: true, force: true }); }
    });

    test(name + ' says so when another program has the port', { skip: !here && 'not on this machine' }, async () => {
        const other = require('node:http').createServer((q, r) => r.end('a model server')); await new Promise(r => other.listen(0, '127.0.0.1', r));
        const [exe, args] = command(ROOT, other.address().port), child = spawn(exe, args); let said = ''; child.stdout.on('data', d => said += d);
        const code = await new Promise(r => child.on('exit', r)); await new Promise(r => other.close(r));
        assert.equal(code, 1); assert.match(said, /Another program is using port/);
    });
}

test('the files reach each system in a form it can start', () => {
    const git = (...a) => execFileSync('git', a, { cwd: ROOT, encoding: 'utf8' });
    const text = f => fs.readFileSync(path.join(ROOT, f), 'latin1'), lone = s => s.replace(/\r\n/g, '').includes('\n');
    assert.ok(!lone(text('start-windows.cmd')), 'Windows line endings');
    for (const f of ['start-mac.command', 'start-linux.sh', 'tools/start/serve.pl']) assert.ok(!text(f).includes('\r'), f + ': Unix line endings');
    let tracked = ''; try { tracked = git('ls-files', '-s', 'start-mac.command', 'start-linux.sh'); } catch (e) { return; }   // a copy without git
    for (const l of tracked.trim().split('\n').filter(Boolean)) assert.match(l, /^100755 /, 'may be started: ' + l);
});

test('start-windows.cmd inside an unopened ZIP says what to do', { skip: !win && 'Windows only' }, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'war-zip-'));
    try {
        fs.copyFileSync(path.join(ROOT, 'start-windows.cmd'), path.join(dir, 'start-windows.cmd'));
        const r = spawnSync('cmd.exe', ['/d', '/c', path.join(dir, 'start-windows.cmd')], { encoding: 'latin1', input: '\r\n' });
        assert.match(r.stdout, /unpack the whole ZIP/); assert.equal(r.status, 1);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
