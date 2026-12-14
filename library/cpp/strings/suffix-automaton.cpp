// Suffix automaton
// Recognizes every substring of s with at most 2n states, O(n). Letters are 'a' to 'z'.
// State v stands for substrings of length len[link] + 1 to len, all ending at the same cnt places.
struct SuffixAutomaton {
    struct Node { array<int, 26> next; int len = 0, link = -1; long long cnt = 0; Node() { next.fill(-1); } };
    vector<Node> t{Node{}};
    int last = 0;
    SuffixAutomaton(const string& s) {
        for (char c : s) add(c - 'a');
        vector<int> id(t.size());
        iota(id.begin(), id.end(), 0);
        sort(id.begin(), id.end(), [&](int a, int b) { return t[a].len > t[b].len; });
        for (int v : id) if (t[v].link >= 0) t[t[v].link].cnt += t[v].cnt;
    }
    void add(int c) {
        int me = t.size(), p = last;
        t.emplace_back();
        t[me].len = t[last].len + 1, t[me].cnt = 1;
        for (; p >= 0 && t[p].next[c] < 0; p = t[p].link) t[p].next[c] = me;
        if (p < 0) t[me].link = 0;
        else {
            int q = t[p].next[c];
            if (t[q].len == t[p].len + 1) t[me].link = q;
            else {
                int copy = t.size();
                Node x = t[q];
                x.len = t[p].len + 1, x.cnt = 0;
                t.push_back(x);
                for (; p >= 0 && t[p].next[c] == q; p = t[p].link) t[p].next[c] = copy;
                t[q].link = t[me].link = copy;
            }
        }
        last = me;
    }
    long long distinct() const { long long s = 0; for (int v = 1; v < (int)t.size(); v++) s += t[v].len - t[t[v].link].len; return s; }
    long long count(const string& w) const {
        int v = 0;
        for (char c : w) if ((v = t[v].next[c - 'a']) < 0) return 0;
        return t[v].cnt;
    }
};
