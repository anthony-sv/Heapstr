// Longest increasing subsequence
// Positions of one longest strictly increasing subsequence, O(n log n).
// For "not decreasing", use upper_bound.
template <class T> vector<int> lis(const vector<T>& a) {
    vector<T> low;
    vector<int> at, prev(a.size(), -1);
    for (int i = 0; i < (int)a.size(); i++) {
        int k = lower_bound(low.begin(), low.end(), a[i]) - low.begin();
        if (k == (int)low.size()) low.push_back(a[i]), at.push_back(i);
        else low[k] = a[i], at[k] = i;
        if (k) prev[i] = at[k - 1];
    }
    vector<int> out;
    for (int i = at.empty() ? -1 : at.back(); i >= 0; i = prev[i]) out.push_back(i);
    reverse(out.begin(), out.end());
    return out;
}
