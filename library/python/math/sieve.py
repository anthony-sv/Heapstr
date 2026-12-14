# Sieve
# low[x] is the smallest prime factor of x, which makes factoring O(log x).
def sieve(n):
    low = list(range(n + 1))
    i = 2
    while i * i <= n:
        if low[i] == i:
            for j in range(i * i, n + 1, i):
                if low[j] == j:
                    low[j] = i
        i += 1
    return low

def factor(x, low):
    out = {}
    while x > 1:
        out[low[x]] = out.get(low[x], 0) + 1
        x //= low[x]
    return out
