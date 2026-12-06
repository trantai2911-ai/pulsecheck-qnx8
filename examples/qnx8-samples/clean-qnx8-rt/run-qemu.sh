#!/usr/bin/env bash
# Launch QNX 8.0 x86_64 IFS image in QEMU (host-based test runner)
set -e
IFS_IMG="${1:-qnx8-x86_64.ifs}"
qemu-system-x86_64 \
  -m 1024M -smp 2 -nographic \
  -serial mon:stdio \
  -netdev user,id=net0 -device virtio-net-pci,netdev=net0 \
  -kernel "$IFS_IMG"
