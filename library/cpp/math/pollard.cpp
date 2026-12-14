// Prime test and factoring up to 2^63
// Miller-Rabin, exact for 64 bits, and Pollard's rho in about O(n^(1/4)). factor gives the primes in order.
unsigned long long mulmod(unsigned long long a, unsigned long long b, unsigned long long m) { return (__uint128_t)a * b % m; }
unsigned long long powmod(unsigned long long b, unsigned long long e, unsigned long long m) {
    unsigned long long r = 1 % m;
    for (b %= m; e; e >>= 1, b = mulmod(b, b, m)) if (e & 1) r = mulmod(r, b, m);
    return r;
}
bool isPrime(unsigned long long n) {
    if (n < 2) return false;
    for (unsigned long long p : {2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37}) if (n % p == 0) return n == p;
    int s = __builtin_ctzll(n - 1);
    for (unsigned long long a : {2, 3, 5, 7, 11, 13, 17, 19, 23, 29, 31, 37}) {
        unsigned long long x = powmod(a, (n - 1) >> s, n);
        if (x == 1 || x == n - 1) continue;
        bool ok = false;
        for (int i = 1; i < s && !ok; i++) x = mulmod(x, x, n), ok = x == n - 1;
        if (!ok) return false;
    }
    return true;
}
vector<unsigned long long> factorize(unsigned long long n) {
    if (n < 2) return {};
    if (isPrime(n)) return {n};
    unsigned long long d = n % 2 ? n : 2;
    for (unsigned long long c = 1; d == n; c++) {
        // Steps are multiplied together, so gcd is only needed once in a while.
        unsigned long long x = 2, y = 2, save = 2, q = 1;
        auto f = [&](unsigned long long v) { return (mulmod(v, v, n) + c) % n; };
        d = 1;
        for (int len = 1; d == 1; len *= 2) {
            x = y;
            for (int i = 0; i < len && d == 1; i += 128) {
                save = y;
                for (int k = 0; k < 128 && k < len - i; k++) y = f(y), q = mulmod(q, x > y ? x - y : y - x, n);
                d = __gcd(q, n);
            }
        }
        if (d == n) for (d = 1, y = save; d == 1;) y = f(y), d = __gcd(x > y ? x - y : y - x, n);
    }
    auto a = factorize(d), b = factorize(n / d);
    a.insert(a.end(), b.begin(), b.end());
    sort(a.begin(), a.end());
    return a;
}
