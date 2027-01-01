<img src="web/public/logo.svg" width="56" alt="">

# Heapstr

Competitive programming with the whiteboard, the editor and the judge in one window. It runs on your own computer.

![A problem in Heapstr: a tree and an array drawn on the whiteboard with notes, the C++ solution beside them, and the statement below](docs/solve.png)

Paste a problem from Codeforces, AtCoder or CSES, or text copied from a contest PDF, and Heapstr reads the statement, limits, constraints and samples. Any test can be put on the board, where it becomes an array, graph or grid that you can edit and draw over. **Show on board** replaces the last test you drew; **Add to board** keeps it and draws the next one beside it, each with its number above it. When a test holds several test cases, pick which one to draw beside those buttons.

A problem can have several solutions, each in its own tab: copy the one you have to clean it up, try another idea, or write it in another language. Run and stress testing use the tab you are on. A timer at the top counts how long you spend, if you want it to. Every test shows its time and the most memory it used, and going over the memory limit counts as **Too much memory**.

The button beside the name says how it is going: trying, solved, or upsolve later, with a difficulty and tags such as `dp` or `graphs`. CP Lab shows them on every problem, can show only one status, and finds tags when you search. **Stats** counts what you solved each week, by topic and by difficulty, the time on the timer, and what is waiting to be upsolved.

## CP Lab

![CP Lab as a list: folders for a contest and for teaching, a lesson, and problems marked trying, upsolve later or solved, each with its difficulty and tags](docs/home.png)

CP Lab is where your work is kept; the front page shows what Heapstr can do and leads into it (press L). Press Ctrl+V anywhere in the lab to add a problem you copied, or let [Competitive Companion](https://github.com/jmerle/competitive-companion) send it. Everything you make shows as a small picture of what it holds, or as a row in the list view.

Right-click to make a folder, and drag problems, boards, lessons and other folders into it. Folders can go inside folders; drag something onto a step of the path at the top to move it back out. **Show only** narrows the view to problems, boards or lessons, and the switch beside it shows everything as a list, with a preview of whatever the pointer rests on. The status buttons beside it show only what you are trying, have solved, or left to upsolve.

![Stats: 14 solved, 4 still trying and 3 to upsolve, with charts of problems solved each week, by tag and by difficulty](docs/stats.png)

## Finding the bug

This solution passes both samples. Compare it with a slow brute force and Heapstr generates inputs until they disagree, then looks for a smaller one:

![Stress test result: for a single node worth -5 the expected answer is -5 and the solution printed 0](docs/stress.png)

The inputs come from the constraints you pasted. You can also generate single tests this way: the largest case, a long path, a star, all values equal, and so on. A wrong answer opens at the first line that differs, even thousands of lines down, and says so when an output was too long to keep whole.

If a problem needs inputs with a special structure, write your own generator. It gets a seed and a size, and prints one input.

After the tests finish, a C++ solution runs every test again with `-fsanitize=address,undefined -D_GLIBCXX_DEBUG`. These checks catch overflow, bad indexes and memory errors, even on a test that printed the right answer. That test is marked **UB**, with the line and a button to go to it. Times and verdicts come from the normal `-O2` run, and compiler warnings appear under **Warnings**. On Windows the checks need GCC inside WSL, and you can turn them off in **Settings**.

![A range-sum solution passes both tests, then the checks mark both UB for reading a[5] in an array of 5 elements, and Go to line 10 highlights the loop that runs while i <= n](docs/checks.webp)

**Step through** plays your solution on a small test, line by line, with everything it holds drawn beside it.

When a problem accepts several answers, write a small checker in any of the languages and Heapstr uses it to judge both tests and stress tests. Checkers made with `testlib.h` work too if you put a copy of it in `workspace/`.

## Writing code

![The code of a Fenwick tree solution with Ctrl held: the call under the pointer is underlined, and a click goes to the function](docs/editor.png)

**Go to definition.** Ctrl+click a function, variable, type or macro, or press F12, to go to where it is defined. Alt+← goes back. It works in all four languages, within the file.

**Rename** (F2) changes one variable, function or type everywhere it is used, and leaves others with the same name alone. The places are marked before you press Enter, and a name that would get mixed up with another one is refused. It works in all four languages; C++ uses clangd when it is there.

**Extract.** Select an expression and press Ctrl+Alt+V to give it a name on the line above. Other copies of it are replaced too, unless something they use may have changed in between. In C++, select whole lines and press Ctrl+Alt+M to move them into a function, with the parameters it needs; that one needs clangd. All of this is also in the menu of a **right click** in the code. Shift+right click opens the browser's own menu.

**Format** (Shift+Alt+F) tidies the code. C++, C# and Java use clang-format, which comes with LLVM, with Visual Studio's Clang tools and with VS Code's C++ extension; without it only the indentation is fixed. Python needs only Python. Only spaces and line breaks change, and code with a missing bracket is left alone.

**Find and replace** (Ctrl+F, or Ctrl+H to replace) starts with the word under the cursor, counts the matches, and can keep to the lines you selected. With regular expressions on, `Print|Println` finds the whole of either word. Alt+Enter puts a cursor on every match. **Go to a line** (Ctrl+G) shows the line while you type its number, and also takes `+5`, `-5` or `42:7`; Esc brings you back.

**Hotkeys** copy, move, join and delete lines, add cursors, end a line with `;`, or put `// heapstr: skip` around what is selected. Press **?** and click a key to change it.

**Snippets** turn a short word into code: `fori` and Tab writes the loop, and Tab again goes to the next part to fill in. They are suggested as you type, together with the variables and functions of your own code. To add your own, press **?** and open **Snippets**, or select code and pick **Make a snippet of the selected code** in Ctrl+K.

**Minimap** shows the whole file in small beside the code, with your search matches and errors marked; click or drag it to move. Turn it off in **Appearance** or Ctrl+K.

**Rainbow brackets** give each pair its own colour by how deep it is, including the `<` `>` of C++ templates but not what is in strings and comments; a bracket without a partner is red and underlined. **Indent lines** mark each level, brighter for the block the cursor is in, and **Rainbow indent**, off until you turn it on, puts each level on a faint colour. The colours come from your theme, and the width of a level from the file. All three are in **Appearance** and Ctrl+K.

## The STL at hand

In C++, **STL** above the code opens a sheet of the standard library as contests use it: containers, algorithms, bits, views, GCC's ordered set and a few ready-made pieces. Search by name or by what you want to do, like `first greater than x` or `remove duplicates`. Each entry has its cost, the usual mistakes and an example, and **Insert** writes it with variables from your code, so `upper_bound` becomes `auto it = ranges::upper_bound(a, x);`. With C++17 in **Settings** you get the iterator version, and a `set` gets its own `s.upper_bound(x)`. A test compiles and runs every example.

**Point at a name** to read the same thing right there. With clangd you also see the library's own notes or the comment above your function, with its parameters and what it returns, and types, what is behind `auto`, and the size, alignment and offsets of your structs. Names are suggested as you type, and after `s.` everything that `s` has: with clangd that also works for your own structs, `v[0].` and `auto`. What won't compile is underlined when you stop typing. Each of these can be turned off in **Settings**.

**A forgotten `&`** gets a dashed line. In `auto st = c == 'b' ? l : U; st.pop();` only a copy changes, and a function that takes a `string` or a `vector<vector<int>>` by value copies all of it on every call. Point at the line to turn it into a reference, or to keep the copy with `// heapstr: copy`. Copies that you change and then use, or that keep an old value, are left alone. This works without clangd.

clangd comes with LLVM and with Visual Studio's Clang tools. Heapstr gives it the headers of the GCC that compiles your code; for GCC in WSL it copies them once, about 11 MB, to your temporary folder. It stops after ten minutes without use. Errors come from Clang, so now and then it may disagree with GCC, and GCC decides when you run.

## A library

60 C++ snippets and a few in Python, from a Fenwick tree to link-cut trees, general matching and polynomial multiplication. **Insert** puts one above `main`, along with anything it needs. The algorithms are tested against slow versions of themselves.

Save your own next to them, or use **Add my folder** to list the code files you already keep somewhere. A snippet of statements, like fast input setup or a loop over test cases, goes where the cursor is instead; a line `// where: cursor` or `// where: top` at the top of a file says which, if the guess is wrong.

**Settings** also has the C++ standard (17, 20 or 23), warnings (`-Wall -Wextra -Wshadow`), the checks, whether `LOCAL` is defined, extra GCC flags, and for the editor the font size, the indent width, where the formatter puts braces, suggestions and Vim keys. In Vim mode `gd` goes to a definition.

New solutions start from your own starting code if you set one in **Settings**, or pick a whole program in the library and press **Use as my starting code**. C++ is compiled with `-O2` and, unless you turn it off, `LOCAL` defined, so `#ifdef LOCAL` debug output works; it goes to the error output and doesn't affect the verdict. They are ordinary files in [`library/`](library) and `workspace/_library/`, so they can be used without Heapstr too.

![Four themes side by side: Tokyo Night, Synthwave, Turbo and a light one, with sparks and a count of 65 keys in a row while typing](docs/themes.webp)

**Appearance**, next to **Settings**, has 37 themes for the whole app, from One Dark and Catppuccin to Turbo C++ and Game Boy. Text stays readable in all of them, three high contrast themes go further, and Macintosh and VT100 are black and white, with bold keywords and slanted comments in place of colour. Ctrl+K changes the theme by name. **Panels** turns the board, the code and the tests into islands: rounded panels with a gap between them, in any theme. **Tabs** makes the tabs rounded too, on its own. A few are hidden; search Ctrl+K for a certain rival language. Matrix, New Year, Halloween, Valentine, Christmas and both Sakura themes have backgrounds that move as you type. You can also choose the code font and the shape of the cursor, and turn off the minimap.

**Power Mode** adds sparks, fireworks, flames or flying letters as you type, with a count of keys in a row, and a shake and key sounds if you want them. It is off until you turn it on. When your system asks for less movement, particles and shaking stay off and backgrounds stand still.

## Just a whiteboard

A board doesn't need a problem. Use one to work out an idea or explain it to someone. Arrows hold on to nodes, cells and figures, and follow them when you move things. Notes and labels take Markdown and LaTeX, and code blocks run where they stand.

![A board about trading with a rest day: three states joined by labelled arrows, a highlighted price array, and a Python block that has been run](docs/board.png)

An array can lie flat or stand up, counting from the top or from the bottom like a stack, and can make a copy of itself sorted either way, or its prefix sums. **Add cells** takes many values at once, such as `3 1 4`, **Repeat** writes the array several times over, and **Join with…** puts another array, or the same one again, before or after it.

**Strings** can be reversed, rotated and searched as you type, for plain letters or, with **Regex** on, for a pattern such as `B|b` or `[aeiou]+`. **Power** writes a string several times over, and **Join with…** puts it before or after another string or itself, from a list that points each one out on the board. Click two letters to mark the part between them, then reverse it, cut it out or copy it as a substring. Under a string go its prefix function, Z function, palindromes, suffix array with LCP, or letter counts, each number below its letter.

**Stacks, queues, deques and heaps** come from the **+** button or from an array's values. Type values to push them, and pop from the end that kind allows; queues and deques say enqueue and dequeue. A stack or deque can be kept increasing or decreasing: a push first takes out what stands in its way, and says what that was. A heap is drawn as its tree and its array, with the places GCC's `priority_queue` gives them, and marks the way a value went up or down.

Arrays can become segment trees or Fenwick trees that show which nodes a range uses. An array can also become a sorted set or multiset that shows where `lower_bound` and `upper_bound` land and which value is closest, with the red-black tree GCC would build from the same inserts and erases, or a hash set laid out bucket by bucket the way GCC's `unordered_set` builds it, which shows how inputs made to collide land in one bucket. There is also union-find, tries with suffix links, flow networks that find one path at a time, subsets of a bitmask, and a grid for points, lines and convex hulls. A **plot** draws up to four formulas in x, such as `sin(x)/x` or `prod(k, 1, n, 1 - x^2/(k^2 pi^2))`, with a slider for a letter like n, π marks on the axis and the values under the pointer, for the math behind a problem. Formulas turn into math as you type them, with real fractions, powers, roots and sums, and the cursor and arrow keys move inside them.

The calculator (press **=**) does everyday and scientific sums with exact integers of any size, and has forms for the contest ones: modular powers and inverses, binomials, CRT, factors, discrete logs. Answers can go on the board.

Write an algorithm in a C++, Python or C# block, use your drawing as its input, and **Step through** draws its variables after every line: arrays, graphs, queues, maps, structs and the calls in progress. Index variables point into their arrays, and a pair like `l` and `r` shades the window between them with its size and sum. A `set` is drawn in order with its iterators (`lower_bound` results included, `end()` too), or as the red-black tree GCC really keeps it in (a C# `SortedSet` as the one .NET keeps), a `priority_queue` or `heapq` list as the binary heap it really is and a C# `PriorityQueue` as its four-way heap, C# records and classes field by field, a union-find parent array as its trees, and a variable named like a bitmask with its bits. Each step shows what changed: a new value pulses, the two ends of a swap slide past each other, a set's values make room for a new one, and a red-black tree's nodes move to where a rotation puts them. **Put on board** turns sets and union-find into the board's own. Some of this goes by names, so when a guess is wrong a comment such as `// heapstr: p union-find` or `# heapstr: l r window over a` settles it. A run too long for one recording, such as a factorial table up to 10⁶ before the real work, is recorded again with each loop shown for its first 10 rounds and its last one, and the rounds in between as one step that says how many there were; `// heapstr: skip power` runs a function without stepping inside it, and a bare `// heapstr: skip` does the same for one statement, or for everything down to `// heapstr: end`. What the program prints stays in sight below the code, with each step's own output highlighted. [What step-through draws](docs/step-through.md) lists every rule and comment, and so does Help in the app.

![Step-through in each language it supports, one after another: Python with a DP's variables beside a drawing of its states; C++ with a set drawn as the red-black tree GCC built and lower_bound's iterator on 27; C# running Dijkstra, with the graph, the distances and the PriorityQueue as the heap with four children to a place that .NET keeps](docs/step-through.png)

## Lessons

A lesson is a series of boards and programs that you go through one step at a time. Give Heapstr a C++, Python or C# program and it records the run, then draws the arrays, pointers, queues, graphs and tables as they change. You add a sentence where it matters, or a question that hides the next step until you show it.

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

To update, run `git pull`, `pnpm install` and `pnpm build` in the same folder, then start it again. Your problems stay where they are.

| Language | Heapstr uses |
| --- | --- |
| C++ | `g++` on your PATH or inside WSL, or Visual Studio |
| Python | `python` or `python3` |
| C# | the .NET SDK |
| Java | a JDK |

So far it has only been tested on Windows 11. It should work on macOS and Linux; if it doesn't, please open an issue.

> [!WARNING]
> Code runs directly on your computer, with your permissions and no sandbox. Only run code you trust, and don't host Heapstr for other people.

Heapstr has no account and sends nothing anywhere. It only goes online to fetch a picture whose address you pasted onto a board.

## Shortcuts

The **?** button at the bottom left lists them all, lets you change those of the code editor, and holds the settings, the themes, and which compilers Heapstr found. Ctrl+Shift+; opens the settings from anywhere.

| Anywhere | |
| --- | --- |
| Ctrl+K | Commands, themes, and quick answers: `2^31 - 1`, `inv 3 998244353`, `C 50 25`, `factor 360360` |
| ? | All the shortcuts |

| CP Lab | |
| --- | --- |
| Alt+N | New problem, board, lesson or folder (then P, B, L or F). Ctrl+N belongs to the browser |
| Alt+O, Alt+L | Import a lesson file, or your own code library |
| Ctrl+V | Add the problem you copied |
| Right-click | Make a folder, move or delete something, rename a folder |
| Esc | Go up out of a folder |

| A problem | |
| --- | --- |
| Ctrl+Enter | Run |
| Ctrl+Shift+Enter | Stress test |
| Alt+T | Start or pause the timer |
| Ctrl+click, F12 | Go to where a name is defined; Alt+← goes back |
| Shift+Alt+F | Format the code |
| Ctrl+; | End the line with `;` and start the next |
| Shift+Alt+↓, Alt+↓ | Copy or move the line down |
| Ctrl+D | Select the word, then its next copy too |
| Double-click a solution's tab | Rename it |

| The board | |
| --- | --- |
| V P A S T E H | Select, pen, arrow, figure, text, eraser, pan |
| P again | Switch between the pen and the highlighter |
| E again | Switch between erasing part of a drawing and deleting all of it |
| I, with the pen | Pick a colour from the screen (Chrome and Edge) |
| [ and ] | Eraser size |
| Shift while drawing a figure | Make it a true circle or square |
| Enter, or double-click, on a figure or arrow | Type on it. `$math$` works; Enter finishes |
| C | Add a code block |
| = | Open the calculator. It's also in the right-click menu |
| The + button in the dock | Arrays, strings, stacks, queues, heaps, graphs, trees, grids, tables, code and the bigger structures. Drag one out to place it where you drop it |
| Drag on an empty spot | Pick everything in a box, then move, duplicate or delete it all at once. Shift+click adds or takes out one thing |
| The frame around what's picked | Drag its edge or the move button to move it, a corner to resize it, the turn button to turn it (Shift for steps of 15°, double-click to straighten) |
| Ctrl+A, Ctrl+D | Pick everything; duplicate what's picked |
| Ctrl+Z, Ctrl+Y | Undo, redo |
| Ctrl+V, or drop a file | Put a picture or a GIF on the board. Pasting the address of one works too |
| Right-click something | Bring to front, send to back, lock, duplicate, delete |
| Shift+drag between nodes | Add or remove an edge |
| Space+drag, or the middle mouse button | Pan |
| Ctrl+wheel | Zoom |
| F | Zoom to fit |

## The input format

The board, the test generators and stress testing all rely on a short description of the input. Heapstr guesses it from the samples, and you can correct it under **Constraints**:

```
tests t:
n m
a[n]
graph n m w
```

The constraints you paste shape the inputs Heapstr makes: ranges, `l ≤ r`, `u ≠ v`, limits such as `n·m ≤ 10^6` or the sum of n over all test cases, and `n is even`. Strings and grids take their letters as lists or ranges, such as `01` or `a-zA-Z`. [The input format](docs/input-format.md) lists everything it understands, and so does Help in the app.

## Your files

Each problem is a folder in `workspace/problems/` containing ordinary files such as `solution.cpp` (and `solution-2.cpp` for a second solution), `statement.md` and `tests/01.in`, so you can keep using your own editor. Boards and lessons are in `workspace/boards/` and `workspace/lessons/`, and pictures in `workspace/_images/`, where those no board or lesson uses any more are removed after half an hour. Folders are only a list in `workspace/_folders.json`: moving something into one doesn't move its files. The **VS Code** button opens the folder there. Whenever you save a solution in another editor, the tests run in Heapstr. Git ignores that folder. Deleted things move to `workspace/.trash`.

| Variable | Default | |
| --- | --- | --- |
| `HEAPSTR_WORKSPACE` | `workspace` | where problems are kept |
| `PORT` | `4700` | address of the app |
| `HEAPSTR_IMPORT_PORT` | `10043` | where [Competitive Companion](https://github.com/jmerle/competitive-companion) sends problems |

## Development

`pnpm dev` starts Heapstr with live reload. Issues and pull requests are welcome; for anything big, open an issue first so we can talk it over. `pnpm test` runs the tests, including real compiles with whatever you have installed. `pnpm typecheck` checks types.

## License

[MIT](LICENSE). The fonts that come with it are under the [SIL Open Font License](https://openfontlicense.org).
