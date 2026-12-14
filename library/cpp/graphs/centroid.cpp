// Centroid decomposition
// Visits every centroid once. f(c, gone) sees centroid c with its part of the tree: skip nodes where gone[v].
// Each node is seen O(log n) times, so linear work per centroid gives O(n log n) in total.
template <class F> void centroids(const vector<vector<int>>& g, F f) {
    vector<int> size(g.size());
    vector<bool> gone(g.size());
    auto measure = [&](auto& self, int u, int p) -> int {
        size[u] = 1;
        for (int v : g[u]) if (v != p && !gone[v]) size[u] += self(self, v, u);
        return size[u];
    };
    auto solve = [&](auto& self, int u) -> void {
        int all = measure(measure, u, -1), p = -1;
        for (bool moved = true; moved;) {
            moved = false;
            for (int v : g[u]) if (v != p && !gone[v] && 2 * size[v] > all) { p = u, u = v, moved = true; break; }
        }
        f(u, gone);
        gone[u] = true;
        for (int v : g[u]) if (!gone[v]) self(self, v);
    };
    if (!g.empty()) solve(solve, 0);
}
