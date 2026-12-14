// Union-find
// Union by size with path compression. Almost O(1) per operation.
struct DSU {
    vector<int> p; // negative: a root, and minus its size
    DSU(int n) : p(n, -1) {}
    int find(int x) { return p[x] < 0 ? x : p[x] = find(p[x]); }
    int size(int x) { return -p[find(x)]; }
    bool same(int a, int b) { return find(a) == find(b); }
    bool join(int a, int b) {
        a = find(a), b = find(b);
        if (a == b) return false;
        if (p[a] > p[b]) swap(a, b);
        p[a] += p[b], p[b] = a;
        return true;
    }
};
