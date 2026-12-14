// Longest palindromes (Manacher)
// r[0][i]: palindromes of even length centred between i - 1 and i. r[1][i]: odd ones centred at i. O(n).
// The longest around a centre has length 2 * r[0][i] or 2 * r[1][i] - 1.
array<vector<int>, 2> manacher(const string& s) {
    int n = s.size();
    array<vector<int>, 2> d{vector<int>(n), vector<int>(n)};
    for (int odd = 0; odd < 2; odd++) {
        for (int i = 0, l = 0, r = -1; i < n; i++) {
            int k = i > r ? odd : min(d[odd][l + r - i + !odd], r - i + 1);
            while (i + k < n && i - k - !odd >= 0 && s[i + k] == s[i - k - !odd]) k++;
            d[odd][i] = k;
            if (i + k - 1 > r) l = i - k + odd, r = i + k - 1;
        }
    }
    return d;
}
