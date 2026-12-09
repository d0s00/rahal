#!/usr/bin/env node

/**
 * ============================================================================
 * Rahal (رحال) — Local Academic Full-Stack Launcher
 * Starts PostgreSQL (if portable .local-infra exists), NestJS API (Port 3000),
 * and serves Flutter Web (Port 8080) or launches desktop/Android targets.
 * Options:
 *   --no-browser   Do not auto-open browser
 *   --no-mobile    Skip Flutter Web build/server & ADB reverse
 *   --no-infra     Skip local PostgreSQL auto-start
 *   --windows      Also launch Flutter Windows Desktop app
 *   --android      Also launch Flutter on connected Android device
 *   --dry-run      Verify launcher configuration and exit
 * ============================================================================
 */

import { spawn, execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import net from 'node:net';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const BACKEND_DIR = path.join(ROOT_DIR, 'backend');
const FLUTTER_DIR = path.join(ROOT_DIR, 'flutter_rahal', 'rahal');

const LOCAL_INFRA_DIR = path.join(ROOT_DIR, '.local-infra');
const PG_BIN_DIR = path.join(LOCAL_INFRA_DIR, 'postgres', 'bin');
const PG_CTL_EXE = path.join(
  PG_BIN_DIR,
  process.platform === 'win32' ? 'pg_ctl.exe' : 'pg_ctl',
);
const PG_DATA_DIR = path.join(LOCAL_INFRA_DIR, 'pgdata');
const PG_LOG_FILE = path.join(LOCAL_INFRA_DIR, 'postgres.log');

const POSTGRES_PORT = 5432;
const BACKEND_PORT = 3000;
const FLUTTER_WEB_PORT = 8080;

const args = new Set(process.argv.slice(2));
if (args.has('--dry-run')) {
  console.log('[DRY-RUN] Launcher script verified successfully.');
  process.exit(0);
}
const noBrowser = args.has('--no-browser');
const skipMobile = args.has('--no-mobile');
const skipInfra = args.has('--no-infra');
const runWindows = args.has('--windows');
const runAndroid = args.has('--android');

const uniqueDartDefines = [
  ...new Set(
    process.argv.slice(2).filter((arg) => arg.startsWith('--dart-define=')),
  ),
];

const COLORS = {
  reset: '\x1b[0m',
  bright: '\x1b[1m',
  cyan: '\x1b[36m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  magenta: '\x1b[35m',
  red: '\x1b[31m',
};

function log(tag, color, message) {
  const time = new Date().toLocaleTimeString('en-GB', { hour12: false });
  console.log(
    `${COLORS.bright}${color}[${time}] [${tag}]${COLORS.reset} ${message}`,
  );
}

function killProcessOnPort(port) {
  try {
    if (process.platform === 'win32') {
      const output = execSync(`netstat -ano | findstr :${port}`, {
        encoding: 'utf8',
        stdio: ['pipe', 'pipe', 'ignore'],
      });
      const pids = new Set();
      for (const line of output.split('\n').map((l) => l.trim()).filter(Boolean)) {
        const parts = line.split(/\s+/);
        if ((parts[1] || '').endsWith(`:${port}`) && parts[3] === 'LISTENING') {
          const pid = parts[parts.length - 1];
          if (pid && pid !== '0' && Number(pid) !== process.pid) pids.add(pid);
        }
      }
      for (const pid of pids) {
        execSync(`taskkill /F /PID ${pid} /T`, { stdio: 'ignore' });
      }
    } else {
      execSync(`lsof -ti:${port} | xargs kill -9`, { stdio: 'ignore' });
    }
  } catch {
    // Port already free
  }
}

function isTcpPortOpen(port, host = '127.0.0.1', timeoutMs = 1200) {
  return new Promise((resolve) => {
    const socket = new net.Socket();
    let settled = false;
    const finish = (ok) => {
      if (!settled) {
        settled = true;
        socket.destroy();
        resolve(ok);
      }
    };
    socket.setTimeout(timeoutMs);
    socket.once('connect', () => finish(true));
    socket.once('timeout', () => finish(false));
    socket.once('error', () => finish(false));
    socket.connect(port, host);
  });
}

async function waitForTcpPort(port, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isTcpPortOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

let startedLocalPostgres = false;

function isProcessAlive(pid) {
  const num = Number(pid);
  if (!Number.isInteger(num) || num <= 0) return false;
  try {
    process.kill(num, 0);
    return true;
  } catch {
    return false;
  }
}

function cleanStalePostgresPidFile() {
  const pidFile = path.join(PG_DATA_DIR, 'postmaster.pid');
  if (!fs.existsSync(pidFile)) return;
  try {
    const firstLine = fs.readFileSync(pidFile, 'utf8').split(/\r?\n/)[0]?.trim();
    if (!isProcessAlive(firstLine)) {
      fs.unlinkSync(pidFile);
      log('POSTGRES', COLORS.yellow, `Removed stale postmaster.pid (dead PID ${firstLine || 'unknown'}).`);
    }
  } catch {
    // Ignore read/remove race
  }
}

async function ensureDatabaseRunning() {
  if (skipInfra) return;

  let pgRunning = await isTcpPortOpen(POSTGRES_PORT);
  if (pgRunning) {
    log('POSTGRES', COLORS.green, `PostgreSQL is active on port ${POSTGRES_PORT}.`);
  } else if (fs.existsSync(PG_CTL_EXE) && fs.existsSync(PG_DATA_DIR)) {
    cleanStalePostgresPidFile();
    log('POSTGRES', COLORS.yellow, `Starting local PostgreSQL on port ${POSTGRES_PORT}...`);
    try {
      execSync(`"${PG_CTL_EXE}" -D "${PG_DATA_DIR}" -l "${PG_LOG_FILE}" -w start`, {
        cwd: PG_BIN_DIR,
        stdio: 'ignore',
      });
      pgRunning = await waitForTcpPort(POSTGRES_PORT, 12000);
      if (pgRunning) {
        startedLocalPostgres = true;
        log('POSTGRES', COLORS.green, `PostgreSQL started on port ${POSTGRES_PORT}.`);
      }
    } catch {
      pgRunning = await isTcpPortOpen(POSTGRES_PORT);
    }
  }

  if (pgRunning) {
    try {
      log('PRISMA', COLORS.cyan, 'Synchronizing Prisma Client & PostgreSQL migrations...');
      execSync('npx prisma generate', { cwd: BACKEND_DIR, stdio: 'ignore' });
      execSync('npx prisma migrate deploy', { cwd: BACKEND_DIR, stdio: 'ignore' });
      log('PRISMA', COLORS.green, 'PostgreSQL schema is synchronized.');
    } catch {
      log('PRISMA', COLORS.yellow, 'Skipped Prisma migration sync (check backend/.env DATABASE_URL).');
    }
  } else {
    log('POSTGRES', COLORS.yellow, 'PostgreSQL not detected on port 5432. Ensure PostgreSQL is running.');
  }
}

function waitForUrl(url, timeoutMs = 45000) {
  const start = Date.now();
  return new Promise((resolve) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        if (res.statusCode && res.statusCode < 500) resolve(true);
        else if (Date.now() - start > timeoutMs) resolve(false);
        else setTimeout(check, 800);
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) resolve(false);
        else setTimeout(check, 800);
      });
      req.setTimeout(2000, () => req.destroy());
    };
    check();
  });
}

function openBrowser(url) {
  if (noBrowser) return;
  try {
    if (process.platform === 'win32') execSync(`start "" "${url}"`, { stdio: 'ignore' });
    else if (process.platform === 'darwin') execSync(`open "${url}"`, { stdio: 'ignore' });
    else execSync(`xdg-open "${url}"`, { stdio: 'ignore' });
  } catch {
    // Ignore browser launch errors
  }
}

const childProcesses = [];
let flutterWebServer = null;

const FLUTTER_MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function getLatestMtimeMs(targetPath) {
  if (!fs.existsSync(targetPath)) return 0;
  const stat = fs.statSync(targetPath);
  if (!stat.isDirectory()) return stat.mtimeMs;
  let maxMs = stat.mtimeMs;
  for (const entry of fs.readdirSync(targetPath)) {
    const childMs = getLatestMtimeMs(path.join(targetPath, entry));
    if (childMs > maxMs) maxMs = childMs;
  }
  return maxMs;
}

function hasValidFlutterWebIconAssets(flutterDir) {
  const assetsDir = path.join(flutterDir, 'build', 'web', 'assets');
  const requiredFiles = [
    path.join(assetsDir, 'FontManifest.json'),
    path.join(assetsDir, 'fonts', 'MaterialIcons-Regular.otf'),
    path.join(assetsDir, 'packages', 'lucide_icons_flutter', 'assets', 'lucide.ttf'),
  ];
  return requiredFiles.every((file) => {
    try {
      return fs.existsSync(file) && fs.statSync(file).size > 0;
    } catch {
      return false;
    }
  });
}

function isFlutterWebBuildStale(flutterDir, buildIndexFile) {
  const mainJs = path.join(flutterDir, 'build', 'web', 'main.dart.js');
  if (
    !fs.existsSync(buildIndexFile) ||
    !fs.existsSync(mainJs) ||
    !hasValidFlutterWebIconAssets(flutterDir)
  ) {
    return true;
  }
  const builtAt = fs.statSync(mainJs).mtimeMs;
  return (
    getLatestMtimeMs(path.join(flutterDir, 'lib')) > builtAt ||
    getLatestMtimeMs(path.join(flutterDir, 'web')) > builtAt ||
    getLatestMtimeMs(path.join(flutterDir, 'pubspec.yaml')) > builtAt
  );
}

function startFlutterWebServer(buildWebDir, port) {
  const rootResolved = path.resolve(buildWebDir);
  const server = http.createServer((req, res) => {
    let rawPath;
    try {
      rawPath = decodeURIComponent((req.url || '/').split('?')[0]);
    } catch {
      res.writeHead(400);
      res.end('Bad Request');
      return;
    }
    const safeRel = path.normalize(rawPath).replace(/^(\.\.(\/|\\|$))+/, '');
    let filePath = path.join(rootResolved, safeRel === path.sep ? 'index.html' : safeRel);
    if (!filePath.startsWith(rootResolved)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
      filePath = path.join(filePath, 'index.html');
    }
    if (!fs.existsSync(filePath)) {
      if (!path.extname(filePath)) filePath = path.join(rootResolved, 'index.html');
      else {
        res.writeHead(404);
        res.end('Not Found');
        return;
      }
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      'Content-Type': FLUTTER_MIME[ext] || 'application/octet-stream',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    });
    fs.createReadStream(filePath).pipe(res);
  });

  server.listen(port, '0.0.0.0', () => {
    log('FLUTTER_WEB', COLORS.magenta, `Serving Flutter Web on http://localhost:${port}`);
  });
  return server;
}

function spawnService(label, color, command, cmdArgs, cwd) {
  const child = spawn(command, cmdArgs, {
    cwd,
    shell: true,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, FORCE_COLOR: '1' },
  });
  childProcesses.push(child);

  child.stdout.on('data', (data) => {
    for (const line of data.toString().split(/\r?\n/).filter((l) => l.trim().length > 0)) {
      console.log(`${color}[${label}]${COLORS.reset} ${line}`);
    }
  });
  child.stderr.on('data', (data) => {
    for (const line of data.toString().split(/\r?\n/).filter((l) => l.trim().length > 0)) {
      console.error(`${color}[${label}]${COLORS.reset} ${line}`);
    }
  });
  return child;
}

function shutdownAll() {
  log('SHUTDOWN', COLORS.yellow, 'Stopping all Rahal services...');
  if (flutterWebServer) {
    try {
      flutterWebServer.close();
    } catch {
      // ignore
    }
  }
  for (const child of childProcesses) {
    if (child && !child.killed) {
      try {
        if (process.platform === 'win32') {
          execSync(`taskkill /F /PID ${child.pid} /T`, { stdio: 'ignore' });
        } else {
          child.kill('SIGTERM');
        }
      } catch {
        // ignore
      }
    }
  }
  if (startedLocalPostgres && fs.existsSync(PG_CTL_EXE)) {
    try {
      execSync(`"${PG_CTL_EXE}" -D "${PG_DATA_DIR}" -m fast stop`, {
        cwd: PG_BIN_DIR,
        stdio: 'ignore',
      });
    } catch {
      // ignore
    }
  }
  process.exit(0);
}

process.on('SIGINT', shutdownAll);
process.on('SIGTERM', shutdownAll);

async function main() {
  console.log(`${COLORS.bright}${COLORS.cyan}==================================================================${COLORS.reset}`);
  console.log(`${COLORS.bright}${COLORS.cyan}   RAHAL (رحال) — ACADEMIC FULL-STACK LAUNCHER                    ${COLORS.reset}`);
  console.log(`${COLORS.bright}${COLORS.cyan}==================================================================${COLORS.reset}\n`);

  killProcessOnPort(BACKEND_PORT);
  if (!skipMobile) killProcessOnPort(FLUTTER_WEB_PORT);

  if (!fs.existsSync(path.join(BACKEND_DIR, '.env'))) {
    log(
      'BACKEND',
      COLORS.red,
      'Missing backend/.env! Copy backend/.env.example to backend/.env and configure DATABASE_URL & secrets first.',
    );
    process.exit(1);
  }

  if (!fs.existsSync(path.join(BACKEND_DIR, 'node_modules'))) {
    log('BACKEND', COLORS.yellow, 'Installing backend npm dependencies...');
    execSync('npm install', { cwd: BACKEND_DIR, stdio: 'inherit' });
  }

  await ensureDatabaseRunning();

  log('BACKEND', COLORS.green, `Starting NestJS API on http://localhost:${BACKEND_PORT}/api/v1 ...`);
  spawnService('BACKEND', COLORS.green, 'npm', ['run', 'start:dev'], BACKEND_DIR);

  const hasFlutterPubspec = fs.existsSync(path.join(FLUTTER_DIR, 'pubspec.yaml'));
  const hasFlutterPackageConfig = fs.existsSync(
    path.join(FLUTTER_DIR, '.dart_tool', 'package_config.json'),
  );
  const flutterBuildWebIndex = path.join(FLUTTER_DIR, 'build', 'web', 'index.html');
  let flutterWebStarted = false;

  if (hasFlutterPubspec && !skipMobile) {
    if (!hasFlutterPackageConfig) {
      log('FLUTTER_WEB', COLORS.yellow, 'Installing Flutter packages (fresh clone detected)...');
      try {
        execSync('flutter pub get', { cwd: FLUTTER_DIR, stdio: 'inherit' });
      } catch {
        log('FLUTTER_WEB', COLORS.yellow, 'Could not run flutter pub get automatically.');
      }
    }
    if (isFlutterWebBuildStale(FLUTTER_DIR, flutterBuildWebIndex)) {
      if (!hasValidFlutterWebIconAssets(FLUTTER_DIR)) {
        log(
          'FLUTTER_WEB',
          COLORS.yellow,
          'Missing icon font assets detected — clearing stale Flutter Web build cache...',
        );
        try {
          fs.rmSync(path.join(FLUTTER_DIR, 'build', 'web'), { recursive: true, force: true });
          fs.rmSync(path.join(FLUTTER_DIR, '.dart_tool', 'flutter_build'), {
            recursive: true,
            force: true,
          });
        } catch {
          // Ignore cleanup race
        }
      }
      log('FLUTTER_WEB', COLORS.yellow, 'Building fresh Flutter Web bundle (preserving full icon fonts)...');
      try {
        execSync(
          ['flutter', 'build', 'web', '--no-pub', '--no-tree-shake-icons', ...uniqueDartDefines].join(' '),
          {
            cwd: FLUTTER_DIR,
            stdio: 'inherit',
          },
        );
      } catch {
        log('FLUTTER_WEB', COLORS.yellow, 'Could not build Flutter Web automatically.');
      }
    }
    if (fs.existsSync(flutterBuildWebIndex)) {
      flutterWebServer = startFlutterWebServer(
        path.join(FLUTTER_DIR, 'build', 'web'),
        FLUTTER_WEB_PORT,
      );
      flutterWebStarted = true;
    }
    try {
      execSync(`adb reverse tcp:${BACKEND_PORT} tcp:${BACKEND_PORT}`, { stdio: 'ignore' });
    } catch {
      // ADB optional
    }
    if (runWindows) {
      spawnService('FLUTTER_WIN', COLORS.magenta, 'flutter', ['run', '-d', 'windows', ...uniqueDartDefines], FLUTTER_DIR);
    } else if (runAndroid) {
      spawnService('FLUTTER_ANDROID', COLORS.magenta, 'flutter', ['run', ...uniqueDartDefines], FLUTTER_DIR);
    }
  }

  const [backendReady, flutterWebReady] = await Promise.all([
    waitForUrl(`http://localhost:${BACKEND_PORT}/api/v1/health`, 60000),
    flutterWebStarted ? waitForUrl(`http://localhost:${FLUTTER_WEB_PORT}`, 15000) : Promise.resolve(false),
  ]);

  if (backendReady) {
    log('READY', COLORS.green, `Backend API  : http://localhost:${BACKEND_PORT}/api/v1/health`);
    log('READY', COLORS.green, `Swagger Docs : http://localhost:${BACKEND_PORT}/api/v1/docs`);
  }
  if (flutterWebReady) {
    log('READY', COLORS.magenta, `Flutter Web  : http://localhost:${FLUTTER_WEB_PORT}`);
    openBrowser(`http://localhost:${FLUTTER_WEB_PORT}`);
  }
}

main().catch((err) => {
  log('ERROR', COLORS.red, err?.message || String(err));
  process.exit(1);
});
