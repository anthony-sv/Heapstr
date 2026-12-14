// Mo's algorithm
// Answers offline range queries [l, r) by moving both ends one step at a time, O(n sqrt q) moves.
// Use: mo(n, queries, [&](int i) { add a[i] }, [&](int i) { remove a[i] }, [&](int q) { ans[q] = now; });
template <class Add, class Del, class Out> void mo(int n, const vector<pair<int, int>>& q, Add add, Del del, Out out) {
    int block = max(1, int(n / sqrt(max<size_t>(1, q.size()))));
    vector<int> id(q.size());
    iota(id.begin(), id.end(), 0);
    sort(id.begin(), id.end(), [&](int a, int b) {
        int x = q[a].first / block, y = q[b].first / block;
        return x != y ? x < y : x & 1 ? q[a].second > q[b].second : q[a].second < q[b].second;
    });
    int l = 0, r = 0;
    for (int i : id) {
        while (l > q[i].first) add(--l);
        while (r < q[i].second) add(r++);
        while (l < q[i].first) del(l++);
        while (r > q[i].second) del(--r);
        out(i);
    }
}
