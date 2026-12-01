import { createRouter, createWebHashHistory } from 'vue-router'
import { currentMonthKey } from '@shared/dates'
import MonthView from './views/MonthView.vue'
import ReportView from './views/ReportView.vue'
import HistoryView from './views/HistoryView.vue'
import ChartsView from './views/ChartsView.vue'
import RecurringView from './views/RecurringView.vue'
import GoalsView from './views/GoalsView.vue'
import SettingsView from './views/SettingsView.vue'
import QuickView from './views/QuickView.vue'
import InvoiceView from './views/InvoiceView.vue'

const KEY = ':key(\\d{4}-\\d{2})'

export const router = createRouter({
  history: createWebHashHistory(),
  routes: [
    { path: '/', redirect: () => `/mes/${currentMonthKey()}` },
    { path: `/mes/${KEY}`, name: 'mes', component: MonthView, meta: { title: 'Mês' } },
    { path: '/mes', redirect: () => `/mes/${currentMonthKey()}` },
    {
      path: `/relatorio/${KEY}`,
      name: 'relatorio',
      component: ReportView,
      meta: { title: 'Relatório' }
    },
    { path: '/relatorio', redirect: () => `/relatorio/${currentMonthKey()}` },
    { path: '/contas-fixas', component: RecurringView, meta: { title: 'Contas fixas' } },
    { path: '/metas', component: GoalsView, meta: { title: 'Metas' } },
    { path: '/historico', component: HistoryView, meta: { title: 'Histórico' } },
    {
      path: `/graficos/${KEY}`,
      name: 'graficos',
      component: ChartsView,
      meta: { title: 'Gráficos' }
    },
    { path: '/graficos', redirect: () => `/graficos/${currentMonthKey()}` },
    { path: '/fatura', component: InvoiceView, meta: { title: 'Fatura do cartão' } },
    { path: '/configuracoes', component: SettingsView, meta: { title: 'Configurações' } },
    { path: '/ajustes', redirect: '/configuracoes' },
    { path: '/config', redirect: '/configuracoes' },
    { path: '/rapido', component: QuickView, meta: { bare: true, title: 'Lançamento rápido' } },
    { path: '/:pathMatch(.*)*', redirect: '/' }
  ]
})

router.afterEach((to) => {
  document.title = to.meta.title
    ? `${String(to.meta.title)} · Controle de Gastos`
    : 'Controle de Gastos'
})
