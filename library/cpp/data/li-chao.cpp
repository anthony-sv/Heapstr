// Li Chao tree
// Add lines a*x + b in any order and ask for the smallest value at x, O(log) each. x is in [lo, hi).
// For the largest value, add (-a, -b) and negate the answer. a*x + b has to fit in 64 bits.
struct LiChao {
    struct Line { long long a = 0, b = 4e18; long long at(long long x) const { return a * x + b; } };
    struct Node { Line f; int l = 0, r = 0; };
    long long lo, hi;
    vector<Node> t{Node{}, Node{}};
    LiChao(long long lo, long long hi) : lo(lo), hi(hi) {}
    void add(long long a, long long b) {
        Line f{a, b};
        long long l = lo, r = hi;
        for (int o = 1;;) {
            long long m = l + (r - l) / 2;
            if (f.at(m) < t[o].f.at(m)) swap(f, t[o].f);
            if (r - l == 1) return;
            bool left = f.at(l) < t[o].f.at(l);
            if (!left && f.at(r - 1) >= t[o].f.at(r - 1)) return;
            int next = left ? t[o].l : t[o].r;
            if (!next) { next = t.size(); t.push_back(Node{}); (left ? t[o].l : t[o].r) = next; }
            o = next;
            (left ? r : l) = m;
        }
    }
    long long get(long long x) const {
        long long best = 4e18, l = lo, r = hi;
        for (int o = 1; o;) {
            best = min(best, t[o].f.at(x));
            long long m = l + (r - l) / 2;
            if (x < m) o = t[o].l, r = m;
            else o = t[o].r, l = m;
        }
        return best;
    }
};
