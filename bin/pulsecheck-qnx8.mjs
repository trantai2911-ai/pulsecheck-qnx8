#!/usr/bin/env node
/**
 * PulseCheck QNX8 — Host-Based QNX SDP 8.0 Static Safety & Buildfile Workbench CLI
 * Works on Windows, macOS, and Linux with zero external dependencies.
 */

import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { scanPath } from '../src/analyzer.mjs';
import { toSARIF } from '../src/sarif.mjs';
import { scaffoldQnx8Project } from '../src/scaffold.mjs';
import { CODE_RULES, BUILDFILE_RULES } from '../src/qnx8-rules.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function parseFlags(args) {
  const flags = { _: [] };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = args[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i++;
      } else {
        flags[key] = true;
      }
    } else {
      flags._.push(a);
    }
  }
  return flags;
}

function printTextReport(result) {
  const { summary, filesScanned, findings, fileSummaries } = result;
  console.log(`\nPulseCheck QNX8 v${result.version} — ${result.qnxTarget}`);
  console.log(`Files scanned: ${filesScanned} | Readiness: ${summary.score}/100 (Grade ${summary.grade})`);
  console.log(`Findings: ${summary.errors} error(s), ${summary.warnings} warning(s), ${summary.infos} info(s)\n`);

  console.log('Per-file readiness:');
  for (const fsumm of fileSummaries) {
    console.log(`  [${fsumm.grade} ${String(fsumm.score).padStart(3)}/100] ${fsumm.file} (${fsumm.kind}, ${fsumm.lines} lines, E:${fsumm.errors} W:${fsumm.warnings} I:${fsumm.infos})`);
  }

  if (findings.length > 0) {
    console.log('\nDetailed QNX 8.0 Diagnostics:');
    for (const f of findings) {
      console.log(`  ${f.severity.toUpperCase().padEnd(7)} [${f.ruleId}] ${f.file}:${f.line}:${f.column}`);
      console.log(`          ${f.title}`);
      if (f.excerpt) console.log(`          Code: ${f.excerpt}`);
      console.log(`          Fix:  ${f.remediation}`);
    }
  } else {
    console.log('\nAll files pass QNX SDP 8.0 static safety, migration, and mkifs buildfile checks.');
  }
}

function serveWorkbench(port) {
  const docsDir = path.join(ROOT, 'docs');
  const mime = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'application/javascript; charset=utf-8',
    '.mjs': 'application/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.svg': 'image/svg+xml',
    '.png': 'image/png',
  };

  const server = http.createServer((req, res) => {
    const reqUrl = new URL(req.url, `http://127.0.0.1:${port}`);
    if (reqUrl.pathname === '/api/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, tool: 'PulseCheck QNX8', version: '1.0.0' }));
      return;
    }
    if (reqUrl.pathname === '/api/scan-samples') {
      const sampleRes = scanPath(path.join(ROOT, 'examples', 'qnx8-samples'));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify(sampleRes));
      return;
    }

    let filePath = path.join(docsDir, reqUrl.pathname === '/' ? 'index.html' : reqUrl.pathname);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not found');
      return;
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': mime[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  server.listen(port, '127.0.0.1', () => {
    console.log(`PulseCheck QNX8 Workbench running at http://127.0.0.1:${port}`);
    console.log(`Interactive QNX 8.0 Codelab at    http://127.0.0.1:${port}/codelab.html`);
  });
}

const [cmd, ...rest] = process.argv.slice(2);
const flags = parseFlags(rest);

if (!cmd || cmd === 'help' || cmd === '--help' || cmd === '-h') {
  console.log(`PulseCheck QNX8 — Host-Based QNX SDP 8.0 Safety, Buildfile & Migration Workbench

Commands:
  scan <path> [--format text|json|sarif] [--out file] [--strict]
      Scan C/C++, Makefile, CMake, and mkifs .build files for QNX 8.0 issues.
  scaffold <dir> [--name svc] [--arch x86_64|aarch64le]
      Generate an audited QNX 8.0 project (main.c, Makefile, CMake toolchain, .build, run-qemu.sh).
  rules
      List all ${CODE_RULES.length + BUILDFILE_RULES.length} QNX 8.0 static safety, migration, and IFS rules.
  serve [--port 4173]
      Start the local interactive web workbench and 6-module QNX 8.0 Codelab.
`);
  process.exit(0);
}

if (cmd === 'rules') {
  console.log(`PulseCheck QNX8 Rule Catalog (${CODE_RULES.length} Code/Build Rules + ${BUILDFILE_RULES.length} IFS Buildfile Rules):\n`);
  for (const r of [...CODE_RULES, ...BUILDFILE_RULES]) {
    console.log(`- [${r.id}] (${r.severity.toUpperCase()} | ${r.category}) ${r.title}`);
  }
  process.exit(0);
}

if (cmd === 'scaffold') {
  const targetDir = flags._[0];
  if (!targetDir) {
    console.error('Usage: pulsecheck-qnx8 scaffold <dir> [--name svc] [--arch x86_64|aarch64le]');
    process.exit(1);
  }
  const files = scaffoldQnx8Project(path.resolve(targetDir), {
    name: flags.name || 'rt-telemetry-svc',
    arch: flags.arch || 'x86_64',
  });
  console.log(`Generated audited QNX SDP 8.0 project (${flags.arch || 'x86_64'}) in ${path.resolve(targetDir)}:`);
  for (const f of files) console.log(`  - ${path.basename(f)}`);
  process.exit(0);
}

if (cmd === 'serve') {
  serveWorkbench(Number(flags.port || 4173));
} else if (cmd === 'scan') {
  const target = flags._[0];
  if (!target) {
    console.error('Usage: pulsecheck-qnx8 scan <path> [--format text|json|sarif] [--out file] [--strict]');
    process.exit(1);
  }
  const result = scanPath(target);
  const format = (flags.format || 'text').toLowerCase();
  let outputStr = '';
  if (format === 'json') {
    outputStr = JSON.stringify(result, null, 2);
  } else if (format === 'sarif') {
    outputStr = JSON.stringify(toSARIF(result), null, 2);
  }

  if (flags.out) {
    fs.mkdirSync(path.dirname(path.resolve(flags.out)), { recursive: true });
    fs.writeFileSync(path.resolve(flags.out), outputStr || JSON.stringify(result, null, 2), 'utf8');
    console.log(`Wrote ${format.toUpperCase()} report to ${path.resolve(flags.out)}`);
  }

  if (format === 'text') {
    printTextReport(result);
  } else if (!flags.out) {
    console.log(outputStr);
  }

  if (flags.strict && result.summary.errors > 0) {
    process.exit(2);
  }
  process.exit(0);
} else {
  console.error(`Unknown command: ${cmd}`);
  process.exit(1);
}
