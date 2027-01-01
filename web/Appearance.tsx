import { useSyncExternalStore } from 'react'
import type { ReactNode } from 'react'
import { setEditorPrefs, useEditorPrefs } from './editorSettings.ts'
import { calm, FONTS, setLook, useLook } from './look.ts'
import type { Look } from './look.ts'
import { onTheme, savedTheme, setTheme, shownThemes } from './theme.ts'
import type { Choice } from './theme.ts'
import { colorsOf, GROUPS, THEMES } from './themes.ts'
import type { Theme } from './themes.ts'

function Pick<T extends string | number>({ label, value, of, set }: { label: string; value: T; of: readonly (readonly [T, string])[]; set: (v: T) => void }) {
  return <div className="help-choice" role="radiogroup" aria-label={label}>{of.map(([v, name]) => <button key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => set(v)}>{name}</button>)}</div>
}
const Row = ({ name, children }: { name: string; children: ReactNode }) => <div className="help-row"><span>{name}</span>{children}</div>
const Check = ({ on, set, name, children }: { on: boolean; set: (v: boolean) => void; name: string; children?: ReactNode }) => <label className="help-check"><input type="checkbox" checked={on} onChange={e => set(e.target.checked)} /><span><b>{name}</b>{children && <small>{children}</small>}</span></label>

const COLORS = new Map(THEMES.map(t => [t.id, colorsOf(t)]))
/** A theme as a few lines of code in its own colours. */
function Card({ t, on }: { t: Theme; on: boolean }) {
  const c = COLORS.get(t.id)!, bg = c.panel, line = c.line, ink = c.text, [kw, type, name, fn, str, num, sym, com] = ['keyword', 'type', 'name', 'function', 'string', 'number', 'symbol', 'comment'].map(k => c[`code-${k}`])
  const s = (color: string | undefined, x: string) => <span style={{ color, ...(t.mono && (x === 'int' ? { fontWeight: 700 } : color === com && x.startsWith('//') ? { fontStyle: 'italic' } : {})) }}>{x}</span>
  const rows = [<>{s(com, '// ' + (t.scene ? 'moves behind your code' : 'sum of a range'))}</>, <>{s(type, 'vector')}{s(sym, '<')}{s(kw, 'int')}{s(sym, '> ')}{s(name, 'a')}{s(sym, '(')}{s(num, '100')}{s(sym, ');')}</>, <>{s(name, 'cout')}{s(sym, ' << ')}{s(fn, 'sum')}{s(sym, '(')}{s(name, 'a')}{s(sym, ') << ')}{s(str, "'\\n'")}{s(sym, ';')}</>]
  return (
    <button role="radio" aria-checked={on} className={on ? 'on' : ''} style={{ background: bg, color: ink, borderColor: on ? undefined : line }} onClick={() => setTheme(t.id)}>
      <code style={t.glow ? { textShadow: '0 0 7px' } : undefined}>{rows.map((r, i) => <span key={i} style={t.rows ? { background: `#${t.rows[i % t.rows.length]}` } : undefined}>{r}</span>)}</code>
      <b style={{ borderColor: line }}>{t.name}</b>
    </button>
  )
}
const PLAIN: [Choice, string][] = [['light', 'Light'], ['dark', 'Dark'], ['system', 'Same as the system']]

export function Appearance() {
  const chosen = useSyncExternalStore(onTheme, savedTheme), l = useLook(), { minimap, brackets, guides, bands } = useEditorPrefs(), themes = shownThemes()
  const set = <K extends keyof Look>(k: K) => (v: Look[K]) => setLook({ [k]: v } as Partial<Look>)
  const still = calm()
  return (
    <div className="help-body looks">
      <div className="help-setting"><span>Theme</span><Pick label="Theme" value={chosen} of={PLAIN} set={setTheme} /></div>
      <div className="help-setting top"><span>Panels</span><div className="help-compile"><Pick label="Panels" value={l.islands ? 'islands' : 'joined'} of={[['joined', 'Edge to edge'], ['islands', 'Islands']]} set={v => setLook({ islands: v === 'islands' })} /><small className="quiet">Islands are rounded panels with a gap between them. They work with every theme.</small></div></div>
      <div className="help-setting"><span>Tabs</span><Pick label="Tabs" value={l.pills ? 'pills' : 'tabs'} of={[['tabs', 'Joined to the panel'], ['pills', 'Rounded']]} set={v => setLook({ pills: v === 'pills' })} /></div>
      {GROUPS.map(g => { const all = themes.filter(t => t.group === g); return all.length > 0 && <section key={g}><h3>{g}</h3><div className="theme-cards" role="radiogroup" aria-label={g}>{all.map(t => <Card key={t.id} t={t} on={chosen === t.id} />)}</div></section> })}
      {still && <p className="quiet">Your system asks for less movement, so backgrounds stand still and particles and shaking stay off.</p>}
      <div className="help-setting top"><span>Backgrounds</span><div className="help-compile"><Pick label="Moving backgrounds" value={l.scene} of={[['full', 'Full'], ['dim', 'Dim'], ['off', 'Off']]} set={set('scene')} /><small className="quiet">For Matrix, New Year, Halloween, Valentine, Christmas and Sakura. Typing drives them.</small></div></div>
      <div className="help-setting top"><span>Code</span><div className="help-compile">
        <Row name="Font"><select value={l.font} aria-label="Code font" onChange={e => setLook({ font: e.target.value })}><option value="auto">The theme's own</option>{FONTS.map(([f]) => <option key={f}>{f}</option>)}</select></Row>
        <Row name="Cursor"><Pick label="Cursor" value={l.caret} of={[['bar', 'Bar'], ['block', 'Block'], ['under', 'Underline']]} set={set('caret')} /></Row>
        <Check on={l.glide} set={set('glide')} name="Glide">The cursor slides to where it goes.</Check>
        <Check on={minimap} set={v => setEditorPrefs({ minimap: v })} name="Minimap">The whole file in small beside your solution, with matches and errors marked. Click or drag to go there. Hidden when the code is narrow.</Check>
        <Check on={brackets} set={v => setEditorPrefs({ brackets: v })} name="Rainbow brackets">Each pair in its own colour by how deep it is, template <code>&lt; &gt;</code> in C++ too. A bracket without a partner is red and underlined.</Check>
        <Check on={guides} set={v => setEditorPrefs({ guides: v })} name="Indent lines">A thin line for each level, brighter for the block the cursor is in.</Check>
        <Check on={bands} set={v => setEditorPrefs({ bands: v })} name="Rainbow indent">Each level on a faint colour, the same as the brackets around it.</Check>
      </div></div>
      <div className="help-setting top"><span>Power Mode</span><div className="help-compile">
        <Check on={l.power} set={set('power')} name="Power Mode">Particles as you type and a count of keys in a row. It starts again after 10 seconds without one.</Check>
        {l.power && <>
          <Row name="Particles"><Pick label="Particles" value={l.fx} of={[['sparks', 'Sparks'], ['fireworks', 'Fireworks'], ['flames', 'Flames'], ['glyphs', 'Letters']]} set={set('fx')} /></Row>
          <Row name="Amount"><Pick label="Amount of particles" value={l.amount} of={[[0.5, 'Calm'], [1, 'Normal'], [2.2, 'Too much']]} set={set('amount')} /></Row>
          <Row name="Shake"><Pick label="Screen shake" value={l.shake} of={[[0, 'Off'], [1, 'Light'], [3, 'Full']]} set={set('shake')} /></Row>
          <Check on={l.clicks} set={set('clicks')} name="Key sounds">They rise with the count.</Check>
        </>}
      </div></div>
    </div>
  )
}
