// Closest pair
// The smallest squared distance between two points, O(n log n). Needs at least two points.
// needs: geometry/point
long long closestPair(vector<Point> p) {
    sort(p.begin(), p.end());
    long long best = LLONG_MAX;
    auto byY = [](Point a, Point b) { return a.y != b.y ? a.y < b.y : a.x < b.x; };
    set<Point, decltype(byY)> near(byY);
    for (size_t i = 0, j = 0; i < p.size(); i++) {
        if (i && p[i] == p[i - 1]) return 0;
        long long r = best == LLONG_MAX ? (long long)3e9 : (long long)sqrtl(best) + 1;
        while (p[i].x - p[j].x > r) near.erase(p[j++]);
        for (auto it = near.lower_bound({LLONG_MIN / 4, p[i].y - r}); it != near.end() && it->y <= p[i].y + r; ++it) best = min(best, (p[i] - *it).norm());
        near.insert(p[i]);
    }
    return best;
}
