import { auth, db } from "../firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { addDoc, collection, serverTimestamp, doc, getDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import {
  PREMIUM_BENEFICIOS, JUROS_PARCELADO, JUROS_MENSAL, MAX_PARCELAS, OPCOES_MENSAL,
  calcularOrcamento, simularParcelas
} from "../precos.js";
import { iniciarCarregando, concluirCarregando, fecharCarregando, esperar } from "../carregando.js";

/* ===================================================
   DADOS DO PEDIDO (vem da tela "Crie seu Sistema")
=================================================== */
const pedidoRaw = sessionStorage.getItem("pedido");
if (!pedidoRaw) {
  alert("Nenhum pedido encontrado. Volte e monte o seu sistema.");
  window.location.href = "/sistema/sistema.html";
  throw new Error("sem pedido");
}
const pedido = JSON.parse(pedidoRaw);
pedido.funcionalidades = pedido.funcionalidades || [];
pedido.personalizados = pedido.personalizados || [];

const $ = (id) => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const brl = v => "R$ " + Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/* CHAVE PIX (altere para a sua) */
const CODIGO_PIX = "00020126330014BR.GOV.BCB.PIX0111148878447785204000053039865802BR5925Pedro Lucas Santana Motta6009SAO PAULO62140510H3naipPcT46304C187";

/* ===================================================
   ESTADO + CÁLCULO
=================================================== */
const estado = { premium: false, forma: "avista", parcelas: 6, meses: 12, metodo: "pix" };
let pagando = false;

function calcular() {
  const orc = calcularOrcamento({ ...pedido, premium: estado.premium });
  let n = 1, taxa = 0;
  if (estado.forma === "parcelado") { n = estado.parcelas; taxa = JUROS_PARCELADO; }
  if (estado.forma === "mensal")    { n = estado.meses;    taxa = JUROS_MENSAL; }
  const sim = simularParcelas(orc.total, n, taxa);
  return { orc, n, ...sim };
}

/* ===================================================
   RESUMO (sem descrição)
=================================================== */
function renderResumo() {
  const { orc, n, parcela, totalFinal } = calcular();
  const item = (label, valor) => `<div class="resumo-item"><span class="resumo-label">${label}</span><span class="resumo-valor-txt">${valor}</span></div>`;

  let pagamentoHtml;
  if (estado.forma === "avista") {
    pagamentoHtml = `
      <div class="resumo-item resumo-total">
        <span class="resumo-label">Total à vista</span>
        <span class="resumo-valor-destaque">${brl(orc.total)}</span>
      </div>`;
  } else if (estado.forma === "parcelado") {
    pagamentoHtml = `
      ${item("Parcelas", n === 1 ? `1x de ${brl(parcela)}` : `${n}x de ${brl(parcela)}`)}
      <div class="resumo-item resumo-total">
        <span class="resumo-label">Total</span>
        <span class="resumo-valor-destaque">${brl(totalFinal)}</span>
      </div>`;
  } else {
    pagamentoHtml = `
      ${item("Duração", `${n} meses`)}
      <div class="resumo-item resumo-total">
        <span class="resumo-label">Por mês</span>
        <span class="resumo-valor-destaque">${brl(parcela)}</span>
      </div>`;
  }

  $("resumoCard").innerHTML = `
    ${item("Serviço", esc(pedido.servico || "—"))}
    ${item("Sistema", esc(pedido.nomeSistema))}
    ${item("Plano", estado.premium ? "★ Premium" : "Normal")}
    ${item("Prazo", `${orc.prazoDias} dias`)}
    <div class="resumo-divider"></div>
    ${pagamentoHtml}
  `;
}

/* ===================================================
   PREMIUM / FORMA DE PAGAMENTO
=================================================== */
function montarPremium() {
  const { orc } = calcular();
  $("premiumPreco").textContent = "+ " + brl(orc.premiumValor);
  $("premiumLista").innerHTML = PREMIUM_BENEFICIOS.map(b => `<li>${esc(b)}</li>`).join("");
}

function montarOpcoes() {
  const base = calcularOrcamento({ ...pedido, premium: estado.premium }).total;
  $("selParcelas").innerHTML = Array.from({ length: MAX_PARCELAS }, (_, i) => i + 1).map(n => {
    const s = simularParcelas(base, n, JUROS_PARCELADO);
    return `<option value="${n}" ${n === estado.parcelas ? "selected" : ""}>${n}x de ${brl(s.parcela)}${n === 1 ? " (sem juros)" : ""}</option>`;
  }).join("");
  $("selMeses").innerHTML = OPCOES_MENSAL.map(n => {
    const s = simularParcelas(base, n, JUROS_MENSAL);
    return `<option value="${n}" ${n === estado.meses ? "selected" : ""}>${n} meses · ${brl(s.parcela)} por mês</option>`;
  }).join("");
}

function atualizarTela() {
  const c = calcular();
  montarPremium(); montarOpcoes(); renderResumo();

  $("detParcelas").classList.toggle("oculto", estado.forma !== "parcelado");
  $("detMeses").classList.toggle("oculto", estado.forma !== "mensal");

  // Parcelado e mensal: só cartão. À vista: Pix ou cartão.
  const soCartao = estado.forma !== "avista";
  $("tabPix").disabled = soCartao;
  $("metodoAviso").classList.toggle("oculto", !soCartao);
  $("metodoAviso").textContent = estado.forma === "parcelado"
    ? "O parcelamento é feito somente no cartão de crédito."
    : "O pagamento mensal é cobrado automaticamente no cartão de crédito.";
  if (soCartao && estado.metodo === "pix") estado.metodo = "cartao";
  aplicarMetodo();

  // valores nos botões / áreas
  $("pixValor").textContent = brl(c.orc.total);
  $("btnPagarCartao").textContent = estado.forma === "avista" ? `Pagar ${brl(c.orc.total)}`
    : estado.forma === "parcelado" ? `Pagar ${c.n}x de ${brl(c.parcela)}` : `Assinar · ${brl(c.parcela)}/mês`;
}

function aplicarMetodo() {
  const pix = estado.metodo === "pix";
  $("tabPix").classList.toggle("ativo", pix);
  $("tabCartao").classList.toggle("ativo", !pix);
  $("areaPix").classList.toggle("oculto", !pix);
  $("areaCartao").classList.toggle("oculto", pix);
}

$("chkPremium").addEventListener("change", (e) => { estado.premium = e.target.checked; $("premiumCard").classList.toggle("ativo", estado.premium); atualizarTela(); });
document.querySelectorAll('input[name="forma"]').forEach(r => r.addEventListener("change", () => { estado.forma = r.value; atualizarTela(); }));
$("selParcelas").addEventListener("change", (e) => { estado.parcelas = Number(e.target.value); atualizarTela(); });
$("selMeses").addEventListener("change", (e) => { estado.meses = Number(e.target.value); atualizarTela(); });
$("tabPix").addEventListener("click", () => { if ($("tabPix").disabled) return; estado.metodo = "pix"; aplicarMetodo(); });
$("tabCartao").addEventListener("click", () => { estado.metodo = "cartao"; aplicarMetodo(); });

/* ===================================================
   QR CODE PIX
=================================================== */
function renderQR() {
  $("imgQR").src = `https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(CODIGO_PIX)}`;
  $("pixCodigo").value = CODIGO_PIX;
}
$("btnCopiar").addEventListener("click", () => {
  navigator.clipboard.writeText($("pixCodigo").value).then(() => {
    const btn = $("btnCopiar"); btn.textContent = "Copiado!";
    setTimeout(() => { btn.textContent = "Copiar"; }, 2000);
  });
});

/* Máscaras do cartão */
$("numCartao").addEventListener("input", (e) => {
  e.target.value = e.target.value.replace(/\D/g, "").substring(0, 16).replace(/(\d{4})(?=\d)/g, "$1 ");
});
$("validade").addEventListener("input", (e) => {
  let v = e.target.value.replace(/\D/g, "").substring(0, 4);
  if (v.length >= 3) v = v.substring(0, 2) + "/" + v.substring(2);
  e.target.value = v;
});

/* ===================================================
   SALVAR OS NO FIRESTORE
=================================================== */
function dataPrazo(dias) {
  const d = new Date(); d.setDate(d.getDate() + dias);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// registrar a ordem de serviço no firestore e calcular
// a divisão do valor entre a plataforma e o desenvolvedor. 
async function criarOrdem() {
  const c = calcular();

  // Buscar comissao da plataforma
  let comissaoPct = 15;
  try {
    const cfgSnap = await getDoc(doc(db, "configuracoes", "plataforma"));
    if (cfgSnap.exists() && cfgSnap.data().comissao) comissaoPct = cfgSnap.data().comissao;
  } catch (e) { console.log("Usando comissao padrao:", comissaoPct); }

  const totalVal = c.totalFinal;
  const comissaoValor = totalVal * (comissaoPct / 100);
  const devValor = totalVal - comissaoValor;

  await addDoc(collection(db, "ordens_servico"), {
    clienteId: pedido.clienteId,
    clienteNome: pedido.clienteNome,
    nomeSistema: pedido.nomeSistema,
    descricao: pedido.descricao || "",
    servico: pedido.servico,
    plano: estado.premium ? "premium" : "normal",
    valor: c.orc.total,
    valorSistema: c.orc.sistema,
    premiumValor: estado.premium ? c.orc.premiumValor : 0,
    prazo: dataPrazo(c.orc.prazoDias),
    prazoDias: c.orc.prazoDias,
    funcionalidades: pedido.funcionalidades,
    personalizados: pedido.personalizados,
    formaPagamento: estado.forma,
    metodoPagamento: estado.metodo,
    parcelas: c.n,
    valorParcela: c.parcela,
    totalFinal: totalVal,
    jurosTotal: c.juros,
    comissaoPct: comissaoPct,
    comissaoValor: comissaoValor,
    devValor: devValor,
    status: "pendente",
    devId: null,
    devNome: null,
    pagamento: "confirmado",
    obs: "",
    criadoEm: serverTimestamp()
  });
  sessionStorage.removeItem("pedido");
}

function mostrarConfirmacao() {
  $("etapaPagamento").classList.add("oculto");
  $("etapaConfirmacao").classList.remove("oculto");
  window.scrollTo(0, 0);
}
// controla o fluxo simulado de confirmação do pagamento.
//evita acionamentos simuntaneos, registra a ordem de serviço
// e apresenta o resultado do processamento ao usuário.
/* Tela de carregando -> "Pagamento Confirmado!" */
async function finalizarPagamento(botao, textoOriginal) {
  if (pagando) return;
  pagando = true; botao.disabled = true;
  iniciarCarregando("Processando pagamento...");
  try {
    await Promise.all([criarOrdem(), esperar(2600)]);   // fica carregando um tempinho
    await concluirCarregando("Pagamento Confirmado!");
    mostrarConfirmacao();
  } catch (err) {
    console.error(err);
    fecharCarregando();
    alert("Erro ao registrar o pedido. Tente novamente.");
    botao.disabled = false; botao.textContent = textoOriginal; pagando = false;
  }
}

$("btnConfirmarPix").addEventListener("click", () => finalizarPagamento($("btnConfirmarPix"), "Confirmar Pagamento"));
$("formCartao").addEventListener("submit", (e) => {
  e.preventDefault();
  finalizarPagamento($("btnPagarCartao"), $("btnPagarCartao").textContent);
});

/* ===================================================
   AUTH + INIT
=================================================== */
onAuthStateChanged(auth, (user) => {
  if (!user) { window.location.href = "/login/login.html"; return; }
  atualizarTela();
  renderQR();
});
