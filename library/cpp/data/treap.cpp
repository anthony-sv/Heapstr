// Implicit treap
// A sequence with insert, erase, cut, reverse and range sum, all in O(log n) expected.
// split(t, k, a, b) puts the first k elements in a and the rest in b. 0 is the empty treap.
struct Treap {
    struct Node { int l = 0, r = 0, size = 0; unsigned pri = 0; long long val = 0, sum = 0; bool rev = false; };
    vector<Node> t{Node{}};
    mt19937 rng{(unsigned)chrono::steady_clock::now().time_since_epoch().count()};
    int make(long long x) { t.push_back({0, 0, 1, (unsigned)rng(), x, x, false}); return t.size() - 1; }
    int size(int o) const { return t[o].size; }
    void pull(int o) {
        t[o].size = t[t[o].l].size + 1 + t[t[o].r].size;
        t[o].sum = t[t[o].l].sum + t[o].val + t[t[o].r].sum;
    }
    void push(int o) {
        if (!o || !t[o].rev) return;
        swap(t[o].l, t[o].r);
        if (t[o].l) t[t[o].l].rev ^= 1;
        if (t[o].r) t[t[o].r].rev ^= 1;
        t[o].rev = false;
    }
    void split(int o, int k, int& a, int& b) {
        if (!o) { a = b = 0; return; }
        push(o);
        if (size(t[o].l) < k) {
            int x;
            split(t[o].r, k - size(t[o].l) - 1, x, b);
            t[o].r = x, a = o;
        } else {
            int x;
            split(t[o].l, k, a, x);
            t[o].l = x, b = o;
        }
        pull(o);
    }
    int merge(int a, int b) {
        if (!a || !b) return a | b;
        if (t[a].pri > t[b].pri) { push(a); int x = merge(t[a].r, b); t[a].r = x; pull(a); return a; }
        push(b);
        int x = merge(a, t[b].l);
        t[b].l = x;
        pull(b);
        return b;
    }
    void insert(int& root, int i, long long x) { int a, b; split(root, i, a, b); int m = make(x); root = merge(merge(a, m), b); }
    void erase(int& root, int i) { int a, b, c; split(root, i, a, b), split(b, 1, b, c); root = merge(a, c); }
    void reverse(int& root, int l, int r) { int a, b, c; split(root, r, a, c), split(a, l, a, b); if (b) t[b].rev ^= 1; root = merge(merge(a, b), c); }
    long long sum(int& root, int l, int r) { int a, b, c; split(root, r, a, c), split(a, l, a, b); long long s = t[b].sum; root = merge(merge(a, b), c); return s; }
    void read(int o, vector<long long>& out) { if (!o) return; push(o); read(t[o].l, out); out.push_back(t[o].val); read(t[o].r, out); }
};
