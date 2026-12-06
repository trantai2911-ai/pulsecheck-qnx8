import fs from 'node:fs';
import path from 'node:path';

/**
 * Generates an audited, production-ready QNX SDP 8.0 starter workspace
 * targeting either x86_64 (QEMU) or aarch64le (Raspberry Pi 5 / ARM64).
 */
export function scaffoldQnx8Project(outDir, { name = 'rt-telemetry-svc', arch = 'x86_64' } = {}) {
  const validArch = arch === 'aarch64le' ? 'aarch64le' : 'x86_64';
  const qccVariant = validArch === 'aarch64le' ? 'gcc_ntoaarch64le' : 'gcc_ntox86_64';
  const virtualHeader = validArch === 'aarch64le'
    ? '[virtual=aarch64le,raw +compress]'
    : '[virtual=x86_64,bios +compress]';
  const startupBin = validArch === 'aarch64le' ? 'startup-bcm2712-rpi5' : 'startup-x86';
  const netDrv = validArch === 'aarch64le' ? 'devs-genet.so' : 'devs-virtio.so';

  fs.mkdirSync(outDir, { recursive: true });

  const files = {
    'main.c': `/*
 * ${name} — Audited QNX SDP 8.0 Real-Time Resource Manager & Telemetry Loop
 * Target: ${validArch} (QNX Neutrino RTOS 8.0)
 * Build:  qcc -V${qccVariant} -O2 -Wall -Wextra -o ${name} main.c -lslog2 -lsecpol
 */
#include <errno.h>
#include <pthread.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>

#ifdef __QNX__
#include <sys/dispatch.h>
#include <sys/neutrino.h>
#include <sys/procmgr.h>
#include <sys/slog2.h>
#include <secpol/secpol.h>
#endif

#define PULSE_CODE_TICK (_PULSE_CODE_MINAVAIL + 1)
#define PERIOD_NS       10000000L /* 10 ms deterministic control period */

typedef union {
    struct _pulse pulse;
    char payload[128];
} rt_msg_t;

static pthread_mutex_t g_state_lock;
static uint64_t g_tick_count = 0;

static int init_rt_mutex(void) {
    pthread_mutexattr_t attr;
    if (pthread_mutexattr_init(&attr) != 0) return -1;
    pthread_mutexattr_setprotocol(&attr, PTHREAD_PRIO_INHERIT);
    int rc = pthread_mutex_init(&g_state_lock, &attr);
    pthread_mutexattr_destroy(&attr);
    return rc;
}

static void drop_privileges(void) {
#ifdef __QNX__
    /* Retain only minimal non-root abilities and transition security policy */
    procmgr_ability(0,
        PROCMGR_ADN_NONROOT | PROCMGR_AOP_ALLOW | PROCMGR_AID_PUBLIC_CHANNEL,
        PROCMGR_AID_EOL);
    secpol_transition_type(NULL, NULL, 0);
#endif
}

int main(void) {
    if (init_rt_mutex() != 0) {
        return EXIT_FAILURE;
    }

#ifdef __QNX__
    slog2_buffer_set_config_t cfg = { .num_buffers = 1, .verbosity_level = SLOG2_INFO };
    cfg.buffer_set_name = "${name}";
    cfg.buffer_config[0].buffer_name = "rt_main";
    cfg.buffer_config[0].num_pages = 2;
    slog2_buffer_t slog_h = NULL;
    slog2_register(&cfg, &slog_h, 0);

    int chid = ChannelCreate(_NTO_CHF_DISCONNECT | _NTO_CHF_UNBLOCK);
    if (chid == -1) {
        slog2f(slog_h, 0, SLOG2_ERROR, "ChannelCreate failed: %d", errno);
        return EXIT_FAILURE;
    }

    drop_privileges();
    slog2f(slog_h, 0, SLOG2_INFO, "${name} active on QNX 8.0 (%s)", "${validArch}");

    struct timespec next_ts;
    clock_gettime(CLOCK_MONOTONIC, &next_ts);

    rt_msg_t msg;
    for (int iter = 0; iter < 100; iter++) {
        next_ts.tv_nsec += PERIOD_NS;
        if (next_ts.tv_nsec >= 1000000000L) {
            next_ts.tv_sec += 1;
            next_ts.tv_nsec -= 1000000000L;
        }
        clock_nanosleep(CLOCK_MONOTONIC, TIMER_ABSTIME, &next_ts, NULL);

        int rcvid = MsgReceive(chid, &msg, sizeof(msg), NULL);
        if (rcvid == 0) {
            if (msg.pulse.code == PULSE_CODE_TICK) {
                pthread_mutex_lock(&g_state_lock);
                g_tick_count++;
                pthread_mutex_unlock(&g_state_lock);
            }
            continue;
        }
        if (rcvid > 0) {
            char reply[64];
            snprintf(reply, sizeof(reply), "OK ticks=%llu", (unsigned long long)g_tick_count);
            MsgReply(rcvid, EOK, reply, strlen(reply) + 1);
        }
    }
    ChannelDestroy(chid);
#endif
    return EXIT_SUCCESS;
}
`,
    'Makefile': `# QNX SDP 8.0 Cross-Compilation Makefile (${validArch})
# Requires: source ~/qnx800/qnxsdp-env.sh
CC       := qcc
TARGET   := ${name}
VARIANT  := ${qccVariant}
CFLAGS   := -V$(VARIANT) -O2 -Wall -Wextra -Werror -D_QNX_SOURCE
LDFLAGS  := -lslog2 -lsecpol

all: $(TARGET)

$(TARGET): main.c
\t$(CC) $(CFLAGS) -o $@ $< $(LDFLAGS)

ifs: $(TARGET)
\tmkifs -v qnx8-${validArch}.build qnx8-${validArch}.ifs

clean:
\trm -f $(TARGET) qnx8-${validArch}.ifs
`,
    'qnx800-toolchain.cmake': `# QNX SDP 8.0 CMake Toolchain File (${validArch})
set(CMAKE_SYSTEM_NAME QNX)
set(CMAKE_SYSTEM_PROCESSOR ${validArch})
set(CMAKE_C_COMPILER qcc)
set(CMAKE_CXX_COMPILER q++)
set(CMAKE_C_COMPILER_TARGET ${qccVariant})
set(CMAKE_CXX_COMPILER_TARGET ${qccVariant})
set(CMAKE_FIND_ROOT_PATH $ENV{QNX_TARGET}/${validArch})
set(CMAKE_FIND_ROOT_PATH_MODE_PROGRAM NEVER)
set(CMAKE_FIND_ROOT_PATH_MODE_LIBRARY ONLY)
set(CMAKE_FIND_ROOT_PATH_MODE_INCLUDE ONLY)
`,
    [`qnx8-${validArch}.build`]: `# QNX SDP 8.0 Audited IFS Buildfile (${validArch})
# Assemble with: mkifs -v qnx8-${validArch}.build qnx8-${validArch}.ifs
${virtualHeader}
boot = {
    ${startupBin} -v
    PATH=/proc/boot:/bin:/usr/bin LD_LIBRARY_PATH=/proc/boot:/lib:/usr/lib procnto-smp-instr -v
}

[+script] startup-script = {
    display_msg "Booting ${name} on QNX Neutrino RTOS 8.0 (${validArch})..."
    slogger2 &
    waitfor /dev/slog2 5

    devc-ser8250 -e -b115200 &
    waitfor /dev/ser1 5

    io-sock -m pci -d ${netDrv} &
    waitfor /dev/socket 5

    # Launch service with least-privilege non-root UID/GID
    on -u 100:100 /proc/boot/${name} &
    reopen /dev/ser1
    [+session] ksh &
}

[type=link] /bin/sh=/proc/boot/ksh
[type=link] /usr/lib/ldqnx-64.so.2=/proc/boot/libc.so

libc.so
libslog2.so
libsecpol.so
slogger2
io-sock
${netDrv}
devc-ser8250
ksh
[perms=0755 uid=100 gid=100] /proc/boot/${name}=${name}
`,
    'run-qemu.sh': `#!/usr/bin/env bash
# Launch QNX 8.0 x86_64 IFS image in QEMU (host-based test runner)
set -e
IFS_IMG="\${1:-qnx8-x86_64.ifs}"
qemu-system-x86_64 \\
  -m 1024M -smp 2 -nographic \\
  -serial mon:stdio \\
  -netdev user,id=net0 -device virtio-net-pci,netdev=net0 \\
  -kernel "$IFS_IMG"
`,
  };

  for (const [rel, body] of Object.entries(files)) {
    fs.writeFileSync(path.join(outDir, rel), body, 'utf8');
  }

  return Object.keys(files).map((f) => path.join(outDir, f));
}
