/*
 * rt-telemetry-svc — Audited QNX SDP 8.0 Real-Time Resource Manager & Telemetry Loop
 * Target: x86_64 (QNX Neutrino RTOS 8.0)
 * Build:  qcc -Vgcc_ntox86_64 -O2 -Wall -Wextra -o rt-telemetry-svc main.c -lslog2 -lsecpol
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
    cfg.buffer_set_name = "rt-telemetry-svc";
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
    slog2f(slog_h, 0, SLOG2_INFO, "rt-telemetry-svc active on QNX 8.0 (%s)", "x86_64");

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
