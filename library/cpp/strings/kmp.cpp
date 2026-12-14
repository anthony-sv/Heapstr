// Prefix function (KMP)
// p[i] is the longest proper prefix of s that ends at i, O(n).
// find(s, w) gives every place where w starts in s.
vector<int> prefixFunction(const string& s) {
    vector<int> p(s.size());
    for (int i = 1, k = 0; i < (int)s.size(); i++) {
        while (k && s[i] != s[k]) k = p[k - 1];
        p[i] = k += s[i] == s[k];
    }
    return p;
}
vector<int> occurrences(const string& s, const string& w) {
    vector<int> p = prefixFunction(w), out;
    for (int i = 0, k = 0; i < (int)s.size(); i++) {
        while (k && (k == (int)w.size() || s[i] != w[k])) k = p[k - 1];
        k += s[i] == w[k];
        if (k == (int)w.size()) out.push_back(i - k + 1);
    }
    return out;
}
