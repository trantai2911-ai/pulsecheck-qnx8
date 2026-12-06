import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { scanPath, analyzeCodeSource, analyzeBuildfileSource } from '../src/analyzer.mjs';
import { toSARIF } from '../src/sarif.mjs';
import { scaffoldQnx8Project } from '../src/scaffold.mjs';

test('scaffolded x86_64 QNX 8.0 project scores 100/100 Grade A with zero findings', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pulsecheck-x86-'));
  try {
    const files = scaffoldQnx8Project(tmp, { name: 'flight-ctrl', arch: 'x86_64' });
    assert.equal(files.length, 5);
    const res = scanPath(tmp);
    assert.equal(res.summary.errors, 0, `unexpected errors: ${JSON.stringify(res.findings)}`);
    assert.equal(res.summary.warnings, 0, `unexpected warnings: ${JSON.stringify(res.findings)}`);
    assert.equal(res.summary.score, 100);
    assert.equal(res.summary.grade, 'A');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('scaffolded aarch64le (RPi5/ARM64) QNX 8.0 project scores 100/100 Grade A', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pulsecheck-arm-'));
  try {
    scaffoldQnx8Project(tmp, { name: 'lidar-node', arch: 'aarch64le' });
    const res = scanPath(tmp);
    assert.equal(res.summary.score, 100);
    assert.equal(res.summary.grade, 'A');
    const buildText = fs.readFileSync(path.join(tmp, 'qnx8-aarch64le.build'), 'utf8');
    assert.match(buildText, /\[virtual=aarch64le,raw \+compress\]/);
    assert.match(buildText, /procnto-smp-instr/);
    assert.match(buildText, /io-sock/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('detects QNX 7.1 -> 8.0 migration breaks and RT safety hazards in legacy sample', () => {
  const legacyDir = path.resolve('examples/qnx8-samples/legacy-qnx71-unsafe');
  const res = scanPath(legacyDir);
  const ids = new Set(res.findings.map((f) => f.ruleId));

  for (const expected of [
    'QNX8-MIG-001', // io-pkt
    'QNX8-MIG-002', // 32-bit gcc_ntox86
    'QNX8-MIG-003', // slogf
    'QNX8-RT-001',  // InterruptAttach
    'QNX8-RT-002',  // ChannelCreate(0)
    'QNX8-RT-003',  // pthread_mutex_init NULL
    'QNX8-RT-004',  // usleep
    'QNX8-RT-005',  // malloc in RT loop
    'QNX8-SEC-001', // ThreadCtl without procmgr_ability
    'QNX8-SEC-002', // strcpy
    'QNX8-IPC-001', // MsgReceive without rcvid == 0
    'QNX8-IFS-001', // missing procnto-smp-instr
    'QNX8-IFS-002', // io-pkt in .build
    'QNX8-IFS-003', // 32-bit [virtual=x86,...]
    'QNX8-IFS-004', // missing slogger2
    'QNX8-IFS-005', // missing ldqnx-64.so.2 / libc.so
    'QNX8-IFS-006', // missing waitfor
    'QNX8-IFS-007', // no non-root uid
  ]) {
    assert.ok(ids.has(expected), `expected rule ${expected} to trigger; got: ${[...ids].join(', ')}`);
  }
  assert.ok(res.summary.errors >= 6);
});

test('exports valid SARIF 2.1.0 schema output', () => {
  const legacyDir = path.resolve('examples/qnx8-samples/legacy-qnx71-unsafe');
  const res = scanPath(legacyDir);
  const sarif = toSARIF(res);
  assert.equal(sarif.version, '2.1.0');
  assert.equal(sarif.runs.length, 1);
  assert.equal(sarif.runs[0].tool.driver.name, 'PulseCheck QNX8');
  assert.ok(sarif.runs[0].results.length >= 15);
  assert.ok(sarif.runs[0].tool.driver.rules.length === 19);
});

test('ignores commented-out legacy tokens in C code and buildfiles', () => {
  const codeFindings = analyzeCodeSource('clean.c', '// Do not use io-pkt or InterruptAttach() or strcpy()\n/* usleep(10); */\nint ok = 1;\n');
  assert.equal(codeFindings.length, 0);

  const buildFindings = analyzeBuildfileSource('ok.build', `
# Replaced legacy io-pkt with io-sock
[virtual=x86_64,bios +compress]
boot = { startup-x86
  procnto-smp-instr }
[+script] startup-script = {
  slogger2 &
  waitfor /dev/slog2
  io-sock &
  waitfor /dev/socket
  on -u 100:100 /proc/boot/app &
}
[type=link] /usr/lib/ldqnx-64.so.2=/proc/boot/libc.so
libc.so
`);
  assert.equal(buildFindings.length, 0);
});

test('CLI exits with code 2 under --strict when QNX 8.0 errors are present', () => {
  let exitCode = 0;
  try {
    execFileSync(process.execPath, ['bin/pulsecheck-qnx8.mjs', 'scan', 'examples/qnx8-samples/legacy-qnx71-unsafe', '--strict'], {
      stdio: 'pipe',
    });
  } catch (err) {
    exitCode = err.status;
  }
  assert.equal(exitCode, 2);
});
