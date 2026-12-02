import { z } from 'zod'

/** Data no formato YYYY-MM-DD (sem fuso). */
export const IsoDate = z
  .string()
  .regex(/^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/, 'Data inválida')
/** Mês no formato YYYY-MM. */
export const MonthKey = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Mês inválido')
/** Dinheiro sempre em centavos inteiros. */
export const Cents = z.number().int().nonnegative()
const Id = z.string().min(1)
const Text = z.string().max(5000)

export const CategorySchema = z.object({
  id: Id,
  name: z.string().trim().min(1).max(60),
  icon: z.string().max(16),
  kind: z.enum(['fixa', 'variavel']),
  archived: z.boolean()
})

export const RecurringSchema = z
  .object({
    id: Id,
    description: z.string().trim().min(1).max(120),
    type: z.enum(['entrada', 'saida']),
    categoryId: Id.optional(),
    amountCents: Cents,
    frequency: z.enum(['mensal', 'anual']),
    dueDay: z.number().int().min(1).max(31).optional(),
    /** Ex.: a fatura do cartão de novembro vence em dezembro. */
    dueNextMonth: z.boolean().optional(),
    month: z.number().int().min(1).max(12).optional(),
    startMonth: MonthKey,
    endMonth: MonthKey.optional(),
    active: z.boolean()
  })
  .superRefine((r, ctx) => {
    if (r.type === 'saida' && !r.categoryId) {
      ctx.addIssue({ code: 'custom', path: ['categoryId'], message: 'Saída precisa de categoria' })
    }
    if (r.frequency === 'anual' && !r.month) {
      ctx.addIssue({ code: 'custom', path: ['month'], message: 'Conta anual precisa do mês' })
    }
    if (r.endMonth && r.endMonth < r.startMonth) {
      ctx.addIssue({ code: 'custom', path: ['endMonth'], message: 'Fim antes do início' })
    }
  })

export const GoalSchema = z.object({
  id: Id,
  title: z.string().trim().min(1).max(200),
  order: z.number().int(),
  deadline: IsoDate.optional(),
  archived: z.boolean(),
  createdAt: IsoDate,
  /** Mês em que a meta foi marcada como "Concluí": ela não entra nos meses seguintes. */
  completedIn: MonthKey.optional()
})

export const IncomeSchema = z.object({
  id: Id,
  description: z.string().max(120),
  amountCents: Cents,
  date: IsoDate,
  received: z.boolean(),
  /** Dia em que foi recebido (preenchido ao marcar como recebido). */
  receivedAt: IsoDate.optional(),
  recurringId: Id.optional(),
  note: Text.optional()
})

export const ExpenseSchema = z.object({
  id: Id,
  description: z.string().max(120),
  categoryId: Id,
  amountCents: Cents,
  /** Dia em que o gasto foi lançado. O mês do gasto é o mês onde ele está guardado. */
  date: IsoDate,
  /** Vencimento. Pode cair em outro mês (ex.: fatura de novembro que vence em dezembro). */
  dueDate: IsoDate.optional(),
  /** Dia em que foi pago (preenchido ao marcar como pago). */
  paidAt: IsoDate.optional(),
  status: z.enum(['pendente', 'pago']),
  paidBy: z.enum(['eu', 'outro']),
  paidByName: z.string().max(60).optional(),
  recurringId: Id.optional(),
  note: Text.optional()
})

export const SavingSchema = z.object({
  id: Id,
  description: z.string().max(120),
  amountCents: Cents,
  date: IsoDate,
  type: z.enum(['deposito', 'retirada'])
})

export const GoalCheckSchema = z.object({
  goalId: Id,
  status: z.enum(['sem_avanco', 'avancou', 'concluida', 'pausada']),
  note: Text
})

export const SectionSchema = z.object({
  id: Id,
  title: z.string().max(120),
  text: z.string().max(50000)
})

export const MonthSchema = z.object({
  incomes: z.array(IncomeSchema),
  expenses: z.array(ExpenseSchema),
  savings: z.array(SavingSchema),
  goalChecks: z.array(GoalCheckSchema),
  journal: z.object({
    sections: z.array(SectionSchema),
    updatedAt: z.string().optional()
  }),
  closed: z.boolean(),
  createdAt: z.string()
})

export const CurrencySchema = z.enum(['BRL', 'EUR', 'USD'])

export const SettingsSchema = z.object({
  /** 'system' aparece como "Padrão" (roxo escuro); 'dark' é o "Escuro" (quase preto). Nome mantido por compatibilidade. */
  theme: z.enum(['system', 'light', 'dark']),
  /**
   * Trocas de moeda, cada uma valendo a partir de um mês. Antes da primeira troca a moeda é real.
   * Não há conversão: só muda a moeda em que os valores daquele mês em diante são lidos.
   */
  currencyChanges: z
    .array(z.object({ fromMonth: MonthKey, currency: CurrencySchema }))
    .superRefine((list, ctx) => {
      const seen = new Set<string>()
      for (const c of list) {
        if (seen.has(c.fromMonth)) {
          ctx.addIssue({ code: 'custom', message: `Duas trocas de moeda em ${c.fromMonth}` })
        }
        seen.add(c.fromMonth)
      }
    }),
  monthlyBudgetCents: Cents.optional(),
  closeToTray: z.boolean(),
  defaultOtherPayer: z.string().max(60).optional()
})

export const DbSchema = z.object({
  schemaVersion: z.literal(5),
  settings: SettingsSchema,
  categories: z.array(CategorySchema),
  recurring: z.array(RecurringSchema),
  goals: z.array(GoalSchema),
  months: z.record(MonthKey, MonthSchema)
})

export type Db = z.infer<typeof DbSchema>
export type Settings = z.infer<typeof SettingsSchema>
export type Category = z.infer<typeof CategorySchema>
export type Recurring = z.infer<typeof RecurringSchema>
export type Goal = z.infer<typeof GoalSchema>
export type Month = z.infer<typeof MonthSchema>
export type Income = z.infer<typeof IncomeSchema>
export type Expense = z.infer<typeof ExpenseSchema>
export type Saving = z.infer<typeof SavingSchema>
export type GoalCheck = z.infer<typeof GoalCheckSchema>
export type GoalStatus = GoalCheck['status']
export type Section = z.infer<typeof SectionSchema>

export type ParseDbResult = { ok: true; db: Db } | { ok: false; message: string }

/** Valida um objeto qualquer contra o schema. A mensagem de erro é legível. */
export function parseDb(data: unknown): ParseDbResult {
  const r = DbSchema.safeParse(data)
  if (r.success) return { ok: true, db: r.data }
  const first = r.error.issues
    .slice(0, 3)
    .map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`)
  return { ok: false, message: first.join(' · ') }
}
