// XOR, AND and OR convolution
// c[k] = sum of a[i] * b[j] over i op j = k, O(n log n). The size has to be a power of two.
// op is '^', '&' or '|'. For '^' every sum has to fit in 64 bits times n.
template <class T> void fwht(vector<T>& a, char op, bool inverse) {
    int n = a.size();
    for (int h = 1; h < n; h *= 2)
        for (int i = 0; i < n; i++) if (!(i & h)) {
            T x = a[i], y = a[i + h];
            if (op == '^') a[i] = x + y, a[i + h] = x - y;
            else if (op == '&') a[i] = inverse ? x - y : x + y;
            else a[i + h] = inverse ? y - x : y + x;
        }
    if (inverse && op == '^') for (T& x : a) x = x / T(n);
}
template <class T> vector<T> convolve(vector<T> a, vector<T> b, char op) {
    fwht(a, op, false), fwht(b, op, false);
    for (int i = 0; i < (int)a.size(); i++) a[i] = a[i] * b[i];
    fwht(a, op, true);
    return a;
}
