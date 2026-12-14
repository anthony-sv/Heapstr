// Factorials and binomials
// C(n, k) modulo a prime in O(1) after O(n) setup. n has to stay below the prime.
// needs: math/modint
struct Binomials {
    vector<Mint> f, g;
    Binomials(int n) : f(n + 1, 1), g(n + 1) {
        for (int i = 1; i <= n; i++) f[i] = f[i - 1] * i;
        g[n] = f[n].inv();
        for (int i = n; i > 0; i--) g[i - 1] = g[i] * i;
    }
    Mint choose(int n, int k) const { return k < 0 || k > n ? Mint(0) : f[n] * g[k] * g[n - k]; }
    /** Ways to put n equal things into k different boxes. */
    Mint boxes(int n, int k) const { return k ? choose(n + k - 1, k - 1) : Mint(n == 0); }
};
