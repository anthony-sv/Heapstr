// Heapstr's C# recorder, part two: what the calls Instrument.cs adds do while the program runs. It writes the same
// lines as recorder.h, one JSON object for each step and a last one when the program ends, to heapstr-trace.jsonl.
// What the program prints still goes to standard output; only how much of it there is so far is noted at each step.

using System;
using System.Collections;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Numerics;
using System.Reflection;
using System.Runtime.CompilerServices;
using System.Text;

internal static class heapstr_R {
    const int MAX_STEPS = 3000, MAX_CELLS = 64, LOOK = 2048, LOOK_ROWS = 128, MAX_TEXT = 40;
    const long MAX_BYTES = 12_000_000;
    static readonly CultureInfo Inv = CultureInfo.InvariantCulture;

    static readonly List<string> calls = new();
    static int steps, line;
    static long bytes;
    static bool over, ended;
    static readonly StringBuilder pending = new();
    static readonly FileStream file;
    static readonly Counter output;

    static heapstr_R() {
        file = new FileStream("heapstr-trace.jsonl", FileMode.Create, FileAccess.Write, FileShare.Read);
        output = new Counter(Console.Out);
        Console.SetOut(output);
        AppDomain.CurrentDomain.UnhandledException += (_, e) => Crashed(e.ExceptionObject as Exception);
        AppDomain.CurrentDomain.ProcessExit += (_, _) => Finish(null, false, null);
    }

    /** Counts what is printed through Console, so each step knows how much output came before it. */
    sealed class Counter : TextWriter {
        readonly TextWriter inner;
        public long N;
        public Counter(TextWriter inner) { this.inner = inner; }
        public override Encoding Encoding => inner.Encoding;
        public override void Write(char c) { N++; inner.Write(c); }
        public override void Write(string? s) { if (s == null) return; N += s.Length; inner.Write(s); }
        public override void Write(char[] b, int i, int n) { N += n; inner.Write(b, i, n); }
        public override void Flush() => inner.Flush();
    }

    // ---- the calls ----

    /** A step: the line about to run, and the variables that can be seen there. True, so it can go in a condition. */
    public static bool S(int at, string names, params object?[] vals) {
        if (over || (at == 0 && ended)) return true;
        if (at == 0) hush = 0;
        if (!Keep(at, names, vals)) return true;
        Write(at, names, vals, "");
        return true;
    }

    // ---- long loops, and functions a hint says to skip ----

    /** Each loop's first and last line, and the line where it checks whether to go round again. Instrument.cs fills these in. */
    static readonly int[] Loops = { /*LOOPS*/ };
    /** Rounds of a loop recorded before the rest of it runs unrecorded. 0 records every round. */
    const int Fold = /*FOLD*/0;
    static readonly HashSet<string> Skip = new() { /*SKIP*/ };
    static int hush;
    /** First and last lines that a `heapstr: skip` comment covers: their first step is recorded, the rest runs unrecorded. */
    static readonly int[] Quiet = { /*QUIET*/ };
    /** The call that is inside such lines, by its depth, and which lines those are. */
    static int veil = -1, veilAt;
    static readonly List<bool> hushed = new();
    /** How many rounds each running loop has started, in the call it runs in: loop, call depth, rounds, in its body. */
    static readonly List<(int loop, int depth, long n, bool body)> rounds = new();
    static (int loop, int depth, long n, bool body) folding = (0, -1, 0, false);
    static long foldingLast = -1;
    /** The last round of a cut loop, being recorded. Cuts inside it weren't in the first run, so they aren't counted. */
    static (int loop, int depth) resumed = (0, -1);
    /**
     * When loops were cut short before, the run is made again with how many rounds each cut ran, in order, so that the
     * last round of each can be recorded in full. -1 where that isn't known. record.ts leaves it in heapstr-lasts.txt.
     */
    static readonly long[] lasts = File.Exists("heapstr-lasts.txt") ? File.ReadAllText("heapstr-lasts.txt").Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(x => long.Parse(x, CultureInfo.InvariantCulture)).ToArray() : Array.Empty<long>();
    static int cuts;

    /** Whether a step begins a round: the body starts after the check. A loop on one line has a round per visit. */
    static bool Begins(int k, int at, ref bool body) {
        bool one = Loops[3 * k] == Loops[3 * k + 1], b = at != Loops[3 * k + 2] || one, now = b && (!body || one);
        body = b;
        return now;
    }
    static bool Within(int k, int at) => at >= Loops[3 * k] && at <= Loops[3 * k + 1];

    /** Whether a step is written down; the same rules as keep() in recorder.h. */
    static bool Keep(int at, string names, object?[] vals) {
        if (hush > 0 && at != 0) return false;
        if (veil >= 0) {
            // Still in the skipped lines, or in something they call.
            if (at != 0 && (calls.Count > veil || (calls.Count == veil && at >= Quiet[2 * veilAt] && at <= Quiet[2 * veilAt + 1]))) return false;
            veil = -1;
        }
        if (at != 0) for (int k = 0; k < Quiet.Length / 2; k++)
            if (at >= Quiet[2 * k] && at <= Quiet[2 * k + 1]) { veil = calls.Count; veilAt = k; break; }
        if (Fold == 0) return true;
        int depth = calls.Count;
        if (folding.depth >= 0) {
            if (at != 0 && depth > folding.depth) return false;
            int k = folding.loop;
            if (at != 0 && depth == folding.depth && Within(k, at)) {
                var b = folding.body;
                bool begun = Begins(k, at, ref b);
                folding.body = b;
                if (!begun) return false;
                if (folding.n + 1 != foldingLast) { folding.n++; return false; }
                // The last round begins: it is recorded like the first ones.
                resumed = (k, depth);
                folding.depth = -1;
                Write(Loops[3 * k + 2], names, vals, ",\"ran\":" + folding.n.ToString(Inv) + ",\"last\":true");
            } else {
                // On one line, where its rounds begin can't be told from its steps: no number then.
                var ran = Loops[3 * k] == Loops[3 * k + 1] ? "null" : folding.n.ToString(Inv);
                folding.depth = -1;
                Write(Loops[3 * k + 2], names, vals, ",\"ran\":" + ran);
            }
        }
        if (resumed.depth >= 0 && (at == 0 || depth < resumed.depth || (depth == resumed.depth && !Within(resumed.loop, at)))) resumed.depth = -1;
        while (rounds.Count > 0 && (rounds[^1].depth > depth || (rounds[^1].depth == depth && (at == 0 || !Within(rounds[^1].loop, at))))) rounds.RemoveAt(rounds.Count - 1);
        if (at == 0) return true;
        for (int k = 0; k < Loops.Length / 3; k++)
            if (Within(k, at) && !rounds.Any(r => r.depth == depth && r.loop == k)) rounds.Add((k, depth, 0, false));
        for (int i = 0; i < rounds.Count; i++) {
            var r = rounds[i];
            if (r.depth != depth) continue;
            if (Begins(r.loop, at, ref r.body)) r.n++;
            rounds[i] = r;
            if (r.n <= Fold) continue;
            long last = -1;
            if (resumed.depth < 0) { int c = cuts++; if (c < lasts.Length) last = lasts[c]; }
            if (last == 1) {
                // Only one round more, and it is the last: it is recorded as it is.
                rounds[i] = (r.loop, r.depth, long.MinValue / 2, r.body);
                resumed = (r.loop, depth);
                continue;
            }
            // The next round starts: from here the loop runs unrecorded, and one step says how many rounds that was.
            folding = (r.loop, depth, 1, true);
            foldingLast = last;
            rounds.RemoveRange(i, rounds.Count - i);
            Write(Loops[3 * r.loop + 2], names, vals, ",\"fold\":true");
            return false;
        }
        return true;
    }

    static void Write(int at, string names, object?[] vals, string extra) {
        if (at != 0) line = at; else ended = true;
        var s = new StringBuilder();
        s.Append("{\"line\":").Append(at).Append(",\"vars\":{");
        bool first = true;
        if (names.Length > 0) {
            var n = names.Split(',');
            for (int i = 0; i < n.Length; i++) Write(s, n[i], vals[i], 0, ref first);
        }
        s.Append("},\"stack\":[");
        int from = Math.Max(0, calls.Count - 60);
        for (int i = from; i < calls.Count; i++) { if (i > from) s.Append(','); Quote(s, calls[i]); }
        s.Append("],\"out\":").Append(output.N).Append(extra);
        if (calls.Count == 0) s.Append(",\"main\":true");
        s.Append("}\n");
        bytes += s.Length;
        pending.Append(s);
        if (pending.Length > 1 << 16) Send();
        if (++steps >= MAX_STEPS || bytes > MAX_BYTES) Done(null, true);
    }

    /** A function starts: it goes on the call stack with its simple arguments. */
    public static bool In(string name, params object?[] args) {
        var b = new StringBuilder(name).Append('(');
        for (int i = 0; i < args.Length; i++) { if (i > 0) b.Append(", "); b.Append(Arg(args[i])); }
        calls.Add(b.Append(')').ToString());
        bool skip = Skip.Contains(name);
        hushed.Add(skip);
        if (skip) hush++;
        return true;
    }
    /** Stands for an argument that can't be passed along: an out parameter, or a span. */
    public static readonly object Gap = new();
    /** An argument as C# writes it: text in quotes, and a collection or an object as …, so each argument keeps its place. */
    static string Arg(object? x) => x switch {
        null => "null",
        bool b => b ? "true" : "false",
        char c => c >= ' ' && c < 127 ? $"'{c}'" : ((int)c).ToString(CultureInfo.InvariantCulture),
        string s => Cut($"\"{s}\""),
        ITuple t when t.Length <= 4 => Cut("(" + string.Join(", ", Enumerable.Range(0, t.Length).Select(i => Arg(t[i]))) + ")"),
        _ when x != Gap && (x.GetType().IsPrimitive || x is decimal or BigInteger or Int128 or UInt128 or Half or Enum) => Cell(x),
        _ => "…",
    };
    public static void Out() {
        if (calls.Count > 0) calls.RemoveAt(calls.Count - 1);
        if (hushed.Count > 0) { if (hushed[^1] && hush > 0) hush--; hushed.RemoveAt(hushed.Count - 1); }
    }
    /** For a function written as `=> value`: the value, once the function is off the stack. */
    public static T Call<T>(bool _, T value) { Out(); return value; }

    // ---- the end ----

    static void Send() {
        var b = Encoding.UTF8.GetBytes(pending.ToString());
        file.Write(b, 0, b.Length);
        pending.Clear();
    }
    static bool Dry() { try { return Console.In.Peek() < 0; } catch { return true; } }

    static void Finish(string? error, bool cut, int? at) {
        if (over) return;
        over = true;
        try { Console.Out.Flush(); } catch { }
        var s = new StringBuilder("{\"end\":true,\"cut\":").Append(cut ? "true" : "false").Append(",\"dry\":").Append(Dry() ? "true" : "false");
        s.Append(",\"line\":").Append(at ?? line).Append(",\"error\":");
        if (error == null) s.Append("null"); else Quote(s, error);
        s.Append(",\"out\":\"\"}\n");
        pending.Append(s);
        Send();
        file.Flush();
    }
    static void Done(string? error, bool cut) { Finish(error, cut, null); Environment.Exit(0); }

    static void Crashed(Exception? e) {
        while (e is TypeInitializationException or TargetInvocationException && e.InnerException != null) e = e.InnerException;
        int? at = null;
        if (e != null) foreach (var f in new StackTrace(e, true).GetFrames()) {
            if (f.GetFileName() is string n && n.EndsWith("main.cs") && f.GetFileLineNumber() > 0) { at = f.GetFileLineNumber(); break; }
        }
        Finish(e == null ? "Crashed" : e.GetType().Name + ": " + e.Message, false, at);
    }

    // ---- text ----

    static void Quote(StringBuilder o, string s) {
        o.Append('"');
        foreach (char c in s) {
            if (c == '"' || c == '\\') o.Append('\\').Append(c);
            else if (c < 32 || c == 127) o.Append("\\u").Append(((int)c).ToString("x4"));
            else o.Append(c);
        }
        o.Append('"');
    }
    static string Cut(string s) {
        if (s.Length <= MAX_TEXT) return s;
        int n = MAX_TEXT - 1;
        if (char.IsHighSurrogate(s[n - 1])) n--;
        return s.Substring(0, n) + "…";
    }

    static string Whole(BigInteger x, int size, bool signed) {
        if (signed && x < 0) {
            if (size > 0 && x == -(BigInteger.One << (size * 8 - 1))) return "-∞";
            return "-" + Whole(-x, size, signed);
        }
        if (size >= 4) {
            if (x == 0x3f3f3f3f || x == int.MaxValue) return "∞";
            if (size == 8 && (x >= 1_000_000_000_000_000_000 || x == 0x3f3f3f3f3f3f3f3f)) return "∞";
            if (x >= 1_000_000_000 && x % 1_000_000_000 == 0) return Whole(x / 1_000_000_000, size, signed) + "e9";
        }
        return x.ToString(Inv);
    }
    static string Real(double d) {
        if (double.IsPositiveInfinity(d)) return "∞";
        if (double.IsNegativeInfinity(d)) return "-∞";
        return d.ToString("G8", Inv).Replace("E+", "e+").Replace("E-", "e-");
    }
    static string? Number(object x) => x switch {
        int v => Whole(v, 4, true), long v => Whole(v, 8, true), short v => Whole(v, 2, true), sbyte v => Whole(v, 1, true),
        uint v => Whole(v, 4, false), ulong v => Whole(v, 8, false), ushort v => Whole(v, 2, false), byte v => Whole(v, 1, false),
        nint v => Whole(v, 8, true), nuint v => Whole(v, 8, false),
        Int128 v => Whole((BigInteger)v, 16, true), UInt128 v => Whole((BigInteger)v, 16, false), BigInteger v => Cut(v.ToString(Inv)),
        double v => Real(v), float v => Real(v), Half v => Real((double)v), decimal v => Cut(v.ToString(Inv)),
        _ => null,
    };

    // ---- what kinds of things there are ----

    static bool Mine(Type t) => t.Assembly == typeof(heapstr_R).Assembly && t != typeof(heapstr_R) && !t.IsEnum && !typeof(Delegate).IsAssignableFrom(t) && !t.Name.StartsWith("<");
    /** A type of the program's own with its own ToString, which then says best what it is. */
    static bool Printed(Type t) {
        var m = t.GetMethod("ToString", Type.EmptyTypes);
        return m != null && m.DeclaringType == t && !m.IsDefined(typeof(CompilerGeneratedAttribute));
    }
    static IEnumerable<(string, FieldInfo)> Fields(Type t) {
        var all = new List<(string, FieldInfo)>();
        for (var k = t; k != null && Mine(k); k = k.BaseType) {
            var own = k.GetFields(BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic | BindingFlags.DeclaredOnly);
            var mine = new List<(string, FieldInfo)>();
            foreach (var f in own) {
                var n = f.Name;
                if (n.StartsWith("<")) { int e = n.IndexOf(">k__BackingField", StringComparison.Ordinal); if (e < 0) continue; n = n.Substring(1, e - 1); }
                mine.Add((n, f));
            }
            all.InsertRange(0, mine);
        }
        return all;
    }
    static Type? Generic(object x) => x.GetType().IsGenericType ? x.GetType().GetGenericTypeDefinition() : null;
    static object? Get(object o, string name) {
        var t = o.GetType();
        const BindingFlags F = BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic;
        for (var k = t; k != null; k = k.BaseType) {
            var f = k.GetField(name, F);
            if (f != null) return f.GetValue(o);
            var p = k.GetProperty(name, F);
            if (p != null) return p.GetValue(o);
        }
        return null;
    }
    static int Count(object x) => x is ICollection c ? c.Count : Get(x, "Count") is int n ? n : x is IEnumerable e ? e.Cast<object>().Count() : 0;
    static bool Keyed(Type? t) => t != null && t.IsGenericType && t.GetGenericTypeDefinition() == typeof(KeyValuePair<,>);

    /** Index by place: an array, a list, or one row of a grid. */
    abstract class Seq { public abstract int Count { get; } public abstract object? this[int i] { get; } }
    sealed class ListSeq : Seq { readonly IList l; public ListSeq(IList l) { this.l = l; } public override int Count => l.Count; public override object? this[int i] => l[i]; }
    sealed class Row2 : Seq { readonly Array a; readonly int r; public Row2(Array a, int r) { this.a = a; this.r = r; } public override int Count => a.GetLength(1); public override object? this[int i] => a.GetValue(r, i); }
    sealed class Rows2 : Seq { readonly Array a; public Rows2(Array a) { this.a = a; } public override int Count => a.GetLength(0); public override object? this[int i] => new Row2(a, i); }
    static Seq? AsSeq(object? x) => x switch { Seq s => s, Array { Rank: 1 } a => new ListSeq(a), IList l when x is not string => new ListSeq(l), _ => null };
    /** Something drawn as a row of its own inside a table. */
    static bool RowType(Type? t) => t != null && t != typeof(string) && (t.IsArray || typeof(IEnumerable).IsAssignableFrom(t)) && !typeof(IDictionary).IsAssignableFrom(t);

    // ---- a value in a few letters ----

    static bool Brief(object? x, StringBuilder o, int depth = 0) {
        if (depth > 3) { o.Append('…'); return true; }
        switch (x) {
            case null: o.Append("null"); return true;
            case string s: o.Append(s); return true;
            case char c: if (c >= 32 && c != 127) o.Append(c); else o.Append((int)c); return true;
            case bool b: o.Append(b ? "true" : "false"); return true;
            case Enum e: o.Append(e.ToString()); return true;
        }
        if (Number(x) is string num) { o.Append(num); return true; }
        var t = x.GetType();
        if (x is ITuple tuple) {
            o.Append('(');
            for (int i = 0; i < tuple.Length; i++) { if (i > 0) o.Append(", "); if (!Brief(tuple[i], o, depth + 1)) return false; }
            o.Append(')');
            return true;
        }
        if (Keyed(t)) { o.Append('('); Brief(Get(x, "Key"), o, depth + 1); o.Append(", "); Brief(Get(x, "Value"), o, depth + 1); o.Append(')'); return true; }
        if (Mine(t)) {
            if (Printed(t)) { o.Append(x.ToString()); return true; }
            var f = Fields(t).ToList();
            if (f.Count > 1) o.Append('(');
            for (int i = 0; i < f.Count; i++) { if (i > 0) o.Append(", "); if (!Brief(f[i].Item2.GetValue(x), o, depth + 1)) o.Append('…'); }
            if (f.Count > 1) o.Append(')');
            return true;
        }
        if (x is IEnumerable en && !(x is IDictionary)) {
            if (!Known(x)) return false;
            o.Append('[');
            int n = 0;
            foreach (var y in en) { if (n++ == 8) { o.Append('…'); break; } if (n > 1) o.Append(", "); if (!Brief(y, o, depth + 1)) { o.Append('…'); break; } }
            o.Append(']');
            return true;
        }
        if (x is IFormattable f2) { o.Append(f2.ToString(null, Inv)); return true; }
        return false;
    }
    /** Collections it's safe to walk: never a lazy query, which could run code or never end. */
    static bool Known(object x) {
        if (x is Array || x is IList) return true;
        var g = Generic(x);
        return g == typeof(Queue<>) || g == typeof(Stack<>) || g == typeof(HashSet<>) || g == typeof(SortedSet<>) || g == typeof(LinkedList<>);
    }
    /** In a list, true and false would only take up room. */
    static string Cell(object? x) {
        if (x is bool b) return b ? "1" : "0";
        var s = new StringBuilder();
        if (!Brief(x, s)) s.Append('…');
        return Cut(s.ToString());
    }

    // ---- a whole variable ----

    static void Big(StringBuilder o, int n) => o.Append("{\"t\":\"big\",\"n\":").Append(n).Append('}');
    static void Run(Seq r, int n, StringBuilder o) {
        o.Append('[');
        for (int i = 0; i < n; i++) { if (i > 0) o.Append(','); Quote(o, Cell(r[i])); }
        o.Append(']');
    }
    /**
     * Contest programs make arrays as large as the limits allow and use the start of them. So a long one is written
     * up to the last value that differs from what it's filled with; `n` and `fill` let the app put the rest back.
     */
    static int Trimmed(Seq r, int k, string fill) {
        if (k == 0) return 0;
        var last = r[k - 1];
        if (last != null && (last.GetType().IsPrimitive || last is decimal)) {
            if (Cell(last) == fill) while (k > 0 && Equals(r[k - 1], last)) k--;
        } else while (k > 0 && Cell(r[k - 1]) == fill) k--;
        return k;
    }
    static void Indexed(string kind, Seq r, StringBuilder o) {
        int n = r.Count, k = n;
        string fill = "";
        if (n > MAX_CELLS) { int look = Math.Min(n, LOOK); fill = Cell(r[look - 1]); k = Trimmed(r, look, fill); }
        if (k > MAX_CELLS) { Big(o, n); return; }
        o.Append("{\"t\":\"").Append(kind).Append("\",\"v\":");
        Run(r, k, o);
        if (n > MAX_CELLS) { o.Append(",\"n\":").Append(n).Append(",\"fill\":"); Quote(o, fill); }
        o.Append('}');
    }
    static void Table(Seq r, StringBuilder o) {
        int n = r.Count, look = n <= MAX_CELLS ? n : n < LOOK_ROWS ? n : LOOK_ROWS, wide = 0;
        string fill = "";
        var rows = new string[look];
        for (int i = 0; i < look; i++) {
            var row = r[i];
            var b = new StringBuilder();
            if (AsSeq(row) is Seq q) {
                int m = q.Count, k = m;
                if (m > MAX_CELLS) {
                    // Rows share one filling, taken from the first, so that they can be compared.
                    int most = m < LOOK_ROWS ? m : LOOK_ROWS;
                    if (wide == 0) fill = Cell(q[most - 1]);
                    wide = Math.Max(wide, m);
                    k = Trimmed(q, most, fill);
                    if (k > MAX_CELLS) { Big(o, n); return; }
                }
                Run(q, k, b);
            } else if (row is IEnumerable e && Known(row)) {
                if (Count(row) > MAX_CELLS) { Big(o, n); return; }
                var items = e.Cast<object?>().ToArray();
                Run(new ListSeq(items), items.Length, b);
            } else b.Append("[]");
            rows[i] = b.ToString();
        }
        int kk = look;
        string same = look > 0 ? rows[look - 1] : "[]";
        if (n > MAX_CELLS) while (kk > 0 && rows[kk - 1] == same) kk--;
        if (kk > MAX_CELLS) { Big(o, n); return; }
        o.Append("{\"t\":\"rows\",\"v\":[");
        for (int i = 0; i < kk; i++) { if (i > 0) o.Append(','); o.Append(rows[i]); }
        o.Append(']');
        if (n > MAX_CELLS) o.Append(",\"n\":").Append(n).Append(",\"row\":").Append(same);
        if (wide > 0) { o.Append(",\"wide\":").Append(wide).Append(",\"fill\":"); Quote(o, fill); }
        o.Append('}');
    }
    /** Containers without places, in the order they give. */
    static void Plain(string kind, IEnumerable items, int count, StringBuilder o, string more = "") {
        if (count > MAX_CELLS) { Big(o, count); return; }
        o.Append("{\"t\":\"").Append(kind).Append("\",\"v\":[");
        int i = 0;
        foreach (var x in items) { if (i++ > 0) o.Append(','); Quote(o, Cell(x)); }
        o.Append(']').Append(more).Append('}');
    }
    /** The red-black tree a SortedSet keeps its values in: for each value in order, its children's places, and whether it is red. */
    static string Shape(object set) {
        try {
            var root = Get(set, "root") ?? Get(set, "_root");
            if (root == null) return "";
            var at = new List<object>();
            void Walk(object? n) { if (n == null) return; Walk(Get(n, "Left")); at.Add(n); Walk(Get(n, "Right")); }
            Walk(root);
            int Place(object? n) { if (n == null) return -1; for (int i = 0; i < at.Count; i++) if (ReferenceEquals(at[i], n)) return i; return -1; }
            var s = new StringBuilder(",\"rb\":{\"root\":").Append(Place(root)).Append(",\"l\":[");
            s.Append(string.Join(",", at.Select(n => Place(Get(n, "Left"))))).Append("],\"r\":[");
            s.Append(string.Join(",", at.Select(n => Place(Get(n, "Right"))))).Append("],\"red\":\"");
            foreach (var n in at) s.Append(Get(n, "Color")?.ToString() == "Red" ? '1' : '0');
            return s.Append("\"}").ToString();
        } catch { return ""; }
    }

    static bool Show(object? x, StringBuilder o) {
        switch (x) {
            case null: o.Append("{\"t\":\"scalar\",\"v\":\"null\"}"); return true;
            case string s:
                o.Append("{\"t\":\"scalar\",\"v\":"); Quote(o, Cut(s));
                if (s.Length > 0 && s.Length <= MAX_CELLS) { o.Append(",\"chars\":["); for (int i = 0; i < s.Length; i++) { if (i > 0) o.Append(','); Quote(o, s[i].ToString()); } o.Append(']'); }
                o.Append('}');
                return true;
            case Array { Rank: 2 } grid: Table(new Rows2(grid), o); return true;
            case Array { Rank: > 2 }: return false;
            case IDictionary d: {
                if (d.Count > MAX_CELLS) { Big(o, d.Count); return true; }
                o.Append("{\"t\":\"dict\",\"v\":[");
                bool first = true;
                foreach (DictionaryEntry e in d) {
                    o.Append(first ? "[" : ",["); first = false;
                    Quote(o, Cell(e.Key)); o.Append(',');
                    var v = new StringBuilder();
                    if (!Brief(e.Value, v)) v.Clear().Append('…');
                    Quote(o, Cut(v.ToString())); o.Append(']');
                }
                o.Append("]}");
                return true;
            }
        }
        var g = Generic(x);
        if (x is Array || (x is IList && g != null)) {
            var seq = AsSeq(x)!;
            var elem = x is Array a ? a.GetType().GetElementType() : x.GetType().GetGenericArguments()[0];
            if (elem == typeof(object) && seq.Count > 0) elem = seq[0]?.GetType();
            if (elem != null && typeof(IDictionary).IsAssignableFrom(elem)) return false;
            if (RowType(elem)) { Table(seq, o); return true; }
            if (seq.Count > 0 && !Brief(seq[0], new StringBuilder())) return false;
            Indexed("list", seq, o);
            return true;
        }
        if (g == typeof(Queue<>) || g == typeof(LinkedList<>)) { Plain("queue", (IEnumerable)x, Count(x), o); return true; }
        if (g == typeof(Stack<>)) { var items = ((IEnumerable)x).Cast<object?>().Reverse().ToArray(); Plain("queue", items, items.Length, o); return true; }
        if (g == typeof(HashSet<>)) { Plain("set", (IEnumerable)x, Count(x), o); return true; }
        if (g == typeof(SortedSet<>)) { int n = Count(x); Plain("set", (IEnumerable)x, n, o, ",\"sorted\":true" + (n <= MAX_CELLS ? Shape(x) : "")); return true; }
        if (g == typeof(PriorityQueue<,>)) {
            // As it is kept: a heap with four children to a place, in an array, the top first.
            int n = Get(x, "_size") is int k ? k : Count(x);
            if (n > MAX_CELLS) { Big(o, n); return true; }
            var nodes = Get(x, "_nodes") as Array;
            if (nodes == null) return false;
            var cells = new List<string>();
            for (int i = 0; i < n; i++) {
                var pair = (ITuple)nodes.GetValue(i)!;
                cells.Add(Equals(pair[0], pair[1]) ? Cell(pair[0]) : Cut("(" + Cell(pair[0]) + ", " + Cell(pair[1]) + ")"));
            }
            var cmp = Get(x, "_comparer");
            var types = x.GetType().GetGenericArguments();
            bool least = cmp == null || cmp == typeof(Comparer<>).MakeGenericType(types[1]).GetProperty("Default")!.GetValue(null);
            o.Append("{\"t\":\"heap\",\"v\":[");
            for (int i = 0; i < cells.Count; i++) { if (i > 0) o.Append(','); Quote(o, cells[i]); }
            o.Append("],\"ary\":4").Append(least ? ",\"min\":true" : "").Append('}');
            return true;
        }
        if (x is Delegate || x is IEnumerable && !Known(x)) return false;
        var b = new StringBuilder();
        if (!Brief(x, b)) return false;
        o.Append("{\"t\":\"scalar\",\"v\":"); Quote(o, Cut(b.ToString())); o.Append('}');
        return true;
    }

    /** A variable, or for an object of the program's own, each of its fields. */
    static void Write(StringBuilder s, string name, object? value, int depth, ref bool first) {
        if (value != null && Mine(value.GetType()) && !Printed(value.GetType()) && depth < 2) {
            foreach (var (n, f) in Fields(value.GetType())) Write(s, name + "." + n, f.GetValue(value), depth + 1, ref first);
            return;
        }
        int before = s.Length;
        if (!first) s.Append(',');
        Quote(s, name);
        s.Append(':');
        bool ok;
        try { ok = Show(value, s); } catch { ok = false; }
        if (ok) first = false; else s.Length = before;
    }
}
