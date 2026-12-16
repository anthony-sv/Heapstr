"""Runs a Python program and records what every variable holds before each line.

Reads {"src", "input"} as JSON on stdin and prints the recording as JSON.
The program itself needs no changes.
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


def record(src, given):
    tree = ast.parse(src, FILE)
    heap_names = heaps(tree)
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

    def calls(frame):
        stack = []
        while frame is not None and frame.f_code.co_filename == FILE:
            c = frame.f_code
            if not c.co_name.startswith('<'):
                args = ', '.join(text(frame.f_locals.get(a)) for a in c.co_varnames[:c.co_argcount] if scalar(frame.f_locals.get(a)))
                stack.append(f'{c.co_name}({args})')
            frame = frame.f_back
        return stack[::-1]

    def hook(frame, event, arg):
        nonlocal size
        code = frame.f_code
        if code.co_filename != FILE or (code.co_name.startswith('<') and code.co_name != '<module>'):
            return None
        ends = event == 'return' and code.co_name == '<module>'
        if event == 'line' or ends:
            step = {'line': 0 if ends else frame.f_lineno, 'vars': snapshot(frame), 'stack': calls(frame), 'out': len(out.getvalue())}
            size += len(json.dumps(step))
            steps.append(step)
            if len(steps) >= MAX_STEPS or size > MAX_BYTES:
                raise Enough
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
        result = record(job['src'], job['input'])
    except SyntaxError as e:
        result = {'pointers': [], 'steps': [], 'out': '', 'error': {'line': e.lineno, 'text': f'{type(e).__name__}: {e.msg}'}, 'cut': False, 'reads': []}
    sys.stdout.write(json.dumps(result))


main()
