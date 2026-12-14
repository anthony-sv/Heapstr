# Dijkstra
# Shortest paths from one node with weights of 0 or more. g[u] holds (v, weight). Unreachable: inf.
from heapq import heappush, heappop

def dijkstra(g, s):
    d = [float('inf')] * len(g)
    d[s] = 0
    q = [(0, s)]
    while q:
        x, u = heappop(q)
        if x > d[u]:
            continue
        for v, w in g[u]:
            if x + w < d[v]:
                d[v] = x + w
                heappush(q, (x + w, v))
    return d
