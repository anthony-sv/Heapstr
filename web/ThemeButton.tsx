import { Icon } from './icons.tsx'
import { flipTheme, useDark } from './theme.ts'

export function ThemeButton() {
  const dark = useDark()
  const label = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return <button type="button" className="theme" aria-label={label} title={label} onClick={flipTheme}><Icon name={dark ? 'sun' : 'moon'} size={17} /></button>
}
