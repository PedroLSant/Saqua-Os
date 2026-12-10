import { auth, db } from "../firebase.js";
import {
  onAuthStateChanged, signOut, updatePassword
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
  collection, doc, getDoc, getDocs, setDoc, addDoc, updateDoc,
  onSnapshot, query, orderBy, where, serverTimestamp, increment, writeBatch
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { ouvirMensagens, enviarMensagem, marcarComoLido, renderMensagens, ligarCampo, ligarAnexos } from "../chat-os.js";

let clienteUid = null;
let clienteNome = "Cliente";
let osAtualId = null;
let planoAtual = "";
let ordensCliente = [];          // todos os pedidos do cliente (mais recente primeiro)
let osChatId = null;             // projeto selecionado na aba "Meu desenvolvedor"
let desligarMsgsDev = null;
let avaliacoesFeitas = {};       // osId -> avaliação já enviada
let osParaAvaliar = null;        // ordem que está sendo avaliada no modal
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const ordenar = docs => docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => (b.criadoEm?.seconds || 9e9) - (a.criadoEm?.seconds || 9e9));
function aplicarPlano() {
  const bloq = planoAtual === "normal";
  const i = document.getElementById("inputMsg"), b = document.getElementById("btnEnviar");
  i.disabled = bloq; b.disabled = bloq;
  i.placeholder = bloq ? "O chat com a equipe é do plano Premium" : "Digite sua mensagem...";
}

/* ===================================================
   AUTH
=================================================== */
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = "/login/login.html"; return; }
  clienteUid = user.uid;

  const snap = await getDoc(doc(db, "usuarios", user.uid));
  if (snap.exists() && snap.data().role === "dev") { window.location.href = "/dev/index.html"; return; }
  if (snap.exists()) {
    const d = snap.data();
    clienteNome = d.nome || user.displayName || user.email;
    document.getElementById("perfilNome").value = d.nome || "";
    document.getElementById("perfilEmail").value = d.email || user.email;
    document.getElementById("perfilTelefone").value = d.telefone || "";
    document.getElementById("perfilNascimento").value = d.nascimento || "";
  } else {
    clienteNome = user.displayName || user.email;
    document.getElementById("perfilEmail").value = user.email;
  }
  document.getElementById("clienteNome").textContent = clienteNome;

  inicializarPedido();
  inicializarHistorico();
  inicializarChat();
  inicializarAbaDev();
});

document.getElementById("btnSair").addEventListener("click", async () => {
  await signOut(auth); window.location.href = "/login/login.html";
});

/* ===================================================
   NAVEGAÇÃO POR ABAS
=================================================== */
const abaDevVisivel = () => !document.getElementById("tab-dev").classList.contains("oculto");
function irParaAba(nome) {
  if (!document.getElementById("tab-" + nome)) return;
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("ativo", b.dataset.tab === nome));
  document.querySelectorAll(".tab-content").forEach(t => t.classList.toggle("oculto", t.id !== "tab-" + nome));
  // ao abrir a aba do desenvolvedor, a conversa passa a contar como lida
  if (nome === "dev" && typeof chatDevAberto !== "undefined" && chatDevAberto) marcarComoLido(db, chatDevAberto, "cliente");
}
document.querySelectorAll(".tab-btn").forEach(btn => btn.addEventListener("click", () => irParaAba(btn.dataset.tab)));
if (location.hash.length > 1) irParaAba(location.hash.slice(1));

/* ===================================================
   PEDIDO ATUAL
=================================================== */
// Consulta os pedidos do cliente no firestore em tempo real.
// Atualiza o status, prazo, valor e desenvolvedor responsavel
// pelo projeto na interface do usuario.
function inicializarPedido() {
  const q = query(
    collection(db, "ordens_servico"),
    where("clienteId", "==", clienteUid)
  );

  onSnapshot(q, async (snap) => {
    if (snap.empty) {
      document.getElementById("semPedido").classList.remove("oculto");
      document.getElementById("pedidoInfo").classList.add("oculto");
      return;
    }

    ordensCliente = ordenar(snap.docs);
    const os = ordensCliente[0];
    osAtualId = os.id;
    planoAtual = os.plano || "";
    aplicarPlano();

    document.getElementById("semPedido").classList.add("oculto");
    document.getElementById("pedidoInfo").classList.remove("oculto");

    renderPrazo(os.prazo);
    renderSteps(os.status || "pendente");

    document.getElementById("osServico").textContent = os.servico || "—";
    document.getElementById("osDescricao").textContent = os.descricao || "—";
    document.getElementById("osValor").textContent = os.valor ? "R$ " + Number(os.valor).toFixed(2) : "A definir";

    const labels = { pendente: "Pendente", em_andamento: "Em andamento", concluido: "Concluído", cancelado: "Cancelado" };
    document.getElementById("osStatus").innerHTML = `<span class="pill pill-${os.status || 'pendente'}">${labels[os.status] || os.status}</span>`;

    if (os.obs) { document.getElementById("osObsWrap").style.display = "flex"; document.getElementById("osObs").textContent = os.obs; }
    else { document.getElementById("osObsWrap").style.display = "none"; }

    renderResumoDev(os);
    atualizarAbaDev();

    // Convida a avaliar quando o projeto é concluído e ainda não foi avaliado
    if (os.status === "concluido" && !(await jaAvaliou(os))) abrirAvaliacao(os);
  }, (err) => console.error("Pedidos:", err));
}

/* Faixa na aba Pedido: espera por dev / dev responsável */
function renderResumoDev(os) {
  const el = document.getElementById("devResumo");
  if (os.devId) {
    el.innerHTML = `<div class="faixa faixa-ok"><span>Desenvolvedor responsável: <strong>${esc(os.devNome || "—")}</strong></span><button type="button" id="btnIrDev">Conversar</button></div>`;
    document.getElementById("btnIrDev").addEventListener("click", () => { osChatId = os.id; irParaAba("dev"); atualizarAbaDev(); });
  } else if (os.status === "cancelado" || os.status === "concluido") {
    el.innerHTML = "";
  } else {
    el.innerHTML = `<div class="faixa faixa-espera"><span>Aguardando um desenvolvedor aceitar o seu projeto. Você será avisado aqui.</span></div>`;
  }
}

/* ===================================================
   MEU DESENVOLVEDOR (chat privado por projeto)
=================================================== */
const chatsDevCache = {};   // osId -> metadados da conversa (não lidas)
function inicializarAbaDev() {
  // Contador de não lidas de todas as conversas do cliente
  onSnapshot(query(collection(db, "chats_os"), where("clienteId", "==", clienteUid)), (snap) => {
    snap.docs.forEach(d => { chatsDevCache[d.id] = d.data(); });
    const total = snap.docs.reduce((t, d) => t + (d.data().naoLidoCliente || 0), 0);
    const b = document.getElementById("badgeDev");
    b.textContent = total; b.classList.toggle("oculto", !total);
  }, (err) => console.error("Conversas:", err));

  document.getElementById("selProjetoDev").addEventListener("change", (e) => { osChatId = e.target.value; atualizarAbaDev(); });
  anexosDev = ligarAnexos(document.querySelector("#devConteudo .chat-input-area"), document.getElementById("inputMsgDev"));
  ajustarCampoDev = ligarCampo(document.getElementById("inputMsgDev"), document.getElementById("btnEnviarDev"), enviarMsgDev);
}
let ajustarCampoDev = () => {};
let anexosDev = { itens: () => [], limpar() {}, bloquear() {}, progresso() {} };   // preenchido em inicializarAbaDev()

function atualizarAbaDev() {
  const comDev = ordensCliente.filter(o => o.devId);
  const aguardando = ordensCliente.some(o => !o.devId && o.status === "pendente");
  const sel = document.getElementById("selProjetoDev");

  const mostrar = (id, v) => document.getElementById(id).classList.toggle("oculto", !v);
  mostrar("devSemPedido", !ordensCliente.length);
  mostrar("devAguardando", !!ordensCliente.length && !comDev.length && aguardando);
  mostrar("devConteudo", !!comDev.length);
  if (!comDev.length) {
    if (ordensCliente.length && !aguardando) mostrar("devSemPedido", true);
    sel.classList.add("oculto"); pararChatDev(); return;
  }

  // Seletor de projeto (só aparece com mais de um)
  if (!comDev.some(o => o.id === osChatId)) osChatId = comDev[0].id;
  sel.innerHTML = comDev.map(o => `<option value="${o.id}" ${o.id === osChatId ? "selected" : ""}>${esc(o.nomeSistema || o.servico || "Projeto")} — ${esc(o.devNome || "")}</option>`).join("");
  sel.classList.toggle("oculto", comDev.length < 2);

  const os = comDev.find(o => o.id === osChatId);
  renderCardDev(os);
  renderBlocoAvaliar(os);
  abrirChatDev(os.id);
}

async function renderCardDev(os) {
  const card = document.getElementById("devCard");
  const inicial = (os.devNome || "?").trim().charAt(0).toUpperCase();
  card.innerHTML = `<div class="dev-avatar">${esc(inicial)}</div><div class="dev-info"><div class="dev-nome">${esc(os.devNome || "Desenvolvedor")}</div><div class="dev-proj">Projeto: ${esc(os.nomeSistema || os.servico || "")}</div></div>`;
  try {
    const snap = await getDoc(doc(db, "usuarios", os.devId));
    if (!snap.exists() || osChatId !== os.id) return;
    const d = snap.data();
    const link = /^https?:\/\//i.test(d.portfolio || "") ? d.portfolio : "";
    card.querySelector(".dev-info").innerHTML = `
      <div class="dev-nome">${esc(d.nome || os.devNome || "Desenvolvedor")}</div>
      <div class="dev-proj">Projeto: ${esc(os.nomeSistema || os.servico || "")}${d.experiencia ? " · " + esc(d.experiencia) + " de experiência" : ""}</div>
      ${d.bio ? `<div class="dev-bio">${esc(d.bio)}</div>` : ""}
      ${(d.especialidades || []).length ? `<div class="dev-tags">${d.especialidades.map(e => `<span>${esc(e)}</span>`).join("")}</div>` : ""}
      ${link ? `<a class="dev-link" href="${esc(link)}" target="_blank" rel="noopener noreferrer">Ver portfólio ↗</a>` : ""}`;
  } catch (_) { /* mantém o cartão simples */ }
}

function renderBlocoAvaliar(os) {
  const el = document.getElementById("devAvaliarWrap");
  if (os.status !== "concluido") { el.classList.add("oculto"); return; }
  const a = avaliacoesFeitas[os.id];
  el.classList.remove("oculto");
  el.innerHTML = a
    ? `<span>Sua avaliação:</span> <span class="avaliar-estrelas">${"★".repeat(a.nota)}${"☆".repeat(5 - a.nota)}</span>`
    : `<span>Projeto concluído! Que tal avaliar o trabalho de ${esc(os.devNome || "seu desenvolvedor")}?</span><button class="btn-primario" type="button" id="btnAvaliarAgora">Avaliar</button>`;
  document.getElementById("btnAvaliarAgora")?.addEventListener("click", () => abrirAvaliacao(os));
}

function pararChatDev() { if (desligarMsgsDev) { desligarMsgsDev(); desligarMsgsDev = null; } chatDevAberto = null; }
let chatDevAberto = null;
function abrirChatDev(osId) {
  if (chatDevAberto === osId) return;           // já está escutando este projeto
  pararChatDev(); chatDevAberto = osId;
  const area = document.getElementById("msgsAreaDev");
  area.innerHTML = `<p class="msg-aviso">Carregando conversa...</p>`;
  if (abaDevVisivel()) marcarComoLido(db, osId, "cliente");
  desligarMsgsDev = ouvirMensagens(db, osId, (msgs, err) => {
    if (osId !== chatDevAberto) return;
    if (err) { area.innerHTML = `<p class="msg-aviso">Não foi possível abrir a conversa.</p>`; return; }
    renderMensagens(area, msgs, clienteUid, `<p class="msg-aviso">Nenhuma mensagem ainda. Diga olá!</p>`);
    const ultima = msgs[msgs.length - 1];
    if (abaDevVisivel() && ultima && ultima.autorId !== clienteUid && (chatsDevCache[osId]?.naoLidoCliente || 0) > 0) marcarComoLido(db, osId, "cliente");
  });
}

let enviandoDev = false;
async function enviarMsgDev() {
  if (!chatDevAberto || enviandoDev) return;
  const input = document.getElementById("inputMsgDev"), texto = input.value.trim();
  const itens = anexosDev.itens();
  if (!texto && !itens.length) return;
  enviandoDev = true; document.getElementById("btnEnviarDev").disabled = true; anexosDev.bloquear(true);
  try {
    await enviarMensagem(db, chatDevAberto, { uid: clienteUid, nome: clienteNome, papel: "cliente", texto, arquivos: itens, onProgresso: (p) => anexosDev.progresso(p) });
    input.value = ""; ajustarCampoDev(); anexosDev.limpar();
  } catch (e) { anexosDev.progresso(null); alert(itens.length ? "Não foi possível enviar os anexos. " + (e.message || "") : "Não foi possível enviar a mensagem. Tente novamente."); }
  enviandoDev = false; document.getElementById("btnEnviarDev").disabled = false; anexosDev.bloquear(false); input.focus();
}

function renderPrazo(prazoStr) {
  const elData = document.getElementById("prazoData");
  const elDias = document.getElementById("prazoDias");
  if (!prazoStr) { elData.textContent = "A definir"; elDias.textContent = ""; return; }
  const [y, m, d] = prazoStr.split("-");
  elData.textContent = `${d}/${m}/${y}`;
  const hoje = new Date(); hoje.setHours(0,0,0,0);
  const prazo = new Date(prazoStr + "T00:00:00"); prazo.setHours(0,0,0,0);
  const diff = Math.ceil((prazo - hoje) / 86400000);
  if (diff > 0) { elDias.textContent = `Faltam ${diff} dia${diff>1?"s":""}`; elDias.style.color = "#68d391"; }
  else if (diff === 0) { elDias.textContent = "Entrega hoje!"; elDias.style.color = "#f6ad55"; }
  else { elDias.textContent = `Atrasado ${Math.abs(diff)} dia${Math.abs(diff)>1?"s":""}`; elDias.style.color = "#fc8181"; }
}

function renderSteps(status) {
  const ordem = ["pendente", "em_andamento", "concluido"];
  const idx = ordem.indexOf(status);
  const linhas = document.querySelectorAll(".step-linha");
  ordem.forEach((s, i) => {
    const el = document.getElementById("step-" + s);
    el.classList.remove("ativo", "concluido");
    if (i < idx) el.classList.add("concluido");
    else if (i === idx) el.classList.add("ativo");
  });
  linhas.forEach((l, i) => { l.classList.toggle("preenchida", i < idx); });
}

/* ===================================================
   HISTÓRICO DE PEDIDOS
=================================================== */
function inicializarHistorico() {
  const q = query(
    collection(db, "ordens_servico"),
    where("clienteId", "==", clienteUid)
  );

  onSnapshot(q, (snap) => {
    const el = document.getElementById("listaHistorico");
    if (snap.empty) {
      el.innerHTML = `<p class="vazio-msg">Nenhum pedido encontrado.</p>`;
      return;
    }

    const labels = { pendente: "Pendente", em_andamento: "Em andamento", concluido: "Concluído", cancelado: "Cancelado" };

    el.innerHTML = ordenar(snap.docs).map(o => {
      const data = o.criadoEm?.toDate ? o.criadoEm.toDate().toLocaleDateString("pt-BR") : "—";
      return `
        <div class="historico-item">
          <div class="historico-topo">
            <span class="historico-servico">${esc(o.servico || o.nomeSistema || "Sistema")}</span>
            <span class="pill pill-${o.status || 'pendente'}">${labels[o.status] || o.status}</span>
          </div>
          <div class="historico-detalhes">
            <span>${esc(o.descricao || "—")}</span>
            <span class="historico-meta">
              ${o.valor ? "R$ " + Number(o.valor).toFixed(2) : "—"} · ${data}
            </span>
          </div>
        </div>
      `;
    }).join("");
  });
}

/* ===================================================
   CHAT
=================================================== */
function inicializarChat() {
  updateDoc(doc(db, "chats", clienteUid), { naoLidoCliente: false }).catch(() => {});

  const q = query(collection(db, "chats", clienteUid, "mensagens"), orderBy("timestamp", "asc"));
  onSnapshot(q, (snap) => {
    const area = document.getElementById("msgsArea");
    if (snap.empty) { area.innerHTML = `<p class="msg-aviso">Nenhuma mensagem ainda. Diga olá!</p>`; return; }
    area.innerHTML = snap.docs.map(d => {
      const m = d.data();
      const isEu = m.autorId === clienteUid;
      const hora = m.timestamp?.toDate ? m.timestamp.toDate().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "";
      return `<div class="msg ${isEu ? 'msg-eu' : 'msg-deles'}"><div class="msg-autor">${isEu ? "Você" : esc(m.autorNome || "Equipe")}</div>${esc(m.texto)}<div class="msg-hora">${hora}</div></div>`;
    }).join("");
    area.scrollTop = area.scrollHeight;
  });

  document.getElementById("btnEnviar").addEventListener("click", enviarMsg);
  document.getElementById("inputMsg").addEventListener("keydown", (e) => { if (e.key === "Enter") enviarMsg(); });
}

async function enviarMsg() {
  const input = document.getElementById("inputMsg");
  const texto = input.value.trim();
  if (!texto) return;
  input.value = "";

  const chatRef = doc(db, "chats", clienteUid);
  await setDoc(chatRef, {
    clienteId: clienteUid,
    clienteNome: clienteNome,
    ultimaMensagem: texto,
    ultimoTimestamp: serverTimestamp(),
    naoLidoAdmin: increment(1)
  }, { merge: true });

  await addDoc(collection(db, "chats", clienteUid, "mensagens"), {
    texto, autorId: clienteUid, autorNome: clienteNome, autorRole: "cliente", timestamp: serverTimestamp()
  });
}

/* ===================================================
   PERFIL
=================================================== */
document.getElementById("formPerfil").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nome = document.getElementById("perfilNome").value;
  const telefone = document.getElementById("perfilTelefone").value;
  const nascimento = document.getElementById("perfilNascimento").value;

  try {
    await updateDoc(doc(db, "usuarios", clienteUid), { nome, telefone, nascimento });
    clienteNome = nome;
    document.getElementById("clienteNome").textContent = nome;
    mostrarFeedback("Perfil atualizado!", "sucesso");
  } catch (err) {
    mostrarFeedback("Erro ao salvar: " + err.message, "erro");
  }
});

document.getElementById("formSenha").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nova = document.getElementById("novaSenha").value;
  const confirmar = document.getElementById("confirmarSenha").value;

  if (nova.length < 6) { mostrarFeedback("A senha deve ter pelo menos 6 caracteres.", "erro"); return; }
  if (nova !== confirmar) { mostrarFeedback("As senhas não coincidem.", "erro"); return; }

  try {
    await updatePassword(auth.currentUser, nova);
    document.getElementById("novaSenha").value = "";
    document.getElementById("confirmarSenha").value = "";
    mostrarFeedback("Senha alterada com sucesso!", "sucesso");
  } catch (err) {
    if (err.code === "auth/requires-recent-login") {
      mostrarFeedback("Por segurança, faça login novamente antes de trocar a senha.", "erro");
    } else {
      mostrarFeedback("Erro: " + err.message, "erro");
    }
  }
});

function mostrarFeedback(msg, tipo) {
  const el = document.getElementById("perfilFeedback");
  el.textContent = msg;
  el.className = "perfil-feedback " + (tipo === "sucesso" ? "fb-sucesso" : "fb-erro");
  setTimeout(() => { el.className = "perfil-feedback oculto"; }, 4000);
}

/* ===================================================
   AVALIAÇÃO DO DESENVOLVEDOR
   Estrelas + aspectos + motivo. Um documento por pedido (id = osId).
=================================================== */

// verefica se o cliente já avaliou a ordem de serviço
// evitando que uma nova avaliação seja solicitada
// para um projeto anteriormente avaliado.
let notaSelecionada = 0;
const estrelas = document.querySelectorAll(".estrela");
const notaTextos = ["", "Péssimo", "Ruim", "Regular", "Bom", "Excelente!"];
const $av = (id) => document.getElementById(id);

async function jaAvaliou(os) {
  if (avaliacoesFeitas[os.id]) return true;
  try {
    const d = await getDoc(doc(db, "avaliacoes", os.id));
    if (d.exists()) { avaliacoesFeitas[os.id] = d.data(); return true; }
    // pedidos antigos (antes dos devs) foram salvos com id aleatório
    if (!os.devId) {
      const q = await getDocs(query(collection(db, "avaliacoes"), where("clienteId", "==", clienteUid), where("osId", "==", os.id)));
      if (!q.empty) { avaliacoesFeitas[os.id] = q.docs[0].data(); return true; }
    }
  } catch (e) { console.error("Avaliação:", e); return true; }   // na dúvida, não incomoda o cliente
  return false;
}

function abrirAvaliacao(os) {
  if (osParaAvaliar?.id === os.id && !$av("modalAvaliacao").classList.contains("oculto")) return;  // já aberto
  osParaAvaliar = os;
  notaSelecionada = 0;
  estrelas.forEach(s => s.classList.remove("ativa", "hover"));
  $av("notaTexto").textContent = "Selecione uma nota";
  $av("avaliacaoComentario").value = "";
  $av("avaliacaoComentario").placeholder = "Deixe um comentário (opcional)...";
  document.querySelectorAll("#avalAspectos input").forEach(i => i.checked = false);
  $av("avalErro").classList.add("oculto");
  $av("avalAspectos").classList.toggle("oculto", !os.devId);
  $av("avalTitulo").textContent = os.devId ? "Como foi trabalhar com " + (os.devNome || "o desenvolvedor") + "?" : "Seu sistema ficou pronto!";
  $av("avalSub").textContent = os.devId ? "Seu sistema ficou pronto! Sua avaliação ajuda outros clientes." : "Conte pra gente como foi sua experiência:";
  const b = $av("btnEnviarAvaliacao"); b.textContent = "Enviar Avaliação"; b.disabled = false;
  $av("modalAvaliacao").classList.remove("oculto");
}
// valida a nota e o comentario informado pela cliente.
// avaliações de até tres estrelas exigem uma justificativa
// com pelo menos dez caracteres
estrelas.forEach(e => {
  e.addEventListener("click", () => {
    notaSelecionada = parseInt(e.dataset.nota);
    estrelas.forEach(s => s.classList.toggle("ativa", parseInt(s.dataset.nota) <= notaSelecionada));
    $av("notaTexto").textContent = notaTextos[notaSelecionada];
    // nota baixa: pedimos o motivo
    $av("avaliacaoComentario").placeholder = notaSelecionada <= 3
      ? "Conte o que aconteceu para a gente melhorar (obrigatório)..." : "Deixe um comentário (opcional)...";
    $av("avalErro").classList.add("oculto");
  });
  e.addEventListener("mouseenter", () => estrelas.forEach(s => s.classList.toggle("hover", parseInt(s.dataset.nota) <= parseInt(e.dataset.nota))));
  e.addEventListener("mouseleave", () => estrelas.forEach(s => s.classList.remove("hover")));
});

function erroAval(msg) { const el = $av("avalErro"); el.textContent = msg; el.classList.remove("oculto"); }

$av("btnEnviarAvaliacao").addEventListener("click", async () => {
  const os = osParaAvaliar; if (!os) return;
  if (!notaSelecionada) { erroAval("Selecione uma nota de 1 a 5 estrelas."); return; }
  const comentario = $av("avaliacaoComentario").value.trim();
  if (notaSelecionada <= 3 && comentario.length < 10) { erroAval("Conte o motivo da sua nota (pelo menos 10 caracteres)."); return; }
  const tags = [...document.querySelectorAll("#avalAspectos input:checked")].map(i => i.value);

  const btn = $av("btnEnviarAvaliacao");
  btn.textContent = "Enviando..."; btn.disabled = true;
  const dados = {
    osId: os.id, clienteId: clienteUid, clienteNome,
    devId: os.devId || null, devNome: os.devNome || null,
    nota: notaSelecionada, tags, comentario, timestamp: serverTimestamp()
  };
  try {
    // id = osId: só uma avaliação por pedido; na mesma operação atualiza a média da home
    const lote = writeBatch(db);
    lote.set(doc(db, "avaliacoes", os.id), dados);
    lote.set(doc(db, "estatisticas", "home"), {
      avaliacoesSoma: increment(dados.nota),
      avaliacoesQtd: increment(1),
      ultimaAvaliacaoOs: os.id
    }, { merge: true });
    // cópia pública (só nome, nota e comentário) para a seção "O que nossos clientes dizem"
    if (comentario) {
      lote.set(doc(db, "depoimentos", os.id), {
        clienteNome, nota: dados.nota, comentario,
        sistema: os.nomeSistema || os.servico || "", devNome: os.devNome || null,
        timestamp: serverTimestamp()
      });
    }
    await lote.commit();
    avaliacoesFeitas[os.id] = { ...dados, timestamp: null };
    $av("modalAvaliacao").classList.add("oculto");
    osParaAvaliar = null;
    if (osChatId === os.id) renderBlocoAvaliar(os);
  } catch (err) {
    btn.textContent = "Enviar Avaliação"; btn.disabled = false;
    erroAval("Erro ao enviar avaliação: " + (err.code === "permission-denied" ? "você já avaliou este projeto." : err.message));
  }
});

$av("btnPularAvaliacao").addEventListener("click", () => { $av("modalAvaliacao").classList.add("oculto"); osParaAvaliar = null; });
