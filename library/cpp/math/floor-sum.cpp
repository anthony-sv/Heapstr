// Floor sum
// The sum of floor((a * i + b) / m) for i from 0 to n - 1, O(log). Needs a, b >= 0 and m > 0.
long long floorSum(long long n, long long m, long long a, long long b) {
    long long s = 0;
    while (n > 0) {
        s += n * (n - 1) / 2 * (a / m) + n * (b / m);
        a %= m, b %= m;
        long long y = a * n + b;
        if (y < m) break;
        n = y / m, b = y % m;
        swap(a, m);
    }
    return s;
}
