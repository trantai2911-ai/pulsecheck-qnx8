/*
 * Legacy QNX 7.1 Sensor Daemon (Intentional Anti-Pattern Sample)
 * Demonstrates PulseCheck QNX8 detecting 7.1->8.0 migration breaks and RT hazards.
 */
#include <pthread.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>
#include <sys/neutrino.h>
#include <sys/slog.h>

static pthread_mutex_t g_lock;

static const struct sigevent *legacy_isr(void *area, int id) {
    return NULL;
}

int main(void) {
    /* QNX8-SEC-001: I/O privilege without procmgr_ability drop */
    ThreadCtl(_NTO_TCTL_IO, 0);

    /* QNX8-RT-003: Missing PTHREAD_PRIO_INHERIT */
    pthread_mutex_init(&g_lock, NULL);

    /* QNX8-MIG-003: Deprecated slogf instead of slogger2 */
    slogf(1, 5, "Starting legacy io-pkt-v6-hc sensor bridge");

    /* QNX8-RT-001: Kernel-context ISR instead of InterruptAttachEvent */
    InterruptAttach(12, legacy_isr, NULL, 0, 0);

    /* QNX8-RT-002: ChannelCreate(0) omits explicit flags */
    int chid = ChannelCreate(0);

    char msg[128];
    char out[64];
    while (1) {
        /* QNX8-IPC-001: MsgReceive without rcvid == 0 pulse guard */
        int rcvid = MsgReceive(chid, msg, sizeof(msg), NULL);
        /* QNX8-RT-005: Heap allocation inside RT IPC loop */
        char *tmp = (char *)malloc(256);
        /* QNX8-SEC-002: Unbounded strcpy */
        strcpy(out, msg);
        MsgReply(rcvid, 0, out, strlen(out) + 1);
        free(tmp);
        /* QNX8-RT-004: Non-monotonic usleep */
        usleep(10000);
    }
    return 0;
}
