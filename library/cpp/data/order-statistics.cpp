// Order statistics tree
// A set that also answers: s.order_of_key(x), how many are smaller, and *s.find_by_order(k), the k-th from 0.
// Only in GCC. For repeated values store pairs {value, id}.
#include <ext/pb_ds/assoc_container.hpp>
template <class T> using ordered_set = __gnu_pbds::tree<T, __gnu_pbds::null_type, less<T>, __gnu_pbds::rb_tree_tag, __gnu_pbds::tree_order_statistics_node_update>;
