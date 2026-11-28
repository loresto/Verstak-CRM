const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

function findProjectRoot() {
  let directory = path.dirname(process.argv[1]);
  while (directory !== path.dirname(directory)) {
    if (fs.existsSync(path.join(directory, 'bot', 'index.ts')) && fs.existsSync(path.join(directory, 'node_modules', 'tsx', 'dist', 'cli.mjs'))) {
      return directory;
    }
    directory = path.dirname(directory);
  }
  throw new Error('Cannot find CRM project root containing bot/index.ts and node_modules/tsx');
}

const projectRoot = findProjectRoot();
const tsxCli = path.join(projectRoot, 'node_modules', 'tsx', 'dist', 'cli.mjs');
const botEntry = path.join(projectRoot, 'bot', 'index.ts');
const logPath = path.join(projectRoot, 'tmp', 'max-bot-service.log');
const pidPath = path.join(projectRoot, 'tmp', 'max-bot-supervisor.pid');
const botPidPath = path.join(projectRoot, 'tmp', 'max-bot.pid');

fs.mkdirSync(path.dirname(logPath), { recursive: true });
fs.writeFileSync(pidPath, String(process.pid), 'ascii');

let delayMs = 5000;
let stopping = false;
let child = null;
let restartTimer = null;

function writeLog(message) {
  fs.appendFileSync(logPath, `[${new Date().toLocaleString('sv-SE')}] ${message}\n`, 'utf8');
}

function startBot() {
  if (stopping) return;
  const startedAt = Date.now();
  writeLog('Starting MAX bot');
  child = spawn(process.execPath, [tsxCli, botEntry], {
    cwd: projectRoot,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    env: { ...process.env, INIT_CWD: projectRoot },
  });
  fs.writeFileSync(botPidPath, String(child.pid), 'ascii');

  const buffers = { stdout: Buffer.alloc(0), stderr: Buffer.alloc(0) };
  function capture(stream, key) {
    stream.on('data', (chunk) => {
      buffers[key] = Buffer.concat([buffers[key], chunk]);
      let newline;
      while ((newline = buffers[key].indexOf(10)) >= 0) {
        const line = buffers[key].subarray(0, newline).toString('utf8').replace(/\r$/, '');
        buffers[key] = buffers[key].subarray(newline + 1);
        writeLog(line);
      }
    });
    stream.on('end', () => {
      if (buffers[key].length) writeLog(buffers[key].toString('utf8'));
    });
  }
  capture(child.stdout, 'stdout');
  capture(child.stderr, 'stderr');

  child.once('error', (error) => writeLog(`Failed to start MAX bot: ${error.message}`));
  child.once('close', (code, signal) => {
    if (child?.pid) {
      try {
        const recordedPid = Number(fs.readFileSync(botPidPath, 'utf8'));
        if (recordedPid === child.pid) fs.unlinkSync(botPidPath);
      } catch {}
    }
    const runtimeMs = Date.now() - startedAt;
    writeLog(`MAX bot exited code=${code} signal=${signal || '-'} runtime=${Math.round(runtimeMs / 1000)}s; restart in ${delayMs / 1000}s`);
    child = null;
    if (stopping) return;
    if (runtimeMs >= 5 * 60 * 1000) delayMs = 5000;
    restartTimer = setTimeout(() => {
      delayMs = Math.min(60000, delayMs * 2);
      startBot();
    }, delayMs);
  });
}

function stop() {
  if (stopping) return;
  stopping = true;
  if (restartTimer) clearTimeout(restartTimer);
  if (child) child.kill();
  try { fs.unlinkSync(pidPath); } catch {}
}

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
process.on('exit', () => {
  try { fs.unlinkSync(pidPath); } catch {}
  try { fs.unlinkSync(botPidPath); } catch {}
});

writeLog(`Supervisor started pid=${process.pid}; project=${projectRoot}`);
startBot();
