import { useEffect, useRef } from 'react'
import { basicSetup } from 'codemirror'
import { indentWithTab } from '@codemirror/commands'
import { cpp } from '@codemirror/lang-cpp'
import { java } from '@codemirror/lang-java'
import { python } from '@codemirror/lang-python'
import { HighlightStyle, indentUnit, StreamLanguage, syntaxHighlighting } from '@codemirror/language'
import { csharp } from '@codemirror/legacy-modes/mode/clike'
import { EditorState, Prec } from '@codemirror/state'
import { EditorView, keymap } from '@codemirror/view'
import { tags as t } from '@lezer/highlight'
import type { Lang } from '../shared/types.ts'

const LANG = { cpp, java, python, csharp: () => StreamLanguage.define(csharp) }

const theme = EditorView.theme({
  '&': { height: '100%', color: 'var(--text)', backgroundColor: 'transparent', fontSize: '13.5px' },
  '.cm-scroller': { fontFamily: 'var(--mono)', lineHeight: '1.6' },
  '.cm-content': { caretColor: 'var(--accent)', padding: '10px 0' },
  '.cm-cursor': { borderLeftColor: 'var(--accent)', borderLeftWidth: '2px' },
  '.cm-gutters': { backgroundColor: 'transparent', color: 'var(--faint)', border: 'none' },
  '.cm-activeLine': { backgroundColor: 'rgb(130 160 255 / 5%)' },
  '.cm-activeLineGutter': { backgroundColor: 'transparent', color: 'var(--muted)' },
  '&.cm-focused .cm-selectionBackground, .cm-selectionBackground, ::selection': { backgroundColor: 'rgb(94 140 255 / 28%) !important' },
  '.cm-selectionMatch': { backgroundColor: 'rgb(94 140 255 / 16%)' },
  '&.cm-focused .cm-matchingBracket': { backgroundColor: 'rgb(94 176 255 / 25%)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-tooltip, .cm-panels': { backgroundColor: 'var(--raised)', border: '1px solid var(--line)', color: 'var(--text)' },
  '.cm-tooltip-autocomplete ul li[aria-selected]': { backgroundColor: 'var(--accent-deep)', color: '#fff' },
  '.cm-foldPlaceholder': { backgroundColor: 'var(--raised)', border: 'none', color: 'var(--muted)' },
}, { dark: true })
const colors = syntaxHighlighting(HighlightStyle.define([
  { tag: [t.keyword, t.modifier, t.controlKeyword], color: '#8fb0ff' },
  { tag: [t.typeName, t.className, t.standard(t.name)], color: '#6fd3e8' },
  { tag: [t.string, t.character, t.special(t.string)], color: '#9fdc9a' },
  { tag: [t.number, t.bool, t.null], color: '#ffc27a' },
  { tag: [t.comment, t.meta, t.processingInstruction], color: '#7f8bad' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: '#d6bcff' },
  { tag: t.invalid, color: '#ff7a86' },
]))

export function Editor({ lang, initial, onChange, onRun }: { lang: Lang; initial: string; onChange: (s: string) => void; onRun: () => void }) {
  const host = useRef<HTMLDivElement>(null)
  const cb = useRef({ onChange, onRun })
  cb.current = { onChange, onRun }
  // The parent remounts this (via key) when the file changes, so the document is only read once.
  useEffect(() => {
    const view = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: initial,
        extensions: [
          Prec.highest(keymap.of([{ key: 'Mod-Enter', run: () => { cb.current.onRun(); return true } }])),
          basicSetup, keymap.of([indentWithTab]), indentUnit.of('    '), EditorState.tabSize.of(4), LANG[lang](), theme, colors,
          EditorView.contentAttributes.of({ 'aria-label': 'Code' }),
          EditorView.updateListener.of(u => { if (u.docChanged) cb.current.onChange(u.state.doc.toString()) }),
        ],
      }),
    })
    return () => view.destroy()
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
