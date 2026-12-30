const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const {preflightHost,reportLauncherError,hostCompleted}=require('./optionalPrerequisites.cjs');

(async () => {
    const binary=preflightHost();
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'spectral-vscode-profile-'));
    try {
        const root = path.join(__dirname, '..');
        const env = { ...process.env };
        delete env.ELECTRON_RUN_AS_NODE;
        delete env.VSCODE_IPC_HOOK_CLI;
        const result = await promisify(execFile)(binary, [
            '--user-data-dir=' + path.join(tmp, 'data'), '--extensions-dir=' + path.join(tmp, 'extensions'),
            '--disable-extensions', '--disable-updates', '--disable-workspace-trust', '--skip-welcome',
            '--extensionDevelopmentPath=' + root, '--extensionTestsPath=' + path.join(__dirname, 'extension-host.js')],
        { env, timeout: 150000, windowsHide: true, maxBuffer: 4 * 1024 * 1024 });
        if (!hostCompleted(result.stdout)) throw Error('Missing final native host test completion marker: ' + result.stdout);
        // Print actual fixture milestones, not unverified GUI success.
        for(const line of result.stdout.split(/\r?\n/))if(line.startsWith('PASS: '))console.log(line);
        console.log('PASS: VS Code custom editor opened, saved and reopened the fixture.');
    } finally {
        if (path.dirname(tmp) === path.resolve(os.tmpdir()) && path.basename(tmp).startsWith('spectral-vscode-profile-')) {
            try { fs.rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 200 }); }
            catch (error) { console.warn('Test profile cleanup: ' + error.message); }
        }
    }
})().catch(error => { process.exitCode=reportLauncherError(error,'host'); });
