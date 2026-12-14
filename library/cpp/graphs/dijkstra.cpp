// Dijkstra
// Shortest paths from one node with weights of 0 or more, O(m log n). g[u] holds {v, weight}.
// Unreachable nodes get -1.
vector<long long> dijkstra(const vector<vector<pair<int, long long>>>& g, int s) {
    vector<long long> d(g.size(), -1);
    priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> q;
    q.push({0, s});
    while (!q.empty()) {
        auto [x, u] = q.top();
        q.pop();
        if (d[u] != -1) continue;
        d[u] = x;
        for (auto [v, w] : g[u]) if (d[v] == -1) q.push({x + w, v});
    }
    return d;
}
