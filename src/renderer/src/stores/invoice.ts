// Fatura lida do CSV (só nesta sessão: as linhas não são salvas) e o lançamento do total no mês.
import { defineStore } from 'pinia'
import { computed, ref, shallowRef } from 'vue'
import {
  applyInvoiceTotal,
  BANK_NAMES,
  parseInvoiceCsv,
  summarizeInvoice,
  undoInvoiceTotal,
  type ApplyInvoiceResult,
  type Bank,
  type ParsedInvoice
} from '@shared/invoice'
import { monthLabel } from '@shared/dates'
import { formatMoney } from '@shared/money'
import { MonthKey } from '@shared/schema'
import { useDb } from './db'
import { useUi } from './ui'

type Applied = Extract<ApplyInvoiceResult, { ok: true }>

export const useInvoice = defineStore('invoice', () => {
  const store = useDb()
  const ui = useUi()
  const text = ref('')
  const fileName = ref('')
  // shallowRef: o resultado é comparado por identidade no Desfazer do aviso
  const invoice = shallowRef<ParsedInvoice | null>(null)
  const applied = shallowRef<Applied | null>(null)
  const error = ref('')

  const summary = computed(() => (invoice.value ? summarizeInvoice(invoice.value.lines) : null))

  /** Lê o arquivo e já lança o total no mês da fatura. */
  function load(content: string, name: string): void {
    error.value = ''
    const r = parseInvoiceCsv(content, name)
    if (!r.ok) {
      error.value = r.message
      return
    }
    text.value = content
    fileName.value = name
    invoice.value = r.invoice
    applied.value = null
    apply()
  }

  /** Lança (ou relança) o total da fatura no gasto do cartão do mês escolhido. */
  function apply(): void {
    const inv = invoice.value
    const s = summary.value
    const db = store.db
    if (!inv || !s || !db) return
    error.value = ''
    const r = applyInvoiceTotal(db, {
      bank: inv.bank,
      monthKey: inv.monthKey,
      totalCents: s.total,
      ...(inv.dueDate ? { dueDate: inv.dueDate } : {})
    })
    if (!r.ok) {
      error.value = r.message
      applied.value = null
      return
    }
    applied.value = r
    ui.toast({
      message: `Fatura ${BANK_NAMES[inv.bank]} de ${formatMoney(s.total, store.currencyOf(inv.monthKey))} lançada em ${monthLabel(inv.monthKey)}.`,
      tone: 'success',
      action: {
        label: 'Desfazer',
        run: () => {
          if (applied.value === r && store.db === db) undo()
        }
      }
    })
  }

  /** Volta o gasto do cartão como estava antes de lançar a fatura. */
  function undo(): void {
    if (applied.value && store.db) undoInvoiceTotal(store.db, applied.value)
    applied.value = null
  }

  /** Troca o mês ou o banco: desfaz o lançamento anterior e lança de novo. */
  function change(p: { monthKey?: string; bank?: Bank }): void {
    const inv = invoice.value
    if (!inv) return
    if (p.monthKey !== undefined && !MonthKey.safeParse(p.monthKey).success) return
    undo()
    let next = inv
    if (p.bank && p.bank !== inv.bank) {
      const r = parseInvoiceCsv(text.value, fileName.value, { bank: p.bank })
      if (r.ok) next = { ...r.invoice, monthKey: inv.monthKey }
    }
    if (p.monthKey) next = { ...next, monthKey: p.monthKey }
    invoice.value = next
    apply()
  }

  function clear(): void {
    text.value = ''
    fileName.value = ''
    invoice.value = null
    applied.value = null
    error.value = ''
  }

  return { fileName, invoice, applied, error, summary, load, apply, undo, change, clear }
})
