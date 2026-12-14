// Shortest linear recurrence (Berlekamp-Massey)
// From the first terms, finds c with s[i] = c[0] * s[i - 1] + c[1] * s[i - 2] + ..., O(n^2).
// Give at least twice as many terms as the recurrence is long. kth then finds any later term, O(L^2 log k).
// needs: math/modint
vector<Mint> recurrence(const vector<Mint>& s) {
    vector<Mint> c, old;
    int at = -1;
    Mint oldErr = 1;
    for (int i = 0; i < (int)s.size(); i++) {
        Mint err = s[i];
        for (int j = 0; j < (int)c.size(); j++) err -= c[j] * s[i - 1 - j];
        if (err == Mint(0)) continue;
        if (at < 0) { c.assign(i + 1, 0), at = i, oldErr = err; continue; }
        Mint f = err / oldErr;
        vector<Mint> next(i - at - 1);
        next.push_back(f);
        for (Mint x : old) next.push_back(Mint(0) - f * x);
        if (next.size() < c.size()) next.resize(c.size());
        for (int j = 0; j < (int)c.size(); j++) next[j] += c[j];
        if (i - (int)c.size() > at - (int)old.size()) old = c, at = i, oldErr = err;
        c = next;
    }
    return c;
}
Mint kth(const vector<Mint>& c, const vector<Mint>& s, long long k) {
    int n = c.size();
    if (!n) return 0;
    auto mul = [&](const vector<Mint>& a, const vector<Mint>& b) {
        vector<Mint> r(2 * n + 1);
        for (int i = 0; i <= n; i++) for (int j = 0; j <= n; j++) r[i + j] += a[i] * b[j];
        for (int i = 2 * n; i >= n; i--) { for (int j = 0; j < n; j++) r[i - 1 - j] += r[i] * c[j]; r[i] = 0; }
        r.resize(n + 1);
        return r;
    };
    vector<Mint> r(n + 1), b(n + 1);
    r[0] = 1, b[1] = 1;
    if (n == 1) b[0] = c[0], b[1] = 0;
    for (; k; k >>= 1, b = mul(b, b)) if (k & 1) r = mul(r, b);
    Mint out = 0;
    for (int i = 0; i < n; i++) out += r[i] * s[i];
    return out;
}
