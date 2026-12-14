// Sparse table
// Range minimum in O(1) after O(n log n) setup, for arrays that don't change. Range is [l, r), not empty.
// Works for max, gcd, and, or too: change the one line with min.
template <class T> struct SparseTable {
    vector<vector<T>> t;
    static T join(T a, T b) { return min(a, b); }
    SparseTable(const vector<T>& a) : t{a} {
        for (int k = 1; 1 << k <= (int)a.size(); k++) {
            t.emplace_back(a.size() - (1 << k) + 1);
            for (int i = 0; i < (int)t[k].size(); i++) t[k][i] = join(t[k - 1][i], t[k - 1][i + (1 << (k - 1))]);
        }
    }
    T get(int l, int r) const { int k = __lg(r - l); return join(t[k][l], t[k][r - (1 << k)]); }
};
