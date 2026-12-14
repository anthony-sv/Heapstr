// Linear sieve
// Primes up to n in O(n), with the smallest prime factor, Euler's phi and the Möbius function.
struct Sieve {
    vector<int> primes, low, phi, mu;
    Sieve(int n) : low(n + 1), phi(n + 1), mu(n + 1) {
        if (n >= 1) phi[1] = mu[1] = low[1] = 1;
        for (int i = 2; i <= n; i++) {
            if (!low[i]) low[i] = i, phi[i] = i - 1, mu[i] = -1, primes.push_back(i);
            for (int p : primes) {
                if (p > low[i] || (long long)i * p > n) break;
                low[i * p] = p;
                phi[i * p] = p == low[i] ? phi[i] * p : phi[i] * (p - 1);
                mu[i * p] = p == low[i] ? 0 : -mu[i];
            }
        }
    }
    vector<pair<int, int>> factor(int x) const {
        vector<pair<int, int>> out;
        for (; x > 1; x /= low[x]) {
            if (out.empty() || out.back().first != low[x]) out.push_back({low[x], 0});
            out.back().second++;
        }
        return out;
    }
};
