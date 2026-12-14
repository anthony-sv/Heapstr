// Minimum cost flow
// Cheapest way to send up to `limit` units. O(flow * m log n). Costs may be negative, but not in a cycle.
// Returns {flow, cost}. For the cheapest flow of any size, stop when a path costs 0 or more.
struct MinCostFlow {
    struct Edge { int to; long long cap, cost, flow = 0; };
    vector<Edge> e;
    vector<vector<int>> g;
    MinCostFlow(int n) : g(n) {}
    int add(int u, int v, long long cap, long long cost) {
        g[u].push_back(e.size()), e.push_back({v, cap, cost});
        g[v].push_back(e.size()), e.push_back({u, 0, -cost});
        return e.size() - 2;
    }
    pair<long long, long long> flow(int s, int t, long long limit = LLONG_MAX) {
        const long long INF = 4e18;
        int n = g.size();
        long long sent = 0, cost = 0;
        vector<long long> h(n, INF), d(n);
        vector<int> from(n);
        h[s] = 0;
        // Bellman-Ford with a queue, for negative costs.
        deque<int> q{s};
        vector<bool> in(n);
        while (!q.empty()) {
            int u = q.front();
            q.pop_front(), in[u] = false;
            for (int id : g[u]) if (e[id].cap > e[id].flow && h[u] + e[id].cost < h[e[id].to]) {
                h[e[id].to] = h[u] + e[id].cost;
                if (!in[e[id].to]) in[e[id].to] = true, q.push_back(e[id].to);
            }
        }
        while (sent < limit) {
            fill(d.begin(), d.end(), INF);
            priority_queue<pair<long long, int>, vector<pair<long long, int>>, greater<>> pq;
            d[s] = 0, pq.push({0, s});
            while (!pq.empty()) {
                auto [x, u] = pq.top();
                pq.pop();
                if (x > d[u]) continue;
                for (int id : g[u]) {
                    int v = e[id].to;
                    if (e[id].cap == e[id].flow) continue;
                    long long y = x + e[id].cost + h[u] - h[v];
                    if (y < d[v]) d[v] = y, from[v] = id, pq.push({y, v});
                }
            }
            if (d[t] >= INF) break;
            for (int u = 0; u < n; u++) if (d[u] < INF) h[u] += d[u];
            long long x = limit - sent;
            for (int v = t; v != s; v = e[from[v] ^ 1].to) x = min(x, e[from[v]].cap - e[from[v]].flow);
            for (int v = t; v != s; v = e[from[v] ^ 1].to) e[from[v]].flow += x, e[from[v] ^ 1].flow -= x;
            sent += x, cost += x * h[t];
        }
        return {sent, cost};
    }
};
