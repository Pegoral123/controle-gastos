import type { Api } from '../shared/api'

declare global {
  interface Window {
    /** Ausente na prévia do navegador; aí o app usa a API de demonstração (localStorage). */
    api?: Api
  }
}

export {}
