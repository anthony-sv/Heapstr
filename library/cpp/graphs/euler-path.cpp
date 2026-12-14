// Euler path
// A walk that uses every edge once, O(n + m). g[u] holds {v, edge id}. Returns the nodes in order,
// or nothing when there is no such walk from `start`. For undirected graphs give both directions the same id.
vector<int> eulerPath(const vector<vector<pair<int, int>>>& g, int edges, int start) {
    vector<int> it(g.size()), out;
    vector<bool> used(edges);
    vector<pair<int, int>> st{{start, -1}}, done;
    while (!st.empty()) {
        auto [u, from] = st.back();
        while (it[u] < (int)g[u].size() && used[g[u][it[u]].second]) it[u]++;
        if (it[u] == (int)g[u].size()) { done.push_back({u, from}); st.pop_back(); continue; }
        auto [v, id] = g[u][it[u]++];
        used[id] = true;
        st.push_back({v, u});
    }
    if ((int)done.size() != edges + 1) return {};
    reverse(done.begin(), done.end());
    for (int i = 0; i < (int)done.size(); i++) {
        if (i && done[i].second != done[i - 1].first) return {};
        out.push_back(done[i].first);
    }
    return out;
}
