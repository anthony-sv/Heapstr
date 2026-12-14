// Lazy segment tree
// Range add and range assign, with sum, min and max, in O(log n). Ranges are [l, r).
// first(l, x) gives the first index from l on whose value is at least x, or n.
struct LazyTree {
    static constexpr long long INF = 4e18;
    struct Node { long long sum = 0, mn = INF, mx = -INF; };
    struct Tag { bool set = false; long long val = 0, add = 0; };
    int n;
    vector<Node> t;
    vector<Tag> z;
    LazyTree(const vector<long long>& a) : n(a.size()), t(4 * n + 4), z(4 * n + 4) { if (n) build(1, 0, n, a); }
    static Node join(const Node& a, const Node& b) { return {a.sum + b.sum, min(a.mn, b.mn), max(a.mx, b.mx)}; }
    void build(int o, int l, int r, const vector<long long>& a) {
        if (r - l == 1) { t[o] = {a[l], a[l], a[l]}; return; }
        int m = (l + r) / 2;
        build(2 * o, l, m, a), build(2 * o + 1, m, r, a);
        t[o] = join(t[2 * o], t[2 * o + 1]);
    }
    void put(int o, int len, const Tag& g) {
        if (g.set) t[o] = {g.val * len, g.val, g.val}, z[o] = {true, g.val, 0};
        t[o].sum += g.add * len, t[o].mn += g.add, t[o].mx += g.add, z[o].add += g.add;
    }
    void push(int o, int l, int r) {
        int m = (l + r) / 2;
        put(2 * o, m - l, z[o]), put(2 * o + 1, r - m, z[o]);
        z[o] = {};
    }
    void change(int o, int l, int r, int a, int b, const Tag& g) {
        if (b <= l || r <= a) return;
        if (a <= l && r <= b) return put(o, r - l, g);
        push(o, l, r);
        int m = (l + r) / 2;
        change(2 * o, l, m, a, b, g), change(2 * o + 1, m, r, a, b, g);
        t[o] = join(t[2 * o], t[2 * o + 1]);
    }
    Node get(int o, int l, int r, int a, int b) {
        if (b <= l || r <= a) return {};
        if (a <= l && r <= b) return t[o];
        push(o, l, r);
        int m = (l + r) / 2;
        return join(get(2 * o, l, m, a, b), get(2 * o + 1, m, r, a, b));
    }
    int first(int o, int l, int r, int a, long long x) {
        if (r <= a || t[o].mx < x) return n;
        if (r - l == 1) return l;
        push(o, l, r);
        int m = (l + r) / 2, p = first(2 * o, l, m, a, x);
        return p < n ? p : first(2 * o + 1, m, r, a, x);
    }
    void add(int l, int r, long long x) { if (l < r) change(1, 0, n, l, r, {false, 0, x}); }
    void assign(int l, int r, long long x) { if (l < r) change(1, 0, n, l, r, {true, x, 0}); }
    Node get(int l, int r) { return l < r ? get(1, 0, n, l, r) : Node{}; }
    int first(int l, long long x) { return l < n ? first(1, 0, n, l, x) : n; }
};
