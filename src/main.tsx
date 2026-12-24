import { createRoot } from 'react-dom/client'
import { App } from './ui/App'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow/latin-600.css'
import '@fontsource/barlow/latin-700.css'
import '@fontsource/barlow-condensed/latin-700.css'
import './ui/style.css'
createRoot(document.getElementById('root')!).render(<App />)
