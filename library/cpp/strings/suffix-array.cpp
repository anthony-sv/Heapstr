// Suffix array
// sa lists where the sorted suffixes start, O(n log n). lcp[i] is what suffixes sa[i] and sa[i + 1] share.
struct SuffixArray {
    vector<int> sa, rank, lcp;
    SuffixArray(const string& s) : sa(s.size()), rank(s.begin(), s.end()), lcp(s.empty() ? 0 : s.size() - 1) {
        int n = s.size(), m = 256;
        for (int& x : rank) x &= 255;
        vector<int> tmp(n), cnt;
        iota(tmp.begin(), tmp.end(), 0);
        for (int k = 0; k < n || k == 0; k = k ? 2 * k : 1) {
            if (k) {
                // Sorted by the second half already: those without one come first.
                int j = 0;
                for (int i = n - k; i < n; i++) tmp[j++] = i;
                for (int i : sa) if (i >= k) tmp[j++] = i - k;
            }
            cnt.assign(m + 1, 0);
            for (int x : rank) cnt[x + 1]++;
            for (int i = 1; i <= m; i++) cnt[i] += cnt[i - 1];
            for (int i : tmp) sa[cnt[rank[i]]++] = i;
            vector<int> old = rank;
            auto second = [&](int i) { return i + k < n ? old[i + k] : -1; };
            m = 0;
            for (int i = 0; i < n; i++) {
                if (i && (old[sa[i]] != old[sa[i - 1]] || (k && second(sa[i]) != second(sa[i - 1])))) m++;
                rank[sa[i]] = m;
            }
            if (++m >= n) break;
        }
        for (int i = 0, h = 0; i < n; i++) {
            if (rank[i] == n - 1) { h = 0; continue; }
            int j = sa[rank[i] + 1];
            while (i + h < n && j + h < n && s[i + h] == s[j + h]) h++;
            lcp[rank[i]] = h;
            if (h) h--;
        }
    }
};
