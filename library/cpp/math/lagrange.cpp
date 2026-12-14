// Polynomial through known points
// Given f(0), f(1), ..., f(d) of a polynomial of degree d or less, finds f(x) in O(d).
// needs: math/modint
Mint interpolate(const vector<Mint>& y, long long x) {
    int n = y.size();
    if (x >= 0 && x < n) return y[x];
    vector<Mint> pre(n + 1, 1), suf(n + 1, 1), f(n + 1, 1);
    for (int i = 0; i < n; i++) pre[i + 1] = pre[i] * Mint(x - i), f[i + 1] = f[i] * (i + 1);
    for (int i = n - 1; i >= 0; i--) suf[i] = suf[i + 1] * Mint(x - i);
    Mint out = 0;
    for (int i = 0; i < n; i++) {
        Mint t = y[i] * pre[i] * suf[i + 1] / (f[i] * f[n - 1 - i]);
        if ((n - 1 - i) % 2) out -= t;
        else out += t;
    }
    return out;
}
