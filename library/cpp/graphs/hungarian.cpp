// Assignment problem (Hungarian)
// Gives each of n rows its own column out of m at the lowest total cost, O(n^2 m). Needs n <= m.
// Returns the cost and the column of each row. For the highest total, negate the costs.
pair<long long, vector<int>> assign(const vector<vector<long long>>& cost) {
    int n = cost.size(), m = n ? cost[0].size() : 0;
    vector<long long> u(n + 1), v(m + 1);
    vector<int> row(m + 1), way(m + 1); // row[0] is the row being placed
    for (int i = 1; i <= n; i++) {
        row[0] = i;
        int j = 0;
        vector<long long> low(m + 1, 4e18);
        vector<bool> used(m + 1);
        do {
            used[j] = true;
            int k = 0;
            long long d = 4e18;
            for (int c = 1; c <= m; c++) if (!used[c]) {
                long long x = cost[row[j] - 1][c - 1] - u[row[j]] - v[c];
                if (x < low[c]) low[c] = x, way[c] = j;
                if (low[c] < d) d = low[c], k = c;
            }
            for (int c = 0; c <= m; c++) {
                if (used[c]) u[row[c]] += d, v[c] -= d;
                else low[c] -= d;
            }
            j = k;
        } while (row[j]);
        for (; j; j = way[j]) row[j] = row[way[j]];
    }
    vector<int> col(n);
    long long sum = 0;
    for (int c = 1; c <= m; c++) if (row[c]) col[row[c] - 1] = c - 1, sum += cost[row[c] - 1][c - 1];
    return {sum, col};
}
