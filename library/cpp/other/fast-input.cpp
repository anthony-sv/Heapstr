// Fast input
// Reads whole numbers several times faster than cin. Don't mix it with cin or scanf.
inline int readChar() {
    static char buf[1 << 16];
    static size_t at = 0, len = 0;
    if (at == len) { at = 0, len = fread(buf, 1, sizeof buf, stdin); if (!len) return -1; }
    return buf[at++];
}
template <class T = int> T readInt() {
    int c = readChar();
    while (c != '-' && (c < '0' || c > '9')) { if (c == -1) return 0; c = readChar(); }
    bool neg = c == '-';
    if (neg) c = readChar();
    T x = 0;
    for (; c >= '0' && c <= '9'; c = readChar()) x = x * 10 + (c - '0');
    return neg ? -x : x;
}
