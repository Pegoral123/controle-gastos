import type { Category, Db, Section } from './schema'
import { newId } from './ids'

export const CURRENT_SCHEMA_VERSION = 5 as const

const DEFAULT_CATEGORIES: Array<Pick<Category, 'name' | 'icon' | 'kind'>> = [
  { name: 'Cartão', icon: '', kind: 'variavel' },
  { name: 'Luz', icon: '', kind: 'fixa' },
  { name: 'Gás', icon: '', kind: 'fixa' },
  { name: 'Água', icon: '', kind: 'fixa' },
  { name: 'Internet', icon: '', kind: 'fixa' },
  { name: 'Telefone', icon: '', kind: 'fixa' },
  { name: 'Academia', icon: '', kind: 'fixa' },
  { name: 'Assinaturas', icon: '', kind: 'fixa' },
  { name: 'Compras', icon: '', kind: 'variavel' },
  { name: 'Transporte', icon: '', kind: 'variavel' },
  { name: 'Lazer', icon: '', kind: 'variavel' },
  { name: 'Outros', icon: '', kind: 'variavel' }
]

export const DEFAULT_SECTION_TITLES = ['Como foi o mês', 'Problemas para mitigar'] as const

export function defaultSections(): Section[] {
  return DEFAULT_SECTION_TITLES.map((title) => ({ id: newId(), title, text: '' }))
}

export function createDefaultDb(): Db {
  return {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    settings: { theme: 'system', currencyChanges: [], closeToTray: true },
    categories: DEFAULT_CATEGORIES.map((c) => ({ ...c, id: newId(), archived: false })),
    recurring: [],
    goals: [],
    months: {}
  }
}
