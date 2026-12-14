// Lowest common ancestor
// O(1) per query after O(n log n) setup, by a sparse table over the visiting order.
struct LCA {
    vector<int> at, dep;
    vector<vector<int>> t; // by visiting time, the parent with the smallest time
    LCA(const vector<vector<int>>& g, int root = 0) : at(g.size()), dep(g.size()), t(1) {
        int timer = 0;
        auto dfs = [&](auto& self, int u, int p) -> void {
            at[u] = timer++;
            t[0].push_back(p);
            for (int v : g[u]) if (v != p) dep[v] = dep[u] + 1, self(self, v, u);
        };
        dfs(dfs, root, root);
        for (int k = 1; 1 << k <= (int)t[0].size(); k++)
            for (int i = 0; i + (1 << k) <= (int)t[0].size(); i++) {
                if (!i) t.emplace_back();
                t[k].push_back(up(t[k - 1][i], t[k - 1][i + (1 << (k - 1))]));
            }
    }
    int up(int a, int b) const { return at[a] < at[b] ? a : b; }
    int get(int a, int b) const {
        if (a == b) return a;
        int l = min(at[a], at[b]) + 1, r = max(at[a], at[b]) + 1, k = __lg(r - l);
        return up(t[k][l], t[k][r - (1 << k)]);
    }
    int dist(int a, int b) const { return dep[a] + dep[b] - 2 * dep[get(a, b)]; }
};
