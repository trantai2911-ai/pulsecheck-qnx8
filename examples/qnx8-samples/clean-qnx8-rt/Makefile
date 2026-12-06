# QNX SDP 8.0 Cross-Compilation Makefile (x86_64)
# Requires: source ~/qnx800/qnxsdp-env.sh
CC       := qcc
TARGET   := rt-telemetry-svc
VARIANT  := gcc_ntox86_64
CFLAGS   := -V$(VARIANT) -O2 -Wall -Wextra -Werror -D_QNX_SOURCE
LDFLAGS  := -lslog2 -lsecpol

all: $(TARGET)

$(TARGET): main.c
	$(CC) $(CFLAGS) -o $@ $< $(LDFLAGS)

ifs: $(TARGET)
	mkifs -v qnx8-x86_64.build qnx8-x86_64.ifs

clean:
	rm -f $(TARGET) qnx8-x86_64.ifs
