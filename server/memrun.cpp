// Runs a program, then writes the most memory it used, in kilobytes, to a file.
// Usage: memrun <file for the result> <program> [arguments...]
// The program gets this process's input and output. Its exit code is passed on, and so is a signal that ended it.
#include <csignal>
#include <cstdio>
#include <sys/resource.h>
#include <sys/wait.h>
#include <unistd.h>

int main(int argc, char **argv) {
    if (argc < 3) return 2;
    pid_t child = fork();
    if (child < 0) return 3;
    if (child == 0) {
        execvp(argv[2], argv + 2);
        perror("Could not start the program");
        _exit(127);
    }
    int status = 0;
    rusage usage{};
    while (wait4(child, &status, 0, &usage) < 0) {}
    if (FILE *f = fopen(argv[1], "w")) {
#ifdef __APPLE__
        fprintf(f, "%ld", (long)(usage.ru_maxrss / 1024));  // bytes on a Mac
#else
        fprintf(f, "%ld", (long)usage.ru_maxrss);  // kilobytes on Linux
#endif
        fclose(f);
    }
    if (WIFSIGNALED(status)) {
        // End the same way, so a crash still reads as one.
        signal(WTERMSIG(status), SIG_DFL);
        rlimit none{0, 0};
        setrlimit(RLIMIT_CORE, &none);
        raise(WTERMSIG(status));
    }
    return WEXITSTATUS(status);
}
