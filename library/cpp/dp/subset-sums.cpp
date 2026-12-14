// Sums over subsets (SOS)
// Turns f into g[mask] = sum of f[sub] over every sub inside mask, O(n 2^n). inverse undoes it.
// For supersets, change the test to: if (!(m >> i & 1)) f[m] += f[m ^ 1 << i];
template <class T> void subsetSums(vector<T>& f, bool inverse = false) {
    for (int i = 0; 1 << i < (int)f.size(); i++)
        for (int m = 0; m < (int)f.size(); m++) if (m >> i & 1) {
            if (inverse) f[m] -= f[m ^ 1 << i];
            else f[m] += f[m ^ 1 << i];
        }
}
