// Sort by angle
// Orders vectors counterclockwise starting from the positive x axis, without floating point.
// Use: sort(v.begin(), v.end(), byAngle); Take away the centre first. The zero vector isn't allowed.
// needs: geometry/point
bool byAngle(Point a, Point b) {
    auto half = [](Point p) { return p.y < 0 || (p.y == 0 && p.x < 0); };
    return half(a) != half(b) ? half(a) < half(b) : a.cross(b) > 0;
}
