# PulseCheck QNX8

> **Host-Based QNX SDP 8.0 Static Safety Analyzer, `mkifs` IFS Buildfile Auditor, QNX 7.1 → 8.0 Migration Linter, SARIF 2.1.0 CI Gate & Interactive 6-Step QNX 8.0 Codelab**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](./LICENSE)
[![Target: QNX SDP 8.0](https://img.shields.io/badge/Target-QNX%20SDP%208.0%20(x86__64%20%7C%20aarch64le)-00A8E8.svg)](https://www.qnx.com/developers/docs/8.0/)

- **Live Web Workbench:** https://trantai2911-ai.github.io/pulsecheck-qnx8/
- **Interactive 6-Step QNX 8.0 Codelab (Bonus Prize Entry):** https://trantai2911-ai.github.io/pulsecheck-qnx8/codelab.html
- **Hackathon Category:** **Developer Tooling & Host Tools** (+ **Best Codelab / Tutorial** bonus)

---

## Evidence of QNX 8.0 Integration (For Reviewers)

PulseCheck QNX8 is purpose-built for **QNX Neutrino RTOS 8.0 (QNX SDP 8.0 / QNX Everywhere)** developers working on Windows, macOS, or Linux hosts:

| Artifact | Purpose & QNX 8.0 Specifics |
|---|---|
| [`src/qnx8-rules.mjs`](./src/qnx8-rules.mjs) | 19 deterministic QNX 8.0 rules: 7.1→8.0 breaks (`io-pkt` → `io-sock`, 32-bit `gcc_ntox86`/`armle-v7` → 64-bit `x86_64`/`aarch64le`, `slogf` → `slogger2`), RTOS safety (`InterruptAttach` → `InterruptAttachEvent`, `ChannelCreate`, `PTHREAD_PRIO_INHERIT`, `clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME)`, RT loop heap checks, `MsgReceive` `rcvid == 0` pulse guard), security (`procmgr_ability`, `secpol_transition_type`), and 7 `mkifs` `.build` rules (`procnto-smp-instr`, `ldqnx-64.so.2`, `waitfor`, non-root `[uid=...]`). |
| [`src/scaffold.mjs`](./src/scaffold.mjs) | Generates complete QNX SDP 8.0 cross-compilation projects: `main.c` (using `<sys/neutrino.h>`, `<sys/procmgr.h>`, `<sys/slog2.h>`, `<secpol/secpol.h>`), `Makefile` (`qcc -Vgcc_ntox86_64` / `qcc -Vgcc_ntoaarch64le` + `mkifs`), `qnx800-toolchain.cmake`, audited `qnx8-<arch>.build`, and `run-qemu.sh` (`qemu-system-x86_64`). |
| [`examples/qnx8-samples/clean-qnx8-rt/`](./examples/qnx8-samples/clean-qnx8-rt/) | Audited QNX 8.0 real-time service + `Makefile` + `qnx800-toolchain.cmake` + `qnx8-x86_64.build` + `run-qemu.sh` scoring **100/100 (Grade A)**. |
| [`examples/qnx8-samples/legacy-qnx71-unsafe/`](./examples/qnx8-samples/legacy-qnx71-unsafe/) | Legacy QNX 7.1 daemon (`io-pkt-v6-hc`, `-Vgcc_ntox86`, `InterruptAttach`, `slogf`, `usleep`, `strcpy`, 32-bit `.build`) triggering **18/19 rules** cleanly. |
| [`src/sarif.mjs`](./src/sarif.mjs) & [`demo/qnx8-audit.sarif.json`](./demo/qnx8-audit.sarif.json) | Generates standard **SARIF 2.1.0** output for GitHub Code Scanning / GitLab CI gates. |
| [`docs/index.html`](./docs/index.html) & [`docs/codelab.html`](./docs/codelab.html) | Browser-based interactive QNX 8.0 Workbench + 6-Module Interactive QNX 8.0 Codelab. |

---

## Build & Run Instructions (QNX SDP 8.0 / QEMU / Host)

- **Host Requirements:** Node.js `>= 18` on Windows, macOS, or Linux (**zero npm dependencies**).
- **QNX Target & Toolchain:** QNX SDP 8.0 (`QNX Everywhere`), `qcc` (`-Vgcc_ntox86_64` for QEMU x86_64 or `-Vgcc_ntoaarch64le` for Raspberry Pi 5 / ARM64), `mkifs`, and `qemu-system-x86_64`.

### 1. Run Host Automated Test Suite (`6/6` Passing)
```bash
npm test
```

### 2. Audit QNX C/C++, Makefiles, CMake & `mkifs` Buildfiles
```bash
# Scan bundled clean + legacy QNX samples
node bin/pulsecheck-qnx8.mjs scan examples/qnx8-samples

# Strict CI mode (exits code 2 on QNX 8.0 errors) + SARIF 2.1.0 export
node bin/pulsecheck-qnx8.mjs scan examples/qnx8-samples/legacy-qnx71-unsafe --format sarif --out qnx8-audit.sarif.json --strict
```

### 3. Scaffold & Cross-Compile an Audited QNX 8.0 Project for QEMU (`x86_64`) or RPi5 (`aarch64le`)
```bash
node bin/pulsecheck-qnx8.mjs scaffold ./my-qnx8-svc --name rt-telemetry-svc --arch x86_64
node bin/pulsecheck-qnx8.mjs scan ./my-qnx8-svc --strict   # 100/100 Grade A

# With QNX SDP 8.0 sourced (source ~/qnx800/qnxsdp-env.sh):
cd my-qnx8-svc
make all ifs
bash ./run-qemu.sh qnx8-x86_64.ifs
```

### 4. Launch Local Web Workbench & 6-Step Codelab
```bash
node bin/pulsecheck-qnx8.mjs serve --port 4173
# Open http://127.0.0.1:4173 and http://127.0.0.1:4173/codelab.html
```

---

## Live Screenshots

![Legacy QNX 7.1 C Audit](./demo/screenshots/01-legacy-c.png)
![Legacy mkifs .build Audit](./demo/screenshots/02-legacy-build.png)
![Audited QNX 8.0 Grade A](./demo/screenshots/03-clean-qnx8.png)
![6-Step Interactive QNX 8.0 Codelab](./demo/screenshots/04-codelab.png)

---

## License

MIT — see [LICENSE](./LICENSE).
