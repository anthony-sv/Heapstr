// Aho-Corasick
// Finds many words in one text at once. Letters are 'a' to 'z'. add() returns the word's node.
// After build(), next[] never leaves the automaton. order lists nodes by depth, for sums along the links.
struct AhoCorasick {
    struct Node { array<int, 26> next{}; int link = 0, words = 0; }; // words: how many end here, links included
    vector<Node> t{Node{}};
    vector<int> order;
    int add(const string& w) {
        int u = 0;
        for (char c : w) {
            int& v = t[u].next[c - 'a'];
            if (v) { u = v; continue; }
            u = v = t.size();
            t.push_back(Node{});
        }
        t[u].words++;
        return u;
    }
    void build() {
        order = {0};
        for (int i = 0; i < (int)order.size(); i++) {
            int u = order[i];
            t[u].words += u ? t[t[u].link].words : 0;
            for (int c = 0; c < 26; c++) {
                int v = t[u].next[c], f = u ? t[t[u].link].next[c] : 0;
                if (v) t[v].link = f, order.push_back(v);
                else t[u].next[c] = f;
            }
        }
    }
    long long count(const string& s) const {
        long long all = 0;
        int u = 0;
        for (char c : s) all += t[u = t[u].next[c - 'a']].words;
        return all;
    }
};
