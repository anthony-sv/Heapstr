# Heapstr

A workspace for competitive programming: think on a live whiteboard, write code, run it, and break it, all around one problem.

## Run it

Needs Node 22.18 or newer and [pnpm](https://pnpm.io).

```
pnpm install
pnpm build
pnpm start
```

Open http://localhost:4700. While working on Heapstr itself, use `pnpm dev`.

Heapstr finds the compilers you already have:

| Language | Looks for |
| --- | --- |
| C++ | `g++` on PATH, the newest `g++` inside WSL, Visual Studio |
| Python | `python` or `python3` |
| C# | .NET SDK |
| Java | JDK |

## The loop

1. **Import.** Install [Competitive Companion](https://github.com/jmerle/competitive-companion) and click its green plus on a problem page. The name, limits and samples arrive in Heapstr.
2. **Or paste the statement.** Copy it from the problem page and press Ctrl+V on the home screen. The name, limits, samples and constraints are filled in. For a problem that's already open, paste into its Statement tab, below the code. Use "Add link" at the top to keep the address of the original.
3. **Check the constraints.** They give you complexity and overflow hints, and tell the generators what is valid. LaTeX, plain text and copies that lost their superscripts (`2⋅105`) all work.
4. **Think.** "Show on board" turns a test into arrays, graphs and grids you can edit. You can also paste data straight onto the board. Right-click anywhere to add an array, graph, grid, note or code there. The eraser (E) rubs out parts of a drawing, and `[` and `]` change its size; press E again to delete whole things instead. Text notes (T) render Markdown and LaTeX math: `$O(n \log n)$`, or `$$` for a formula on its own line.
5. **Run** with Ctrl+Enter.
6. **Stress test** with Ctrl+Shift+Enter. It compares your solution with a brute force on generated inputs and reduces the first failure to a small one.

Ctrl+K opens commands and a calculator (`inv 3 998244353`, `factor 360360`, `C 50 25`).

## Just the whiteboard

"Just brainstorm" on the home screen opens a full-screen board without tests or a statement. The Code button (C) puts a block of code on any board, with its own input and output, and Ctrl+Enter runs it. "Turn into a problem" adds the rest later and keeps what you drew.

## Input format

One short description drives the board, the generators and stress testing. It is guessed from the samples, and you can edit it:

```
tests t:
n m
a[n]
graph n m w
```

The Syntax link beside the field lists everything it accepts.

## Files

Each problem is a folder in `workspace/` with plain files (`solution.cpp`, `brute.py`, `tests/01.in`), so you can use your own editor alongside. Folders are named after the problem, unless you rename one yourself. Deleted problems go to `workspace/.trash`, which is never emptied for you.

| Variable | Default | |
| --- | --- | --- |
| `HEAPSTR_WORKSPACE` | `workspace` | where problems are kept |
| `PORT` | `4700` | the app |
| `HEAPSTR_IMPORT_PORT` | `10043` | where Competitive Companion sends problems |

## Safety

Heapstr runs code on your computer with your permissions, without a sandbox. Only run code you trust. The server listens on localhost only and refuses requests from other websites. It isn't meant to be hosted for other people as it is.

## License

[MIT](LICENSE)
