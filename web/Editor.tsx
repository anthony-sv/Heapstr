import { useEffect, useRef } from 'react'
import { basicSetup } from 'codemirror'
import { indentWithTab } from '@codemirror/commands'
import { cpp } from '@codemirror/lang-cpp'
import { java } from '@codemirror/lang-java'
import { python } from '@codemirror/lang-python'
import { HighlightStyle, indentUnit, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { csharp } from '@codemirror/legacy-modes/mode/clike'
import { Compartment, EditorState, Prec } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import type { Lang } from '../shared/types.ts'
import { isDark, onTheme } from './theme.ts'

const LANG = { cpp, java, python, csharp: () => StreamLanguage.define(csharp) }

const theme = (dark: boolean) => EditorView.theme({
  '&': { height: '100%', color: 'var(--text)', backgroundColor: 'transparent', fontSize: '13.5px' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6' },
  '.cm-content': { caretColor: 'var(--accent)', padding: '10px 0' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--faint)', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'var(--code-line)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--muted)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'var(--code-select) !important' },
  '.cm-selectionMatch': { backgroundColor: 'var(--hover)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--code-select)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-tooltip, .cm-panels': { backgroundColor: 'var(--raised)', border: '1px solid var(--line)', color: 'var(--text)' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--accent-deep)', color: '#fff' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--raised)', border: 'none', color: 'var(--muted)' },
}, { dark })
const colors = syntaxHighlighting(HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.controlKeyword], color: 'var(--code-keyword)' },
  { tag: [t.typeName, t.className, t.standard(t.name)], color: 'var(--code-type)' },
  { tag: [t.string, t.character, t.special(t.string)], color: 'var(--code-string)' },
  { tag: [t.number, t.bool, t.null], color: 'var(--code-number)' },
  { tag: [t.comment, t.meta, t.processingInstruction], color: 'var(--code-comment)' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: 'var(--code-function)' },
  { tag: t.invalid, color: 'var(--bad)' },
]))

export function Editor({ lang, initial, onChange, onRun }: { lang: Lang; initial: string; onChange: (s: string) => void; onRun: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const cb = useRef({ onChange, onRun })
  cb.current = { onChange, onRun }
  // The parent remounts this (via key) when the file changes, so the document is only read once.
  useEffect(() => {
    const look = new Compartment()
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => { cb.current.onRun(); return true } }])),
          basicSetup, keymap.of([indentWithTab]), indentUnit.of('    '), EditorState.tabSize.of(4), LANG[lang](), look.of(theme(isDark())), colors,
          EditorView.contentAttributes.of({ 'aria-label': 'Code' }),
          EditorView.updateListener.of(u => { if (u.docChanged) cb.current.onChange(u.state.doc.toString()) }),
        ],
      }),
    })
    const stop = onTheme(() => view.dispatch({ effects: look.reconfigure(theme(isDark())) }))
    return () => { stop(); view.destroy() }
  }, [])
  return <div className="editor" ref={host} />
}

export const TEMPLATES: Record<Lang, string> = {
  cpp: `#include <bits/stdc++.h>
using namespace std;

int main() {
    ios::sync_with_stdio(false);
    cin.tie(nullptr);

}
`,
  python: `import sys
input = sys.stdin.readline

`,
  csharp: `int[] Ints() => Console.ReadLine()!.Split(' ', StringSplitOptions.RemoveEmptyEntries).Select(int.Parse).ToArray();

`,
  java: `import java.io.*;
import java.util.*;

public class Main {
    public static void main(String[] args) throws IOException {
        BufferedReader in = new BufferedReader(new InputStreamReader(System.in));

    }
}
`,
}
