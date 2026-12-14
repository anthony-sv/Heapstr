// Modular arithmetic
// Numbers that stay reduced. The modulus has to be prime for division.
template <int M> struct ModInt {
    int v;
    ModInt(long long x = 0) : v(int((x % M + M) % M)) {}
    ModInt& operator+=(ModInt o) { if ((v += o.v - M) < 0) v += M; return *this; }
    ModInt& operator-=(ModInt o) { if ((v -= o.v) < 0) v += M; return *this; }
    ModInt& operator*=(ModInt o) { v = int((long long)v * o.v % M); return *this; }
    ModInt& operator/=(ModInt o) { return *this *= o.inv(); }
    friend ModInt operator+(ModInt a, ModInt b) { return a += b; }
    friend ModInt operator-(ModInt a, ModInt b) { return a -= b; }
    friend ModInt operator*(ModInt a, ModInt b) { return a *= b; }
    friend ModInt operator/(ModInt a, ModInt b) { return a /= b; }
    friend bool operator==(ModInt a, ModInt b) { return a.v == b.v; }
    friend ostream& operator<<(ostream& o, ModInt a) { return o << a.v; }
    ModInt pow(long long e) const { ModInt r = 1, b = *this; for (; e; e >>= 1, b *= b) if (e & 1) r *= b; return r; }
    ModInt inv() const { return pow(M - 2); }
};
using Mint = ModInt<998244353>;
