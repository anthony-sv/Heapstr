// Goes in front of a program that is being recorded. instrument.ts adds the calls that use it.
// Before each line it writes down what every variable holds, as one line of JSON.
#include <algorithm>
#include <array>
#include <csignal>
#include <cstdint>
#include <cstdio>
#include <cstdlib>
#include <cstring>
#include <deque>
#include <exception>
#include <iostream>
#include <memory>
#include <optional>
#include <queue>
#include <sstream>
#include <stack>
#include <string>
#include <string_view>
#include <tuple>
#include <type_traits>
#include <utility>
#include <vector>
#ifdef _WIN32
#include <fcntl.h>
#include <io.h>
#else
#include <unistd.h>
#endif

#if defined(__GNUC__) && !defined(_WIN32)
// Makes a failed check end in a signal, so that what was recorded up to there is kept.
extern "C" __attribute__((used, visibility("default"))) const char* __ubsan_default_options() { return "abort_on_error=1"; }
#endif

namespace heapstr_ {
using std::size_t;
using Str = std::string;

constexpr int MAX_STEPS = 3000;
constexpr size_t MAX_BYTES = 12'000'000, MAX_CELLS = 64, LOOK = 2048, LOOK_ROWS = 128, MAX_TEXT = 40;

#ifdef _WIN32
inline int dup_(int f) { return _dup(f); }
inline void write_(int f, const char* p, size_t n) { while (n) { int k = _write(f, p, unsigned(n > 1 << 20 ? 1 << 20 : n)); if (k <= 0) return; p += k, n -= size_t(k); } }
inline long long at_() { return _lseeki64(1, 0, SEEK_CUR); }
#else
inline int dup_(int f) { return dup(f); }
inline void write_(int f, const char* p, size_t n) { while (n) { auto k = write(f, p, n); if (k <= 0) return; p += k, n -= size_t(k); } }
inline long long at_() { return lseek(1, 0, SEEK_CUR); }
#endif

// ---- text ----

inline void quote(Str& out, std::string_view s) {
    out += '"';
    for (size_t i = 0; i < s.size(); i++) {
        unsigned char c = (unsigned char)s[i];
        if (c == '"' || c == '\\') out += '\\', out += char(c);
        else if (c < 32 || c == 127) { char b[8]; std::snprintf(b, sizeof b, "\\u%04x", c); out += b; }
        else if (c < 128) out += char(c);
        else {
            // Whole UTF-8 characters pass, anything else becomes a question mark.
            int more = c >= 0xf0 && c < 0xf5 ? 3 : c >= 0xe0 ? 2 : c >= 0xc2 && c < 0xe0 ? 1 : 0;
            bool ok = more && c < 0xf5 && i + size_t(more) < s.size() + 0;
            for (int k = 1; ok && k <= more; k++) ok = ((unsigned char)s[i + size_t(k)] & 0xc0) == 0x80;
            if (ok) { out.append(s.substr(i, size_t(more) + 1)); i += size_t(more); }
            else out += '?';
        }
    }
    out += '"';
}
inline Str cut(Str s) {
    if (s.size() <= MAX_TEXT) return s;
    size_t n = MAX_TEXT - 1;
    while (n && ((unsigned char)s[n] & 0xc0) == 0x80) n--;
    return s.substr(0, n) + "\xe2\x80\xa6";
}

// ---- what kinds of things there are ----

class Fields;
template <class T> struct Is { static constexpr bool tuple = false, optional = false, stack = false, heap = false, deque = false; };
template <class A, class B> struct Is<std::pair<A, B>> : Is<void> { static constexpr bool tuple = true; };
template <class... A> struct Is<std::tuple<A...>> : Is<void> { static constexpr bool tuple = true; };
template <class A> struct Is<std::optional<A>> : Is<void> { static constexpr bool optional = true; };
template <class... A> struct Is<std::stack<A...>> : Is<void> { static constexpr bool stack = true; };
template <class... A> struct Is<std::queue<A...>> : Is<void> { static constexpr bool stack = true; };
template <class... A> struct Is<std::priority_queue<A...>> : Is<void> { static constexpr bool heap = true; };
template <class... A> struct Is<std::deque<A...>> : Is<void> { static constexpr bool deque = true; };

template <class T> constexpr bool is_text = std::is_same_v<T, Str> || std::is_same_v<T, std::string_view>;
template <class T> constexpr bool is_whole = std::is_integral_v<T>
#ifdef __SIZEOF_INT128__
    || std::is_same_v<T, __int128> || std::is_same_v<T, unsigned __int128>
#endif
    ;
template <class T> concept User = requires(const T& x, Fields& f) { x.heapstr_each_(f); };
template <class T> concept Printed = User<T> && requires(std::ostream& o, const T& x) { o << x; };
template <class T> concept Range = !is_text<T> && !User<T> && requires(const T& x) { x.begin(); x.end(); x.size(); };
// GCC's order statistics tree has a mapped_type as well, but holds nothing in it.
template <class T> concept Map = Range<T> && requires { typename T::key_type; typename T::mapped_type; } && std::is_same_v<typename T::value_type, std::pair<const typename T::key_type, typename T::mapped_type>>;
template <class T> concept Set = Range<T> && !Map<T> && requires { typename T::key_type; };
template <class T> concept Bits = !Range<T> && requires(const T& x) { x.to_string(); x.count(); x.size(); };
template <class T> concept Row = std::is_array_v<T> || (Range<T> && !Map<T>);

/** The variables inside a struct, or the fields of the object whose function is running. */
using Show = bool (*)(const void*, Str&);
struct Entry { const char* name; const void* at; Show show; void (*each)(const void*, Fields&); Str (*text)(const void*); };
template <class T> Entry entry(const char* name, const T& x);
class Fields {
public:
    std::vector<Entry> v;
    template <class T> void operator()(const char* name, const T& x) { if constexpr (!std::is_function_v<T>) v.push_back(entry(name, x)); }
};

/** A value in a few letters, for a cell. Null when there is no sensible way. */
template <class T> bool brief(const T& x, Str& out);

template <class T> Str whole(T x) {
    if constexpr (std::is_signed_v<T> || sizeof(T) == 16) {
        if (x < 0) { if (x == T(-x) && x) return "-∞"; return "-" + whole(T(-x)); }
    }
    if constexpr (sizeof(T) >= 4) {
        if (x == T(0x3f3f3f3f) || x == T(2147483647)) return "∞";
        if constexpr (sizeof(T) >= 8) if (x >= T(1000000000000000000LL) || x == T(0x3f3f3f3f3f3f3f3fLL)) if (sizeof(T) == 8) return "∞";
        if (x >= T(1000000000) && x % T(1000000000) == 0) return whole(T(x / T(1000000000))) + "e9";
    }
    if (x == 0) return "0";
    Str s;
    for (; x != 0; x = T(x / 10)) s += char('0' + int(x % 10));
    std::reverse(s.begin(), s.end());
    return s;
}

template <class R> void listed(const R& r, Str& out) {
    out += '[';
    size_t n = 0;
    for (auto it = std::begin(r); it != std::end(r); ++it) {
        Str s;
        const auto& x = *it;
        if (n++ == 8 || !brief(x, s)) { out += "…"; break; }
        if (n > 1) out += ", ";
        out += s;
    }
    out += ']';
}

template <class T> bool brief(const T& x, Str& out) {
    if constexpr (std::is_same_v<T, bool>) out += x ? "true" : "false";
    else if constexpr (std::is_same_v<T, std::vector<bool>::reference> || std::is_same_v<T, std::vector<bool>::const_reference>) out += bool(x) ? "1" : "0";
    else if constexpr (std::is_same_v<T, char>) { if (x >= 32 && x < 127) out += x; else out += whole(int(x)); }
    else if constexpr (is_whole<T>) out += whole(x);
    else if constexpr (std::is_floating_point_v<T>) { char b[40]; std::snprintf(b, sizeof b, "%.8Lg", (long double)x); out += b; }
    else if constexpr (std::is_enum_v<T>) out += whole((long long)x);
    else if constexpr (is_text<T>) out += x;
    else if constexpr (Is<T>::tuple) {
        bool ok = true, first = true;
        out += '(';
        std::apply([&](const auto&... y) { ((out += first ? "" : ", ", first = false, ok = brief(y, out) && ok), ...); }, x);
        out += ')';
        return ok;
    } else if constexpr (Is<T>::optional) { if (x) return brief(*x, out); out += "none"; }
    else if constexpr (Bits<T>) { Str s = x.to_string(); out += s; }
    else if constexpr (Printed<T>) { std::ostringstream o; o << x; out += o.str(); }
    else if constexpr (User<T>) {
        Fields f;
        x.heapstr_each_(f);
        if (f.v.empty()) return false;
        if (f.v.size() > 1) out += '(';
        for (size_t i = 0; i < f.v.size(); i++) { if (i) out += ", "; Str s = f.v[i].text ? f.v[i].text(f.v[i].at) : Str("…"); out += s; }
        if (f.v.size() > 1) out += ')';
    } else if constexpr (std::is_array_v<T> || (Range<T> && !Map<T>)) listed(x, out);
    else return false;
    return true;
}
/** In a list, true and false would only take up room. */
template <class T> Str cell(const T& x) {
    if constexpr (std::is_same_v<T, bool>) return x ? "1" : "0";
    else { Str s; brief(x, s); return cut(s); }
}
template <class T> constexpr bool cells = !std::is_pointer_v<T> && !std::is_function_v<T>;

// ---- a whole variable ----

/**
 * Contest programs make arrays as large as the limits allow and use the start of them. So a long one is written
 * up to the last value that differs from what it's filled with; `n` and `fill` let the app put the rest back.
 */
template <class R> size_t trimmed(const R& r, size_t k, const Str& fill) {
    using E = std::remove_cv_t<std::remove_reference_t<decltype(r[0])>>;
    if constexpr (std::is_arithmetic_v<E>) {
        // Numbers are compared as they are: writing thousands of them out at every step would take too long.
        if (!k) return 0;
        const E last = r[k - 1];
        if (cell(last) == fill) while (k && r[k - 1] == last) k--;
    } else while (k && cell(r[k - 1]) == fill) k--;
    return k;
}
template <class R> size_t used(const R& r, size_t n, Str& fill) {
    size_t look = n < LOOK ? n : LOOK;
    fill = cell(r[look - 1]);
    return trimmed(r, look, fill);
}
template <class R> void run(const R& r, size_t n, Str& out) {
    out += '[';
    for (size_t i = 0; i < n; i++) { if (i) out += ','; quote(out, cell(r[i])); }
    out += ']';
}
template <class R> size_t size_of(const R& r) { if constexpr (std::is_array_v<R>) return std::extent_v<R>; else return r.size(); }
inline void big(Str& out, size_t n) { out += "{\"t\":\"big\",\"n\":" + std::to_string(n) + "}"; }

/** Containers without [] are copied into something that has it. */
template <class R> void plain(const char* kind, const R& r, Str& out, const char* more = "") {
    if (r.size() > MAX_CELLS) return big(out, r.size());
    std::vector<Str> v;
    for (auto it = r.begin(); it != r.end(); ++it) { const auto& x = *it; v.push_back(cell(x)); }
    out += "{\"t\":\"", out += kind, out += "\",\"v\":[";
    for (size_t i = 0; i < v.size(); i++) { if (i) out += ','; quote(out, v[i]); }
    out += ']', out += more, out += '}';
}
/**
 * The red-black tree GCC keeps a std::set in, read through its iterators: for each value in order,
 * the places of its left and right children, and whether it is red. Other libraries add nothing.
 */
template <class T> void shape(const T& x, Str& out) {
    if constexpr (requires { x.end()._M_node->_M_left; x.end()._M_node->_M_parent; x.end()._M_node->_M_color; }) {
        using P = decltype(x.end()._M_node);
        std::vector<P> at;
        for (auto it = x.begin(); it != x.end(); ++it) at.push_back(it._M_node);
        auto place = [&](P p) { auto i = std::find(at.begin(), at.end(), p); return i == at.end() ? Str("-1") : std::to_string(i - at.begin()); };
        out += ",\"rb\":{\"root\":" + place(x.end()._M_node->_M_parent) + ",\"l\":[";
        for (size_t i = 0; i < at.size(); i++) { if (i) out += ','; out += place(at[i]->_M_left); }
        out += "],\"r\":[";
        for (size_t i = 0; i < at.size(); i++) { if (i) out += ','; out += place(at[i]->_M_right); }
        out += "],\"red\":\"";
        // Red is GCC's _S_red, the colour enum's zero; written so other libraries never see the name.
        for (auto p : at) out += p->_M_color == decltype(p->_M_color)(0) ? '1' : '0';
        out += "\"}";
    }
}
template <class R> void indexed(const char* kind, const R& r, Str& out) {
    size_t n = size_of(r);
    Str fill;
    size_t k = n <= MAX_CELLS ? n : used(r, n, fill);
    if (k > MAX_CELLS) return big(out, n);
    out += "{\"t\":\"", out += kind, out += "\",\"v\":";
    run(r, k, out);
    if (n > MAX_CELLS) { out += ",\"n\":" + std::to_string(n) + ",\"fill\":"; quote(out, fill); }
    out += '}';
}
template <class R> void table(const R& r, Str& out) {
    size_t n = size_of(r), look = n <= MAX_CELLS ? n : n < LOOK_ROWS ? n : LOOK_ROWS, wide = 0;
    Str fill;
    std::vector<Str> rows(look);
    for (size_t i = 0; i < look; i++) {
        const auto& row = r[i];
        using Q = std::remove_cv_t<std::remove_reference_t<decltype(row)>>;
        if constexpr (std::is_array_v<Q> || requires { row[0]; row.size(); }) {
            size_t m = size_of(row), k = m;
            if (m > MAX_CELLS) {
                // Rows share one filling, taken from the first, so that they can be compared.
                size_t most = m < LOOK_ROWS ? m : LOOK_ROWS;
                if (!wide) fill = cell(row[most - 1]);
                wide = std::max(wide, m);
                k = trimmed(row, most, fill);
                if (k > MAX_CELLS) return big(out, n);
            }
            run(row, k, rows[i]);
        } else {
            if (row.size() > MAX_CELLS) return big(out, n);
            rows[i] = "[";
            for (auto it = row.begin(); it != row.end(); ++it) { const auto& x = *it; if (it != row.begin()) rows[i] += ','; quote(rows[i], cell(x)); }
            rows[i] += ']';
        }
    }
    size_t k = look;
    Str same = look ? rows[look - 1] : Str();
    if (n > MAX_CELLS) while (k && rows[k - 1] == same) k--;
    if (k > MAX_CELLS) return big(out, n);
    out += "{\"t\":\"rows\",\"v\":[";
    for (size_t i = 0; i < k; i++) { if (i) out += ','; out += rows[i]; }
    out += ']';
    if (n > MAX_CELLS) out += ",\"n\":" + std::to_string(n) + ",\"row\":" + same;
    if (wide) out += ",\"wide\":" + std::to_string(wide) + ",\"fill\":", quote(out, fill);
    out += '}';
}
/** The container inside a stack or queue, which is only open to classes built on it. */
template <class A> const typename A::container_type& inner(const A& a) { struct Open : A { static const typename A::container_type& get(const A& a) { return a.*&Open::c; } }; return Open::get(a); }

template <class T> bool show(const T& x, Str& out) {
    if constexpr (is_text<T>) {
        out += "{\"t\":\"scalar\",\"v\":", quote(out, cut(Str(x)));
        if (!x.empty() && x.size() <= MAX_CELLS) {
            out += ",\"chars\":[";
            for (size_t i = 0; i < x.size(); i++) { if (i) out += ','; quote(out, std::string_view(&x[i], 1)); }
            out += ']';
        }
        out += '}';
    } else if constexpr (std::is_array_v<T> && std::is_same_v<std::remove_cv_t<std::remove_extent_t<T>>, char>) {
        size_t n = 0;
        while (n < std::extent_v<T> && x[n]) n++;
        return show(Str(x, n), out);
    } else if constexpr (std::is_array_v<T> || (Range<T> && requires { x[0]; x.size(); } && !Map<T> && !Set<T>)) {
        using E = std::remove_cv_t<std::remove_reference_t<decltype(x[0])>>;
        if constexpr (!cells<E>) return false;
        else if constexpr (Map<E>) return false;
        else if constexpr (std::is_array_v<E> && std::is_same_v<std::remove_extent_t<E>, char>) return false;
        else if constexpr (Row<E>) table(x, out);
        else { if constexpr (!std::is_same_v<E, std::vector<bool>::reference>) { Str s; if (size_of(x) && !brief(x[0], s)) return false; } indexed(Is<T>::deque ? "queue" : "list", x, out); }
    } else if constexpr (Map<T>) {
        if (x.size() > MAX_CELLS) return big(out, x.size()), true;
        out += "{\"t\":\"dict\",\"v\":[";
        bool first = true;
        for (const auto& [k, v] : x) { out += first ? "[" : ",["; first = false; quote(out, cell(k)); out += ','; Str s; if (!brief(v, s)) s = "…"; quote(out, cut(s)); out += ']'; }
        out += "]}";
    } else if constexpr (Set<T>) {
        Str more = requires { typename T::key_compare; } ? ",\"sorted\":true" : "";
        if constexpr (requires { typename T::key_compare; }) if (x.size() <= MAX_CELLS) shape(x, more);
        plain("set", x, out, more.c_str());
    }
    else if constexpr (Range<T>) plain("queue", x, out); // a linked list, say
    else if constexpr (Is<T>::stack) return show(std::deque<typename T::value_type>(inner(x).begin(), inner(x).end()), out);
    else if constexpr (Is<T>::heap) {
        if (x.size() > MAX_CELLS) return big(out, x.size()), true;
        // As it is kept: a binary heap in an array, the top first.
        using G = typename T::value_compare;
        constexpr bool least = std::is_same_v<G, std::greater<typename T::value_type>> || std::is_same_v<G, std::greater<>>;
        plain("heap", inner(x), out, least ? ",\"min\":true" : "");
    } else if constexpr (std::is_pointer_v<T> || std::is_member_pointer_v<T> || std::is_function_v<T>) return false;
    else {
        Str s;
        if (!brief(x, s)) return false;
        out += "{\"t\":\"scalar\",\"v\":", quote(out, cut(s)), out += '}';
    }
    return true;
}

template <class T> Entry entry(const char* name, const T& x) {
    using U = std::remove_cv_t<T>;
    Entry e{name, (const void*)std::addressof(x), [](const void* p, Str& out) { return show<U>(*(const U*)p, out); }, nullptr, nullptr};
    if constexpr (User<U> && !Printed<U>) e.each = [](const void* p, Fields& f) { ((const U*)p)->heapstr_each_(f); };
    if constexpr (!std::is_pointer_v<U>) e.text = [](const void* p) { return cell(*(const U*)p); };
    return e;
}

// ---- what is alive right now ----

struct Frame;
inline Frame* top = nullptr;
inline std::vector<Entry>& globals() { static std::vector<Entry> v; return v; }
[[noreturn]] void done(const char* error, bool cut);
inline void record(int line);
inline bool started = false, over = false, ended = false;
inline int steps = 0, channel = 1, line_now = 0;
inline size_t bytes = 0;
inline Str& pending() { static Str* s = new Str; return *s; }

struct Frame {
    int id, parent;
    const char* name;
    bool main, quiet = false, leaving = false;
    Frame* below;
    Fields fields;
    std::vector<Entry> vars, args;
    Frame(int id, int parent, const char* name, bool main);
    ~Frame() { top = below; }
    Frame(const Frame&) = delete;
};
struct Var {
    Frame* in = nullptr;
    template <class T> Var(const char* name, const T& x) { if constexpr (!std::is_function_v<T>) if (top) in = top, in->vars.push_back(entry(name, x)); }
    ~Var() { if (in) in->vars.pop_back(); }
    Var(const Var&) = delete;
};
struct Arg : Var {
    template <class T> Arg(const char* name, const T& x) : Var(name, x) {
        if constexpr (std::is_arithmetic_v<T> || is_text<T> || std::is_enum_v<T>) if (top) top->args.push_back(entry(name, x));
    }
};
/** Where an iterator points in its container: a place, the size for end(), or nothing once it no longer belongs there. */
template <class I, class C> bool iter_at(const I& it, const C& c, Str& out) {
    long long k = -1;
    if constexpr (requires { it - c.begin(); }) { auto d = it - c.begin(); if (d >= 0 && size_t(d) <= size_of(c)) k = (long long)d; }
    else if constexpr (requires { it == c.begin(); }) {
        if (c.size() > MAX_CELLS) return false;
        // Compares positions only, so an iterator to something erased is never read.
        long long i = 0;
        for (auto j = c.begin();; ++j, ++i) { if (j == it) { k = i; break; } if (j == c.end()) break; }
    } else return show(it, out); // a place worked out from an iterator, say: an ordinary value
    if (k < 0) return false;
    out += "{\"t\":\"scalar\",\"v\":\"" + std::to_string(k) + "\",\"iter\":true}";
    return true;
}
template <class I, class C> struct Iter {
    Frame* in = nullptr;
    std::pair<const I*, const C*> both;
    Iter(const char* name, const I& it, const C& c) : both(&it, &c) {
        if (top) in = top, in->vars.push_back(Entry{name, &both, [](const void* p, Str& out) { auto b = (const std::pair<const I*, const C*>*)p; return iter_at(*b->first, *b->second, out); }, nullptr, nullptr});
    }
    ~Iter() { if (in) in->vars.pop_back(); }
    Iter(const Iter&) = delete;
};
struct Global { template <class T> Global(const char* name, const T& x) { if constexpr (!std::is_function_v<T>) globals().push_back(entry(name, x)); } };

/** Ends each round of a range-based loop with a step on the loop's own line, like the check in other loops. */
struct Round {
    int line, flying = std::uncaught_exceptions();
    Round(int line) : line(line) {}
    ~Round() {
        if (!top || top->quiet || std::uncaught_exceptions() > flying) return;
        if (top->leaving) { top->leaving = false; return; }
        record(line);
    }
};
inline void quiet() { if (top) top->quiet = true; }
inline void leave() { if (top) top->leaving = true; }
inline void at(int line) { record(line); }

// ---- writing it down ----

inline void send() { write_(channel, pending().data(), pending().size()); pending().clear(); }

inline void record(int line) {
    if (!started || over) return;
    line_now = line;
    std::cout.flush();
    std::fflush(stdout);

    std::vector<std::pair<Str, Entry>> seen;
    auto see = [&](const Str& name, const Entry& e) {
        for (auto& s : seen) if (s.first == name) { s.second = e; return; }
        seen.push_back({name, e});
    };
    for (auto& e : globals()) see(e.name, e);
    // A function written inside another one sees that one's variables, though not those of calls in between.
    std::vector<Frame*> chain;
    for (Frame* f = top; f;) {
        chain.push_back(f);
        int parent = f->parent;
        if (parent < 0) break;
        do f = f->below; while (f && f->id != parent);
    }
    for (size_t i = chain.size(); i--;) {
        for (auto& e : chain[i]->fields.v) see(e.name, e);
        for (auto& e : chain[i]->vars) see(e.name, e);
    }

    Str s = "{\"line\":" + std::to_string(line) + ",\"vars\":{";
    bool first = true;
    auto write = [&](auto& self, const Str& name, const Entry& e, int depth) -> void {
        if (e.each && depth < 2) {
            Fields f;
            e.each(e.at, f);
            for (auto& x : f.v) self(self, name + "." + x.name, x, depth + 1);
            return;
        }
        size_t before = s.size();
        if (!first) s += ',';
        quote(s, name), s += ':';
        if (e.show(e.at, s)) first = false; else s.resize(before);
    };
    for (auto& [name, e] : seen) write(write, name, e, 0);
    s += "},\"stack\":[";
    std::vector<Frame*> all;
    for (Frame* f = top; f && all.size() < 60; f = f->below) if (!f->main) all.push_back(f);
    for (size_t i = all.size(); i--;) {
        Str call = Str(all[i]->name) + "(";
        for (size_t k = 0; k < all[i]->args.size(); k++) { if (k) call += ", "; call += all[i]->args[k].text(all[i]->args[k].at); }
        quote(s, call + ")");
        if (i) s += ',';
    }
    s += "],\"out\":" + std::to_string(at_()) + (top && top->main ? ",\"main\":true}\n" : "}\n");
    bytes += s.size();
    pending() += s;
    if (pending().size() > 1 << 16) send();
    if (++steps >= MAX_STEPS || bytes > MAX_BYTES) done(nullptr, true);
}

inline void finish(const char* error, bool cut) {
    if (over) return;
    over = true;
    std::cout.flush();
    std::fflush(stdout);
    Str s = "{\"end\":true,\"cut\":" + Str(cut ? "true" : "false") + ",\"dry\":" + (std::cin.fail() || std::feof(stdin) ? "true" : "false") + ",\"line\":" + std::to_string(line_now) + ",\"error\":";
    if (error) quote(s, error); else s += "null";
    s += ",\"out\":";
    Str printed;
    if (std::FILE* f = std::fopen("heapstr-output.txt", "rb")) { printed.resize(20000); printed.resize(std::fread(&printed[0], 1, printed.size(), f)); std::fclose(f); }
    quote(s, printed);
    pending() += s + "}\n";
    send();
}
[[noreturn]] inline void done(const char* error, bool cut) { finish(error, cut); std::_Exit(0); }

/** The last step: everything main still holds when it ends. */
inline void end() { if (!ended) { ended = true; record(0); } }
template <class T> T last(T x) { end(); return x; }

inline void crashed(int signal) {
    std::signal(signal, SIG_DFL);
    done(signal == SIGSEGV ? "Segmentation fault: an index out of bounds, or a null pointer" : signal == SIGFPE ? "Arithmetic error: probably division by zero" : "Aborted", false);
}
inline void start() {
    started = true;
    channel = dup_(1);
    if (!std::freopen("heapstr-output.txt", "wb", stdout)) std::_Exit(9);
    for (int s : {SIGSEGV, SIGFPE, SIGABRT}) std::signal(s, crashed);
    std::set_terminate([] {
        Str why = "Uncaught exception";
        if (auto e = std::current_exception()) try { std::rethrow_exception(e); } catch (const std::exception& x) { why = Str("Uncaught exception: ") + x.what(); } catch (...) {}
        done(why.c_str(), false);
    });
    std::atexit([] { end(); finish(nullptr, false); });
}
inline Frame::Frame(int id, int parent, const char* name, bool main) : id(id), parent(parent), name(name), main(main), below(top) { top = this; if (main && !started) start(); }
} // namespace heapstr_
