// General matching (blossom)
// Largest matching in any undirected graph, O(n m) for each pair found. Returns each node's partner, or -1.
vector<int> blossom(const vector<vector<int>>& g) {
    int n = g.size(), timer = 0;
    vector<int> mate(n, -1), par(n), base(n), seen(n), type(n);
    auto lca = [&](int a, int b) {
        for (timer++;; swap(a, b)) {
            if (a < 0) continue;
            if (seen[a] == timer) return a;
            seen[a] = timer;
            a = mate[a] < 0 ? -1 : base[par[mate[a]]];
        }
    };
    vector<int> q;
    auto shrink = [&](int a, int b, int top) {
        while (base[a] != top) {
            par[a] = b, b = mate[a];
            if (type[b] == 1) type[b] = 0, q.push_back(b);
            base[a] = base[b] = top;
            a = par[b];
        }
    };
    auto grow = [&](int s) {
        iota(base.begin(), base.end(), 0);
        fill(type.begin(), type.end(), -1);
        q = {s}, type[s] = 0;
        for (int i = 0; i < (int)q.size(); i++) {
            int u = q[i];
            for (int v : g[u]) {
                if (type[v] < 0) {
                    par[v] = u, type[v] = 1;
                    if (mate[v] < 0) {
                        for (int x = v; x >= 0;) { int p = par[x], next = mate[p]; mate[x] = p, mate[p] = x, x = next; }
                        return;
                    }
                    type[mate[v]] = 0, q.push_back(mate[v]);
                } else if (type[v] == 0 && base[v] != base[u]) {
                    int top = lca(base[u], base[v]);
                    shrink(u, v, top), shrink(v, u, top);
                    // Everything inside the blossom now has the same base.
                    for (int x = 0; x < n; x++) while (base[x] != base[base[x]]) base[x] = base[base[x]];
                }
            }
        }
    };
    for (int u = 0; u < n; u++) if (mate[u] < 0) grow(u);
    return mate;
}
