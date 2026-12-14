// 2-SAT
// Finds values so that every "a or b" holds, in O(n + m). Write ~a for "not a".
// solve() returns whether it's possible, and value has the answer.
// needs: graphs/scc
struct TwoSat {
    int n;
    vector<vector<int>> g;
    vector<bool> value;
    TwoSat(int n) : n(n), g(2 * n), value(n) {}
    int node(int a) { return a >= 0 ? 2 * a : 2 * ~a + 1; }
    void either(int a, int b) { g[node(a) ^ 1].push_back(node(b)), g[node(b) ^ 1].push_back(node(a)); }
    void implies(int a, int b) { either(~a, b); }
    void must(int a) { either(a, a); }
    bool solve() {
        SCC s(g);
        for (int i = 0; i < n; i++) {
            if (s.comp[2 * i] == s.comp[2 * i + 1]) return false;
            value[i] = s.comp[2 * i] < s.comp[2 * i + 1];
        }
        return true;
    }
};
