// Debug printing
// dbg(a, b, v) prints names and values to the error output, with containers and pairs written out.
// Needs C++20.
template <class T> void show(const T& x);
template <class A, class B> void show(const pair<A, B>& p) { cerr << '('; show(p.first); cerr << ", "; show(p.second); cerr << ')'; }
template <class T> void show(const T& x) {
    if constexpr (requires { cerr << x; }) cerr << x;
    else { cerr << '{'; bool first = true; for (const auto& y : x) { if (!first) cerr << ", "; first = false; show(y); } cerr << '}'; }
}
#define dbg(...) [&](const auto&... x) { cerr << "[" #__VA_ARGS__ "] = "; int n = 0; ((cerr << (n++ ? ", " : ""), show(x)), ...); cerr << endl; }(__VA_ARGS__)
