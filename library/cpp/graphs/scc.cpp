// Strongly connected components
// Tarjan's algorithm in O(n + m). comp[u] is numbered so that every edge goes to the same or a smaller number.
struct SCC {
    const vector<vector<int>>& g;
    vector<int> comp, low, at, st;
    int count = 0, timer = 0;
    SCC(const vector<vector<int>>& g) : g(g), comp(g.size(), -1), low(g.size()), at(g.size(), -1) {
        for (int u = 0; u < (int)g.size(); u++) if (at[u] < 0) dfs(u);
    }
    void dfs(int u) {
        at[u] = low[u] = timer++;
        st.push_back(u);
        for (int v : g[u]) {
            if (at[v] < 0) dfs(v), low[u] = min(low[u], low[v]);
            else if (comp[v] < 0) low[u] = min(low[u], at[v]);
        }
        if (low[u] != at[u]) return;
        for (int v = -1; v != u; st.pop_back()) comp[v = st.back()] = count;
        count++;
    }
};
