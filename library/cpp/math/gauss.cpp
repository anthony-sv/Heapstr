// Gaussian elimination
// Solves a * x = b modulo a prime, O(n m^2). Rows of a end with their value of b.
// Returns the rank and one solution, which is empty when there is none. Rank below m means many solutions.
// needs: math/modint
pair<int, vector<Mint>> solveLinear(vector<vector<Mint>> a, int m) {
    int n = a.size(), rank = 0;
    vector<int> col;
    for (int c = 0; c < m && rank < n; c++) {
        int p = rank;
        while (p < n && a[p][c] == Mint(0)) p++;
        if (p == n) continue;
        swap(a[p], a[rank]);
        Mint f = a[rank][c].inv();
        for (int j = c; j <= m; j++) a[rank][j] *= f;
        for (int i = 0; i < n; i++) if (i != rank && !(a[i][c] == Mint(0))) {
            Mint x = a[i][c];
            for (int j = c; j <= m; j++) a[i][j] -= x * a[rank][j];
        }
        col.push_back(c), rank++;
    }
    for (int i = rank; i < n; i++) if (!(a[i][m] == Mint(0))) return {rank, {}};
    vector<Mint> x(m);
    for (int i = 0; i < rank; i++) x[col[i]] = a[i][m];
    return {rank, x};
}
