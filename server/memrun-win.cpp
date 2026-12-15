// Runs a program inside a Windows job object, then writes the most memory it used, in kilobytes, and how long
// it ran, in milliseconds, to a file. The time leaves out starting this helper, which a timer outside would count.
// Usage: memrun <file for the result> <program> [arguments...]
// The program gets this process's input and output, and its exit code is passed on.
#include <windows.h>
#include <cstdio>

// Skips one argument of a command line, quotes included, and the spaces after it.
static wchar_t *skip(wchar_t *p) {
    while (*p == L' ' || *p == L'\t') p++;
    bool quoted = false;
    while (*p && (quoted || (*p != L' ' && *p != L'\t'))) {
        if (*p == L'"') quoted = !quoted;
        p++;
    }
    while (*p == L' ' || *p == L'\t') p++;
    return p;
}

int main(int argc, char **argv) {
    if (argc < 3) return 2;
    wchar_t *rest = skip(skip(GetCommandLineW()));
    HANDLE job = CreateJobObjectW(nullptr, nullptr);
    JOBOBJECT_EXTENDED_LIMIT_INFORMATION limits = {};
    // Closing this process ends the program too, and a crash ends it at once instead of opening a dialog.
    limits.BasicLimitInformation.LimitFlags = JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE | JOB_OBJECT_LIMIT_DIE_ON_UNHANDLED_EXCEPTION;
    SetInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof limits);
    STARTUPINFOW si = {};
    si.cb = sizeof si;
    si.dwFlags = STARTF_USESTDHANDLES;
    si.hStdInput = GetStdHandle(STD_INPUT_HANDLE);
    si.hStdOutput = GetStdHandle(STD_OUTPUT_HANDLE);
    si.hStdError = GetStdHandle(STD_ERROR_HANDLE);
    PROCESS_INFORMATION pi = {};
    if (!CreateProcessW(nullptr, rest, nullptr, nullptr, TRUE, CREATE_SUSPENDED, nullptr, nullptr, &si, &pi)) {
        fprintf(stderr, "Could not start the program (Windows error %lu).\n", GetLastError());
        return 3;
    }
    AssignProcessToJobObject(job, pi.hProcess);
    LARGE_INTEGER freq, start, end;
    QueryPerformanceFrequency(&freq);
    QueryPerformanceCounter(&start);
    ResumeThread(pi.hThread);
    WaitForSingleObject(pi.hProcess, INFINITE);
    QueryPerformanceCounter(&end);
    DWORD code = 0;
    GetExitCodeProcess(pi.hProcess, &code);
    if (QueryInformationJobObject(job, JobObjectExtendedLimitInformation, &limits, sizeof limits, nullptr)) {
        if (FILE *f = fopen(argv[1], "w")) {
            fprintf(f, "%llu %.3f", (unsigned long long)(limits.PeakProcessMemoryUsed / 1024), (end.QuadPart - start.QuadPart) * 1000.0 / freq.QuadPart);
            fclose(f);
        }
    }
    return (int)code;
}
