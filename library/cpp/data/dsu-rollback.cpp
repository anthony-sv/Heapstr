// Union-find with undo
// O(log n) per operation, no path compression. For offline dynamic connectivity.
// int t = d.time(); ... d.undo(t); goes back to that moment.
struct RollbackDSU {
    vector<int> p;
    vector<pair<int, int>> log;
    RollbackDSU(int n) : p(n, -1) {}
    int find(int x) const { while (p[x] >= 0) x = p[x]; return x; }
    int time() const { return log.size(); }
    bool join(int a, int b) {
        a = find(a), b = find(b);
        if (a == b) return false;
        if (p[a] > p[b]) swap(a, b);
        log.push_back({a, p[a]}), log.push_back({b, p[b]});
        p[a] += p[b], p[b] = a;
        return true;
    }
    void undo(int t) { for (; time() > t; log.pop_back()) p[log.back().first] = log.back().second; }
};
