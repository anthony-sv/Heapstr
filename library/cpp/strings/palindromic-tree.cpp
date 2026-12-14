// Palindromic tree
// One node for every different palindrome in s, O(n). Letters are 'a' to 'z'. Nodes 0 and 1 are the empty roots.
// cnt is how often each palindrome occurs.
struct PalindromicTree {
    struct Node { array<int, 26> next{}; int len, link; long long cnt = 0; Node(int len, int link) : len(len), link(link) {} };
    vector<Node> t{Node(-1, 0), Node(0, 0)};
    string s;
    PalindromicTree(const string& w) {
        int last = 1;
        for (char ch : w) {
            s += ch;
            int c = ch - 'a', i = s.size() - 1;
            auto fit = [&](int v) { while (i - t[v].len - 1 < 0 || s[i - t[v].len - 1] != ch) v = t[v].link; return v; };
            last = fit(last);
            if (!t[last].next[c]) {
                int len = t[last].len + 2, link = len == 1 ? 1 : t[fit(t[last].link)].next[c];
                t.push_back(Node(len, link));
                t[last].next[c] = t.size() - 1;
            }
            t[last = t[last].next[c]].cnt++;
        }
        for (int v = (int)t.size() - 1; v > 1; v--) t[t[v].link].cnt += t[v].cnt;
    }
    int distinct() const { return t.size() - 2; }
};
