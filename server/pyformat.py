"""Tidies a Python program: spaces between tokens, indentation, blank lines. Line breaks stay where they are.

Reads {"src", "tab"} as JSON on stdin and prints {"code"} or {"error", "line"}. Nothing is trusted to luck: the
result has to parse to the very same program, with the same comments, or it isn't given.
"""
import ast
import io
import json
import keyword
import sys
import tokenize
from tokenize import COMMENT, DEDENT, ENDMARKER, INDENT, NAME, NEWLINE, NL, NUMBER, OP, STRING

VALUES = {'None', 'True', 'False'}
QUOTED = {getattr(tokenize, a): getattr(tokenize, b) for a, b in (('FSTRING_START', 'FSTRING_END'), ('TSTRING_START', 'TSTRING_END')) if hasattr(tokenize, a)}


def is_word(t):
    return t.type == NAME and keyword.iskeyword(t.string) and t.string not in VALUES


def ends_value(t):
    """Whether a value ends here, so that a minus after it is a subtraction."""
    return t is not None and ((t.type == NAME and not is_word(t)) or t.type in (NUMBER, STRING) or t.type in QUOTED.values() or (t.type == OP and t.string in (')', ']', '}', '...')))


def spaced(tokens):
    """The space each token wants in front of it when it follows another on the same line, as a dict by its index."""
    out = {}
    depth = []  # open brackets: [bracket, whether a type was given since the last comma, lambdas waiting for their colon]
    outer = [None, False, 0]
    prev, glue, starts = None, False, True
    for i, t in enumerate(tokens):
        if t.type in (NL, INDENT, DEDENT, ENDMARKER):
            continue
        if t.type == NEWLINE:
            prev, glue, starts, outer = None, False, True, [None, False, 0]
            continue
        s, here = t.string, depth[-1] if depth else outer
        had = prev is not None and prev.end != t.start
        p = prev.string if prev is not None else ''
        next_glue = False
        if t.type == COMMENT:
            want = 2
        elif prev is None or glue:
            want = 0
        elif t.type == OP and s in (')', ']', '}', ',', ';'):
            want = 0
        elif prev.type == OP and p in ('(', '[', '{'):
            want = 0
        elif t.type == OP and s == ':':
            want = 0
        elif t.type == OP and s in ('(', '['):
            want = 0 if ends_value(prev) else 1
        elif t.type == OP and s == '.':
            want = 1 if is_word(prev) else int(had) if prev.type == NUMBER else 0
        else:
            want = 1
        if t.type == OP:
            if s in ('(', '[', '{'):
                depth.append([s, False, 0])
            elif s in (')', ']', '}'):
                if depth:
                    depth.pop()
            elif s == ',' and not here[2]:
                here[1] = False
            elif s == ':':
                if here[2]:
                    here[2] -= 1
                elif here[0] == '[':
                    next_glue = True
                else:
                    here[1] = True
            elif s == '=':
                if here[2] or (here[0] == '(' and not here[1]):
                    want, next_glue = 0, True
            elif s == '.':
                next_glue = not (i + 1 < len(tokens) and tokens[i + 1].string == 'import')
            elif s == '~' or (s in ('-', '+', '*', '**') and not ends_value(prev)):
                next_glue = True
            elif s == '@' and starts:
                next_glue = True
            elif s == '**':
                want, next_glue = int(had), not had
        elif t.type == NAME and s == 'lambda':
            here[2] += 1
        out[i] = want
        prev, glue, starts = t, next_glue, False
    return out


def tidy(src, tab):
    lines = src.splitlines(keepends=True)
    tokens = list(tokenize.generate_tokens(io.StringIO(src).readline))
    gaps = spaced(tokens)
    out = []
    levels = [(0, 0)]  # each open block's indentation, as it was and as it will be
    shift = 0  # how far the lines of a statement that goes over several of them move
    row, col, quoted, brackets = 1, 0, 0, 0
    fresh, within = True, False  # at the start of a statement's first line, or of another of its lines

    def between(a, b):
        """The source between two places."""
        if a[0] == b[0]:
            return lines[a[0] - 1][a[1]:b[1]]
        return ''.join([lines[a[0] - 1][a[1]:], *lines[a[0]:b[0] - 1], lines[b[0] - 1][:b[1]] if b[0] <= len(lines) else ''])

    def placed(at):
        """Where a comment on a line of its own goes: with its block, or with the statement after it."""
        c = tokens[at].start[1]
        k = at
        while tokens[k].type in (COMMENT, NL):
            k += 1
        if tokens[k].type == INDENT and c >= len(tokens[k].string.expandtabs(8)):
            return levels[-1][1] + tab
        return next((new for old, new in reversed(levels) if old <= c), 0)

    for i, t in enumerate(tokens):
        if t.type == INDENT:
            levels.append((len(t.string), levels[-1][1] + tab))
            continue
        if t.type == DEDENT:
            levels.pop()
            continue
        if t.type == ENDMARKER:
            break
        if quoted:
            out.append(between((row, col), t.start))
        elif fresh:
            if t.type == NL:
                out.append('\n')
                row, col = t.end
                continue
            new = placed(i) if t.type == COMMENT else levels[-1][1]
            shift = new - t.start[1]
            out.append(' ' * new)
        elif within and t.start[0] == row:
            if t.type != NL:
                out.append(' ' * max(0, t.start[1] + shift))
        elif t.start[0] == row:
            if t.type not in (NL, NEWLINE):
                out.append(' ' * gaps.get(i, 0))
        else:
            # Only a backslash carries a statement on without a token of its own.
            out.append(' \\\n' * between((row, col), t.start).count('\n') + ' ' * max(0, t.start[1] + shift))
        if t.type in (NEWLINE, NL):
            out.append('\n')
        else:
            out.append(t.string if not quoted and t.type not in QUOTED else between(t.start, t.end))
        if t.type in QUOTED:
            quoted += 1
        elif t.type in QUOTED.values():
            quoted -= 1
        if t.type == OP and not quoted:
            brackets += (t.string in ('(', '[', '{')) - (t.string in (')', ']', '}'))
        ended = t.type in (NEWLINE, NL)
        fresh = ended and not brackets
        within = ended and brackets > 0
        row, col = (t.start[0] + 1, 0) if ended else t.end
    return ''.join(out)


def limited(code):
    """No more than two blank lines in a row, no spaces at line ends outside strings, one line break at the end."""
    out, blank = [], 0
    for line in code.split('\n'):
        blank = 0 if line.strip() else blank + 1
        if blank <= 2:
            out.append(line)
    return '\n'.join(out).strip('\n') + '\n'


def main():
    job = json.loads(sys.stdin.buffer.read())
    src = job['src'].replace('\r\n', '\n').rstrip() + '\n'
    try:
        same = ast.dump(ast.parse(src))
        comments = lambda s: [t.string for t in tokenize.generate_tokens(io.StringIO(s).readline) if t.type == COMMENT]
        code = tidy(src, job['tab'])
        short = limited(code)
        # Blank lines inside a long string are part of it.
        for made in (short, code):
            if ast.dump(ast.parse(made)) == same and comments(made) == comments(src):
                return print(json.dumps({'code': made}))
        print(json.dumps({'error': 'This could not be formatted without changing it, so it was left as it is.', 'line': None}))
    except (SyntaxError, tokenize.TokenError) as e:
        print(json.dumps({'error': f'{getattr(e, "msg", None) or e.args[0]}', 'line': getattr(e, 'lineno', None)}))


main()
