// Hash that can't be hacked
// Use: unordered_map<long long, int, SafeHash> m;
struct SafeHash {
    size_t operator()(unsigned long long x) const {
        static const unsigned long long seed = chrono::steady_clock::now().time_since_epoch().count();
        x += seed + 0x9e3779b97f4a7c15;
        x = (x ^ (x >> 30)) * 0xbf58476d1ce4e5b9;
        x = (x ^ (x >> 27)) * 0x94d049bb133111eb;
        return x ^ (x >> 31);
    }
};
