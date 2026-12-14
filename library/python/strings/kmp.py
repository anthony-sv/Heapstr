# Prefix function (KMP)
# p[i] is the longest proper prefix of s that ends at i. occurrences gives every place where w starts in s.
def prefix_function(s):
    p = [0] * len(s)
    k = 0
    for i in range(1, len(s)):
        while k and s[i] != s[k]:
            k = p[k - 1]
        if s[i] == s[k]:
            k += 1
        p[i] = k
    return p

def occurrences(s, w):
    p, out, k = prefix_function(w), [], 0
    for i, c in enumerate(s):
        while k and (k == len(w) or c != w[k]):
            k = p[k - 1]
        if c == w[k]:
            k += 1
        if k == len(w):
            out.append(i - k + 1)
    return out
