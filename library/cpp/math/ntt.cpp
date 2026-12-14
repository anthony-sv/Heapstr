// Polynomial multiplication (NTT)
// Multiplies modulo 998244353 in O(n log n).
// needs: math/modint
void ntt(vector<Mint>& a, bool inverse) {
    int n = a.size();
    for (int i = 1, j = 0; i < n; i++) {
        int bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) swap(a[i], a[j]);
    }
    for (int len = 2; len <= n; len *= 2) {
        Mint w = Mint(3).pow(998244352 / len);
        if (inverse) w = w.inv();
        vector<Mint> p(len / 2, 1);
        for (int i = 1; i < len / 2; i++) p[i] = p[i - 1] * w;
        for (int i = 0; i < n; i += len)
            for (int k = 0; k < len / 2; k++) {
                Mint x = a[i + k], y = a[i + k + len / 2] * p[k];
                a[i + k] = x + y, a[i + k + len / 2] = x - y;
            }
    }
    if (inverse) { Mint f = Mint(n).inv(); for (Mint& x : a) x *= f; }
}
vector<Mint> multiply(vector<Mint> a, vector<Mint> b) {
    if (a.empty() || b.empty()) return {};
    int need = a.size() + b.size() - 1, n = 1;
    while (n < need) n *= 2;
    a.resize(n), b.resize(n);
    ntt(a, false), ntt(b, false);
    for (int i = 0; i < n; i++) a[i] *= b[i];
    ntt(a, true);
    a.resize(need);
    return a;
}
