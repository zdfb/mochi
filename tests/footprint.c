#include <libproc.h>
#include <stdio.h>
#include <stdlib.h>
#include <sys/resource.h>

int main(int argc, char **argv) {
    if (argc != 2) return 1;
    struct rusage_info_v0 info = {0};
    if (proc_pid_rusage(atoi(argv[1]), RUSAGE_INFO_V0, (rusage_info_t *)&info)) {
        perror("proc_pid_rusage");
        return 1;
    }
    printf("%llu\n", (unsigned long long)info.ri_phys_footprint);
    return 0;
}
