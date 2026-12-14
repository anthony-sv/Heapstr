# Union-find
# Union by size with path compression, without recursion.
class DSU:
    def __init__(self, n):
        self.p = [-1] * n
    def find(self, x):
        root = x
        while self.p[root] >= 0:
            root = self.p[root]
        while x != root:
            self.p[x], x = root, self.p[x]
        return root
    def size(self, x):
        return -self.p[self.find(x)]
    def join(self, a, b):
        a, b = self.find(a), self.find(b)
        if a == b:
            return False
        if self.p[a] > self.p[b]:
            a, b = b, a
        self.p[a] += self.p[b]
        self.p[b] = a
        return True
