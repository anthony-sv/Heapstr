// Heapstr's C# recorder, part one: makes a copy of a program with calls added that write down its variables before
// every line, and compiles it. Recorder.cs is the other half, compiled in with it. Calls only ever go between the
// program's own words on the same line, so line numbers stay the same. record.ts runs this with a job on stdin:
// { code, usings, recorder, refs, out, skip, quiet, fold } and reads one JSON answer from stdout. skip names functions to run
// without stepping inside, and quiet the lines to run in one step; with fold, each loop is recorded for that many rounds and the rest of it runs unrecorded.

using System.Collections.Immutable;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.CodeAnalysis;
using Microsoft.CodeAnalysis.CSharp;
using Microsoft.CodeAnalysis.CSharp.Syntax;
using Microsoft.CodeAnalysis.Emit;
using Microsoft.CodeAnalysis.Text;

static class Tool {
    static int Main() {
        Console.OutputEncoding = new UTF8Encoding(false);
        var job = JsonNode.Parse(new StreamReader(Console.OpenStandardInput(), new UTF8Encoding(false)).ReadToEnd())!;
        JsonObject answer;
        try { answer = Run(job); } catch (Exception e) { answer = new JsonObject { ["ok"] = false, ["internal"] = e.ToString() }; }
        Console.Out.Write(answer.ToJsonString());
        return 0;
    }

    static readonly CSharpParseOptions Parse = new(LanguageVersion.Preview);

    static JsonObject Run(JsonNode job) {
        string code = (string)job["code"]!, outPath = (string)job["out"]!;
        var refs = job["refs"]!.AsArray().Select(r => MetadataReference.CreateFromFile((string)r!)).ToList();
        var usings = CSharpSyntaxTree.ParseText((string)job["usings"]!, Parse, "usings.cs", Encoding.UTF8);
        int fold = (int?)job["fold"] ?? 0;
        var skipped = (job["skip"]?.AsArray() ?? []).Select(n => (string)n!).Where(n => SyntaxFacts.IsValidIdentifier(n)).ToList();
        var options = new CSharpCompilationOptions(OutputKind.ConsoleApplication, optimizationLevel: OptimizationLevel.Debug, allowUnsafe: true, nullableContextOptions: NullableContextOptions.Disable);

        var tree = CSharpSyntaxTree.ParseText(code, Parse, "main.cs", Encoding.UTF8);
        var own = CSharpCompilation.Create("main", [tree, usings], refs, options);
        var wrong = own.GetDiagnostics().FirstOrDefault(d => d.Severity == DiagnosticSeverity.Error);
        if (wrong != null) {
            var at = wrong.Location.IsInSource ? wrong.Location.GetLineSpan().StartLinePosition.Line + 1 : (int?)null;
            return new JsonObject { ["ok"] = false, ["line"] = at, ["text"] = $"It doesn't compile: {wrong.GetMessage()}" };
        }

        var made = new Copy(tree, own.GetSemanticModel(tree), own);
        made.Build();
        // The recorder learns where the loops are, how many rounds of each to record, and what to skip.
        var loops = fold > 0 ? made.Loops.OrderBy(l => l.from).ThenByDescending(l => l.to).SelectMany(l => new[] { l.from, l.to, l.check }) : [];
        var recorderText = ((string)job["recorder"]!).Replace("/*LOOPS*/", string.Join(", ", loops)).Replace("/*FOLD*/0", fold.ToString())
            .Replace("/*SKIP*/", string.Join(", ", skipped.Select(n => $"\"{n}\"")))
            .Replace("/*QUIET*/", string.Join(", ", (job["quiet"]?.AsArray() ?? []).SelectMany(q => q!.AsArray()).Select(n => (int)n!)));
        var recorder = CSharpSyntaxTree.ParseText(recorderText, Parse, "recorder.cs", Encoding.UTF8);
        var skip = new HashSet<int>();
        for (int round = 0; round < 6; round++) {
            var copy = CSharpSyntaxTree.ParseText(made.Text(skip), Parse, "main.cs", Encoding.UTF8);
            var all = CSharpCompilation.Create("main", [copy, usings, recorder], refs, options);
            using var pe = new MemoryStream();
            var r = all.Emit(pe, options: new EmitOptions(debugInformationFormat: DebugInformationFormat.Embedded));
            if (r.Success) {
                File.WriteAllBytes(outPath, pe.ToArray());
                var pointers = new JsonArray();
                foreach (var (list, index, axis) in made.Pointers) pointers.Add(new JsonArray(list, index, axis));
                var reads = new JsonArray();
                foreach (var l in made.Reads.Order()) reads.Add(l);
                return new JsonObject { ["ok"] = true, ["pointers"] = pointers, ["reads"] = reads, ["skipped"] = skip.Count };
            }
            var errors = r.Diagnostics.Where(d => d.Severity == DiagnosticSeverity.Error).ToList();
            var bad = errors.Where(d => d.Location.IsInSource && d.Location.SourceTree == copy).Select(d => d.Location.GetLineSpan().StartLinePosition.Line + 1).Where(l => !skip.Contains(l)).ToHashSet();
            if (bad.Count == 0) return new JsonObject { ["ok"] = false, ["internal"] = string.Join("\n", errors.Take(5).Select(d => d.ToString())) };
            skip.UnionWith(bad);
        }
        return new JsonObject { ["ok"] = false, ["internal"] = "Too many rounds" };
    }
}

/** The copy being made: what to add where, kept apart until the end so that lines the compiler objects to can go without. */
sealed class Copy(SyntaxTree tree, SemanticModel model, CSharpCompilation comp) {
    const string R = "global::heapstr_R.";
    readonly string src = tree.GetText().ToString();
    /** Group -1 is never dropped: braces around a single statement are harmless on their own. */
    readonly List<(int at, int pri, int order, int group, string text)> edits = [];
    readonly Dictionary<int, HashSet<int>> lines = [];
    int groups, order;
    public readonly List<(string, string, int)> Pointers = [];
    public readonly HashSet<int> Reads = [];
    /** Each loop that is recorded: its first and last line, and the line of its check. */
    public readonly List<(int from, int to, int check)> Loops = [];
    readonly HashSet<SyntaxNode> helpers = [];
    readonly HashSet<SyntaxNode> wrapped = [];

    int Line(int pos) => tree.GetLineSpan(new TextSpan(pos, 0)).StartLinePosition.Line + 1;
    int Group() => groups++;
    void Put(int group, int at, string text, int pri = 1) {
        edits.Add((at, pri, order++, group, text));
        if (group >= 0) (lines.TryGetValue(group, out var s) ? s : lines[group] = []).Add(Line(at));
    }

    public string Text(HashSet<int> skip) {
        var dropped = lines.Where(g => g.Value.Overlaps(skip)).Select(g => g.Key).ToHashSet();
        var sb = new StringBuilder();
        int from = 0;
        foreach (var e in edits.Where(e => !dropped.Contains(e.group)).OrderBy(e => e.at).ThenBy(e => e.pri).ThenBy(e => e.order)) {
            sb.Append(src, from, e.at - from).Append(e.text);
            from = e.at;
        }
        return sb.Append(src, from, src.Length - from).ToString();
    }

    public void Build() {
        var root = tree.GetRoot();
        FindReads(root);
        FindPointers(root);
        // Small functions that read the input are part of reading it, not of the solution.
        foreach (var f in root.DescendantNodes().Where(IsFunction)) {
            var body = BodyOf(f);
            if (body == null) continue;
            bool small = body is ArrowExpressionClauseSyntax || (body is BlockSyntax b && b.Statements.Count <= 2);
            if (small && body.DescendantNodes().Any(n => n is InvocationExpressionSyntax i && ReadsDirectly(i))) helpers.Add(f);
        }
        foreach (var s in root.DescendantNodes().OfType<StatementSyntax>()) Step(s);
        foreach (var s in root.DescendantNodes().OfType<StatementSyntax>()) Loop(s);
        foreach (var f in root.DescendantNodes().Where(IsFunction)) Frame(f);
        End(root);
    }

    // ---- where things are ----

    static bool IsFunction(SyntaxNode n) => n is MethodDeclarationSyntax or LocalFunctionStatementSyntax or ConstructorDeclarationSyntax;
    static SyntaxNode? BodyOf(SyntaxNode f) => f switch {
        MethodDeclarationSyntax m => (SyntaxNode?)m.Body ?? m.ExpressionBody,
        LocalFunctionStatementSyntax l => (SyntaxNode?)l.Body ?? l.ExpressionBody,
        ConstructorDeclarationSyntax c => (SyntaxNode?)c.Body ?? c.ExpressionBody,
        _ => null,
    };
    bool InHelper(SyntaxNode n) => n.Ancestors().Any(helpers.Contains);
    static bool Nested(ISymbol s) => s is IMethodSymbol { MethodKind: MethodKind.LambdaMethod or MethodKind.LocalFunction };

    // ---- what can be written down at a place ----

    static bool Drawable(ITypeSymbol? t) => t != null && t is not IErrorTypeSymbol && !t.IsRefLikeType && t.TypeKind is not (TypeKind.Pointer or TypeKind.FunctionPointer or TypeKind.Delegate);
    static string Name(string n) => SyntaxFacts.GetKeywordKind(n) != SyntaxKind.None ? "@" + n : n;

    /** The variables to pass at `at`: those that can be seen there and certainly hold something. Null when it can't be told. */
    string? Vars(int at, ImmutableArray<ISymbol>? assigned, SyntaxNode? without = null) {
        if (assigned == null) return null;
        var sure = assigned.Value.ToHashSet(SymbolEqualityComparer.Default);
        var here = model.GetEnclosingSymbol(at);
        // The function the place is in, through lambdas and local functions, and whether one of them is static.
        var member = here;
        bool crossed = false, still = false;
        while (member != null && Nested(member)) { crossed = true; still |= member.IsStatic; member = member.ContainingSymbol; }
        var outerFn = OutermostNested(at);
        var picked = new List<ISymbol>();
        foreach (var s in model.LookupSymbols(at)) {
            switch (s) {
                case ILocalSymbol l:
                    if (l.IsConst || l.IsRef || !Drawable(l.Type)) continue;
                    if (without != null && l.DeclaringSyntaxReferences.Any(r => without.Span.Contains(r.Span))) continue;
                    if (Reach(l, here, outerFn) is var r1 && (r1 == Seen.No || (r1 == Seen.Own && !sure.Contains(l)))) continue;
                    picked.Add(l);
                    break;
                case IParameterSymbol p:
                    if (p.IsThis || p.IsDiscard || !Drawable(p.Type)) continue;
                    if (p.IsImplicitlyDeclared || (p.Name == "args" && SymbolEqualityComparer.Default.Equals(p.ContainingSymbol, comp.GetEntryPoint(default)))) continue;
                    if (Reach(p, here, outerFn) is var r2 && (r2 == Seen.No || (r2 == Seen.Own && p.RefKind == RefKind.Out && !sure.Contains(p)))) continue;
                    picked.Add(p);
                    break;
                case IFieldSymbol f:
                    if (f.IsConst || f.IsImplicitlyDeclared || !f.Locations.Any(x => x.IsInSource) || !Drawable(f.Type)) continue;
                    if (!f.IsStatic && (member == null || member.IsStatic || still || (crossed && f.ContainingType.IsValueType))) continue;
                    picked.Add(f);
                    break;
            }
        }
        int Order(ISymbol s) => s switch { IFieldSymbol { IsStatic: true } => 0, IFieldSymbol => 1, IParameterSymbol => 2, _ => 3 };
        int Where(ISymbol s) => s.Locations.FirstOrDefault()?.SourceSpan.Start ?? 0;
        var list = picked.OrderBy(Order).ThenBy(Where).ToList();
        if (list.Count == 0) return "\"\"";
        return "\"" + string.Join(",", list.Select(s => s.Name)) + "\", " + string.Join(", ", list.Select(s => Name(s.Name)));
    }

    /** The lambda or local function nearest the outside that `at` is in, if any. */
    SyntaxNode? OutermostNested(int at) {
        var token = tree.GetRoot().FindToken(at);
        return token.Parent?.AncestorsAndSelf().LastOrDefault(n => n is LocalFunctionStatementSyntax or AnonymousFunctionExpressionSyntax);
    }

    enum Seen { No, Own, Read }
    /**
     * Whether a variable can be named here. Its own function's variables can, once assigned (Own). One from outside a
     * lambda or local function only if that function already reads it (Read): reading anything more would have to be
     * assigned wherever the function is called, which the program may not do. Refs can't be taken inside at all.
     */
    Seen Reach(ISymbol v, ISymbol? here, SyntaxNode? outerFn) {
        var owner = v.ContainingSymbol;
        if (SymbolEqualityComparer.Default.Equals(owner, here)) return Seen.Own;
        for (var s = here; s != null && Nested(s); s = s.ContainingSymbol) {
            if (s.IsStatic) return Seen.No;
            if (SymbolEqualityComparer.Default.Equals(s.ContainingSymbol, owner)) break;
        }
        if (v is IParameterSymbol { RefKind: not RefKind.None }) return Seen.No;
        if (outerFn == null) return Seen.Own;
        return ReadIn(outerFn).Contains(v) ? Seen.Read : Seen.No;
    }
    readonly Dictionary<SyntaxNode, HashSet<ISymbol>> reads = [];
    /** What a lambda or local function reads, its own variables included. */
    HashSet<ISymbol> ReadIn(SyntaxNode fn) {
        if (reads.TryGetValue(fn, out var known)) return known;
        var set = new HashSet<ISymbol>(SymbolEqualityComparer.Default);
        try {
            SyntaxNode? body = fn switch { LocalFunctionStatementSyntax l => (SyntaxNode?)l.Body ?? l.ExpressionBody?.Expression, AnonymousFunctionExpressionSyntax a => a.Body, _ => null };
            var flow = body switch { BlockSyntax b => model.AnalyzeDataFlow(b), ExpressionSyntax e => model.AnalyzeDataFlow(e), _ => null };
            if (flow is { Succeeded: true }) set.UnionWith(flow.ReadInside);
        } catch { }
        return reads[fn] = set;
    }

    static ImmutableArray<ISymbol>? Flow(DataFlowAnalysis? f) => f is { Succeeded: true } ? f.DefinitelyAssignedOnEntry : null;
    ImmutableArray<ISymbol>? FlowOf(StatementSyntax s) { try { return Flow(model.AnalyzeDataFlow(s)); } catch { return null; } }
    ImmutableArray<ISymbol>? FlowOf(ExpressionSyntax e) { try { return Flow(model.AnalyzeDataFlow(e)); } catch { return null; } }
    /** Assigned once the last statement is over. */
    ImmutableArray<ISymbol>? FlowAfter(StatementSyntax last) {
        try { var f = model.AnalyzeDataFlow(last); return f.Succeeded ? f.DefinitelyAssignedOnExit : null; } catch { return null; }
    }

    // ---- the calls ----

    static bool InList(StatementSyntax s) => s.Parent is BlockSyntax or SwitchSectionSyntax or GlobalStatementSyntax;

    /** Braces around a statement that stands alone, as in `if (x) y++;`, so that a call can go in front of it. */
    void Wrap(StatementSyntax s) {
        if (InList(s) || !wrapped.Add(s)) return;
        Put(-1, s.SpanStart, "{ ", 0);
        Put(-1, s.Span.End, " }", 2);
    }

    void Step(StatementSyntax s) {
        // A while loop's check comes first anyway.
        if (s is BlockSyntax or LocalFunctionStatementSyntax or EmptyStatementSyntax or WhileStatementSyntax || s.Parent is LabeledStatementSyntax || InHelper(s)) return;
        if (!InList(s) && s.Parent is not (IfStatementSyntax or ElseClauseSyntax or WhileStatementSyntax or DoStatementSyntax or ForStatementSyntax or CommonForEachStatementSyntax or UsingStatementSyntax or LockStatementSyntax or FixedStatementSyntax)) return;
        var vars = Vars(s.SpanStart, FlowOf(s));
        if (vars == null) return;
        Wrap(s);
        Put(Group(), s.SpanStart, $"{R}S({Line(s.SpanStart)}, {vars}); ");
    }

    /** A check on the loop's own line every time round: in the condition, or for foreach at the end of each round. */
    void Loop(StatementSyntax s) {
        if (InHelper(s)) return;
        int line = Line(s.SpanStart), last = Line(s.Span.End - 1);
        if (s is WhileStatementSyntax or ForStatementSyntax or CommonForEachStatementSyntax) Loops.Add((line, last, line));
        else if (s is DoStatementSyntax d) Loops.Add((line, last, Line(d.WhileKeyword.SpanStart)));
        switch (s) {
            case WhileStatementSyntax w: Check(w.Condition, line); break;
            case DoStatementSyntax d: Check(d.Condition, Line(d.WhileKeyword.SpanStart)); break;
            case ForStatementSyntax f:
                if (f.Condition != null) Check(f.Condition, line);
                else {
                    var vars = Vars(f.FirstSemicolonToken.Span.End, f.Statement is StatementSyntax b ? FlowOf(b) : null, f.Statement);
                    if (vars != null) Put(Group(), f.FirstSemicolonToken.Span.End, $" {R}S({line}, {vars})");
                }
                break;
            case CommonForEachStatementSyntax e: {
                var body = e.Statement;
                var vars = Vars(body.SpanStart, FlowOf(body), body);
                if (vars == null) break;
                int g = Group();
                var call = $"{R}S({line}, {vars}); ";
                if (body is BlockSyntax block) Put(g, block.CloseBraceToken.SpanStart, " " + call);
                else { Wrap(body); Put(g, body.Span.End, " " + call, 1); }
                // `continue` starts the next round too; `break` and `return` leave without one.
                foreach (var c in body.DescendantNodes().OfType<ContinueStatementSyntax>().Where(c => LoopOf(c) == e)) { Wrap(c); Put(g, c.SpanStart, call); }
                break;
            }
        }
    }
    static SyntaxNode? LoopOf(SyntaxNode n) => n.Ancestors().TakeWhile(a => !IsFunction(a) && a is not AnonymousFunctionExpressionSyntax).FirstOrDefault(a => a is WhileStatementSyntax or DoStatementSyntax or ForStatementSyntax or CommonForEachStatementSyntax);

    void Check(ExpressionSyntax cond, int line) {
        var vars = Vars(cond.SpanStart, FlowOf(cond));
        if (vars == null) return;
        int g = Group();
        Put(g, cond.SpanStart, $"{R}S({line}, {vars}) && (");
        Put(g, cond.Span.End, ")");
    }

    /** Functions show on the call stack while they run, with their arguments. Main doesn't. */
    void Frame(SyntaxNode f) {
        if (helpers.Contains(f) || InHelper(f)) return;
        if (model.GetDeclaredSymbol(f) is not IMethodSymbol m) return;
        if (SymbolEqualityComparer.Default.Equals(m, comp.GetEntryPoint(default))) return;
        if (m.IsAsync || m.ReturnsByRef || m.ReturnsByRefReadonly) return;
        var name = m.MethodKind == MethodKind.Constructor ? m.ContainingType.Name : m.Name;
        // Every argument keeps its place; one that can't be held as an object shows as …
        var args = m.Parameters.Select(p => p.RefKind == RefKind.Out || p.Type.IsRefLikeType || p.Type.TypeKind == TypeKind.Pointer ? $"{R}Gap" : Name(p.Name)).ToList();
        var enter = $"{R}In(\"{name}\"{string.Concat(args.Select(a => ", " + a))})";
        var body = BodyOf(f);
        if (body is BlockSyntax b) {
            if (b.Statements.Any(s => s.DescendantNodesAndSelf().Any(n => n is YieldStatementSyntax))) return;
            int g = Group();
            Put(g, b.OpenBraceToken.Span.End, $" {enter}; try {{");
            Put(g, b.CloseBraceToken.SpanStart, $"}} finally {{ {R}Out(); }} ");
        } else if (body is ArrowExpressionClauseSyntax a && a.Expression is not ThrowExpressionSyntax) {
            var type = m.ReturnsVoid ? model.GetTypeInfo(a.Expression).Type : m.ReturnType;
            if (type == null || type.SpecialType == SpecialType.System_Void || type.IsAnonymousType || type.IsRefLikeType || type.TypeKind == TypeKind.Error) return;
            var vars = Vars(a.Expression.SpanStart, FlowOf(a.Expression)) ?? "\"\"";
            int g = Group();
            Put(g, a.Expression.SpanStart, $"{R}Call<{type.ToDisplayString(SymbolDisplayFormat.FullyQualifiedFormat)}>({enter} && {R}S({Line(a.Expression.SpanStart)}, {vars}), ");
            Put(g, a.Expression.Span.End, ")");
        }
    }

    /** The last step: everything the program still holds when it ends. */
    void End(SyntaxNode root) {
        if (root is CompilationUnitSyntax unit) {
            var run = unit.Members.OfType<GlobalStatementSyntax>().Select(g => g.Statement).Where(s => s is not LocalFunctionStatementSyntax).ToList();
            if (run.Count > 0) {
                var vars = Vars(run[^1].SpanStart, FlowAfter(run[^1]));
                // After any braces that close at the same place.
                if (vars != null) Put(Group(), run[^1].Span.End, $" {R}S(0, {vars});", 3);
                return;
            }
        }
        if (comp.GetEntryPoint(default) is IMethodSymbol main && main.DeclaringSyntaxReferences.FirstOrDefault()?.GetSyntax() is MethodDeclarationSyntax { Body: { } body } && body.SyntaxTree == tree && body.Statements.Count > 0) {
            var vars = Vars(body.Statements[^1].SpanStart, FlowAfter(body.Statements[^1]));
            if (vars != null) Put(Group(), body.CloseBraceToken.SpanStart, $"{R}S(0, {vars}); ");
        }
    }

    // ---- what the drawing needs to know ----

    bool ReadsDirectly(InvocationExpressionSyntax i) {
        if (model.GetSymbolInfo(i).Symbol is not IMethodSymbol m) return false;
        var type = m.ContainingType?.ToDisplayString();
        if (type == "System.Console") return m.Name.StartsWith("Read") || m.Name == "OpenStandardInput";
        if (!m.Name.StartsWith("Read")) return false;
        for (var t = m.ContainingType; t != null; t = t.BaseType) if (t.ToDisplayString() is "System.IO.TextReader" or "System.IO.Stream") return true;
        return false;
    }

    /** Lines that read input: from the console or a reader, or by calling a function of the program's own that does. */
    void FindReads(SyntaxNode root) {
        var readers = new HashSet<ISymbol>(SymbolEqualityComparer.Default);
        var calls = root.DescendantNodes().OfType<InvocationExpressionSyntax>().ToList();
        bool IsRead(InvocationExpressionSyntax i) => ReadsDirectly(i) || (model.GetSymbolInfo(i).Symbol is IMethodSymbol m && readers.Contains(m.OriginalDefinition));
        for (bool more = true; more;) {
            more = false;
            foreach (var f in root.DescendantNodes().Where(IsFunction)) {
                if (model.GetDeclaredSymbol(f) is not IMethodSymbol m || readers.Contains(m)) continue;
                var body = BodyOf(f);
                if (body != null && body.DescendantNodes().OfType<InvocationExpressionSyntax>().Any(IsRead)) { readers.Add(m); more = true; }
            }
        }
        foreach (var i in calls) if (IsRead(i)) Mark(i);
        foreach (var a in root.DescendantNodes().OfType<MemberAccessExpressionSyntax>())
            if (a.Name.Identifier.ValueText == "In" && model.GetSymbolInfo(a).Symbol is IPropertySymbol { ContainingType: var t } && t.ToDisplayString() == "System.Console") Mark(a);
        void Mark(SyntaxNode n) { if (!InHelper(n) && !helpers.Contains(n)) Reads.Add(Line(n.SpanStart)); }
    }

    /** Index variables: `i` in `a[i]`, `j` in `a[i][j]` or `a[i, j]`, so they can point into their arrays. */
    void FindPointers(SyntaxNode root) {
        static string? Index(ArgumentSyntax a) => a.Expression switch {
            IdentifierNameSyntax n => n.Identifier.ValueText,
            PostfixUnaryExpressionSyntax { Operand: IdentifierNameSyntax n } => n.Identifier.ValueText,
            PrefixUnaryExpressionSyntax { Operand: IdentifierNameSyntax n } p when !p.IsKind(SyntaxKind.IndexExpression) => n.Identifier.ValueText,
            _ => null,
        };
        string? Base(ExpressionSyntax e) {
            var t = e.ToString();
            if (t.StartsWith("this.")) t = t[5..];
            return System.Text.RegularExpressions.Regex.IsMatch(t, @"^[A-Za-z_][\w.]*$") ? t : null;
        }
        void Add(string list, string index, int axis) { if (!Pointers.Contains((list, index, axis))) Pointers.Add((list, index, axis)); }
        foreach (var e in root.DescendantNodes().OfType<ElementAccessExpressionSyntax>()) {
            var args = e.ArgumentList.Arguments;
            if (e.Expression is ElementAccessExpressionSyntax inner && args.Count == 1) {
                var b = Base(inner.Expression);
                var j = Index(args[0]);
                if (b != null && j != null) Add(b, j, 1);
            } else {
                var b = Base(e.Expression);
                if (b == null) continue;
                for (int k = 0; k < args.Count && k < 2; k++) { var i = Index(args[k]); if (i != null) Add(b, i, k); }
            }
        }
    }
}
