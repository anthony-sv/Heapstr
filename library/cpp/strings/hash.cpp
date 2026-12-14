// String hashing
// Compares substrings in O(1), modulo 2^61 - 1 with a random base, so no test can be built against it.
// get(l, r) is the hash of s[l, r).
struct Hash {
    static constexpr unsigned long long M = (1ULL << 61) - 1;
    static unsigned long long mul(unsigned long long a, unsigned long long b) {
        __uint128_t x = (__uint128_t)a * b;
        unsigned long long y = (unsigned long long)(x & M) + (unsigned long long)(x >> 61);
        return y >= M ? y - M : y;
    }
    static unsigned long long base() {
        static const unsigned long long b = mt19937_64(chrono::steady_clock::now().time_since_epoch().count())() % (M - 1000) + 500;
        return b;
    }
    vector<unsigned long long> h, p;
    Hash(const string& s) : h(s.size() + 1), p(s.size() + 1, 1) {
        for (int i = 0; i < (int)s.size(); i++) {
            h[i + 1] = mul(h[i], base()) + (unsigned char)s[i] + 1;
            if (h[i + 1] >= M) h[i + 1] -= M;
            p[i + 1] = mul(p[i], base());
        }
    }
    unsigned long long get(int l, int r) const {
        unsigned long long x = h[r] + M - mul(h[l], p[r - l]);
        return x >= M ? x - M : x;
    }
};
