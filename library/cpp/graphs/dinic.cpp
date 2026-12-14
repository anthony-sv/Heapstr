// Maximum flow (Dinic)
// O(n^2 m) at worst, far faster in practice, and O(m sqrt n) for bipartite matching.
// After flow(s, t), side(u) tells whether u is on the source side of a minimum cut.
struct Dinic {
    struct Edge { int to; long long cap, flow = 0; };
    vector<Edge> e; // edge i and its reverse i ^ 1
    vector<vector<int>> g;
    vector<int> level, it;
    Dinic(int n) : g(n), level(n), it(n) {}
    int add(int u, int v, long long cap, long long back = 0) {
        g[u].push_back(e.size()), e.push_back({v, cap});
        g[v].push_back(e.size()), e.push_back({u, back});
        return e.size() - 2;
    }
    bool bfs(int s, int t) {
        fill(level.begin(), level.end(), -1);
        vector<int> q{s};
        level[s] = 0;
        for (int i = 0; i < (int)q.size(); i++)
            for (int id : g[q[i]])
                if (e[id].flow < e[id].cap && level[e[id].to] < 0) level[e[id].to] = level[q[i]] + 1, q.push_back(e[id].to);
        return level[t] >= 0;
    }
    long long dfs(int u, int t, long long room) {
        if (u == t || !room) return room;
        long long sent = 0;
        for (int& i = it[u]; i < (int)g[u].size(); i++) {
            int id = g[u][i], v = e[id].to;
            if (level[v] != level[u] + 1) continue;
            long long x = dfs(v, t, min(room - sent, e[id].cap - e[id].flow));
            e[id].flow += x, e[id ^ 1].flow -= x, sent += x;
            if (sent == room) break;
        }
        return sent;
    }
    long long flow(int s, int t) {
        long long all = 0;
        while (bfs(s, t)) fill(it.begin(), it.end(), 0), all += dfs(s, t, LLONG_MAX);
        return all;
    }
    bool side(int u) const { return level[u] >= 0; }
};
