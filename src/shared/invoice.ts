// Fatura do cartão a partir do CSV exportado pelo banco (Nubank e Itaú).
// A leitura é só para conferir: as linhas não são salvas. O total vai para o gasto do cartão
// do mês (cria ou atualiza "Fatura Nubank" / "Fatura Itaú" na categoria Cartão).
import type { Category, Db, Expense } from './schema'
import { IsoDate, MonthKey } from './schema'
import { addMonths, lastDayOfMonth, monthKeyOf, monthLabel, todayIso } from './dates'
import { parseBRL } from './money'
import { newId } from './ids'
import { ensureMonth } from './month'

export type Bank = 'nubank' | 'itau'
export const BANKS: Bank[] = ['nubank', 'itau']
export const BANK_NAMES: Record<Bank, string> = { nubank: 'Nubank', itau: 'Itaú' }

/**
 * compra = à vista no mês; parcela = "Parcela 3/6"; ajuste = IOF, juros, tarifas, estornos e
 * créditos; pagamento = pagamento da fatura anterior (fica fora do total).
 */
export type InvoiceKind = 'compra' | 'parcela' | 'ajuste' | 'pagamento'

export interface InvoiceLine {
  date: string
  /** texto como veio do banco */
  title: string
  /** descrição sem o "- Parcela 3/6" */
  description: string
  /** positivo = cobrança; negativo = crédito, estorno ou pagamento */
  amountCents: number
  kind: InvoiceKind
  installment?: { n: number; of: number }
  /** cobrança e estorno do mesmo valor que se anulam (ficam fora das listas principais) */
  canceled?: boolean
}

export interface ParsedInvoice {
  bank: Bank
  lines: InvoiceLine[]
  /** vencimento tirado do nome do arquivo (o Nubank usa Nubank_AAAA-MM-DD.csv) */
  dueDate?: string
  /** mês da fatura: o mês em que caiu a maior parte das compras */
  monthKey: string
  /** linhas que não deu para ler (sem data ou sem valor) */
  skipped: number
}

export type ParseInvoiceResult =
  { ok: true; invoice: ParsedInvoice } | { ok: false; message: string }

/** minúsculas e sem acento, para comparar textos */
export function norm(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim()
}

// ---------- CSV ----------

/** Separa as linhas e campos de um CSV (aspas com "" dentro, quebra de linha entre aspas). */
export function splitCsv(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let field = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]!
    if (quoted) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"'
          i++
        } else quoted = false
      } else field += c
    } else if (c === '"') quoted = true
    else if (c === delimiter) {
      row.push(field)
      field = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(field)
      rows.push(row)
      row = []
      field = ''
    } else field += c
  }
  if (field !== '' || row.length) {
    row.push(field)
    rows.push(row)
  }
  return rows.filter((r) => r.some((f) => f.trim() !== ''))
}

/** Separador mais provável, contado na primeira linha com conteúdo (fora de aspas). */
function detectDelimiter(text: string): string {
  const first = text.split(/\r?\n/).find((l) => l.trim() !== '') ?? ''
  let best = ','
  let max = -1
  for (const d of [',', ';', '\t']) {
    let n = 0
    let quoted = false
    for (const c of first) {
      if (c === '"') quoted = !quoted
      else if (!quoted && c === d) n++
    }
    if (n > max) {
      max = n
      best = d
    }
  }
  return best
}

/**
 * Valor com sinal, em centavos. Aceita "14,45", "1.144,00", "- 6,25", "-6.25", "14.45",
 * "R$ 1.234,56", "(12,30)" e "12,30-". Retorna null se não for um valor.
 */
export function parseSignedAmount(raw: string): number | null {
  let s = raw.replace(/ /g, ' ').trim()
  let neg = false
  if (/^\(.*\)$/.test(s)) {
    neg = true
    s = s.slice(1, -1).trim()
  }
  for (let pass = 0; pass < 2; pass++) {
    s = s.replace(/^(R\$|US\$|\$)\s*/i, '')
    if (/^[-−]/.test(s)) {
      neg = !neg
      s = s.slice(1).trim()
    }
  }
  if (/[-−]$/.test(s)) {
    neg = !neg
    s = s.slice(0, -1).trim()
  }
  s = s.replace(/\s/g, '')
  if (!/^\d[\d.,]*$/.test(s)) return null
  // "1,234.56" (milhar com vírgula): tira as vírgulas
  if (s.includes(',') && s.includes('.') && s.lastIndexOf('.') > s.lastIndexOf(',')) {
    s = s.replace(/,/g, '')
  }
  const cents = parseBRL(s)
  if (cents === null) return null
  return neg ? -cents : cents
}

/**
 * Data da linha em YYYY-MM-DD. Aceita "2026-11-29", "29/11/2026", "29/11/26" e "29/11"
 * (sem ano: usa o ano da referência, ou o anterior se a data passar dela).
 */
export function parseLineDate(raw: string, reference: string): string | null {
  const s = raw.trim()
  let y: number
  let m: number
  let d: number
  let match = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s)
  if (match) {
    y = Number(match[1])
    m = Number(match[2])
    d = Number(match[3])
  } else if ((match = /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})\b/.exec(s))) {
    d = Number(match[1])
    m = Number(match[2])
    y = Number(match[3])
    if (y < 100) y += 2000
  } else if ((match = /^(\d{1,2})\/(\d{1,2})$/.exec(s))) {
    d = Number(match[1])
    m = Number(match[2])
    y = Number(reference.slice(0, 4))
    const guess = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    if (guess > reference) y -= 1
  } else return null
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  if (!IsoDate.safeParse(iso).success) return null
  return d <= lastDayOfMonth(iso.slice(0, 7)) ? iso : null
}

const PAYMENT = /^(pagamento|pagto|pgto|pag fatura|pagamento de fatura)\b/
const FEES = /^(iof|juros|multa|encargos|tarifa|anuidade|saldo em atraso|mora)\b/
const CREDIT = /^(estorno|credito|cancelamento|devolucao|reembolso)\b/
const NUBANK_INSTALLMENT = /\s*[-–]?\s*parcela\s*(\d{1,3})\s*(?:\/|de)\s*(\d{1,3})\s*$/i
const OTHER_INSTALLMENT = /\s*[-–]?\s*(?:parc(?:ela)?\.?\s*)?(\d{1,3})\s*\/\s*(\d{1,3})\s*$/i

function installmentOf(
  description: string,
  bank: Bank
): { description: string; n: number; of: number } | null {
  const re = bank === 'nubank' ? NUBANK_INSTALLMENT : OTHER_INSTALLMENT
  const m = re.exec(description)
  if (!m) return null
  const n = Number(m[1])
  const of = Number(m[2])
  if (!(n >= 1 && of >= 2 && n <= of)) return null
  const rest = description.slice(0, m.index).trim()
  return rest ? { description: rest, n, of } : null
}

function classify(
  description: string,
  amountCents: number,
  bank: Bank
): Pick<InvoiceLine, 'kind' | 'description' | 'installment'> {
  const n = norm(description)
  if (PAYMENT.test(n)) return { kind: 'pagamento', description }
  if (FEES.test(n) || CREDIT.test(n) || amountCents < 0) return { kind: 'ajuste', description }
  const inst = installmentOf(description, bank)
  if (inst) {
    return {
      kind: 'parcela',
      description: inst.description,
      installment: { n: inst.n, of: inst.of }
    }
  }
  return { kind: 'compra', description }
}

const CANCELS = /^(?:estorno|credito|cancelamento|devolucao|reembolso) de "(.+?)"/

/**
 * Marca as cobranças estornadas por inteiro: `Crédito de "Loja"` −50,00 anula `Loja` 50,00, e um
 * IOF negativo anula o IOF positivo de mesmo texto. Estorno parcial não anula nada.
 */
function pairCancellations(lines: InvoiceLine[]): void {
  for (const c of lines) {
    if (c.canceled || c.amountCents >= 0 || c.kind === 'pagamento') continue
    const t = norm(c.title)
    const iof = t.startsWith('iof')
    const name = iof ? null : CANCELS.exec(t)?.[1]
    if (!iof && !name) continue
    const match = lines.find(
      (l) =>
        l !== c &&
        !l.canceled &&
        l.amountCents === -c.amountCents &&
        (name ? norm(l.title) === name || norm(l.description) === name : norm(l.title) === t)
    )
    if (match) {
      match.canceled = true
      c.canceled = true
    }
  }
}

/** Qual coluna é data, descrição e valor, pelo cabeçalho. */
function mapHeader(header: string[]): { date: number; desc: number; amount: number } | null {
  const h = header.map(norm)
  const date = h.findIndex((x) => x === 'date' || x === 'dt' || x.startsWith('data'))
  const amount = h.findIndex(
    (x, i) =>
      i !== date &&
      (x === 'amount' || x === 'value' || x.startsWith('valor')) &&
      !/(us\$|usd|dolar|saldo)/.test(x)
  )
  const desc = h.findIndex(
    (x, i) =>
      i !== date &&
      i !== amount &&
      /^(title|titulo|descricao|description|lancamento|historico|estabelecimento|detalhe)/.test(x)
  )
  if (date < 0 || amount < 0 || desc < 0) return null
  return { date, desc, amount }
}

/** Banco pelo cabeçalho, nome do arquivo ou conteúdo. */
function detectBank(header: string[], fileName: string, text: string): Bank {
  const h = header.map(norm).join(',')
  if (h === 'date,title,amount' || /nubank|^nu_/i.test(fileName)) return 'nubank'
  if (/ita[uú]/i.test(fileName) || /ita[uú]/i.test(text.slice(0, 500))) return 'itau'
  return h.startsWith('date,') ? 'nubank' : 'itau'
}

/** Vencimento no nome do arquivo: "Nubank_2026-12-08.csv" ou "fatura-08-12-2026.csv". */
function dueDateFromName(fileName: string): string | undefined {
  let m = /(\d{4})-(\d{2})-(\d{2})/.exec(fileName)
  if (m) {
    const iso = `${m[1]}-${m[2]}-${m[3]}`
    return IsoDate.safeParse(iso).success ? iso : undefined
  }
  m = /(\d{2})[-_.](\d{2})[-_.](\d{4})/.exec(fileName)
  if (m) {
    const iso = `${m[3]}-${m[2]}-${m[1]}`
    return IsoDate.safeParse(iso).success ? iso : undefined
  }
  return undefined
}

/** Mês da fatura: o mês com mais compras à vista (empate: o mais recente). */
function invoiceMonth(lines: InvoiceLine[], dueDate: string | undefined, today: string): string {
  const pick = (xs: InvoiceLine[]): string | null => {
    const count = new Map<string, number>()
    for (const l of xs) count.set(monthKeyOf(l.date), (count.get(monthKeyOf(l.date)) ?? 0) + 1)
    const best = [...count.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? 1 : -1))[0]
    return best ? best[0] : null
  }
  return (
    pick(lines.filter((l) => l.kind === 'compra')) ??
    pick(lines.filter((l) => l.kind !== 'pagamento')) ??
    (dueDate ? addMonths(monthKeyOf(dueDate), -1) : monthKeyOf(today))
  )
}

/**
 * Lê o CSV da fatura. `bank` força o banco (senão é detectado). `now` é a referência para datas
 * sem ano e para o mês quando não há compras.
 */
export function parseInvoiceCsv(
  text: string,
  fileName = '',
  opts: { bank?: Bank; now?: Date } = {}
): ParseInvoiceResult {
  const clean = text.replace(/^﻿/, '')
  if (!clean.trim()) return { ok: false, message: 'O arquivo está vazio.' }
  const rows = splitCsv(clean, detectDelimiter(clean))
  const today = todayIso(opts.now)
  const dueDate = dueDateFromName(fileName)
  const reference = dueDate ?? today

  const cols = rows[0] ? mapHeader(rows[0]) : null
  const header = cols ? rows[0]! : []
  const body = cols ? rows.slice(1) : rows
  const bank = opts.bank ?? detectBank(header, fileName, clean)

  const raw: Array<{ date: string; description: string; amountCents: number }> = []
  let skipped = 0
  for (const r of body) {
    let date: string | null = null
    let amount: number | null = null
    let description = ''
    if (cols) {
      date = parseLineDate(r[cols.date] ?? '', reference)
      amount = parseSignedAmount(r[cols.amount] ?? '')
      description = (r[cols.desc] ?? '').trim()
    } else {
      // sem cabeçalho: a data é o primeiro campo com cara de data, o valor o último com cara
      // de valor e a descrição o texto mais longo do que sobra
      const di = r.findIndex((f) => parseLineDate(f, reference) !== null)
      let ai = -1
      for (let i = r.length - 1; i >= 0; i--) {
        if (i !== di && parseSignedAmount(r[i]!) !== null) {
          ai = i
          break
        }
      }
      if (di >= 0) date = parseLineDate(r[di]!, reference)
      if (ai >= 0) amount = parseSignedAmount(r[ai]!)
      description =
        r
          .filter((_, i) => i !== di && i !== ai)
          .map((f) => f.trim())
          .sort((a, b) => b.length - a.length)[0] ?? ''
    }
    if (!date || amount === null) {
      skipped++
      continue
    }
    raw.push({ date, description: description || '(sem descrição)', amountCents: amount })
  }
  if (!raw.length) {
    return {
      ok: false,
      message:
        'Não encontrei lançamentos nesse arquivo. Ele precisa ter colunas de data, descrição e valor.'
    }
  }

  // extrato da conta (débito negativo) em vez de fatura: inverte para cobrança ficar positiva
  const charges = raw.filter((l) => !PAYMENT.test(norm(l.description)))
  const negatives = charges.filter((l) => l.amountCents < 0).length
  const flip = charges.length > 0 && negatives / charges.length > 0.6
  const lines: InvoiceLine[] = raw.map((l) => {
    const amountCents = flip ? -l.amountCents : l.amountCents
    return {
      date: l.date,
      title: l.description,
      amountCents,
      ...classify(l.description, amountCents, bank)
    }
  })
  pairCancellations(lines)

  return {
    ok: true,
    invoice: {
      bank,
      lines,
      ...(dueDate ? { dueDate } : {}),
      monthKey: invoiceMonth(lines, dueDate, today),
      skipped
    }
  }
}

// ---------- resumo ----------

export interface InvoiceGroup {
  lines: InvoiceLine[]
  cents: number
}

export interface InvoiceSummary {
  /** o que a fatura cobra: tudo menos o pagamento da fatura anterior */
  total: number
  compras: InvoiceGroup
  parcelas: InvoiceGroup & {
    /** quanto ainda vem nas próximas faturas: (total de parcelas − atual) × valor */
    remaining: number
  }
  ajustes: InvoiceGroup
  pagamentos: InvoiceGroup
  /** cobranças estornadas por inteiro e os seus estornos (somam zero) */
  canceladas: InvoiceGroup
}

const byDateDesc = (a: InvoiceLine, b: InvoiceLine): number =>
  a.date < b.date ? 1 : a.date > b.date ? -1 : 0

export function summarizeInvoice(lines: InvoiceLine[]): InvoiceSummary {
  const make = (ls: InvoiceLine[]): InvoiceGroup => ({
    lines: [...ls].sort(byDateDesc),
    cents: ls.reduce((a, l) => a + l.amountCents, 0)
  })
  const group = (kind: InvoiceKind): InvoiceGroup =>
    make(lines.filter((l) => l.kind === kind && !l.canceled))
  const compras = group('compra')
  const parcelas = group('parcela')
  const ajustes = group('ajuste')
  const pagamentos = group('pagamento')
  const remaining = parcelas.lines.reduce(
    (a, l) => a + (l.installment ? (l.installment.of - l.installment.n) * l.amountCents : 0),
    0
  )
  const canceladas = make(lines.filter((l) => l.canceled))
  return {
    total: compras.cents + parcelas.cents + ajustes.cents + canceladas.cents,
    compras,
    parcelas: { ...parcelas, remaining },
    ajustes,
    pagamentos,
    canceladas
  }
}

// ---------- lançar o total no mês ----------

export type ApplyInvoiceResult =
  | {
      ok: true
      monthKey: string
      expenseId: string
      /** gasto novo (senão, um gasto do cartão que já existia foi atualizado) */
      created: boolean
      /** valores antigos do gasto atualizado, para desfazer */
      previous?: Pick<Expense, 'description' | 'amountCents' | 'dueDate'>
      createdMonth: boolean
      createdCategoryId?: string
      /** aviso quando havia mais de um gasto de cartão e foi criado um novo */
      warning?: string
    }
  | { ok: false; message: string }

const BANK_WORDS: Record<Bank, RegExp> = {
  nubank: /\bnu ?bank\b/,
  itau: /\bitau(card)?\b/
}

function cardCategory(db: Db): { category: Category; created: boolean } {
  const isCard = (c: Category): boolean => norm(c.name).startsWith('cartao')
  const found = db.categories.find((c) => isCard(c) && !c.archived) ?? db.categories.find(isCard)
  if (found) return { category: found, created: false }
  const category: Category = {
    id: newId(),
    name: 'Cartão',
    icon: '',
    kind: 'variavel',
    archived: false
  }
  db.categories.push(category)
  return { category, created: true }
}

/**
 * Põe o total da fatura no gasto do cartão do mês. Procura, entre os meus gastos da categoria
 * Cartão: o que já cita o banco ("Fatura Nubank"); senão, o único que não cita banco nenhum
 * ("Fatura do cartão"), que passa a se chamar "Fatura <banco>"; senão cria um gasto novo.
 * Mantém a situação (a pagar / pago) do gasto que já existia.
 */
export function applyInvoiceTotal(
  db: Db,
  p: { bank: Bank; monthKey: string; totalCents: number; dueDate?: string },
  now: Date = new Date()
): ApplyInvoiceResult {
  if (!MonthKey.safeParse(p.monthKey).success) return { ok: false, message: 'Escolha o mês.' }
  if (!(p.totalCents > 0)) {
    return { ok: false, message: 'Essa fatura não tem valor a pagar (o total não é positivo).' }
  }
  if (db.months[p.monthKey]?.closed) {
    return {
      ok: false,
      message: `${monthLabel(p.monthKey)} está fechado. Reabra o mês no Relatório para lançar a fatura.`
    }
  }
  const dueDate = p.dueDate && IsoDate.safeParse(p.dueDate).success ? p.dueDate : undefined
  const createdMonth = !db.months[p.monthKey]
  const m = ensureMonth(db, p.monthKey, now)
  const { category, created: createdCategory } = cardCategory(db)
  const name = `Fatura ${BANK_NAMES[p.bank]}`
  const cards = m.expenses.filter((e) => e.paidBy === 'eu' && e.categoryId === category.id)
  const mentions = (e: Expense, b: Bank): boolean => BANK_WORDS[b].test(norm(e.description))

  let target = cards.find((e) => mentions(e, p.bank))
  if (!target) {
    const generic = cards.filter((e) => !BANKS.some((b) => mentions(e, b)))
    if (generic.length === 1) target = generic[0]
  }

  const base = {
    monthKey: p.monthKey,
    createdMonth,
    ...(createdCategory ? { createdCategoryId: category.id } : {})
  }
  if (target) {
    const previous = {
      description: target.description,
      amountCents: target.amountCents,
      ...(target.dueDate ? { dueDate: target.dueDate } : {})
    }
    if (!mentions(target, p.bank)) target.description = name
    target.amountCents = p.totalCents
    if (dueDate) target.dueDate = dueDate
    return { ok: true, ...base, expenseId: target.id, created: false, previous }
  }

  const expense: Expense = {
    id: newId(),
    description: name,
    categoryId: category.id,
    amountCents: p.totalCents,
    date: todayIso(now),
    ...(dueDate ? { dueDate } : {}),
    status: 'pendente',
    paidBy: 'eu'
  }
  m.expenses.push(expense)
  const others = cards.filter((e) => !BANKS.some((b) => mentions(e, b)))
  return {
    ok: true,
    ...base,
    expenseId: expense.id,
    created: true,
    ...(others.length > 1
      ? {
          warning: `Já havia ${others.length} gastos em ${category.name} neste mês. Se um deles era esta fatura, exclua-o para não contar duas vezes.`
        }
      : {})
  }
}

/** Desfaz `applyInvoiceTotal` (volta o gasto como estava, ou tira o que foi criado). */
export function undoInvoiceTotal(db: Db, r: Extract<ApplyInvoiceResult, { ok: true }>): void {
  const m = db.months[r.monthKey]
  if (m) {
    if (r.createdMonth) {
      delete db.months[r.monthKey]
    } else if (r.created) {
      m.expenses = m.expenses.filter((e) => e.id !== r.expenseId)
    } else if (r.previous) {
      const e = m.expenses.find((x) => x.id === r.expenseId)
      if (e) {
        e.description = r.previous.description
        e.amountCents = r.previous.amountCents
        if (r.previous.dueDate) e.dueDate = r.previous.dueDate
        else delete e.dueDate
      }
    }
  }
  if (r.createdCategoryId) {
    const used = Object.values(db.months).some((mm) =>
      mm.expenses.some((e) => e.categoryId === r.createdCategoryId)
    )
    if (!used) db.categories = db.categories.filter((c) => c.id !== r.createdCategoryId)
  }
}
