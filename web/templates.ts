import type { Lang } from '../shared/types.ts'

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
