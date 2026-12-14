// Bridges and cut nodes
// Edges and nodes whose removal disconnects an undirected graph, O(n + m). Handles repeated edges.
// g[u] holds {v, edge id}, with the same id in both directions.
struct Bridges {
    const vector<vector<pair<int, int>>>& g;
    vector<int> at, low, bridges;
    vector<bool> cut;
    int timer = 0;
    Bridges(const vector<vector<pair<int, int>>>& g) : g(g), at(g.size(), -1), low(g.size()), cut(g.size()) {
        for (int u = 0; u < (int)g.size(); u++) if (at[u] < 0) dfs(u, -1);
    }
    void dfs(int u, int from) {
        at[u] = low[u] = timer++;
        int kids = 0;
        for (auto [v, id] : g[u]) {
            if (id == from) continue;
            if (at[v] >= 0) { low[u] = min(low[u], at[v]); continue; }
            dfs(v, id), kids++;
            low[u] = min(low[u], low[v]);
            if (low[v] > at[u]) bridges.push_back(id);
            if (from >= 0 && low[v] >= at[u]) cut[u] = true;
        }
        if (from < 0 && kids > 1) cut[u] = true;
    }
};
