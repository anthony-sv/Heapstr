// Points and vectors
// Exact with long long up to about 10^9. cross > 0 means b is to the left of a.
struct Point {
    long long x = 0, y = 0;
    Point operator+(Point o) const { return {x + o.x, y + o.y}; }
    Point operator-(Point o) const { return {x - o.x, y - o.y}; }
    bool operator==(const Point& o) const { return x == o.x && y == o.y; }
    bool operator<(const Point& o) const { return x != o.x ? x < o.x : y < o.y; }
    long long cross(Point o) const { return x * o.y - y * o.x; }
    long long dot(Point o) const { return x * o.x + y * o.y; }
    long long norm() const { return dot(*this); }
};
/** Above 0 when a, b, c turn left, below 0 when right, 0 when they are on one line. */
long long turn(Point a, Point b, Point c) { return (b - a).cross(c - a); }
