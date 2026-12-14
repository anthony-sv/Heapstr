// One block per snippet in library/cpp, compared with a slow version that is easy to trust.
// library.test.ts puts each block in a namespace together with its snippet.

//=== data/fenwick
for (int it = 0; it < 200; it++) {
    int n = R(1, 20);
    vector<long long> a(n);
    Fenwick t(n);
    for (int q = 0; q < 60; q++) {
        int i = R(0, n - 1), l = R(0, n), r = R(l, n);
        long long x = R(0, 9);
        a[i] += x, t.add(i, x);
        CHECK(t.sum(l, r) == accumulate(a.begin() + l, a.begin() + r, 0LL));
        long long s = R(0, 60), run = 0;
        int want = 0;
        while (want < n && run + a[want] < s) run += a[want++];
        CHECK(t.find(s) == want);
    }
}
//=== data/segtree
for (int it = 0; it < 200; it++) {
    int n = R(1, 20);
    vector<string> a(n);
    SegTree<string> t(n, "", [](string x, string y) { return x + y; });
    for (int q = 0; q < 40; q++) {
        int i = R(0, n - 1), l = R(0, n), r = R(l, n);
        t.set(i, a[i] = string(1, char('a' + R(0, 25))));
        string want;
        for (int k = l; k < r; k++) want += a[k];
        CHECK(t.get(l, r) == want);
    }
}
//=== data/lazy-segtree
for (int it = 0; it < 300; it++) {
    int n = R(1, 20);
    vector<long long> a(n);
    for (auto& x : a) x = R(-9, 9);
    LazyTree t(a);
    for (int q = 0; q < 60; q++) {
        int l = R(0, n), r = R(l, n);
        long long x = R(-9, 9);
        if (R(0, 1)) { t.add(l, r, x); for (int i = l; i < r; i++) a[i] += x; }
        else { t.assign(l, r, x); for (int i = l; i < r; i++) a[i] = x; }
        l = R(0, n - 1), r = R(l + 1, n);
        auto g = t.get(l, r);
        CHECK(g.sum == accumulate(a.begin() + l, a.begin() + r, 0LL));
        CHECK(g.mn == *min_element(a.begin() + l, a.begin() + r) && g.mx == *max_element(a.begin() + l, a.begin() + r));
        int want = l;
        while (want < n && a[want] < x) want++;
        CHECK(t.first(l, x) == want);
    }
}
//=== data/sparse-table
for (int n = 1; n < 40; n++) {
    vector<int> a(n);
    for (auto& x : a) x = R(-50, 50);
    SparseTable<int> t(a);
    for (int l = 0; l < n; l++) for (int r = l + 1; r <= n; r++) CHECK(t.get(l, r) == *min_element(a.begin() + l, a.begin() + r));
}
//=== data/dsu
for (int it = 0; it < 200; it++) {
    int n = R(1, 15);
    DSU d(n);
    vector<int> c(n);
    iota(c.begin(), c.end(), 0);
    for (int q = 0; q < 20; q++) {
        int a = R(0, n - 1), b = R(0, n - 1), x = c[a], y = c[b];
        CHECK(d.join(a, b) == (x != y));
        for (int& v : c) if (v == x) v = y;
        a = R(0, n - 1), b = R(0, n - 1);
        CHECK(d.same(a, b) == (c[a] == c[b]) && d.size(a) == count(c.begin(), c.end(), c[a]));
    }
}
//=== data/dsu-rollback
for (int it = 0; it < 200; it++) {
    int n = R(1, 12);
    RollbackDSU d(n);
    vector<pair<int, vector<int>>> past{{0, vector<int>(n)}};
    iota(past[0].second.begin(), past[0].second.end(), 0);
    for (int q = 0; q < 40; q++) {
        if (past.size() > 1 && R(0, 2) == 0) past.resize(R(1, past.size() - 1)), d.undo(past.back().first);
        else {
            int a = R(0, n - 1), b = R(0, n - 1);
            vector<int> c = past.back().second;
            int x = c[a], y = c[b];
            CHECK(d.join(a, b) == (x != y));
            for (int& v : c) if (v == x) v = y;
            past.push_back({d.time(), c});
        }
        for (int a = 0; a < n; a++) for (int b = 0; b < n; b++) CHECK((d.find(a) == d.find(b)) == (past.back().second[a] == past.back().second[b]));
    }
}
//=== data/order-statistics
ordered_set<int> s;
set<int> want;
for (int q = 0; q < 500; q++) {
    int x = R(0, 60);
    if (R(0, 1)) s.insert(x), want.insert(x);
    else s.erase(x), want.erase(x);
    x = R(0, 60);
    CHECK((int)s.order_of_key(x) == (int)distance(want.begin(), want.lower_bound(x)));
    int k = R(0, 60);
    if (k < (int)want.size()) CHECK(*s.find_by_order(k) == *next(want.begin(), k));
}
//=== data/treap
for (int it = 0; it < 100; it++) {
    Treap t;
    int root = 0;
    vector<long long> a, b;
    for (int q = 0; q < 80; q++) {
        int n = a.size(), kind = R(0, 3), l = R(0, n), r = R(l, n);
        if (kind < 2) { long long x = R(-9, 9); t.insert(root, l, x), a.insert(a.begin() + l, x); }
        else if (kind == 2 && l < n) t.erase(root, l), a.erase(a.begin() + l);
        else if (kind == 3) t.reverse(root, l, r), reverse(a.begin() + l, a.begin() + r);
        n = a.size(), l = R(0, n), r = R(l, n);
        CHECK(t.size(root) == n && t.sum(root, l, r) == accumulate(a.begin() + l, a.begin() + r, 0LL));
    }
    t.read(root, b);
    CHECK(a == b);
}
//=== data/persistent-segtree
for (int it = 0; it < 100; it++) {
    int n = R(1, 15);
    vector<int> a(n);
    for (int& x : a) x = R(-5, 5);
    KthSmallest t(a);
    for (int l = 0; l < n; l++) for (int r = l + 1; r <= n; r++) {
        vector<int> b(a.begin() + l, a.begin() + r);
        sort(b.begin(), b.end());
        for (int k = 0; k < r - l; k++) CHECK(t.kth(l, r, k) == b[k]);
        for (int x = -7; x < 8; x++) CHECK(t.below(l, r, x) == lower_bound(b.begin(), b.end(), x) - b.begin());
    }
}
//=== data/li-chao
for (int it = 0; it < 200; it++) {
    LiChao t(-30, 31);
    vector<pair<long long, long long>> f;
    for (int q = 0; q < 30; q++) {
        long long a = R(-20, 20), b = R(-200, 200);
        t.add(a, b), f.push_back({a, b});
        for (int x = -30; x <= 30; x++) {
            long long want = LLONG_MAX;
            for (auto [c, d] : f) want = min(want, c * x + d);
            CHECK(t.get(x) == want);
        }
    }
}
//=== data/link-cut-tree
for (int it = 0; it < 150; it++) {
    int n = R(1, 10);
    LinkCut t(n);
    vector<long long> v(n + 1);
    set<pair<int, int>> e;
    auto path = [&](int a, int b) {
        vector<int> out;
        auto dfs = [&](auto& self, int u, int p) -> bool {
            out.push_back(u);
            if (u == b) return true;
            for (int w = 1; w <= n; w++) if (w != p && e.count(minmax(u, w)) && self(self, w, u)) return true;
            out.pop_back();
            return false;
        };
        dfs(dfs, a, 0);
        return out;
    };
    for (int q = 0; q < 60; q++) {
        int a = R(1, n), b = R(1, n), kind = R(0, 3);
        if (kind == 0) { v[a] = R(-9, 9); t.set(a, v[a]); }
        else if (kind == 1 && a != b) { bool had = e.erase(minmax(a, b)); CHECK(t.cut(a, b) == had); }
        else if (a != b) { bool apart = path(a, b).empty(); CHECK(t.link(a, b) == apart); if (apart) e.insert(minmax(a, b)); }
        a = R(1, n), b = R(1, n);
        auto p = path(a, b);
        CHECK(t.connected(a, b) == !p.empty());
        long long s = 0;
        for (int u : p) s += v[u];
        if (!p.empty()) CHECK(t.sum(a, b) == s);
    }
}
//=== data/mo
for (int it = 0; it < 100; it++) {
    int n = R(1, 30), m = R(1, 30);
    vector<int> a(n), ans(m), c(10);
    for (int& x : a) x = R(0, 9);
    vector<pair<int, int>> q(m);
    for (auto& [l, r] : q) l = R(0, n), r = R(l, n);
    int now = 0;
    mo(n, q, [&](int i) { now += !c[a[i]]++; }, [&](int i) { now -= !--c[a[i]]; }, [&](int i) { ans[i] = now; });
    for (int i = 0; i < m; i++) CHECK(ans[i] == (int)set<int>(a.begin() + q[i].first, a.begin() + q[i].second).size());
}
//=== graphs/dijkstra
for (int it = 0; it < 300; it++) {
    int n = R(1, 8), m = R(0, 16);
    vector<vector<pair<int, long long>>> g(n);
    vector<vector<long long>> d(n, vector<long long>(n, 1e9));
    for (int i = 0; i < n; i++) d[i][i] = 0;
    while (m--) { int u = R(0, n - 1), v = R(0, n - 1); long long w = R(0, 9); g[u].push_back({v, w}), d[u][v] = min(d[u][v], w); }
    for (int k = 0; k < n; k++) for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) d[i][j] = min(d[i][j], d[i][k] + d[k][j]);
    auto got = dijkstra(g, 0);
    for (int v = 0; v < n; v++) CHECK(got[v] == (d[0][v] == 1000000000 ? -1 : d[0][v]));
}
//=== graphs/scc
for (int it = 0; it < 400; it++) {
    int n = R(1, 8), m = R(0, 14);
    vector<vector<int>> g(n), c(n, vector<int>(n));
    for (int i = 0; i < n; i++) c[i][i] = 1;
    while (m--) { int u = R(0, n - 1), v = R(0, n - 1); g[u].push_back(v), c[u][v] = 1; }
    for (int k = 0; k < n; k++) for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) c[i][j] |= c[i][k] & c[k][j];
    SCC s(g);
    for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) {
        CHECK((s.comp[i] == s.comp[j]) == (c[i][j] && c[j][i]));
        if (c[i][j]) CHECK(s.comp[i] >= s.comp[j]);
        CHECK(s.comp[i] >= 0 && s.comp[i] < s.count);
    }
}
//=== graphs/two-sat
for (int it = 0; it < 500; it++) {
    int n = R(1, 5), m = R(0, 12);
    vector<pair<int, int>> c;
    TwoSat t(n);
    while (m--) { int a = R(0, n - 1), b = R(0, n - 1); if (R(0, 1)) a = ~a; if (R(0, 1)) b = ~b; c.push_back({a, b}), t.either(a, b); }
    auto holds = [&](auto value) { for (auto [a, b] : c) { auto is = [&](int x) { return x >= 0 ? value(x) : !value(~x); }; if (!is(a) && !is(b)) return false; } return true; };
    bool any = false;
    for (int s = 0; s < 1 << n; s++) any |= holds([&](int i) { return bool(s >> i & 1); });
    CHECK(t.solve() == any);
    if (any) CHECK(holds([&](int i) { return bool(t.value[i]); }));
}
//=== graphs/bridges
for (int it = 0; it < 400; it++) {
    int n = R(1, 7), m = R(0, 10);
    vector<pair<int, int>> e;
    vector<vector<pair<int, int>>> g(n);
    for (int i = 0; i < m; i++) { int a = R(0, n - 1), b = R(0, n - 1); if (a == b) b = (a + 1) % n; if (a == b) continue; g[a].push_back({b, (int)e.size()}), g[b].push_back({a, (int)e.size()}), e.push_back({a, b}); }
    auto parts = [&](int noEdge, int noNode) {
        vector<int> c(n);
        iota(c.begin(), c.end(), 0);
        for (int r = 0; r < n; r++) for (int i = 0; i < (int)e.size(); i++) if (i != noEdge && e[i].first != noNode && e[i].second != noNode) c[e[i].first] = c[e[i].second] = min(c[e[i].first], c[e[i].second]);
        set<int> s;
        for (int i = 0; i < n; i++) if (i != noNode) s.insert(c[i]);
        return (int)s.size();
    };
    Bridges b(g);
    for (int i = 0; i < (int)e.size(); i++) CHECK((parts(i, -1) > parts(-1, -1)) == (count(b.bridges.begin(), b.bridges.end(), i) == 1));
    for (int u = 0; u < n; u++) CHECK((parts(-1, u) > parts(-1, -1)) == b.cut[u]);
}
//=== graphs/lca
for (int it = 0; it < 200; it++) {
    auto [g, par] = tree(R(1, 20));
    LCA t(g);
    int n = g.size();
    for (int a = 0; a < n; a++) for (int b = 0; b < n; b++) {
        set<int> up;
        for (int x = a; x >= 0; x = par[x]) up.insert(x);
        int x = b, steps = 0;
        while (!up.count(x)) x = par[x], steps++;
        for (int y = a; y != x; y = par[y]) steps++;
        CHECK(t.get(a, b) == x && t.dist(a, b) == steps);
    }
}
//=== graphs/hld
for (int it = 0; it < 200; it++) {
    auto [g, par] = tree(R(1, 20));
    HLD t(g);
    int n = g.size();
    for (int a = 0; a < n; a++) for (int b = 0; b < n; b++) {
        set<int> up, want;
        for (int x = a; x >= 0; x = par[x]) up.insert(x);
        int top = b;
        while (!up.count(top)) want.insert(t.at[top]), top = par[top];
        for (int y = a; y != top; y = par[y]) want.insert(t.at[y]);
        CHECK(t.lca(a, b) == top);
        for (bool edges : {true, false}) {
            if (!edges) want.insert(t.at[top]);
            vector<int> got;
            t.path(a, b, [&](int l, int r) { CHECK(l < r); for (; l < r; l++) got.push_back(l); }, edges);
            CHECK(got.size() == want.size() && set<int>(got.begin(), got.end()) == want);
        }
    }
    for (int u = 0; u < n; u++) t.subtree(u, [&](int l, int r) {
        for (int v = 0; v < n; v++) { bool in = false; for (int x = v; x >= 0; x = par[x]) in |= x == u; CHECK(in == (l <= t.at[v] && t.at[v] < r)); }
    });
}
//=== graphs/centroid
for (int it = 0; it < 200; it++) {
    auto [g, par] = tree(R(1, 40));
    int n = g.size();
    vector<int> seen(n), chosen(n);
    centroids(g, [&](int c, const vector<bool>& gone) {
        chosen[c]++;
        auto walk = [&](auto& self, int u, int p) -> int { seen[u]++; int s = 1; for (int v : g[u]) if (v != p && !gone[v]) s += self(self, v, u); return s; };
        int all = 1, big = 0;
        seen[c]++;
        for (int v : g[c]) if (!gone[v]) { int s = walk(walk, v, c); all += s, big = max(big, s); }
        CHECK(2 * big <= all);
    });
    for (int u = 0; u < n; u++) CHECK(chosen[u] == 1 && seen[u] <= 1 + __lg(n));
}
//=== graphs/virtual-tree
for (int it = 0; it < 200; it++) {
    auto [g, par] = tree(R(1, 20));
    int n = g.size();
    LCA t(g);
    vector<int> v(R(1, 6));
    for (int& x : v) x = R(0, n - 1);
    set<int> want(v.begin(), v.end());
    for (int a : v) for (int b : v) want.insert(t.get(a, b));
    auto got = virtualTree(t, v);
    set<int> before;
    for (auto [u, p] : got) {
        int x = par[u];
        while (x >= 0 && !want.count(x)) x = par[x];
        CHECK(want.count(u) && p == x && (p < 0 || before.count(p)));
        before.insert(u);
    }
    CHECK(before == want && got.size() == want.size());
}
//=== graphs/dinic
for (int it = 0; it < 400; it++) {
    int n = R(2, 7), m = R(0, 14);
    Dinic d(n);
    vector<array<long long, 3>> e;
    while (m--) { int u = R(0, n - 1), v = R(0, n - 1); long long c = R(0, 9); d.add(u, v, c), e.push_back({u, v, c}); }
    long long best = LLONG_MAX;
    auto cut = [&](auto in) { long long c = 0; for (auto [u, v, w] : e) if (in(u) && !in(v)) c += w; return c; };
    for (int s = 0; s < 1 << n; s++) if ((s & 1) && !(s >> (n - 1) & 1)) best = min(best, cut([&](int u) { return s >> u & 1; }));
    CHECK(d.flow(0, n - 1) == best);
    CHECK(d.side(0) && !d.side(n - 1) && cut([&](int u) { return d.side(u); }) == best);
    for (int i = 0; i < (int)e.size(); i++) CHECK(d.e[2 * i].flow >= 0 && d.e[2 * i].flow <= e[i][2]);
}
//=== graphs/min-cost-flow
for (int it = 0; it < 300; it++) {
    // An assignment, checked against every permutation, with negative costs.
    int n = R(1, 6), m = R(n, 6);
    vector<vector<long long>> c(n, vector<long long>(m));
    MinCostFlow f(n + m + 2);
    for (int i = 0; i < n; i++) f.add(n + m, i, 1, 0);
    for (int j = 0; j < m; j++) f.add(n + j, n + m + 1, 1, 0);
    for (int i = 0; i < n; i++) for (int j = 0; j < m; j++) f.add(i, n + j, 1, c[i][j] = R(-9, 9));
    int k = R(1, n);
    long long best = LLONG_MAX;
    auto go = [&](auto& self, int i, int used, int left, long long s) -> void {
        if (!left) { best = min(best, s); return; }
        if (i == n) return;
        self(self, i + 1, used, left, s);
        for (int j = 0; j < m; j++) if (!(used >> j & 1)) self(self, i + 1, used | 1 << j, left - 1, s + c[i][j]);
    };
    go(go, 0, 0, k, 0);
    CHECK(f.flow(n + m, n + m + 1, k) == make_pair((long long)k, best));
}
//=== graphs/bipartite-matching
for (int it = 0; it < 400; it++) {
    int n = R(1, 6), m = R(1, 6);
    vector<vector<int>> g(n);
    for (auto& v : g) for (int j = 0; j < m; j++) if (R(0, 2) == 0) v.push_back(j);
    auto best = [&](auto& self, int i, int used) -> int {
        if (i == n) return 0;
        int b = self(self, i + 1, used);
        for (int j : g[i]) if (!(used >> j & 1)) b = max(b, 1 + self(self, i + 1, used | 1 << j));
        return b;
    };
    auto l = matching(g, m);
    set<int> used;
    int size = 0;
    for (int i = 0; i < n; i++) if (l[i] >= 0) size++, used.insert(l[i]), CHECK(count(g[i].begin(), g[i].end(), l[i]));
    CHECK(size == best(best, 0, 0) && (int)used.size() == size);
}
//=== graphs/hungarian
for (int it = 0; it < 400; it++) {
    int n = R(1, 5), m = R(n, 6);
    vector<vector<long long>> c(n, vector<long long>(m));
    for (auto& r : c) for (auto& x : r) x = R(-20, 20);
    auto best = [&](auto& self, int i, int used) -> long long {
        if (i == n) return 0;
        long long b = 1e9;
        for (int j = 0; j < m; j++) if (!(used >> j & 1)) b = min(b, c[i][j] + self(self, i + 1, used | 1 << j));
        return b;
    };
    auto [cost, col] = assign(c);
    long long s = 0;
    for (int i = 0; i < n; i++) s += c[i][col[i]];
    CHECK(cost == best(best, 0, 0) && s == cost && (int)set<int>(col.begin(), col.end()).size() == n);
}
//=== graphs/general-matching
for (int it = 0; it < 3000; it++) {
    int n = R(1, 9), p = R(1, 5);
    vector<vector<int>> g(n);
    for (int i = 0; i < n; i++) for (int j = 0; j < i; j++) if (R(0, p) == 0) g[i].push_back(j), g[j].push_back(i);
    auto best = [&](auto& self, int used) -> int {
        int i = 0;
        while (i < n && used >> i & 1) i++;
        if (i == n) return 0;
        int b = self(self, used | 1 << i);
        for (int j : g[i]) if (!(used >> j & 1)) b = max(b, 2 + self(self, used | 1 << i | 1 << j));
        return b;
    };
    auto mate = blossom(g);
    int size = 0;
    for (int i = 0; i < n; i++) if (mate[i] >= 0) size++, CHECK(mate[mate[i]] == i && count(g[i].begin(), g[i].end(), mate[i]));
    CHECK(size == best(best, 0));
}
//=== graphs/euler-path
for (int it = 0; it < 1000; it++) {
    bool directed = it % 2;
    int n = R(1, 5), m = R(0, 7), s = R(0, n - 1);
    vector<pair<int, int>> e(m);
    vector<vector<pair<int, int>>> g(n);
    int at = s;
    for (int i = 0; i < m; i++) {
        e[i] = {R(0, 2) ? at : R(0, n - 1), R(0, n - 1)}, at = e[i].second;
        g[e[i].first].push_back({e[i].second, i});
        if (!directed) g[e[i].second].push_back({e[i].first, i});
    }
    auto any = [&](auto& self, int u, int used) -> bool {
        if (used == (1 << m) - 1) return true;
        for (auto [v, id] : g[u]) if (!(used >> id & 1) && self(self, v, used | 1 << id)) return true;
        return false;
    };
    auto p = eulerPath(g, m, s);
    CHECK(p.empty() == !any(any, s, 0));
    if (p.empty()) continue;
    CHECK(p[0] == s && (int)p.size() == m + 1);
    auto left = e;
    for (int i = 0; i < m; i++) {
        auto f = find(left.begin(), left.end(), make_pair(p[i], p[i + 1]));
        if (f == left.end() && !directed) f = find(left.begin(), left.end(), make_pair(p[i + 1], p[i]));
        CHECK(f != left.end());
        left.erase(f);
    }
}
//=== strings/kmp
for (int it = 0; it < 500; it++) {
    string s = word(R(0, 12), 2), w = word(R(1, 4), 2);
    auto p = prefixFunction(s);
    for (int i = 0; i < (int)s.size(); i++) { int k = i; while (s.substr(0, k) != s.substr(i + 1 - k, k)) k--; CHECK(p[i] == k); }
    vector<int> want;
    for (int i = 0; i + w.size() <= s.size(); i++) if (s.substr(i, w.size()) == w) want.push_back(i);
    CHECK(occurrences(s, w) == want);
}
//=== strings/z
for (int it = 0; it < 500; it++) {
    string s = word(R(0, 12), 2);
    auto z = zFunction(s);
    for (int i = 0; i < (int)s.size(); i++) { int k = 0; while (i + k < (int)s.size() && s[k] == s[i + k]) k++; CHECK(z[i] == k); }
}
//=== strings/hash
for (int it = 0; it < 100; it++) {
    string s = word(R(1, 12), 2);
    int n = s.size();
    Hash h(s);
    for (int a = 0; a <= n; a++) for (int b = a; b <= n; b++) for (int c = 0; c <= n; c++) for (int d = c; d <= n; d++)
        CHECK((h.get(a, b) == h.get(c, d)) == (s.substr(a, b - a) == s.substr(c, d - c)));
}
//=== strings/aho-corasick
for (int it = 0; it < 400; it++) {
    AhoCorasick t;
    vector<string> w(R(1, 6));
    for (auto& x : w) t.add(x = word(R(1, 4), 2));
    t.build();
    string s = word(R(0, 15), 2);
    long long want = 0;
    for (auto& x : w) for (int i = 0; i + x.size() <= s.size(); i++) want += s.substr(i, x.size()) == x;
    CHECK(t.count(s) == want && t.order.size() == t.t.size());
}
//=== strings/suffix-array
for (int it = 0; it < 1000; it++) {
    string s = word(R(0, 14), R(1, 3));
    if (it % 10 == 0) for (char& c : s) c = char(R(-128, 127));
    int n = s.size();
    SuffixArray t(s);
    vector<int> want(n);
    iota(want.begin(), want.end(), 0);
    sort(want.begin(), want.end(), [&](int a, int b) { return s.substr(a) < s.substr(b); });
    CHECK(t.sa == want);
    for (int i = 0; i + 1 < n; i++) { int k = 0, a = want[i], b = want[i + 1]; while (max(a, b) + k < n && s[a + k] == s[b + k]) k++; CHECK(t.lcp[i] == k); }
    for (int i = 0; i < n; i++) CHECK(t.rank[t.sa[i]] == i);
}
//=== strings/suffix-automaton
for (int it = 0; it < 300; it++) {
    string s = word(R(1, 14), R(1, 3));
    SuffixAutomaton t(s);
    map<string, long long> c;
    for (int i = 0; i < (int)s.size(); i++) for (int l = 1; i + l <= (int)s.size(); l++) c[s.substr(i, l)]++;
    CHECK(t.distinct() == (long long)c.size() && t.t.size() <= 2 * s.size() + 1);
    for (auto& [w, k] : c) CHECK(t.count(w) == k);
    string w = word(R(1, 4), 4);
    CHECK(t.count(w) == (c.count(w) ? c[w] : 0));
}
//=== strings/manacher
for (int it = 0; it < 500; it++) {
    string s = word(R(0, 14), 2);
    int n = s.size();
    auto d = manacher(s);
    for (int i = 0; i < n; i++) for (int odd = 0; odd < 2; odd++) {
        int k = 0;
        while (i + k < n && i - k - !odd >= 0 && s[i + k] == s[i - k - !odd]) k++;
        CHECK(d[odd][i] == k);
    }
}
//=== strings/palindromic-tree
for (int it = 0; it < 400; it++) {
    string s = word(R(1, 14), 2);
    map<string, long long> c;
    for (int i = 0; i < (int)s.size(); i++) for (int l = 1; i + l <= (int)s.size(); l++) { string w = s.substr(i, l); if (equal(w.begin(), w.end(), w.rbegin())) c[w]++; }
    PalindromicTree t(s);
    CHECK(t.distinct() == (int)c.size());
    multiset<pair<int, long long>> a, b;
    for (auto& [w, k] : c) a.insert({(int)w.size(), k});
    for (int v = 2; v < (int)t.t.size(); v++) b.insert({t.t[v].len, t.t[v].cnt});
    CHECK(a == b);
}
//=== math/modint
for (int it = 0; it < 2000; it++) {
    long long M = 998244353, a = R(-2000000000, 2000000000), b = R(1, 998244352);
    long long x = (a % M + M) % M;
    CHECK((Mint(a) + b).v == (x + b) % M && (Mint(a) - b).v == (x - b + M) % M && (Mint(a) * b).v == x * b % M);
    CHECK(Mint(a) / b * b == Mint(a) && Mint(b).pow(0) == Mint(1) && Mint(b).pow(5) == Mint(b) * b * b * b * b);
}
//=== math/binomials
Binomials b(60);
vector<vector<long long>> c(61, vector<long long>(61));
for (int i = 0; i <= 60; i++) for (int j = 0; j <= i; j++) c[i][j] = j ? (c[i - 1][j - 1] + c[i - 1][j]) % 998244353 : 1;
for (int i = 0; i <= 60; i++) for (int j = -1; j <= 60; j++) CHECK(b.choose(i, j).v == (j < 0 ? 0 : c[i][j]));
CHECK(b.boxes(5, 3).v == 21 && b.boxes(0, 0).v == 1 && b.boxes(3, 0).v == 0 && b.boxes(0, 4).v == 1);
//=== math/sieve
Sieve s(2000);
for (int x = 1; x <= 2000; x++) {
    int phi = 0, mu = 1, y = x;
    for (int i = 1; i <= x; i++) phi += __gcd(i, x) == 1;
    vector<pair<int, int>> f;
    for (int p = 2; p <= y; p++) if (y % p == 0) { int e = 0; while (y % p == 0) y /= p, e++; f.push_back({p, e}); mu = e > 1 ? 0 : -mu; }
    CHECK(s.phi[x] == phi && s.mu[x] == mu && s.factor(x) == f);
    CHECK((count(s.primes.begin(), s.primes.end(), x) == 1) == (f.size() == 1 && f[0].second == 1));
}
Sieve tiny(0), one(1);
//=== math/pollard
for (unsigned long long n = 0; n < 3000; n++) {
    auto f = factorize(n);
    unsigned long long p = 1;
    for (auto x : f) { p *= x; for (unsigned long long d = 2; d * d <= x; d++) CHECK(x % d); }
    if (n > 1) CHECK(p == n && is_sorted(f.begin(), f.end()));
    CHECK(isPrime(n) == (f.size() == 1));
}
CHECK((factorize(999999866000004473ULL) == vector<unsigned long long>{999999929, 999999937}));
CHECK((factorize(1000000007ULL * 1000000007) == vector<unsigned long long>{1000000007, 1000000007}));
CHECK(isPrime(9223372036854775783ULL) && !isPrime(3215031751ULL) && factorize(1ULL << 62).size() == 62);
//=== math/crt
for (int a = -12; a <= 12; a++) for (int b = -12; b <= 12; b++) { long long x, y, g = egcd(a, b, x, y); CHECK(g == abs(__gcd(a, b)) && a * x + b * y == g); }
for (int it = 0; it < 3000; it++) {
    long long m1 = R(1, 20), m2 = R(1, 20), r1 = R(0, m1 - 1), r2 = R(0, m2 - 1), l = m1 / __gcd(m1, m2) * m2, want = -1;
    for (long long x = 0; x < l; x++) if (x % m1 == r1 && x % m2 == r2) want = x;
    CHECK(crt(r1, m1, r2, m2) == (want < 0 ? make_pair(0LL, 0LL) : make_pair(want, l)));
}
CHECK(crt(5, 1000000007, 7, 998244353).first % 1000000007 == 5 && crt(5, 1000000007, 7, 998244353).first % 998244353 == 7);
//=== math/ntt
for (int it = 0; it < 200; it++) {
    vector<Mint> a(R(0, 20)), b(R(1, 20));
    for (auto& x : a) x = R(0, 998244352);
    for (auto& x : b) x = R(0, 998244352);
    vector<Mint> want(a.empty() ? 0 : a.size() + b.size() - 1);
    for (int i = 0; i < (int)a.size(); i++) for (int j = 0; j < (int)b.size(); j++) want[i + j] += a[i] * b[j];
    CHECK(multiply(a, b) == want);
}
//=== math/fwht
for (int it = 0; it < 300; it++) {
    int n = 1 << R(0, 4);
    for (char op : {'^', '&', '|'}) {
        vector<long long> a(n), b(n), c(n);
        for (auto& x : a) x = R(-9, 9);
        for (auto& x : b) x = R(-9, 9);
        for (int i = 0; i < n; i++) for (int j = 0; j < n; j++) c[op == '^' ? i ^ j : op == '&' ? i & j : i | j] += a[i] * b[j];
        CHECK(convolve(a, b, op) == c);
    }
}
//=== math/gauss
for (int it = 0; it < 1000; it++) {
    int n = R(1, 4), m = R(1, 4);
    bool solvable = R(0, 1);
    vector<vector<Mint>> a(n, vector<Mint>(m + 1));
    vector<Mint> x(m);
    for (auto& v : x) v = R(0, 2);
    for (auto& r : a) { for (int j = 0; j <= m; j++) r[j] = R(0, 2); if (solvable) { r[m] = 0; for (int j = 0; j < m; j++) r[m] += r[j] * x[j]; } }
    auto [rank, y] = solveLinear(a, m);
    if (solvable) CHECK(!y.empty());
    if (solvable && rank == m) CHECK(y == x);
    if (!y.empty()) for (auto& r : a) { Mint s = 0; for (int j = 0; j < m; j++) s += r[j] * y[j]; CHECK(s == r[m]); }
    else {
        // No solution: the column of answers has to raise the rank.
        auto wide = a;
        for (auto& r : wide) r.push_back(0);
        CHECK(solveLinear(wide, m + 1).first == rank + 1);
    }
}
//=== math/matrix
Mint a = 0, b = 1;
for (int k = 0; k < 50; k++) { CHECK(power({{1, 1}, {1, 0}}, k)[0][1] == a); Mint c = a + b; a = b, b = c; }
//=== math/xor-basis
for (int it = 0; it < 500; it++) {
    XorBasis b;
    set<unsigned long long> s{0};
    for (int k = 0; k < 6; k++) {
        unsigned long long x = R(0, 31);
        if (it % 2) x <<= 59;
        CHECK(b.add(x) == !s.count(x));
        auto t = s;
        for (auto y : t) s.insert(x ^ y);
        unsigned long long from = R(0, 31), best = 0;
        for (auto y : s) best = max(best, from ^ y);
        CHECK(b.largest(from) == best && (1ULL << b.rank) == s.size());
        for (unsigned long long y = 0; y < 32; y++) CHECK(b.has(it % 2 ? y << 59 : y) == (s.count(it % 2 ? y << 59 : y) > 0));
    }
}
//=== math/floor-sum
for (int it = 0; it < 3000; it++) {
    long long n = R(0, 20), m = R(1, 20), a = R(0, 50), b = R(0, 50), want = 0;
    for (int i = 0; i < n; i++) want += (a * i + b) / m;
    CHECK(floorSum(n, m, a, b) == want);
}
//=== math/berlekamp-massey
for (int it = 0; it < 500; it++) {
    int n = R(1, 5);
    vector<Mint> c(n), s(n);
    for (auto& x : c) x = R(0, 1) ? R(0, 998244352) : R(0, 1);
    for (auto& x : s) x = R(0, 3);
    while ((int)s.size() < 60) { Mint x = 0; for (int j = 0; j < n; j++) x += c[j] * s[s.size() - 1 - j]; s.push_back(x); }
    auto got = recurrence(vector<Mint>(s.begin(), s.begin() + 2 * n));
    CHECK((int)got.size() <= n);
    for (int k = 0; k < 60; k++) CHECK(kth(got, s, k) == s[k]);
}
//=== math/lagrange
for (int it = 0; it < 300; it++) {
    vector<Mint> f(R(1, 6));
    for (auto& x : f) x = R(0, 998244352);
    auto at = [&](long long x) { Mint s = 0; for (int i = (int)f.size() - 1; i >= 0; i--) s = s * x + f[i]; return s; };
    vector<Mint> y(f.size() + R(0, 2));
    for (int i = 0; i < (int)y.size(); i++) y[i] = at(i);
    for (long long x : {0LL, 3LL, 7LL, 1000000000000LL, -5LL}) CHECK(interpolate(y, x) == at(x));
}
//=== geometry/point
CHECK(turn({0, 0}, {1, 0}, {1, 1}) > 0 && turn({0, 0}, {1, 0}, {2, 0}) == 0 && turn({0, 0}, {1, 0}, {1, -1}) < 0);
CHECK((Point{3, 4}).norm() == 25 && (Point{1, 2} + Point{3, 4}) == (Point{4, 6}));
//=== geometry/convex-hull
for (int it = 0; it < 1000; it++) {
    vector<Point> p(R(1, 10));
    for (auto& q : p) q = {R(0, 6), R(0, 6)};
    auto h = convexHull(p);
    int n = h.size();
    for (int i = 0; i < n && n > 2; i++) { CHECK(turn(h[i], h[(i + 1) % n], h[(i + 2) % n]) > 0); for (auto q : p) CHECK(turn(h[i], h[(i + 1) % n], q) >= 0); }
    for (auto q : h) CHECK(find(p.begin(), p.end(), q) != p.end());
    CHECK(h[0] == *min_element(p.begin(), p.end()));
    if (n == 2) for (auto q : p) CHECK(turn(h[0], h[1], q) == 0);
}
//=== geometry/segments
for (int it = 0; it < 20000; it++) {
    Point p[4];
    for (auto& q : p) q = {R(0, 4), R(0, 4)};
    auto [a, b, c, d] = p;
    // Where the lines meet, as a fraction, or an overlap when they are parallel.
    long long den = (b - a).cross(d - c);
    bool want;
    if (den) { long long t = (c - a).cross(d - c), u = (c - a).cross(b - a); if (den < 0) den = -den, t = -t, u = -u; want = t >= 0 && t <= den && u >= 0 && u <= den; }
    else {
        auto on = [](Point x, Point y, Point q) { return (y - x).cross(q - x) == 0 && min(x.x, y.x) <= q.x && q.x <= max(x.x, y.x) && min(x.y, y.y) <= q.y && q.y <= max(x.y, y.y); };
        want = on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b);
    }
    CHECK(crosses(a, b, c, d) == want);
}
vector<Point> shape{{0, 0}, {6, 0}, {6, 6}, {3, 2}, {0, 6}}; // a notch from the top
CHECK(area2(shape) == 48);
for (auto q : vector<Point>{{1, 1}, {5, 4}, {3, 1}}) CHECK(where(shape, q) == 1);
for (auto q : vector<Point>{{0, 0}, {3, 2}, {3, 0}, {6, 3}}) CHECK(where(shape, q) == 0);
for (auto q : vector<Point>{{3, 3}, {3, 6}, {-1, 0}, {7, 6}, {-3, 6}, {3, 7}}) CHECK(where(shape, q) == -1);
reverse(shape.begin(), shape.end());
CHECK(area2(shape) == -48 && where(shape, {1, 1}) == 1 && where(shape, {3, 3}) == -1);
//=== geometry/closest-pair
for (int it = 0; it < 1000; it++) {
    vector<Point> p(R(2, 12));
    long long size = it % 2 ? 20 : 1000000000;
    for (auto& q : p) q = {R(-size, size), R(-size, size)};
    long long want = LLONG_MAX;
    for (int i = 0; i < (int)p.size(); i++) for (int j = 0; j < i; j++) want = min(want, (p[i] - p[j]).norm());
    CHECK(closestPair(p) == want);
}
//=== geometry/angle-sort
for (int it = 0; it < 500; it++) {
    vector<Point> p;
    for (int i = 0; i < 12; i++) { Point q{R(-5, 5), R(-5, 5)}; if (q.norm()) p.push_back(q); }
    sort(p.begin(), p.end(), byAngle);
    auto angle = [](Point q) { double a = atan2(q.y, q.x); return a < 0 ? a + 2 * acos(-1.0) : a; };
    for (int i = 1; i < (int)p.size(); i++) CHECK(angle(p[i - 1]) <= angle(p[i]) + 1e-12);
}
//=== dp/subset-sums
for (int it = 0; it < 200; it++) {
    int n = 1 << R(0, 5);
    vector<long long> f(n), want(n);
    for (auto& x : f) x = R(-9, 9);
    for (int m = 0; m < n; m++) for (int s = 0; s < n; s++) if ((s & m) == s) want[m] += f[s];
    auto g = f;
    subsetSums(g);
    CHECK(g == want);
    subsetSums(g, true);
    CHECK(g == f);
}
//=== dp/lis
for (int it = 0; it < 500; it++) {
    vector<int> a(R(0, 10));
    for (int& x : a) x = R(0, 9);
    int best = 0;
    for (int s = 0; s < 1 << a.size(); s++) { int last = -1, k = 0; for (int i = 0; i < (int)a.size(); i++) if (s >> i & 1) { if (a[i] <= last) k = -99; last = a[i], k++; } best = max(best, k); }
    auto p = lis(a);
    CHECK((int)p.size() == best);
    for (int i = 1; i < (int)p.size(); i++) CHECK(p[i - 1] < p[i] && a[p[i - 1]] < a[p[i]]);
}
//=== dp/divide-and-conquer
for (int it = 0; it < 300; it++) {
    int n = R(1, 15), k = R(1, 6);
    vector<long long> a(n + 1), d(n + 1, 4e18);
    for (int i = 1; i <= n; i++) a[i] = a[i - 1] + R(0, 9);
    auto cost = [&](int i, int j) { return (a[j] - a[i]) * (a[j] - a[i]); };
    d[0] = 0;
    auto w = d;
    while (k--) {
        d = nextLayer(d, cost);
        vector<long long> x(n + 1, 4e18);
        for (int j = 0; j <= n; j++) for (int i = 0; i < j; i++) if (w[i] < 4e18) x[j] = min(x[j], w[i] + cost(i, j));
        w = x;
        CHECK(d == w);
    }
}
//=== other/random
for (int i = 0; i < 1000; i++) { long long x = rnd(-3, 3); CHECK(x >= -3 && x <= 3); }
//=== other/safe-hash
unordered_map<long long, int, SafeHash> m;
for (int i = 0; i < 1000; i++) m[i * 107897LL] = i;
CHECK(m.size() == 1000 && m[107897] == 1);
//=== other/debug
stringstream out;
auto* old = cerr.rdbuf(out.rdbuf());
int a = 3;
vector<pair<int, string>> v{{1, "x"}, {2, "y"}};
dbg(a, v);
cerr.rdbuf(old);
CHECK(out.str() == "[a, v] = 3, {(1, x), (2, y)}\n");
//=== other/fast-input
CHECK(readInt() == 12 && readInt() == -7 && readInt<long long>() == 9000000000000000000LL && readInt() == 0);
