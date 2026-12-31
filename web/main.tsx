import { createRoot } from 'react-dom/client'
import '@fontsource-variable/figtree'
import '@fontsource-variable/jetbrains-mono'
import 'katex/dist/katex.min.css'
import './styles.css'
import './motion.css'
import './look.css'
import './cpp.css'
import './find.css'
import './refactor.css'
import './fonts.ts'
import { App } from './App.tsx'
import { startScenes } from './scenes.ts'
import { startTheme } from './theme.ts'

startTheme()
startScenes()

createRoot(document.getElementById('root')!).render(<App />)
