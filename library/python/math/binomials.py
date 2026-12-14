# Factorials and binomials
# C(n, k) modulo a prime in O(1) after O(n) setup.
class Binomials:
    def __init__(self, n, mod=998244353):
        self.mod = mod
        self.f = [1] * (n + 1)
        for i in range(1, n + 1):
            self.f[i] = self.f[i - 1] * i % mod
        self.g = [1] * (n + 1)
        self.g[n] = pow(self.f[n], mod - 2, mod)
        for i in range(n, 0, -1):
            self.g[i - 1] = self.g[i] * i % mod
    def choose(self, n, k):
        if k < 0 or k > n:
            return 0
        return self.f[n] * self.g[k] % self.mod * self.g[n - k] % self.mod
