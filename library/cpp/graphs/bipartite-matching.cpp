// Bipartite matching (Hopcroft-Karp)
// Largest matching in O(m sqrt n). g[u] lists the right nodes that left node u may take.
// Returns, for every left node, its partner on the right, or -1.
vector<int> matching(const vector<vector<int>>& g, int right) {
    int n = g.size();
    vector<int> l(n, -1), r(right, -1), d(n);
    auto dfs = [&](auto& self, int u) -> bool {
        for (int v : g[u]) if (r[v] < 0 || (d[r[v]] == d[u] + 1 && self(self, r[v]))) { l[u] = v, r[v] = u; return true; }
        d[u] = -1;
        return false;
    };
    for (bool found = true; found;) {
        found = false;
        vector<int> q;
        for (int u = 0; u < n; u++) { d[u] = -1; if (l[u] < 0) d[u] = 0, q.push_back(u); }
        for (int i = 0; i < (int)q.size(); i++)
            for (int v : g[q[i]]) if (r[v] >= 0 && d[r[v]] < 0) d[r[v]] = d[q[i]] + 1, q.push_back(r[v]);
        for (int u = 0; u < n; u++) if (l[u] < 0 && dfs(dfs, u)) found = true;
    }
    return l;
}
