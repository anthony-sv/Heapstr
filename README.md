<img src="web/public/logo.svg" width="56" alt="">

# Heapstr

Competitive programming with the whiteboard, the editor and the judge in one window. It runs on your own computer.

![A problem in Heapstr: a tree and an array drawn on the whiteboard with notes, the C++ solution beside them, and the statement below](docs/solve.png)

Paste a problem from Codeforces, AtCoder or CSES and Heapstr reads the statement, limits, constraints and samples. Any test can be put on the board, where it becomes an array, graph or grid that you can edit and draw over.

A problem can have several solutions: copy the one you have to clean it up, try another idea, or write it in another language. Run and stress testing use the solution you are on. A timer at the top counts how long you spend, if you want it to.

## Finding the bug

This solution passes both samples. Compare it with a slow brute force and Heapstr generates inputs until they disagree, then looks for a smaller one:

![Stress test result: for a single node worth -5 the expected answer is -5 and the solution printed 0](docs/stress.png)

The inputs come from the constraints you pasted. You can also generate single tests this way: the largest case, a long path, a star, all values equal, and so on.

If a problem needs inputs with a special structure, write your own generator. It gets a seed and a size, and prints one input.

When a C++ solution fails a test, **Debug run** tries it again with checks for bad indexes, overflow and memory errors, and takes you to the line. On Windows this needs GCC inside WSL. **Step through** plays your solution on a small test, line by line, with everything it holds drawn beside it.

When a problem accepts several answers, write a small checker in any of the languages and Heapstr uses it to judge both tests and stress tests. Checkers made with `testlib.h` work too if you put a copy of it in `workspace/`.

## A library

60 C++ snippets and a few in Python, from a Fenwick tree to link-cut trees, general matching and polynomial multiplication. **Insert** puts one above `main`, along with anything it needs. The algorithms are tested against slow versions of themselves.

Save your own next to them, or use **Add my folder** to list the code files you already keep somewhere. They are ordinary files in [`library/`](library) and `workspace/_library/`, so they can be used without Heapstr too.

## Just a whiteboard

A board doesn't need a problem. Use one to work out an idea or explain it to someone. Arrows hold on to nodes, cells and figures, and follow them when you move things. Notes and labels take Markdown and LaTeX, and code blocks run where they stand.

Arrays can become segment trees or Fenwick trees that show which nodes a range uses. There is also union-find, tries with suffix links, flow networks that find one path at a time, subsets of a bitmask, and a grid for points, lines and convex hulls.

The calculator (press **=**) does everyday and scientific sums with exact integers of any size, and has forms for the contest ones: modular powers and inverses, binomials, CRT, factors, discrete logs. Answers can go on the board.

Write an algorithm in a C++ or Python block, use your drawing as its input, and **Step through** draws its variables after every line: arrays, graphs, queues, maps, structs and the calls in progress.

![A board about trading with a rest day: three states joined by labelled arrows, a highlighted price array, and a Python block that has been run](docs/board.png)

## Lessons

A lesson is a series of boards and programs that you go through one step at a time. Give Heapstr a C++ or Python program and it records the run, then draws the arrays, pointers, queues, graphs and tables as they change. You add a sentence where it matters, or a question that hides the next step until you show it.

![A lesson step: an array with l and r pointers, the running total, and the line of Python being run, with a question underneath](docs/lesson.png)

**Present** fills the screen. Arrow keys and presentation clickers move between steps, and you can draw over any of them while you talk. Five lessons are included: your first contest problem, complexity, two pointers, stacks and queues, and sets, dictionaries and heaps.

**Export** saves a lesson as one file. Someone else can open it from their home screen, and Heapstr won't run its code until they allow it. The lessons in `lessons/` use the same format, so to contribute one, add the file there and open a pull request.

## Install

You need [Node](https://nodejs.org) 22.18 or newer, [pnpm](https://pnpm.io), and a compiler for at least one language.

```
git clone https://github.com/anthony-sv/Heapstr.git
cd Heapstr
pnpm install
pnpm build
pnpm start
```

Then open http://localhost:4700.

| Language | Heapstr uses |
| --- | --- |
| C++ | `g++` on your PATH or inside WSL, or Visual Studio |
| Python | `python` or `python3` |
| C# | the .NET SDK |
| Java | a JDK |

So far it has only been tested on Windows 11. It should work on macOS and Linux; if it doesn't, please open an issue.

> [!WARNING]
> Code runs directly on your computer, with your permissions and no sandbox. Only run code you trust, and don't host Heapstr for other people.

## Shortcuts

| | |
| --- | --- |
| Alt+N | On the home screen: new problem, board or lesson (then P, B or L). Ctrl+N belongs to the browser |
| Right-click, or drag | On the home screen: make folders, folders inside folders, and drag problems, boards and lessons into them (or onto a step of the path at the top to move them back out). Folders only group things; the files stay put. The switch beside the filter shows everything as a list instead, with a preview of whatever the pointer rests on |
| Alt+O, Alt+L | On the home screen: import a lesson file, or your own code library |
| Ctrl+Enter | Run |
| Ctrl+Shift+Enter | Stress test |
| Alt+T | Start or pause the timer on a problem |
| Ctrl+K | Commands, light and dark mode, and quick answers: `2^31 - 1`, `inv 3 998244353`, `C 50 25`, `factor 360360` |
| = | Open the calculator on the board. It's also in the right-click menu |
| ? | All the shortcuts, in the help button at the bottom left |
| V P A S T E H | Select, pen, arrow, figure, text, eraser, pan |
| Shift while drawing a figure | Make it a true circle or square |
| Enter, or double-click, on a figure or arrow | Type on it. `$math$` works; Enter finishes |
| P again | Switch between the pen and the highlighter |
| E again | Switch between erasing part of a drawing and deleting all of it |
| I, with the pen | Pick a colour from the screen (Chrome and Edge) |
| [ and ] | Eraser size |
| C | Add a code block |
| Drag on an empty spot | Pick everything in a box, then move, duplicate or delete it all at once. Shift+click adds or takes out one thing |
| The frame around what's picked | Drag its edge or the move button to move it, a corner to resize it, the turn button to turn it (Shift for steps of 15°, double-click to straighten) |
| Ctrl+A | Pick everything |
| Ctrl+D | Duplicate what's picked |
| Space+drag, or the middle mouse button | Pan |
| Ctrl+V, or drop a file | Put a picture or a GIF on the board. Pasting the address of one works too |
| Right-click something | Bring to front, send to back, lock, duplicate, delete |
| Drag out of the + menu in the dock | Place an array, graph, tree, grid, table, code or a bigger structure where you drop it |
| F | Zoom to fit |
| Shift+drag between nodes | Add or remove an edge |

## The input format

The board, the test generators and stress testing all rely on a short description of the input. Heapstr guesses it from the samples, and you can correct it under **Constraints**:

```
tests t:
n m
a[n]
graph n m w
```

**Syntax**, next to that box, lists everything it understands.

## Your files

Each problem is a folder in `workspace/problems/` containing ordinary files such as `solution.cpp`, `statement.md` and `tests/01.in`, so you can keep using your own editor. Boards and lessons are in `workspace/boards/` and `workspace/lessons/`, and pictures in `workspace/_images/`, where those no board or lesson uses any more are removed after half an hour. The **VS Code** button opens the folder there. Whenever you save a solution in another editor, the tests run in Heapstr. Git ignores that folder. Deleted problems move to `workspace/.trash`.

| Variable | Default | |
| --- | --- | --- |
| `HEAPSTR_WORKSPACE` | `workspace` | where problems are kept |
| `PORT` | `4700` | address of the app |
| `HEAPSTR_IMPORT_PORT` | `10043` | where [Competitive Companion](https://github.com/jmerle/competitive-companion) sends problems |

## Development

`pnpm dev` starts Heapstr with live reload. `pnpm test` runs the tests, including real compiles with whatever you have installed. `pnpm typecheck` checks types.

## License

[MIT](LICENSE)
