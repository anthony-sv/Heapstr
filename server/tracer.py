"""Runs a Python program and records what every variable holds before each line.

Reads {"src", "input", "fold", "skip", "quiet", "lasts"} as JSON on stdin and prints the recording as JSON.
The program itself needs no changes. With fold, each loop is recorded for that many rounds and the
rest of it runs unrecorded; functions named in skip run without being stepped through, and each
pair of lines in quiet runs, with everything in between, in one step.
"""
import ast
import io
import json
import sys
from collections import deque

MAX_STEPS = 3000
MAX_BYTES = 12_000_000
MAX_CELLS = 64
FILE = '<lesson>'


class Enough(BaseException):
    """Stops the program once the recording is full."""


def scalar(v):
    return v is None or isinstance(v, (int, float, str))


def text(v):
    s = v if isinstance(v, str) else repr(v)
    return s if len(s) <= 40 else s[:39] + '…'


def describe(v):
    """The JSON form of a value that can be drawn, or None."""
    if isinstance(v, str):
        return {'t': 'scalar', 'v': text(v), 'chars': list(v)} if 0 < len(v) <= MAX_CELLS else {'t': 'scalar', 'v': text(v)}
    if scalar(v):
        return {'t': 'scalar', 'v': text(v)}
    if isinstance(v, deque):
        return {'t': 'queue', 'v': [text(x) for x in v]} if len(v) <= MAX_CELLS else {'t': 'big', 'n': len(v)}
    if isinstance(v, (set, frozenset)):
        if len(v) > MAX_CELLS:
            return {'t': 'big', 'n': len(v)}
        try:
            items = sorted(v)
        except TypeError:
            items = list(v)
        return {'t': 'set', 'v': [text(x) for x in items]}
    if isinstance(v, dict):
        return {'t': 'dict', 'v': [[text(k), text(x)] for k, x in v.items()]} if len(v) <= MAX_CELLS else {'t': 'big', 'n': len(v)}
    if isinstance(v, (list, tuple)):
        if len(v) > MAX_CELLS:
            return {'t': 'big', 'n': len(v)}
        if v and all(isinstance(r, list) for r in v):
            if any(len(r) > MAX_CELLS for r in v):
                return {'t': 'big', 'n': len(v)}
            return {'t': 'rows', 'v': [[text(x) for x in r] for r in v]}
        return {'t': 'list', 'v': [text(x) for x in v]}
    return None


def pointers(tree):
    """Which variables index which lists: a[i] makes i a pointer into a."""
    found = []

    def add(name, index, axis):
        if isinstance(index, ast.Slice):
            for side in (index.lower, index.upper):
                if side is not None:
                    add(name, side, axis)
        elif isinstance(index, ast.Name) and [name, index.id, axis] not in found:
            found.append([name, index.id, axis])

    for n in ast.walk(tree):
        if isinstance(n, ast.Subscript):
            if isinstance(n.value, ast.Name):
                add(n.value.id, n.slice, 0)
            elif isinstance(n.value, ast.Subscript) and isinstance(n.value.value, ast.Name):
                add(n.value.value.id, n.slice, 1)
        # i = bisect_left(a, x) is a place in a.
        if isinstance(n, ast.Assign) and len(n.targets) == 1 and isinstance(n.targets[0], ast.Name) and isinstance(n.value, ast.Call):
            f, args = n.value.func, n.value.args
            called = f.id if isinstance(f, ast.Name) else f.attr if isinstance(f, ast.Attribute) else ''
            if called in ('bisect_left', 'bisect_right', 'bisect') and args and isinstance(args[0], ast.Name):
                add(args[0].id, n.targets[0], 0)
        loops = [n] if isinstance(n, (ast.For, ast.comprehension)) else []
        for f in loops:
            it, to = f.iter, f.target
            if (isinstance(it, ast.Call) and isinstance(it.func, ast.Name) and it.func.id == 'enumerate' and it.args
                    and isinstance(it.args[0], ast.Name) and isinstance(to, ast.Tuple) and isinstance(to.elts[0], ast.Name)):
                add(it.args[0].id, to.elts[0], 0)
    return found


HEAPQ = ('heappush', 'heappop', 'heapify', 'heapreplace', 'heappushpop')


def heaps(tree):
    """Lists that heapq works on, which are binary heaps however they look."""
    found = set()
    for n in ast.walk(tree):
        if isinstance(n, ast.Call) and n.args and isinstance(n.args[0], ast.Name):
            f = n.func
            called = f.id if isinstance(f, ast.Name) else f.attr if isinstance(f, ast.Attribute) else ''
            if called in HEAPQ:
                found.add(n.args[0].id)
    return found


def record(src, given, fold=0, skip=(), lasts=(), quiet=()):
    tree = ast.parse(src, FILE)
    heap_names = heaps(tree)
    # Each loop's lines, and the line where it checks whether to go round again.
    loops = sorted((n.lineno, n.end_lineno, n.lineno) for n in ast.walk(tree) if isinstance(n, (ast.For, ast.While, ast.AsyncFor)))
    rounds = {}  # frame -> [[loop, rounds begun, in its body]] for the loops it is in
    folding = None  # [frame, loop, rounds, in its body]: the rest of a loop, running unrecorded
    skipping = None
    veil = None  # (frame, first line, last line): lines a comment skips, running unrecorded after their first step
    # When loops were cut short before, how many rounds each cut ran, in order: the last round of each is recorded.
    # Cuts inside such a last round weren't in that run, so they aren't counted.
    lasts = [-1 if n is None else n for n in lasts]
    resumed, cuts = None, 0
    scope = {'__name__': '__main__'}
    steps, size = [], 0
    out = io.StringIO()

    def snapshot(frame):
        names = dict(scope)
        if frame.f_locals is not scope:
            names.update(frame.f_locals)
        shown = {}
        for k, v in names.items():
            if not k.startswith('__'):
                d = describe(v)
                if d is not None and k in heap_names and d['t'] == 'list':
                    d = {'t': 'heap', 'v': d['v'], 'min': True}
                if d is not None:
                    shown[k] = d
        return shown

    def arg(v):
        """An argument as Python writes it; a list or an object is …, so each argument keeps its place."""
        if v is None or isinstance(v, (bool, int, float, str)):
            return text(repr(v))
        if isinstance(v, tuple) and len(v) <= 4 and all(x is None or isinstance(x, (bool, int, float, str)) for x in v):
            return text(repr(v))
        return '…'

    def calls(frame):
        stack = []
        while frame is not None and frame.f_code.co_filename == FILE:
            c = frame.f_code
            if not c.co_name.startswith('<'):
                names = [a for a in c.co_varnames[:c.co_argcount] if a not in ('self', 'cls')]
                args = ', '.join(arg(frame.f_locals.get(a)) for a in names)
                stack.append(f'{c.co_name}({args})')
            frame = frame.f_back
        return stack[::-1]

    def put(line, frame, **extra):
        nonlocal size
        step = {'line': line, 'vars': snapshot(frame), 'stack': calls(frame), 'out': len(out.getvalue()), **extra}
        size += len(json.dumps(step))
        steps.append(step)
        if len(steps) >= MAX_STEPS or size > MAX_BYTES:
            raise Enough

    def counts(lo, hi, check, line, was_body):
        """Whether this line begins a round: the body starts after the check. A loop on one line has a round per visit."""
        body = line != check or lo == hi
        return body, body and (not was_body or lo == hi)

    def skipped(frame, event, arg):
        nonlocal skipping
        if event == 'return' and frame is skipping:
            skipping = None
        return skipped

    def hook(frame, event, arg):
        nonlocal folding, skipping, veil, resumed, cuts
        code = frame.f_code
        if code.co_filename != FILE or (code.co_name.startswith('<') and code.co_name != '<module>'):
            return None
        if event == 'call':
            # Calls made while a loop runs unrecorded, or from a skipped function, aren't followed at all.
            if folding is not None or skipping is not None or veil is not None:
                return None
            if code.co_name in skip:
                skipping = frame
                frame.f_trace_lines = False
                return skipped
            return hook
        if veil is not None and frame is veil[0]:
            if event == 'line' and veil[1] <= frame.f_lineno <= veil[2]:
                return hook
            if event in ('line', 'return'):
                veil = None
        if event == 'line' and quiet and veil is None:
            veil = next(((frame, lo, hi) for lo, hi in quiet if lo <= frame.f_lineno <= hi), None)
        if folding is not None and frame is folding[0]:
            lo, hi, check = loops[folding[1]]
            if event == 'line' and lo <= frame.f_lineno <= hi:
                folding[3], new = counts(lo, hi, check, frame.f_lineno, folding[3])
                if not new or folding[2] + 1 != folding[4]:
                    folding[2] += new
                    return hook
                # The last round begins: it is recorded like the first ones.
                ran, resumed, folding = folding[2], [frame, folding[1]], None
                put(check, frame, ran=ran, last=True)
            elif event in ('line', 'return'):
                # On one line, where its rounds begin can't be told from its steps: no number then.
                ran, folding = None if lo == hi else folding[2], None
                put(check, frame, ran=ran)
        if resumed is not None and frame is resumed[0] and (event == 'return' or (event == 'line' and not loops[resumed[1]][0] <= frame.f_lineno <= loops[resumed[1]][1])):
            resumed = None
        ends = event == 'return' and code.co_name == '<module>'
        if event == 'return':
            rounds.pop(frame, None)
        if event == 'line' and fold:
            line = frame.f_lineno
            mine = [x for x in rounds.get(frame, []) if loops[x[0]][0] <= line <= loops[x[0]][1]]
            mine += [[k, 0, False] for k, (lo, hi, _) in enumerate(loops) if lo <= line <= hi and all(x[0] != k for x in mine)]
            mine.sort(key=lambda x: loops[x[0]])
            rounds[frame] = mine
            for i, x in enumerate(mine):
                lo, hi, check = loops[x[0]]
                x[2], new = counts(lo, hi, check, line, x[2])
                x[1] += new
                if x[1] > fold:
                    last = -1
                    if resumed is None:
                        last = lasts[cuts] if cuts < len(lasts) else -1
                        cuts += 1
                    if last == 1:
                        # Only one round more, and it is the last: it is recorded as it is.
                        x[1] = float('-inf')
                        resumed = [frame, x[0]]
                        continue
                    # The next round begins: the rest of the loop runs unrecorded, and one step says how many rounds that was.
                    del mine[i:]
                    folding = [frame, x[0], 1, True, last]
                    put(check, frame, fold=True)
                    return hook
        if event == 'line' or ends:
            put(0 if ends else frame.f_lineno, frame)
        return hook

    error, cut = None, False
    real = sys.stdin, sys.stdout
    sys.stdin, sys.stdout = io.StringIO(given), out
    sys.settrace(hook)
    try:
        exec(compile(tree, FILE, 'exec'), scope)
    except Enough:
        cut = True
    except SystemExit:
        pass
    except BaseException as e:
        line, tb = None, e.__traceback__
        while tb:
            if tb.tb_frame.f_code.co_filename == FILE:
                line = tb.tb_lineno
            tb = tb.tb_next
        error = {'line': line, 'text': f'{type(e).__name__}: {e}'}
    finally:
        sys.settrace(None)
        sys.stdin, sys.stdout = real
    reads = [n.lineno for n in ast.walk(tree) if isinstance(n, ast.Call) and (
        (isinstance(n.func, ast.Name) and n.func.id in ('input', 'open'))
        or (isinstance(n.func, ast.Attribute) and n.func.attr in ('readline', 'readlines', 'read')))]
    return {'pointers': pointers(tree), 'steps': steps, 'out': out.getvalue()[:20000], 'error': error, 'cut': cut, 'reads': sorted(set(reads))}


def main():
    job = json.loads(sys.stdin.buffer.read())
    try:
        result = record(job['src'], job['input'], job.get('fold', 0), set(job.get('skip', [])), job.get('lasts', []), job.get('quiet', []))
    except SyntaxError as e:
        result = {'pointers': [], 'steps': [], 'out': '', 'error': {'line': e.lineno, 'text': f'{type(e).__name__}: {e.msg}'}, 'cut': False, 'reads': []}
    sys.stdout.write(json.dumps(result))


main()
