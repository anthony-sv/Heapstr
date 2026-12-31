import { tags as t } from '@lezer/highlight'
/** Which colour each kind of word has, in the code and on its minimap. */
export const COLORS = [
  { tag: [t.keyword, t.modifier, t.controlKeyword], color: '--code-keyword', style: { '-webkit-text-stroke': 'var(--mono-bold, 0)' } },
  { tag: [t.typeName, t.className, t.standard(t.name)], color: '--code-type' },
  { tag: [t.string, t.character, t.special(t.string)], color: '--code-string' },
  { tag: [t.number, t.bool, t.null], color: '--code-number' },
  { tag: t.comment, color: '--code-comment', style: { fontStyle: 'var(--mono-slant, inherit)' } },
  { tag: [t.meta, t.processingInstruction], color: '--code-meta' },
  { tag: [t.variableName, t.propertyName], color: '--code-name' },
  { tag: [t.operator, t.punctuation, t.bracket], color: '--code-symbol' },
  { tag: [t.function(t.variableName), t.function(t.propertyName)], color: '--code-function' },
  { tag: t.invalid, color: '--bad' },
]
