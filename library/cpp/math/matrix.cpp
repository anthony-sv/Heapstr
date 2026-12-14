// Matrix power
// Linear recurrences and counting walks in O(n^3 log k).
// needs: math/modint
using Matrix = vector<vector<Mint>>;
Matrix operator*(const Matrix& a, const Matrix& b) {
    int n = a.size(), m = b.size(), k = b[0].size();
    Matrix c(n, vector<Mint>(k));
    for (int i = 0; i < n; i++) for (int x = 0; x < m; x++) for (int j = 0; j < k; j++) c[i][j] += a[i][x] * b[x][j];
    return c;
}
Matrix power(Matrix a, long long e) {
    int n = a.size();
    Matrix r(n, vector<Mint>(n));
    for (int i = 0; i < n; i++) r[i][i] = 1;
    for (; e; e >>= 1, a = a * a) if (e & 1) r = r * a;
    return r;
}
