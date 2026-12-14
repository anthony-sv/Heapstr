# Segment tree
# Point set and range query in O(log n). Use: SegTree(a, min, float('inf')). Ranges are [l, r).
class SegTree:
    def __init__(self, a, f, start):
        self.n, self.f, self.start = len(a), f, start
        self.t = [start] * len(a) + list(a)
        for i in range(self.n - 1, 0, -1):
            self.t[i] = f(self.t[2 * i], self.t[2 * i + 1])
    def set(self, i, x):
        i += self.n
        self.t[i] = x
        while i > 1:
            i >>= 1
            self.t[i] = self.f(self.t[2 * i], self.t[2 * i + 1])
    def get(self, l, r):
        a = b = self.start
        l += self.n
        r += self.n
        while l < r:
            if l & 1:
                a = self.f(a, self.t[l])
                l += 1
            if r & 1:
                r -= 1
                b = self.f(self.t[r], b)
            l >>= 1
            r >>= 1
        return self.f(a, b)
