// Extended gcd and CRT
// egcd: a * x + b * y = g. crt: the x with x = r1 mod m1 and x = r2 mod m2, for any moduli.
// Returns {x, lcm}, or {0, 0} when there is none. The lcm has to fit in 63 bits.
long long egcd(long long a, long long b, long long& x, long long& y) {
    if (!b) { x = a < 0 ? -1 : 1, y = 0; return abs(a); }
    long long g = egcd(b, a % b, y, x);
    y -= a / b * x;
    return g;
}
pair<long long, long long> crt(long long r1, long long m1, long long r2, long long m2) {
    long long x, y, g = egcd(m1, m2, x, y), d = r2 - r1;
    if (d % g) return {0, 0};
    long long l = m1 / g * m2, k = (__int128)(d / g % (m2 / g)) * x % (m2 / g);
    long long r = ((__int128)k * m1 + r1) % l;
    return {r < 0 ? r + l : r, l};
}
