import { createRoot } from 'react-dom/client'
import '@fontsource-variable/inter/index.css'
import '@fontsource-variable/jetbrains-mono/index.css'
import 'katex/dist/katex.min.css'
import './base.css'
import App from './App'
createRoot(document.getElementById('root')!).render(<App />)
