import { createRoot } from 'react-dom/client'
import '@fontsource-variable/figtree'
import '@fontsource-variable/jetbrains-mono'
import 'katex/dist/katex.min.css'
import './styles.css'
import './motion.css'
import { App } from './App.tsx'

createRoot(document.getElementById('root')!).render(<App />)
