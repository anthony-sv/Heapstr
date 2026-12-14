# Fenwick tree
# Point add and prefix sums in O(log n). Counts from 0, ranges are [l, r).
class Fenwick:
    def __init__(self, n):
        self.t = [0] * (n + 1)
    def add(self, i, x):
        i += 1
        while i < len(self.t):
            self.t[i] += x
            i += i & -i
    def sum(self, r):
        s = 0
        while r > 0:
            s += self.t[r]
            r -= r & -r
        return s
    def range(self, l, r):
        return self.sum(r) - self.sum(l)
