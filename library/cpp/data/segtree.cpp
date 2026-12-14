// Segment tree
// Point set and range query in O(log n) for any way of combining. Ranges are [l, r).
// Use: SegTree<int> t(n, INT_MAX, [](int a, int b) { return min(a, b); });
// Order is kept, so combining doesn't have to be commutative.
template <class T> struct SegTree {
    int n;
    T id;
    function<T(T, T)> f;
    vector<T> t;
    SegTree(int n, T id, function<T(T, T)> f) : n(n), id(id), f(f), t(2 * n, id) {}
    void set(int i, T x) {
        t[i += n] = x;
        while (i >>= 1) t[i] = f(t[2 * i], t[2 * i + 1]);
    }
    T get(int l, int r) const {
        T a = id, b = id;
        for (l += n, r += n; l < r; l >>= 1, r >>= 1) {
            if (l & 1) a = f(a, t[l++]);
            if (r & 1) b = f(t[--r], b);
        }
        return f(a, b);
    }
};
