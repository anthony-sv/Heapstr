// Link-cut tree
// A forest whose edges come and go. Connectivity and path sums in O(log n) amortized. Nodes are 1..n.
// link only joins different trees, cut only removes an edge that exists. Both return whether they did.
struct LinkCut {
    struct Node { int c[2] = {0, 0}, p = 0; bool rev = false; long long val = 0, sum = 0; };
    vector<Node> t;
    LinkCut(int n) : t(n + 1) {}
    bool top(int x) { int p = t[x].p; return !p || (t[p].c[0] != x && t[p].c[1] != x); }
    void pull(int x) { t[x].sum = t[t[x].c[0]].sum + t[x].val + t[t[x].c[1]].sum; }
    void flip(int x) { if (x) swap(t[x].c[0], t[x].c[1]), t[x].rev ^= 1; }
    void push(int x) { if (t[x].rev) flip(t[x].c[0]), flip(t[x].c[1]), t[x].rev = false; }
    void rotate(int x) {
        int p = t[x].p, g = t[p].p, d = t[p].c[1] == x, b = t[x].c[!d];
        if (!top(p)) t[g].c[t[g].c[1] == p] = x;
        t[x].p = g, t[x].c[!d] = p, t[p].p = x, t[p].c[d] = b;
        if (b) t[b].p = p;
        pull(p), pull(x);
    }
    void splay(int x) {
        vector<int> up{x};
        for (int y = x; !top(y); y = t[y].p) up.push_back(t[y].p);
        for (; !up.empty(); up.pop_back()) push(up.back());
        for (; !top(x); rotate(x)) {
            int p = t[x].p, g = t[p].p;
            if (!top(p)) rotate((t[p].c[1] == x) == (t[g].c[1] == p) ? p : x);
        }
    }
    void access(int x) {
        for (int y = x, last = 0; y; last = y, y = t[y].p) splay(y), t[y].c[1] = last, pull(y);
        splay(x);
    }
    void makeRoot(int x) { access(x), flip(x); }
    int root(int x) { access(x); while (push(x), t[x].c[0]) x = t[x].c[0]; splay(x); return x; }
    bool connected(int a, int b) { return root(a) == root(b); }
    bool link(int a, int b) { if (connected(a, b)) return false; makeRoot(a), t[a].p = b; return true; }
    bool cut(int a, int b) {
        makeRoot(a), access(b);
        if (t[b].c[0] != a || t[a].c[1]) return false;
        t[b].c[0] = t[a].p = 0, pull(b);
        return true;
    }
    void set(int x, long long v) { access(x), t[x].val = v, pull(x); }
    long long sum(int a, int b) { makeRoot(a), access(b); return t[b].sum; } // a and b have to be connected
};
