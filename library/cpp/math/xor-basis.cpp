// XOR basis
// Keeps the set of values that XORs of the added numbers can make. O(60) per operation.
struct XorBasis {
    array<unsigned long long, 64> b{};
    int rank = 0;
    bool add(unsigned long long x) {
        for (int i = 63; i >= 0; i--) if (x >> i & 1) {
            if (!b[i]) { b[i] = x, rank++; return true; }
            x ^= b[i];
        }
        return false;
    }
    bool has(unsigned long long x) const { for (int i = 63; i >= 0; i--) if (x >> i & 1) x ^= b[i]; return !x; }
    /** The largest value reachable from x. */
    unsigned long long largest(unsigned long long x = 0) const { for (int i = 63; i >= 0; i--) x = max(x, x ^ b[i]); return x; }
};
