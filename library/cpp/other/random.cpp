// Random numbers
// Seeded by the clock, so nobody can prepare a test against it. rnd(l, r) includes both ends.
mt19937_64 rng(chrono::steady_clock::now().time_since_epoch().count());
long long rnd(long long l, long long r) { return uniform_int_distribution<long long>(l, r)(rng); }
