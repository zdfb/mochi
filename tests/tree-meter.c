// Test-only macOS helper. XPC services usually have launchd as their parent.
// Fail closed if the host lacks the process responsibility API.
#include <dlfcn.h>
#include <libproc.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>
#include <unistd.h>

#define LIMIT 32768
static int pids[LIMIT], owners[LIMIT], selected[LIMIT];
static struct proc_bsdinfo info[LIMIT];

int main(int argc, char **argv) {
    int (*owner)(int) = dlsym(RTLD_DEFAULT, "responsibility_get_pid_responsible_for_pid");
    if (!owner || argc != 3) return 2;
    int app = atoi(argv[1]), service = atoi(argv[2]);
    int count = proc_listallpids(pids, sizeof(pids));
    if (count <= 0 || count >= LIMIT) return 3;
    for (int i = 0; i < count; i++) {
        int pid = pids[i];
        if (pid <= 1) continue;
        owners[i] = owner(pid);
        selected[i] = pid == app || pid == service || owners[i] == app || owners[i] == service;
        proc_pidinfo(pid, PROC_PIDTBSDINFO, 0, &info[i], sizeof(info[i]));
    }
    // Include children that acquired their own responsibility group.
    for (int pass = 1, changed = 1; changed; pass++) {
        changed = 0;
        for (int i = 0; i < count; i++) {
            if (selected[i] != pass) continue;
            for (int j = 0; j < count; j++) {
                if (!selected[j] && (info[j].pbi_ppid == pids[i] || owners[j] == pids[i])) {
                    selected[j] = pass + 1;
                    changed = 1;
                }
            }
        }
    }
    for (int i = 0; i < count; i++) {
        if (!selected[i]) continue;
        struct rusage_info_v0 usage = {0};
        long long bytes = -1;
        if (info[i].pbi_uid == getuid() &&
            !proc_pid_rusage(pids[i], RUSAGE_INFO_V0, (rusage_info_t *)&usage))
            bytes = usage.ri_phys_footprint;
        printf("%d %u %d %lld %s\n", pids[i], info[i].pbi_ppid, owners[i],
               bytes, info[i].pbi_name);
    }
    return 0;
}
