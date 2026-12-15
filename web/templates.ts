import { useSyncExternalStore } from 'react'
import type { Lang } from '../shared/types.ts'
import { api } from './api.ts'

/** Starting points for a checker: they read the three files and show how to accept and reject. */
export const CHECKERS: Record<Lang, string> = {
  cpp: `// Decides whether an answer is right.
// It gets three files: the input, the program's output, the expected answer.
// return 0 to accept, return 1 to reject.
// Anything printed is shown next to the test.
#include <bits/stdc++.h>
using namespace std;

int reject(string why) { cout << why << "\\n"; return 1; }

int main(int argc, char** argv) {
    ifstream input(argv[1]), output(argv[2]), answer(argv[3]);

    // Example: the same numbers in any order.
    vector<long long> got, want;
    for (long long x; output >> x;) got.push_back(x);
    for (long long x; answer >> x;) want.push_back(x);
    sort(got.begin(), got.end());
    sort(want.begin(), want.end());
    if (got != want) return reject("Not the same numbers");
    return 0;
}
`,
  python: `# Decides whether an answer is right.
# It gets three files: the input, the program's output, the expected answer.
# Finish normally to accept, or call reject("why").
# Anything printed is shown next to the test.
import sys

given, output, answer = (open(name).read().split() for name in sys.argv[1:4])

def reject(why):
    print(why)
    sys.exit(1)

# Example: the same values in any order.
if sorted(output) != sorted(answer):
    reject("Not the same values")
`,
  csharp: `// Decides whether an answer is right.
// It gets three files: the input, the program's output, the expected answer.
// return 0 to accept, return 1 to reject.
// Anything printed is shown next to the test.
string[] Read(string name) => File.ReadAllText(name).Split((char[])null, StringSplitOptions.RemoveEmptyEntries);
int Reject(string why) { Console.WriteLine(why); return 1; }

var input = Read(args[0]);
var output = Read(args[1]);
var answer = Read(args[2]);

// Example: the same values in any order.
if (!output.OrderBy(x => x).SequenceEqual(answer.OrderBy(x => x))) return Reject("Not the same values");
return 0;
`,
  java: `// Decides whether an answer is right.
// It gets three files: the input, the program's output, the expected answer.
// Finish normally to accept, or call reject("why").
// Anything printed is shown next to the test.
import java.nio.file.*;
import java.util.*;

public class Main {
    static String[] read(String name) throws Exception { return Files.readString(Path.of(name)).trim().split("\\\\s+"); }
    static void reject(String why) { System.out.println(why); System.exit(1); }

    public static void main(String[] args) throws Exception {
        String[] input = read(args[0]), output = read(args[1]), answer = read(args[2]);

        // Example: the same values in any order.
        Arrays.sort(output);
        Arrays.sort(answer);
        if (!Arrays.equals(output, answer)) reject("Not the same values");
    }
}
`,
}

/** Starting points for a generator: they read the seed and the size, and print one input. */
export const GENERATORS: Record<Lang, string> = {
  cpp: `// Prints one random input for stress testing.
// It gets two numbers: a seed and a size. The size grows from 1 to 10.
// The same seed and size must always give the same input.
#include <bits/stdc++.h>
using namespace std;

mt19937_64 rng;
long long rnd(long long lo, long long hi) { return uniform_int_distribution<long long>(lo, hi)(rng); }

int main(int argc, char** argv) {
    rng.seed(atoll(argv[1]));
    int size = atoi(argv[2]);

    // Example: n, then n numbers.
    int n = rnd(1, size);
    cout << n << "\\n";
    for (int i = 0; i < n; i++) cout << rnd(1, 10) << " \\n"[i == n - 1];
}
`,
  python: `# Prints one random input for stress testing.
# It gets two numbers: a seed and a size. The size grows from 1 to 10.
# The same seed and size must always give the same input.
import sys
from random import randint, seed

seed(int(sys.argv[1]))
size = int(sys.argv[2])

# Example: n, then n numbers.
n = randint(1, size)
print(n)
print(*[randint(1, 10) for _ in range(n)])
`,
  csharp: `// Prints one random input for stress testing.
// It gets two numbers: a seed and a size. The size grows from 1 to 10.
// The same seed and size must always give the same input.
var rng = new Random(int.Parse(args[0]));
int size = int.Parse(args[1]);
int Rnd(int lo, int hi) => rng.Next(lo, hi + 1);

// Example: n, then n numbers.
int n = Rnd(1, size);
Console.WriteLine(n);
Console.WriteLine(string.Join(" ", Enumerable.Range(0, n).Select(_ => Rnd(1, 10))));
`,
  java: `// Prints one random input for stress testing.
// It gets two numbers: a seed and a size. The size grows from 1 to 10.
// The same seed and size must always give the same input.
import java.util.*;

public class Main {
    static Random rng;
    static int rnd(int lo, int hi) { return lo + rng.nextInt(hi - lo + 1); }

    public static void main(String[] args) {
        rng = new Random(Long.parseLong(args[0]));
        int size = Integer.parseInt(args[1]);

        // Example: n, then n numbers.
        int n = rnd(1, size);
        StringJoiner a = new StringJoiner(" ");
        for (int i = 0; i < n; i++) a.add("" + rnd(1, 10));
        System.out.println(n);
        System.out.println(a);
    }
}
`,
}

export const TEMPLATES: Record<Lang, string> = {
  cpp: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

}
`,
  python: `import sys
input = sys.stdin.readline

`,
  csharp: `int[] Ints() => Console.ReadLine()!.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(int.Parse).ToArray();

`,
  java: `import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in));

    }
}
`,
}

// Your own starting code, set in Settings. It takes the place of the one above for new solutions.
let mine: Partial<Record<Lang, string>> = {}
let both: Record<Lang, string> = TEMPLATES
let loading: Promise<void> | null = null
const listeners = new Set<() => void>()
const keep = (t: Partial<Record<Lang, string>>) => { mine = t; both = { ...TEMPLATES, ...t }; for (const l of listeners) l() }

/** Asks once for the starting code you saved. Heapstr's is used until it arrives, or if it can't. */
export const loadTemplates = () => (loading ??= api<Partial<Record<Lang, string>>>('GET', 'templates').then(keep, () => {}))
/** What a new solution starts with in each language: yours where you set one. */
export const templates = () => both
/** The starting code you saved for a language, if you did. */
export const ownTemplate = (l: Lang): string | undefined => mine[l]
/** Saves your starting code for a language. Null goes back to Heapstr's. */
export const saveTemplate = async (l: Lang, code: string | null) => keep(await api<Partial<Record<Lang, string>>>('PUT', `templates/${l}`, { code }))
const subscribe = (f: () => void) => { listeners.add(f); return () => { listeners.delete(f) } }
/** The starting code in each language, and a new render when it changes. */
export const useTemplates = () => useSyncExternalStore(subscribe, templates)
