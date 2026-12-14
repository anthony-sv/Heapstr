// Fenwick tree
// Point add and prefix sums in O(log n). Counts from 0, ranges are [l, r).
// find(s) gives the first index where the running sum reaches s, if nothing is negative.
struct Fenwick {
    int n;
    vector<long long> t;
    Fenwick(int n) : n(n), t(n + 1) {}
    void add(int i, long long x) { for (i++; i <= n; i += i & -i) t[i] += x; }
    long long sum(int r) const { long long s = 0; for (; r > 0; r -= r & -r) s += t[r]; return s; }
    long long sum(int l, int r) const { return sum(r) - sum(l); }
    int find(long long s) const {
        int p = 0;
        for (int k = n ? 1 << __lg(n) : 0; k; k >>= 1)
            if (p + k <= n && t[p + k] < s) s -= t[p += k];
        return p;
    }
};
