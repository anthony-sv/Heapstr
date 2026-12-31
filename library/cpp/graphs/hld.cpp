// Heavy-light decomposition
// Lays the tree out so that any path is O(log n) ranges and any subtree is one range.
// path(a, b, f) calls f(l, r) for ranges [l, r) of positions. at[u] is the position of u.
struct HLD {
    vector<vector<int>> g;
    vector<int> par, size, dep, head, at;
    int timer = 0;
    HLD(const vector<vector<int>>& tree, int root = 0) : g(tree), par(g.size(), -1), size(g.size(), 1), dep(g.size()), head(g.size(), root), at(g.size()) {
        measure(root), place(root);
    }
    void measure(int u) {
        if (par[u] >= 0) g[u].erase(find(g[u].begin(), g[u].end(), par[u]));
        for (int& v : g[u]) {
            par[v] = u, dep[v] = dep[u] + 1;
            measure(v);
            size[u] += size[v];
            if (size[v] > size[g[u][0]]) swap(v, g[u][0]);
        }
    }
    void place(int u) {
        at[u] = timer++;
        for (int v : g[u]) head[v] = v == g[u][0] ? head[u] : v, place(v);
    }
    int lca(int a, int b) const {
        for (; head[a] != head[b]; b = par[head[b]]) if (dep[head[a]] > dep[head[b]]) swap(a, b);
        return dep[a] < dep[b] ? a : b;
    }
    /** With edges = true the top node is left out, for values that live on edges (kept at the lower end). */
    template <class F> void path(int a, int b, F f, bool edges = false) const {
        for (; head[a] != head[b]; b = par[head[b]]) {
            if (dep[head[a]] > dep[head[b]]) swap(a, b);
            f(at[head[b]], at[b] + 1);
        }
        if (dep[a] > dep[b]) swap(a, b);
        if (at[a] + edges < at[b] + 1) f(at[a] + edges, at[b] + 1);
    }
    template <class F> void subtree(int u, F f) const { f(at[u], at[u] + size[u]); }
};
