// Divide and conquer DP
// next[j] = min over i < j of prev[i] + cost(i, j), O(n log n) per layer, when the best i never moves left as j grows.
// True for example when cost(a, c) + cost(b, d) <= cost(a, d) + cost(b, c) for a <= b <= c <= d.
template <class F> vector<long long> nextLayer(const vector<long long>& prev, F cost) {
    const long long INF = 4e18;
    vector<long long> next(prev.size(), INF);
    auto go = [&](auto& self, int l, int r, int from, int to) -> void {
        if (l > r) return;
        int m = (l + r) / 2, best = from;
        for (int i = from; i <= min(to, m - 1); i++) if (prev[i] < INF) {
            long long x = prev[i] + cost(i, m);
            if (x < next[m]) next[m] = x, best = i;
        }
        // Nothing reached m, so the left part can't learn from it.
        if (next[m] == INF) self(self, l, m - 1, from, to), self(self, m + 1, r, from, to);
        else self(self, l, m - 1, from, best), self(self, m + 1, r, best, to);
    };
    go(go, 0, (int)prev.size() - 1, 0, (int)prev.size() - 1);
    return next;
}
