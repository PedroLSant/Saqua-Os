/* ===================================================
   GANHOS DO DEV: histórico de ganhos, dados bancários e saques
   - ganhos = projetos concluídos (parte do dev, já descontada a comissão)
   - saques ficam registrados na coleção "saques" e o dono paga/recusa
   - dados bancários ficam em "dados_bancarios/{uid}" (só o dev e o dono leem)
=================================================== */
import {
  collection, doc, getDoc, setDoc, addDoc, onSnapshot, query, where, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { esc } from "../chat-os.js";

export const MIN_SAQUE = 50;
const $ = (id) => document.getElementById(id);
const brl = (v) => "R$ " + Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const arred = (v) => Math.round((Number(v) || 0) * 100) / 100;
const soDigitos = (t) => String(t || "").replace(/\D/g, "");
const dataFmt = (ts) => {
  if (!ts) return "—";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString("pt-BR") + " " + d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
};
const STATUS_SAQUE = { pendente: "Em análise", pago: "Pago", recusado: "Recusado" };

export const ganhoDe = (o) => Number(o.devValor || (o.totalFinal || o.valor || 0) * 0.85);

let ctx = null, meus = [], saques = [], banco = null;

export async function iniciarGanhos(c) {
  ctx = c;   // { db, uid, nome, perfil, toast }
  try {
    const s = await getDoc(doc(ctx.db, "dados_bancarios", ctx.uid));
    banco = s.exists() ? s.data() : null;
  } catch (e) { console.error("dados bancários:", e); }
  preencherBanco();

  onSnapshot(query(collection(ctx.db, "saques"), where("devId", "==", ctx.uid)), (snap) => {
    saques = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.criadoEm?.seconds || 9e9) - (a.criadoEm?.seconds || 9e9));
    render();
  }, (err) => {
    console.error(err);
    $("gSaquesLista").innerHTML = `<p class="vazio-msg">Não foi possível carregar os saques (${esc(err.code || err.message)}).</p>`;
  });

  $("formBanco").addEventListener("submit", salvarBanco);
  $("formSaque").addEventListener("submit", pedirSaque);
  $("gSacarTudo").addEventListener("click", () => { $("gValor").value = String(calc().disponivel.toFixed(2)).replace(".", ","); });
  $("gPixTipo").addEventListener("change", ajustarPlaceholderPix);
  ajustarPlaceholderPix();
  render();
}

export function atualizarGanhos(lista) { meus = lista || []; if (ctx) render(); }

// calcula os ganhos dos projetos concluidos, os valores
// a receber e o saldo disponivel após descontar os saques.
function calc() {
  const concluidos = meus.filter(o => o.status === "concluido");
  const andamento = meus.filter(o => o.status === "em_andamento");
  const totalGanho = arred(concluidos.reduce((s, o) => s + ganhoDe(o), 0));
  const aReceber = arred(andamento.reduce((s, o) => s + ganhoDe(o), 0));
  const emAnalise = arred(saques.filter(s => s.status === "pendente").reduce((t, s) => t + s.valor, 0));
  const sacado = arred(saques.filter(s => s.status === "pago").reduce((t, s) => t + s.valor, 0));
  const disponivel = Math.max(0, arred(totalGanho - emAnalise - sacado));
  return { concluidos, totalGanho, aReceber, emAnalise, sacado, disponivel };
}

function bancoCompleto(b) {
  if (!b) return false;
  return !!(b.titular && b.documento && (b.pixChave || (b.banco && b.agencia && b.conta)));
}

function render() {
  const c = calc();
  $("gDisponivel").textContent = brl(c.disponivel);
  $("gAReceber").textContent = brl(c.aReceber);
  $("gEmAnalise").textContent = brl(c.emAnalise);
  $("gSacado").textContent = brl(c.sacado);
  $("gTotalGanho").textContent = brl(c.totalGanho);

  // histórico de ganhos
  const lista = [...c.concluidos].sort((a, b) => (b.criadoEm?.seconds || 0) - (a.criadoEm?.seconds || 0));
  $("gGanhosLista").innerHTML = lista.length ? lista.map(o => `
    <div class="g-item">
      <div><div class="g-nome">${esc(o.nomeSistema || o.servico || "Projeto")}</div>
        <div class="g-sub">Cliente: ${esc(o.clienteNome || "—")} · Valor do projeto ${brl(o.totalFinal || o.valor)}</div></div>
      <div class="g-valor g-mais">+ ${brl(ganhoDe(o))}</div>
    </div>`).join("")
    : `<p class="vazio-msg">Os ganhos aparecem aqui quando você conclui um projeto.</p>`;

  // histórico de saques
  $("gSaquesLista").innerHTML = saques.length ? saques.map(s => `
    <div class="g-item">
      <div><div class="g-nome">Saque de ${brl(s.valor)}</div>
        <div class="g-sub">Solicitado em ${dataFmt(s.criadoEm)}${s.pagoEm ? " · Pago em " + dataFmt(s.pagoEm) : ""}</div>
        ${s.status === "recusado" && s.motivo ? `<div class="g-sub g-motivo">Motivo: ${esc(s.motivo)}</div>` : ""}</div>
      <span class="g-pill st-${s.status}">${STATUS_SAQUE[s.status] || esc(s.status)}</span>
    </div>`).join("")
    : `<p class="vazio-msg">Você ainda não fez nenhum saque.</p>`;

  // estado do formulário de saque
  const temBanco = bancoCompleto(banco);
  const temPendente = saques.some(s => s.status === "pendente");
  const bloqueado = ctx?.perfil?.bloqueado === true;
  let aviso = "";
  if (bloqueado) aviso = "Sua conta está bloqueada. Fale com o suporte.";
  else if (!temBanco) aviso = "Cadastre seus dados para recebimento antes de sacar.";
  else if (temPendente) aviso = "Você já tem um saque em análise. Aguarde o pagamento para pedir outro.";
  else if (c.disponivel < MIN_SAQUE) aviso = `O saque mínimo é ${brl(MIN_SAQUE)}. Seu saldo disponível é ${brl(c.disponivel)}.`;
  $("gAviso").textContent = aviso;
  $("gAviso").classList.toggle("oculto", !aviso);
  const travar = !!aviso;
  $("gValor").disabled = travar; $("gSacarTudo").disabled = travar; $("gBtnSacar").disabled = travar;
  $("gDestino").textContent = temBanco ? destinoTexto(banco) : "Nenhum dado cadastrado";
}

function destinoTexto(b) {
  const partes = [];
  if (b.pixChave) partes.push(`PIX (${rotuloPix(b.pixTipo)}): ${b.pixChave}`);
  if (b.banco && b.agencia && b.conta) partes.push(`${b.banco} · Ag ${b.agencia} · Conta ${b.conta}${b.tipoConta ? " (" + b.tipoConta + ")" : ""}`);
  return partes.join("  |  ") + `  —  ${b.titular}`;
}
const rotuloPix = (t) => ({ cpf: "CPF/CNPJ", email: "e-mail", telefone: "telefone", aleatoria: "chave aleatória" }[t] || "chave");

function ajustarPlaceholderPix() {
  const t = $("gPixTipo").value;
  $("gPixChave").placeholder = { cpf: "Somente números", email: "voce@email.com", telefone: "(00) 00000-0000", aleatoria: "Cole a chave aleatória" }[t] || "";
}

function preencherBanco() {
  const b = banco || {};
  $("gTitular").value = b.titular || "";
  $("gDoc").value = b.documento || "";
  $("gPixTipo").value = b.pixTipo || "cpf";
  $("gPixChave").value = b.pixChave || "";
  $("gBanco").value = b.banco || "";
  $("gAgencia").value = b.agencia || "";
  $("gConta").value = b.conta || "";
  $("gTipoConta").value = b.tipoConta || "Corrente";
}

async function salvarBanco(e) {
  e.preventDefault();
  const dados = {
    titular: $("gTitular").value.trim(),
    documento: soDigitos($("gDoc").value),
    pixTipo: $("gPixTipo").value,
    pixChave: $("gPixChave").value.trim(),
    banco: $("gBanco").value.trim(),
    agencia: $("gAgencia").value.trim(),
    conta: $("gConta").value.trim(),
    tipoConta: $("gTipoConta").value
  };
  if (!dados.titular) return ctx.toast("Informe o nome do titular da conta.", "erro");
  if (![11, 14].includes(dados.documento.length)) return ctx.toast("CPF (11 dígitos) ou CNPJ (14 dígitos) inválido.", "erro");
  const temConta = dados.banco && dados.agencia && dados.conta;
  if (!dados.pixChave && !temConta) return ctx.toast("Informe uma chave PIX ou os dados completos da conta (banco, agência e conta).", "erro");
  if (dados.pixChave && dados.pixTipo === "cpf" && ![11, 14].includes(soDigitos(dados.pixChave).length)) return ctx.toast("A chave PIX do tipo CPF/CNPJ precisa ter 11 ou 14 números.", "erro");
  if (dados.pixChave && dados.pixTipo === "email" && !/^\S+@\S+\.\S+$/.test(dados.pixChave)) return ctx.toast("A chave PIX de e-mail não é válida.", "erro");

  const btn = $("gBtnBanco"); btn.disabled = true;
  try {
    await setDoc(doc(ctx.db, "dados_bancarios", ctx.uid), { ...dados, uid: ctx.uid, atualizadoEm: serverTimestamp() });
    banco = dados;
    ctx.toast("Dados para recebimento salvos.", "ok");
    render();
  } catch (err) {
    ctx.toast("Não foi possível salvar: " + (err.code === "permission-denied" ? "sem permissão (publique as regras do Firestore)." : err.message), "erro");
  }
  btn.disabled = false;
}
// valida os dados bancarios, o saldo disponivel e o valor
// minimo permitido para solicitar um saque.
// verifica também se existe outra solicitação pendente
// antes os registrar o pedido no banco de dados.
async function pedirSaque(e) {
  e.preventDefault();
  const c = calc();
  const valor = arred(parseFloat(String($("gValor").value).replace(/\./g, "").replace(",", ".")));
  if (!bancoCompleto(banco)) return ctx.toast("Cadastre seus dados para recebimento primeiro.", "erro");
  if (!(valor >= MIN_SAQUE)) return ctx.toast(`O valor mínimo para saque é ${brl(MIN_SAQUE)}.`, "erro");
  if (valor > c.disponivel + 0.001) return ctx.toast(`Valor acima do saldo disponível (${brl(c.disponivel)}).`, "erro");
  if (saques.some(s => s.status === "pendente")) return ctx.toast("Você já tem um saque em análise.", "erro");
  if (!window.confirm(`Solicitar saque de ${brl(valor)}?\n\nDestino: ${destinoTexto(banco)}`)) return;

  const btn = $("gBtnSacar"); btn.disabled = true; btn.textContent = "Enviando...";
  try {
    await addDoc(collection(ctx.db, "saques"), {
      devId: ctx.uid, devNome: ctx.nome, valor, status: "pendente",
      dadosBancarios: banco, criadoEm: serverTimestamp()
    });
    $("gValor").value = "";
    ctx.toast("Saque solicitado! Você será pago pelos dados cadastrados.", "ok");
  } catch (err) {
    ctx.toast("Erro ao solicitar saque: " + (err.code === "permission-denied" ? "sem permissão (publique as regras do Firestore)." : err.message), "erro");
  }
  btn.textContent = "Solicitar saque";
  render();
}
