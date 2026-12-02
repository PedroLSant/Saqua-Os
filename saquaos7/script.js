import { db, auth } from "../firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
  collection, onSnapshot, doc, getDoc, getDocs, updateDoc, setDoc, serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

/* ============ ACESSO ============ */
// Nao existe tela de login aqui: o dono entra pela tela de login geral do sistema.
const EMAIL_OWNER = "saquaos7@gmail.com";
const COMISSAO_PADRAO = 15;
const LOGIN_GERAL = "../login/login.html";
const TELA_INICIO = "../inicio/inicio.html";

const telaPainel = document.getElementById("telaPainel");
telaPainel.classList.add("oculto");   // so aparece depois de confirmar que e o dono

let painelIniciado = false;
onAuthStateChanged(auth, user => {
  if (user && (user.email || "").toLowerCase() === EMAIL_OWNER) {
    telaPainel.classList.remove("oculto");
    if (!painelIniciado) { painelIniciado = true; iniciar(); }
  } else {
    window.location.replace(LOGIN_GERAL);   // nao e o dono -> login geral
  }
});

document.getElementById("btnSair").addEventListener("click", async () => {
  sessionStorage.removeItem("saquaos_owner");
  try { await signOut(auth); } catch (_) {}
  window.location.href = TELA_INICIO;
});

/* ============ NAVEGACAO ============ */
const navBtns = document.querySelectorAll(".nav-btn");
navBtns.forEach(btn => {
  btn.addEventListener("click", () => {
    navBtns.forEach(b => b.classList.remove("ativo"));
    btn.classList.add("ativo");
    const sec = btn.dataset.sec;
    document.querySelectorAll(".content > section").forEach(s => s.classList.add("oculto"));
    document.getElementById("sec-" + sec).classList.remove("oculto");
  });
});

/* ============ RELOGIO ============ */
function atualizarRelogio() {
  const agora = new Date();
  const h = String(agora.getHours()).padStart(2, "0");
  const m = String(agora.getMinutes()).padStart(2, "0");
  document.getElementById("horaAtual").textContent = h + ":" + m;
}
setInterval(atualizarRelogio, 30000);
atualizarRelogio();

/* ============ UTILIDADES ============ */
function moeda(v) {
  return "R$ " + (v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function dataFmt(ts) {
  if (!ts) return "-";
  const d = ts.toDate ? ts.toDate() : new Date(ts);
  return d.toLocaleDateString("pt-BR");
}
function statusLabel(s) {
  const map = { pendente: "Pendente", em_andamento: "Em andamento", concluido: "Concluido", cancelado: "Cancelado" };
  return map[s] || s;
}
function badgeStatus(s) {
  return `<span class="badge badge-${s}">${statusLabel(s)}</span>`;
}
function estrelas(n) {
  let s = "";
  for (let i = 1; i <= 5; i++) s += i <= n ? "\u2605" : "\u2606";
  return s;
}
function toast(msg, tipo = "ok") {
  const el = document.createElement("div");
  el.className = "toast toast-" + tipo;
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 3500);
}

/* ============ DADOS GLOBAIS ============ */
let ordens = [];
let usuarios = [];
let avaliacoes = [];
let saques = [];
let comissao = COMISSAO_PADRAO;

async function carregarComissao() {
  try {
    const snap = await getDoc(doc(db, "configuracoes", "plataforma"));
    if (snap.exists() && snap.data().comissao) {
      comissao = snap.data().comissao;
      document.getElementById("cfgComissao").value = comissao;
    }
  } catch (e) { console.log("Comissao padrao:", comissao); }
}

/* ============ INICIAR LISTENERS ============ */
function iniciar() {
  carregarComissao();

  const falha = nome => err => {
    console.error("Erro ao ler " + nome + ":", err);
    toast("Sem permissao para ler " + nome + ". Publique as regras: firebase deploy --only firestore:rules", "erro");
  };
  const tempo = x => (x && x.toMillis ? x.toMillis() : x ? new Date(x).getTime() : 0) || 0;

  // Ordens (sem orderBy no servidor: pedidos sem criadoEm tambem aparecem)
  onSnapshot(collection(db, "ordens_servico"), snap => {
    ordens = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((x, y) => tempo(y.criadoEm) - tempo(x.criadoEm));
    renderDashboard();
    renderSistemas();
    renderFinanceiro();
    renderDevs();
    renderClientes();
    renderSaques();
  }, falha("os pedidos"));

  // Usuarios
  onSnapshot(collection(db, "usuarios"), snap => {
    usuarios = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderDashboard();
    renderDevs();
    renderClientes();
  }, falha("os usuarios"));

  // Avaliacoes (o campo salvo e "timestamp")
  onSnapshot(collection(db, "avaliacoes"), snap => {
    avaliacoes = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((x, y) => tempo(y.timestamp) - tempo(x.timestamp));
    renderDashboard();
    renderAvaliacoes();
  }, falha("as avaliacoes"));

  // Saques dos devs
  onSnapshot(collection(db, "saques"), snap => {
    saques = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((x, y) => tempo(y.criadoEm) - tempo(x.criadoEm));
    renderSaques();
  }, falha("os saques"));

  document.getElementById("saqueFechar").addEventListener("click", fecharSaque);
  document.getElementById("saquePagar").addEventListener("click", pagarSaque);
  document.getElementById("saqueRecusar").addEventListener("click", recusarSaque);

  // Config salvar
  document.getElementById("btnSalvarComissao").addEventListener("click", salvarComissao);

  // Filtros
  document.getElementById("filtroStatus").addEventListener("change", renderSistemas);
  document.getElementById("filtroBusca").addEventListener("input", renderSistemas);
}

/* ============ DASHBOARD ============ */
function renderDashboard() {
  const concluidos = ordens.filter(o => o.status === "concluido");
  const andamento = ordens.filter(o => o.status === "em_andamento");
  const fatBruto = ordens.filter(o => o.status !== "cancelado").reduce((s, o) => s + (o.totalFinal || o.valor || 0), 0);
  const receitaDono = fatBruto * (comissao / 100);
  const totalUsers = usuarios.length;
  const mediaAval = avaliacoes.length > 0
    ? (avaliacoes.reduce((s, a) => s + (a.nota || 0), 0) / avaliacoes.length)
    : 0;

  document.getElementById("kpiReceitaDono").textContent = moeda(receitaDono);
  document.getElementById("kpiConcluidos").textContent = concluidos.length;
  document.getElementById("kpiAndamento").textContent = andamento.length;
  document.getElementById("kpiUsuarios").textContent = totalUsers;
  document.getElementById("kpiMedia").textContent = mediaAval.toFixed(1).replace(".", ",");
  document.getElementById("kpiFaturamento").textContent = moeda(fatBruto);

  // Ultimos 5
  const tbody = document.querySelector("#tabelaUltimos tbody");
  tbody.innerHTML = ordens.slice(0, 5).map(o => {
    const val = o.totalFinal || o.valor || 0;
    return `<tr>
      <td>${o.nomeSistema || "-"}</td>
      <td>${o.clienteNome || "-"}</td>
      <td>${o.devNome || "Aguardando"}</td>
      <td>${moeda(val)}</td>
      <td>${badgeStatus(o.status)}</td>
      <td>${dataFmt(o.criadoEm)}</td>
    </tr>`;
  }).join("");
}

/* ============ SISTEMAS ============ */
function renderSistemas() {
  const filtroS = document.getElementById("filtroStatus").value;
  const filtroB = document.getElementById("filtroBusca").value.toLowerCase();

  let lista = ordens;
  if (filtroS) lista = lista.filter(o => o.status === filtroS);
  if (filtroB) lista = lista.filter(o =>
    (o.nomeSistema || "").toLowerCase().includes(filtroB) ||
    (o.clienteNome || "").toLowerCase().includes(filtroB) ||
    (o.devNome || "").toLowerCase().includes(filtroB)
  );

  const tbody = document.querySelector("#tabelaSistemas tbody");
  tbody.innerHTML = lista.map(o => {
    const val = o.totalFinal || o.valor || 0;
    const com = val * (comissao / 100);
    return `<tr>
      <td>${o.nomeSistema || "-"}</td>
      <td>${o.servico || "-"}</td>
      <td>${o.clienteNome || "-"}</td>
      <td>${o.devNome || "Aguardando"}</td>
      <td>${moeda(val)}</td>
      <td>${moeda(com)}</td>
      <td>${badgeStatus(o.status)}</td>
      <td>${o.prazo || "-"}</td>
      <td><button class="btn-primario btn-mini" onclick="verOS('${o.id}')">Detalhes</button></td>
    </tr>`;
  }).join("");
}

window.verOS = function (id) {
  const o = ordens.find(x => x.id === id);
  if (!o) return;
  const val = o.totalFinal || o.valor || 0;
  const com = val * (comissao / 100);
  const devGanha = val - com;

  document.getElementById("modalTitulo").textContent = o.nomeSistema || "Sistema";
  document.getElementById("modalCorpo").innerHTML = `
    <div class="modal-corpo">
      <p><strong>Servico:</strong> ${o.servico || "-"}</p>
      <p><strong>Descricao:</strong> ${o.descricao || "-"}</p>
      <p><strong>Cliente:</strong> ${o.clienteNome || "-"}</p>
      <p><strong>Dev:</strong> ${o.devNome || "Aguardando dev"}</p>
      <p><strong>Status:</strong> ${statusLabel(o.status)}</p>
      <p><strong>Plano:</strong> ${o.plano || "-"}</p>
      <p><strong>Prazo:</strong> ${o.prazo || "-"} (${o.prazoDias || "-"} dias)</p>
      <hr style="border-color:#1e2537;margin:12px 0">
      <p><strong>Valor do Sistema:</strong> ${moeda(o.valorSistema || 0)}</p>
      <p><strong>Premium:</strong> ${moeda(o.premiumValor || 0)}</p>
      <p><strong>Forma Pgto:</strong> ${o.formaPagamento || "-"} / ${o.metodoPagamento || "-"}</p>
      ${o.parcelas > 1 ? `<p><strong>Parcelas:</strong> ${o.parcelas}x de ${moeda(o.valorParcela || 0)}</p>` : ""}
      <p><strong>Juros:</strong> ${moeda(o.jurosTotal || 0)}</p>
      <p><strong>Total Final:</strong> ${moeda(val)}</p>
      <hr style="border-color:#1e2537;margin:12px 0">
      <p><strong>Comissao Plataforma (${comissao}%):</strong> ${moeda(com)}</p>
      <p><strong>Dev Recebe (${100 - comissao}%):</strong> ${moeda(devGanha)}</p>
      <p><strong>Pagamento:</strong> ${o.pagamento || "-"}</p>
      <p><strong>Criado em:</strong> ${dataFmt(o.criadoEm)}</p>
      ${o.funcionalidades && o.funcionalidades.length > 0 ? `<p><strong>Funcionalidades:</strong> ${o.funcionalidades.join(", ")}</p>` : ""}
      ${o.personalizados && o.personalizados.length > 0 ? `<p><strong>Personalizados:</strong> ${o.personalizados.join(", ")}</p>` : ""}
      ${o.obs ? `<p><strong>Obs:</strong> ${o.obs}</p>` : ""}
    </div>
  `;
  document.getElementById("modalOS").classList.remove("oculto");
};

/* ============ FINANCEIRO ============ */
function renderFinanceiro() {
  const validas = ordens.filter(o => o.status !== "cancelado");
  const fatBruto = validas.reduce((s, o) => s + (o.totalFinal || o.valor || 0), 0);
  const receitaDono = fatBruto * (comissao / 100);
  const pagoDevs = fatBruto - receitaDono;
  const ticket = validas.length > 0 ? fatBruto / validas.length : 0;

  document.getElementById("finBruto").textContent = moeda(fatBruto);
  document.getElementById("finDono").textContent = moeda(receitaDono);
  document.getElementById("finDevs").textContent = moeda(pagoDevs);
  document.getElementById("finTicket").textContent = moeda(ticket);

  const tbody = document.querySelector("#tabelaFinanceiro tbody");
  tbody.innerHTML = validas.map(o => {
    const val = o.totalFinal || o.valor || 0;
    const donoParte = val * (comissao / 100);
    const devParte = val - donoParte;
    return `<tr>
      <td>${o.nomeSistema || "-"}</td>
      <td>${o.clienteNome || "-"}</td>
      <td>${o.devNome || "Aguardando"}</td>
      <td>${moeda(val)}</td>
      <td style="color:#4ade80;font-weight:600">${moeda(donoParte)}</td>
      <td>${moeda(devParte)}</td>
      <td>${badgeStatus(o.status)}</td>
    </tr>`;
  }).join("");
}

/* ============ DEVS ============ */
function renderDevs() {
  const devs = usuarios.filter(u => u.role === "dev");
  const tbody = document.querySelector("#tabelaDevs tbody");
  tbody.innerHTML = devs.map(u => {
    const projetos = ordens.filter(o => o.devId === u.id);
    const ganho = projetos.filter(o => o.status !== "cancelado")
      .reduce((s, o) => s + ((o.totalFinal || o.valor || 0) * ((100 - comissao) / 100)), 0);
    const bloqueado = u.bloqueado === true;

    return `<tr>
      <td>${u.nome || "-"}</td>
      <td>${u.email || "-"}</td>
      <td>${u.experiencia || "-"}</td>
      <td>${projetos.length}</td>
      <td>${moeda(ganho)}</td>
      <td>${bloqueado
        ? '<span class="badge badge-cancelado">Bloqueado</span>'
        : '<span class="badge badge-concluido">Ativo</span>'}</td>
      <td>
        ${bloqueado
          ? `<button class="btn-sucesso" onclick="toggleBloquear('${u.id}',false)">Desbloquear</button>`
          : `<button class="btn-perigo" onclick="confirmarBloq('${u.id}','${(u.nome || "").replace(/'/g, "\\'")}')">Bloquear</button>`
        }
      </td>
    </tr>`;
  }).join("");
}

let bloqUidTemp = null;

window.confirmarBloq = function (uid, nome) {
  bloqUidTemp = uid;
  document.getElementById("bloqTitulo").textContent = "Bloquear Desenvolvedor";
  document.getElementById("bloqTexto").textContent = `Tem certeza que deseja bloquear "${nome}"? Ele nao podera aceitar novos projetos enquanto estiver bloqueado.`;
  document.getElementById("btnConfirmarBloq").textContent = "Bloquear";
  document.getElementById("btnConfirmarBloq").style.background = "#dc2626";
  document.getElementById("modalBloquear").classList.remove("oculto");
};

document.getElementById("btnConfirmarBloq").addEventListener("click", async () => {
  if (!bloqUidTemp) return;
  await toggleBloquear(bloqUidTemp, true);
  document.getElementById("modalBloquear").classList.add("oculto");
  bloqUidTemp = null;
});

window.toggleBloquear = async function (uid, bloquear) {
  try {
    await updateDoc(doc(db, "usuarios", uid), { bloqueado: bloquear });
    toast(bloquear ? "Desenvolvedor bloqueado." : "Desenvolvedor desbloqueado.");
  } catch (e) {
    toast("Erro ao atualizar dev: " + e.message, "erro");
  }
};

/* ============ CLIENTES ============ */
function renderClientes() {
  const clientes = usuarios.filter(u => u.role === "cliente");
  const tbody = document.querySelector("#tabelaClientes tbody");
  tbody.innerHTML = clientes.map(u => {
    const projetos = ordens.filter(o => o.clienteId === u.id);
    const gasto = projetos.filter(o => o.status !== "cancelado")
      .reduce((s, o) => s + (o.totalFinal || o.valor || 0), 0);
    return `<tr>
      <td>${u.nome || "-"}</td>
      <td>${u.email || "-"}</td>
      <td>${u.telefone || "-"}</td>
      <td>${projetos.length}</td>
      <td>${moeda(gasto)}</td>
      <td>${dataFmt(u.criadoEm)}</td>
    </tr>`;
  }).join("");
}

/* ============ AVALIACOES ============ */
function renderAvaliacoes() {
  const media = avaliacoes.length > 0
    ? (avaliacoes.reduce((s, a) => s + (a.nota || 0), 0) / avaliacoes.length)
    : 0;
  document.getElementById("avalMedia").textContent = media.toFixed(1).replace(".", ",");
  document.getElementById("avalTotal").textContent = avaliacoes.length;

  const lista = document.getElementById("listaAvaliacoes");
  lista.innerHTML = avaliacoes.map(a => {
    const tags = (a.tags || []).map(t => `<span class="aval-tag">${t}</span>`).join("");
    return `<div class="aval-card">
      <div class="aval-header">
        <span class="aval-nome">${a.clienteNome || "Cliente"} &rarr; ${a.devNome || "Dev"}</span>
        <span class="aval-data">${dataFmt(a.timestamp || a.criadoEm)}</span>
      </div>
      <div class="aval-estrelas">${estrelas(a.nota || 0)}</div>
      ${tags ? `<div class="aval-tags">${tags}</div>` : ""}
      ${a.comentario ? `<p class="aval-comentario">${a.comentario}</p>` : ""}
    </div>`;
  }).join("");
}

/* ============ CONFIG ============ */
async function salvarComissao() {
  const val = parseInt(document.getElementById("cfgComissao").value);
  if (isNaN(val) || val < 1 || val > 50) {
    toast("Valor invalido (1-50%)", "erro");
    return;
  }
  try {
    await setDoc(doc(db, "configuracoes", "plataforma"), { comissao: val }, { merge: true });
    comissao = val;
    renderDashboard();
    renderSistemas();
    renderFinanceiro();
    renderDevs();
    toast("Comissao atualizada para " + val + "%");
  } catch (e) {
    toast("Erro ao salvar: " + e.message, "erro");
  }
}

/* ============ SAQUES ============ */
const escH = t => String(t ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const ganhoOS = o => Number(o.devValor || (o.totalFinal || o.valor || 0) * ((100 - comissao) / 100));
const rotuloSaque = { pendente: "Pendente", pago: "Pago", recusado: "Recusado" };

// saldo real do dev: ganhos de projetos concluidos - saques pendentes/pagos (menos o que esta sendo analisado)
function saldoReal(devId, ignorarId) {
  const ganho = ordens.filter(o => o.devId === devId && o.status === "concluido").reduce((t, o) => t + ganhoOS(o), 0);
  const usado = saques.filter(s => s.devId === devId && s.id !== ignorarId && s.status !== "recusado").reduce((t, s) => t + (s.valor || 0), 0);
  return Math.round((ganho - usado) * 100) / 100;
}
function destinoSaque(b) {
  b = b || {};
  const p = [];
  if (b.pixChave) p.push("PIX: " + b.pixChave);
  if (b.banco && b.agencia && b.conta) p.push(`${b.banco} Ag ${b.agencia} Cc ${b.conta}`);
  return p.join(" | ") || "-";
}

function renderSaques() {
  const pend = saques.filter(s => s.status === "pendente");
  document.getElementById("saqPendente").textContent = moeda(pend.reduce((t, s) => t + (s.valor || 0), 0));
  document.getElementById("saqPago").textContent = moeda(saques.filter(s => s.status === "pago").reduce((t, s) => t + (s.valor || 0), 0));
  const bd = document.getElementById("badgeSaques");
  bd.textContent = pend.length; bd.classList.toggle("oculto", !pend.length);

  document.querySelector("#tabelaSaques tbody").innerHTML = saques.map(s => {
    const acima = s.status === "pendente" && (s.valor || 0) > saldoReal(s.devId, s.id) + 0.01;
    return `<tr>
      <td>${escH(s.devNome || "-")}</td>
      <td>${moeda(s.valor)}</td>
      <td style="max-width:320px;overflow:hidden;text-overflow:ellipsis">${escH(destinoSaque(s.dadosBancarios))}</td>
      <td>${dataFmt(s.criadoEm)}</td>
      <td><span class="badge badge-${s.status === "pago" ? "pago" : s.status === "recusado" ? "recusado" : "pendente"}">${rotuloSaque[s.status] || escH(s.status)}</span>${acima ? '<span class="badge badge-alerta">Acima do saldo</span>' : ""}</td>
      <td><button class="btn-primario btn-mini" onclick="abrirSaque('${s.id}')">${s.status === "pendente" ? "Analisar" : "Detalhes"}</button></td>
    </tr>`;
  }).join("") || '<tr><td colspan="6" style="text-align:center;color:#64748b;padding:24px">Nenhum saque solicitado ainda.</td></tr>';
}

let saqueAberto = null;
window.abrirSaque = function (id) {
  const s = saques.find(x => x.id === id); if (!s) return;
  saqueAberto = s;
  const b = s.dadosBancarios || {};
  const saldo = saldoReal(s.devId, s.id);
  const pendente = s.status === "pendente";
  document.getElementById("saqueTitulo").textContent = "Saque de " + moeda(s.valor);
  document.getElementById("saqueCorpo").innerHTML = `
    <p><strong>Dev:</strong> ${escH(s.devNome || "-")}</p>
    <p><strong>Status:</strong> ${rotuloSaque[s.status] || escH(s.status)}</p>
    <p><strong>Solicitado em:</strong> ${dataFmt(s.criadoEm)}</p>
    <hr style="border-color:#1e2537;margin:12px 0">
    <p><strong>Titular:</strong> ${escH(b.titular || "-")}</p>
    <p><strong>CPF/CNPJ:</strong> ${escH(b.documento || "-")}</p>
    <p><strong>Chave PIX (${escH(b.pixTipo || "-")}):</strong> ${escH(b.pixChave || "-")}</p>
    <p><strong>Banco:</strong> ${escH(b.banco || "-")} &nbsp; <strong>Ag:</strong> ${escH(b.agencia || "-")} &nbsp; <strong>Conta:</strong> ${escH(b.conta || "-")} ${b.tipoConta ? "(" + escH(b.tipoConta) + ")" : ""}</p>
    <hr style="border-color:#1e2537;margin:12px 0">
    <p><strong>Saldo real do dev (sem este saque):</strong> ${moeda(saldo)}</p>
    ${pendente && s.valor > saldo + 0.01 ? '<div class="saque-aviso">Este pedido e maior que o saldo calculado pelos projetos concluidos. Confira antes de pagar.</div>' : ""}
    ${s.status === "recusado" && s.motivo ? `<p><strong>Motivo da recusa:</strong> ${escH(s.motivo)}</p>` : ""}`;
  const mot = document.getElementById("saqueMotivo"); mot.value = ""; mot.classList.toggle("oculto", !pendente);
  document.getElementById("saquePagar").classList.toggle("oculto", !pendente);
  document.getElementById("saqueRecusar").classList.toggle("oculto", !pendente);
  document.getElementById("modalSaque").classList.remove("oculto");
};
function fecharSaque() { document.getElementById("modalSaque").classList.add("oculto"); saqueAberto = null; }

async function pagarSaque() {
  const s = saqueAberto; if (!s) return;
  const saldo = saldoReal(s.devId, s.id);
  if (s.valor > saldo + 0.01 && !confirm("O valor e maior que o saldo calculado do dev. Marcar como pago mesmo assim?")) return;
  try {
    await updateDoc(doc(db, "saques", s.id), { status: "pago", pagoEm: serverTimestamp() });
    toast("Saque marcado como pago.");
    fecharSaque();
  } catch (e) { toast("Erro ao atualizar saque: " + e.message, "erro"); }
}
async function recusarSaque() {
  const s = saqueAberto; if (!s) return;
  const motivo = document.getElementById("saqueMotivo").value.trim();
  if (!motivo) { toast("Escreva o motivo da recusa.", "erro"); return; }
  try {
    await updateDoc(doc(db, "saques", s.id), { status: "recusado", motivo, recusadoEm: serverTimestamp() });
    toast("Saque recusado. O valor volta para o saldo do dev.");
    fecharSaque();
  } catch (e) { toast("Erro ao atualizar saque: " + e.message, "erro"); }
}
