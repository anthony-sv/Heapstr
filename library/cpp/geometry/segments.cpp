// Segments and polygons
// Exact tests with whole numbers. area2 is twice the signed area, positive when counterclockwise.
// where() gives 1 inside, 0 on the border, -1 outside, O(n), for any simple polygon.
// needs: geometry/point
int sign(long long x) { return (x > 0) - (x < 0); }
bool onSegment(Point a, Point b, Point p) { return turn(a, b, p) == 0 && (a - p).dot(b - p) <= 0; }
bool crosses(Point a, Point b, Point c, Point d) { // touching counts
    if (onSegment(a, b, c) || onSegment(a, b, d) || onSegment(c, d, a) || onSegment(c, d, b)) return true;
    return sign(turn(a, b, c)) * sign(turn(a, b, d)) < 0 && sign(turn(c, d, a)) * sign(turn(c, d, b)) < 0;
}
long long area2(const vector<Point>& p) {
    long long s = 0;
    for (size_t i = 0; i < p.size(); i++) s += p[i].cross(p[(i + 1) % p.size()]);
    return s;
}
int where(const vector<Point>& p, Point q) {
    bool in = false;
    for (size_t i = 0; i < p.size(); i++) {
        Point a = p[i], b = p[(i + 1) % p.size()];
        if (onSegment(a, b, q)) return 0;
        if (a.y > b.y) swap(a, b);
        if (a.y <= q.y && q.y < b.y && turn(a, b, q) > 0) in = !in;
    }
    return in ? 1 : -1;
}
