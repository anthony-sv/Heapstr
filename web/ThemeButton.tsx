import { Icon } from './icons.tsx'
import { setTheme, useDark } from './theme.ts'

export function ThemeButton() {
  const dark = useDark()
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return <button type="button" className="theme" aria-label={label} title={label} onClick={() => setTheme(dark ? 'light' : 'dark')}><Icon name={dark ? 'sun' : 'moon'} size={17} /></button>
}
