/* ===================================================
   TABELA DE PREÇOS E CÁLCULO DO ORÇAMENTO
   Único lugar com os valores. Para mudar um preço, edite aqui.
   O cliente só vê o valor na tela de pagamento.
=================================================== */

/* Valor base de cada tipo de sistema (R$) */
export const TIPOS = {
  "Vendas e estoque":    600,
  "Agendamentos":        500,
  "Ordens de serviço":   550,
  "Controle financeiro": 550,
  "Pedidos online":      650,
  "Outro":               600
};

/* Funcionalidades que o cliente marca (R$ cada) */
export const FUNCIONALIDADES = [
  { nome: "Login de usuários",           valor: 150 },
  { nome: "Cadastro de clientes",        valor: 120 },
  { nome: "Relatórios",                  valor: 180 },
  { nome: "Integração com WhatsApp",     valor: 250 },
  { nome: "Dashboard",                   valor: 200 },
  { nome: "Painel administrativo",       valor: 200 },
  { nome: "Pagamento online",            valor: 300 },
  { nome: "Notificações por e-mail",     valor: 120 },
  { nome: "Exportar para Excel/PDF",     valor: 100 }
];

/* Cada pedido diferente/sob medida que o cliente descreve (R$ cada) */
export const VALOR_PERSONALIZADO = 250;
export const MAX_PERSONALIZADOS = 8;

/* Plano Premium (atendimento VIP, atualizações etc.): % do valor do sistema, com mínimo */
export const PREMIUM_PERCENTUAL = 0.30;
export const PREMIUM_MINIMO = 290;
export const PREMIUM_BENEFICIOS = [
  "Atendimento VIP com prioridade total",
  "Atualizações e ajustes por 6 meses após a entrega",
  "Chat direto com a equipe no seu painel",
  "Prioridade na fila: entrega mais rápida"
];

/* Juros ao mês */
export const JUROS_PARCELADO = 0.0249;   // cartão parcelado
export const JUROS_MENSAL    = 0.0150;   // pagamento mensal
export const MAX_PARCELAS    = 12;
export const OPCOES_MENSAL   = [6, 12, 18, 24];

const arred10 = v => Math.round(v / 10) * 10;
const arred2 = v => Math.round(v * 100) / 100;

export function precoFuncionalidade(nome) {
  return FUNCIONALIDADES.find(f => f.nome === nome)?.valor || 0;
}

/* Calcula tudo a partir do que o cliente pediu. */
//calcule o orçamento do sistema considerando o serviço,
// as funcionalidades adicionais e o plano escolhido.
// também estima o prazo de entrega do projeto.
export function calcularOrcamento({ servico, funcionalidades = [], personalizados = [], premium = false }) {
  const base = TIPOS[servico] ?? TIPOS["Outro"];
  const funcs = funcionalidades.map(nome => ({ nome, valor: precoFuncionalidade(nome) }));
  const pers = personalizados.slice(0, MAX_PERSONALIZADOS).map(nome => ({ nome, valor: VALOR_PERSONALIZADO }));
  const somaFuncs = funcs.reduce((s, f) => s + f.valor, 0);
  const somaPers = pers.reduce((s, f) => s + f.valor, 0);
  const sistema = arred10(base + somaFuncs + somaPers);
  const premiumValor = Math.max(PREMIUM_MINIMO, arred10(sistema * PREMIUM_PERCENTUAL));

  let prazoDias = 10 + 2 * funcs.length + 5 * pers.length;
  if (premium) prazoDias = Math.ceil(prazoDias * 0.8);
  prazoDias = Math.max(7, prazoDias);

  return {
    base, funcs, pers, somaFuncs, somaPers,
    sistema, premiumValor,
    total: sistema + (premium ? premiumValor : 0),
    prazoDias
  };
}
// simula o parcelamento ulitilizando a taxa de juros informada.
//calcula o valor de cada parcela, o total final e os juros.
// pagamento em parcela única não possuem acréscimos 
/* Parcela com juros compostos (tabela Price). n = 1 não tem juros. */
export function simularParcelas(total, n, taxa) {
  if (n <= 1) return { parcela: arred2(total), totalFinal: arred2(total), juros: 0 };
  const parcela = total * taxa / (1 - Math.pow(1 + taxa, -n));
  const totalFinal = parcela * n;
  return { parcela: arred2(parcela), totalFinal: arred2(totalFinal), juros: arred2(totalFinal - total) };
}
