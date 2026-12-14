// Virtual tree
// Shrinks a tree to the chosen nodes and their common ancestors, O(k log k).
// Returns {node, parent} pairs, parents first. The first one is the root, with parent -1.
// needs: graphs/lca
vector<pair<int, int>> virtualTree(const LCA& t, vector<int> v) {
    auto before = [&](int a, int b) { return t.at[a] < t.at[b]; };
    sort(v.begin(), v.end(), before);
    for (int i = (int)v.size() - 1; i > 0; i--) v.push_back(t.get(v[i - 1], v[i]));
    sort(v.begin(), v.end(), before);
    v.erase(unique(v.begin(), v.end()), v.end());
    vector<pair<int, int>> out;
    for (int i = 0; i < (int)v.size(); i++) out.push_back({v[i], i ? t.get(v[i - 1], v[i]) : -1});
    return out;
}
