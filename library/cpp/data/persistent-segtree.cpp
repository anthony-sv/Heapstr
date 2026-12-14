// Persistent segment tree
// Every version stays readable. Here: the k-th smallest (from 0) and the count below x in a[l, r), O(log n) each.
struct KthSmallest {
    struct Node { int l = 0, r = 0, cnt = 0; };
    vector<Node> t{Node{}};
    vector<int> root{0}, xs;
    KthSmallest(const vector<int>& a) : xs(a) {
        sort(xs.begin(), xs.end());
        xs.erase(unique(xs.begin(), xs.end()), xs.end());
        for (int x : a) root.push_back(add(root.back(), 0, xs.size(), lower_bound(xs.begin(), xs.end(), x) - xs.begin()));
    }
    int add(int o, int l, int r, int i) {
        int me = t.size();
        t.push_back(t[o]);
        t[me].cnt++;
        if (r - l > 1) {
            int m = (l + r) / 2;
            if (i < m) { int x = add(t[o].l, l, m, i); t[me].l = x; }
            else { int x = add(t[o].r, m, r, i); t[me].r = x; }
        }
        return me;
    }
    int kth(int from, int to, int k) const {
        int a = root[from], b = root[to], l = 0, r = xs.size();
        while (r - l > 1) {
            int m = (l + r) / 2, c = t[t[b].l].cnt - t[t[a].l].cnt;
            if (k < c) a = t[a].l, b = t[b].l, r = m;
            else k -= c, a = t[a].r, b = t[b].r, l = m;
        }
        return xs[l];
    }
    int below(int from, int to, int x) const {
        int a = root[from], b = root[to], l = 0, r = xs.size(), i = lower_bound(xs.begin(), xs.end(), x) - xs.begin(), s = 0;
        if (i == r) return to - from;
        while (r - l > 1) {
            int m = (l + r) / 2;
            if (i < m) a = t[a].l, b = t[b].l, r = m;
            else s += t[t[b].l].cnt - t[t[a].l].cnt, a = t[a].r, b = t[b].r, l = m;
        }
        return s;
    }
};
