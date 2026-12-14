// Convex hull
// Corners counterclockwise from the lowest of the leftmost, O(n log n). Points along a side are left out.
// needs: geometry/point
vector<Point> convexHull(vector<Point> p) {
    sort(p.begin(), p.end());
    p.erase(unique(p.begin(), p.end()), p.end());
    if (p.size() < 3) return p;
    vector<Point> h;
    for (int pass = 0; pass < 2; pass++) {
        size_t keep = h.size() + 1;
        for (Point q : p) {
            while (h.size() > keep && turn(h[h.size() - 2], h.back(), q) <= 0) h.pop_back();
            h.push_back(q);
        }
        h.pop_back();
        reverse(p.begin(), p.end());
    }
    return h;
}
