import { auth, db } from "../firebase.js";
import { onAuthStateChanged, signOut, updatePassword } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import {
  collection, doc, getDoc, updateDoc, onSnapshot, query, where,
  runTransaction, serverTimestamp, writeBatch, increment
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { iniciarCarregando, concluirCarregando, fecharCarregando, esperar } from "../carregando.js";
import { iniciarGanhos, atualizarGanhos } from "./ganhos.js";
import { esc, ouvirMensagens, enviarMensagem, marcarComoLido, renderMensagens, ligarCampo, ligarAnexos } from "../chat-os.js";

const $ = (id) => document.getElementById(id);
const ESPECIALIDADES = ["Sites e Landing Pages", "Sistemas Web", "Aplicativos Mobile", "E-commerce", "Automação e Integrações", "UI/UX Design", "Back-end e APIs", "Banco de Dados"];
const LABEL_STATUS = { pendente: "Disponível", em_andamento: "Em andamento", concluido: "Concluído", cancelado: "Cancelado" };

let devUid = null, devNome = "Desenvolvedor", perfil = {};
let disponiveis = [], meus = [], conversas = [];
let conversaAtiva = null, desligarMsgs = null, projetoNoModal = null;
let iniciado = false;

const brl = v => "R$ " + Number(v || 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
const formatarData = str => { if (!str) return "—"; const [y, m, d] = String(str).split("-"); return `${d}/${m}/${y}`; };
const porRecente = (a, b) => (b.criadoEm?.seconds || 9e9) - (a.criadoEm?.seconds || 9e9);

function toast(msg, tipo = "") {
  const t = $("toast");
  t.textContent = msg; t.className = "toast " + tipo;
  clearTimeout(toast._t); toast._t = setTimeout(() => t.classList.add("oculto"), 4000);
}

/* ===================================================
   AUTENTICAÇÃO E PROTEÇÃO DA ÁREA
=================================================== */
onAuthStateChanged(auth, async (user) => {
  if (!user) { window.location.href = "/login/login.html"; return; }
  let snap;
  try { snap = await getDoc(doc(db, "usuarios", user.uid)); }
  catch (e) { alert("Não foi possível carregar seu perfil: " + e.message); return; }

  const d = snap.exists() ? snap.data() : null;
  if (!d || d.role !== "dev") {
    // Cada tipo de conta tem a sua área
    window.location.href = "/cliente/index.html";
    return;
  }
  if (iniciado) return; iniciado = true;
  devUid = user.uid; perfil = d;
  devNome = d.nome || user.displayName || user.email;
  $("devNome").textContent = devNome;
  preencherPerfil();
  ouvirDisponiveis(); ouvirMeusProjetos(); ouvirConversas(); ouvirAvaliacoes();
  iniciarGanhos({ db, uid: devUid, nome: devNome, perfil: d, toast });
  abrirAbaDoHash();
});

$("btnSair").addEventListener("click", async () => { await signOut(auth); window.location.href = "/login/login.html"; });

/* ===================================================
   ABAS
=================================================== */
function irParaAba(nome) {
  if (!$("tab-" + nome)) nome = "disponiveis";
  document.querySelectorAll(".tab-btn").forEach(b => b.classList.toggle("ativo", b.dataset.tab === nome));
  document.querySelectorAll(".tab-content").forEach(t => t.classList.toggle("oculto", t.id !== "tab-" + nome));
  if (location.hash !== "#" + nome) history.replaceState(null, "", "#" + nome);
  // voltar para a aba do chat com uma conversa aberta = mensagens lidas
  if (nome === "chat" && conversaAtiva) marcarComoLido(db, conversaAtiva, "dev");
}
const abaChatVisivel = () => !$("tab-chat").classList.contains("oculto");
document.querySelectorAll(".tab-btn").forEach(b => b.addEventListener("click", () => irParaAba(b.dataset.tab)));
function abrirAbaDoHash() { irParaAba(location.hash.slice(1) || "disponiveis"); }
window.addEventListener("hashchange", abrirAbaDoHash);

/* ===================================================
   PROJETOS DISPONÍVEIS
=================================================== */
function ouvirDisponiveis() {
  // Duas igualdades: não precisa de índice composto, e as regras do Firestore conseguem validar a consulta.
  const q = query(collection(db, "ordens_servico"), where("status", "==", "pendente"), where("devId", "==", null));
  onSnapshot(q, (snap) => {
    disponiveis = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .filter(o => o.clienteId !== devUid)           // dev não aceita o próprio pedido
      .sort(porRecente);
    renderDisponiveis();
  }, (err) => { $("listaDisponiveis").innerHTML = `<p class="vazio-msg">Não foi possível carregar os projetos (${esc(err.code || err.message)}).</p>`; });
}

function renderDisponiveis() {
  const b = $("badgeDisp");
  b.textContent = disponiveis.length; b.classList.toggle("oculto", !disponiveis.length);
  const el = $("listaDisponiveis");
  if (!disponiveis.length) { el.innerHTML = `<p class="vazio-msg">Nenhum projeto disponível no momento. Volte em breve!</p>`; return; }
  el.innerHTML = disponiveis.map(o => `
    <article class="proj">
      <div class="proj-topo">
        <div>
          <div class="proj-nome">${esc(o.nomeSistema || o.servico || "Projeto")}</div>
          <div class="proj-tipo">${esc(o.servico || "")}</div>
        </div>
        <span class="pill pill-${o.plano === "premium" ? "premium" : "normal"}">${o.plano === "premium" ? "Premium" : "Normal"}</span>
      </div>
      <p class="proj-desc">${esc(o.descricao || "Sem descrição.")}</p>
      <div class="proj-meta">
        <span class="meta">${brl(o.valor)}</span>
        <span class="meta">Prazo: ${formatarData(o.prazo)}</span>
        ${(o.funcionalidades || []).length ? `<span class="meta">${o.funcionalidades.length} extra${o.funcionalidades.length > 1 ? "s" : ""}</span>` : ""}
      </div>
      <div class="proj-acoes">
        <button class="btn-secundario btn-mini" data-ver="${o.id}">Ver detalhes</button>
        <button class="btn-primario btn-mini" data-aceitar="${o.id}">Aceitar</button>
      </div>
    </article>`).join("");
  el.querySelectorAll("[data-ver]").forEach(b => b.addEventListener("click", () => abrirModalProjeto(b.dataset.ver)));
  el.querySelectorAll("[data-aceitar]").forEach(b => b.addEventListener("click", () => abrirModalProjeto(b.dataset.aceitar)));
}

/* Modal com todos os detalhes (antes de aceitar, ou consulta nos meus projetos) */
function abrirModalProjeto(id, origem = "disp") {
  const o = (origem === "meus" ? meus : disponiveis).find(x => x.id === id); if (!o) return;
  projetoNoModal = origem === "meus" ? null : o;
  $("mpTitulo").textContent = o.nomeSistema || o.servico || "Projeto";
  const linha = (l, v) => `<div class="det"><span class="det-l">${l}</span><span class="det-v">${v}</span></div>`;
  $("mpCorpo").innerHTML =
    (origem === "meus" ? linha("Cliente", esc(o.clienteNome || "—")) : "") +
    linha("Tipo de serviço", esc(o.servico || "—")) +
    linha("Plano", o.plano === "premium" ? "Premium (atendimento VIP e atualizações)" : "Normal") +
    linha("Descrição do cliente", esc(o.descricao || "—")) +
    linha("Funcionalidades", (o.funcionalidades || []).length ? esc(o.funcionalidades.join(", ")) : "Nenhuma") +
    ((o.personalizados || []).length ? linha("Pedidos sob medida", esc(o.personalizados.join(" · "))) : "") +
    linha("Valor do projeto", brl(o.totalFinal || o.valor)) +
    (origem === "meus" ? linha("Seu ganho", brl(o.devValor || (o.totalFinal || o.valor) * 0.85)) : "") +
    linha("Entrega até", formatarData(o.prazo)) +
    (origem === "meus" ? "" : `<p class="sub-secao">O nome do cliente aparece depois que você aceitar o projeto.</p>`);
  $("mpAceitar").classList.toggle("oculto", origem === "meus");
  const bt = $("mpAceitar"); bt.disabled = false; bt.textContent = "Aceitar projeto";
  $("modalProjeto").classList.remove("oculto");
}
const fecharModal = () => { $("modalProjeto").classList.add("oculto"); projetoNoModal = null; };
$("mpFechar").addEventListener("click", fecharModal);
$("modalProjeto").addEventListener("click", (e) => { if (e.target.id === "modalProjeto") fecharModal(); });
document.addEventListener("keydown", (e) => { if (e.key === "Escape") { fecharModal(); fecharModalConcluir(); } });

$("mpAceitar").addEventListener("click", async () => {
  const o = projetoNoModal; if (!o) return;
  const bt = $("mpAceitar"); bt.disabled = true; bt.textContent = "Aceitando...";
  try {
    await aceitarProjeto(o.id);
    fecharModal();
    toast("Projeto aceito! O chat com o cliente já está aberto.", "ok");
    irParaAba("chat");
    abrirConversa(o.id);
  } catch (e) {
    bt.disabled = false; bt.textContent = "Aceitar projeto";
    if (e.message === "JA_ACEITO") { toast("Outro desenvolvedor aceitou este projeto antes de você.", "erro"); fecharModal(); }
    else if (e.code === "permission-denied") toast("Sem permissão para aceitar este projeto.", "erro");
    else toast("Erro ao aceitar o projeto: " + (e.message || e), "erro");
  }
});

// utiliza uma transação do firestore para impedir que dois desenvolvedores aceitem o mesmo projeto.
// vincula o desenvolvedor a ordem e inicia o chat com o cliente.
/* Aceite em transação: se dois devs clicarem juntos, só um consegue. */
async function aceitarProjeto(osId) {
  const osRef = doc(db, "ordens_servico", osId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(osRef);
    if (!snap.exists()) throw new Error("JA_ACEITO");
    const o = snap.data();
    if (o.devId || o.status !== "pendente") throw new Error("JA_ACEITO");
    if (o.clienteId === devUid) throw new Error("Você não pode aceitar o seu próprio pedido.");

    const nomeProjeto = o.nomeSistema || o.servico || "seu projeto";
    const saudacao = `Olá, ${(o.clienteNome || "").split(" ")[0] || "tudo bem"}! Eu sou ${devNome} e vou desenvolver "${nomeProjeto}". Vou te atualizando por aqui e, se tiver qualquer dúvida, é só chamar.`;

    tx.update(osRef, { devId: devUid, devNome, status: "em_andamento", aceitoEm: serverTimestamp() });
    tx.set(doc(db, "chats_os", osId), {
      osId, clienteId: o.clienteId, clienteNome: o.clienteNome || "Cliente",
      devId: devUid, devNome, nomeSistema: nomeProjeto,
      criadoEm: serverTimestamp(), ultimaMensagem: saudacao.slice(0, 120), ultimoTimestamp: serverTimestamp(),
      naoLidoCliente: 1, naoLidoDev: 0
    });
    tx.set(doc(collection(db, "chats_os", osId, "mensagens")), {
      texto: saudacao, autorId: devUid, autorNome: devNome, autorRole: "dev", timestamp: serverTimestamp()
    });
  });
}

/* ===================================================
   MEUS PROJETOS
=================================================== */
function ouvirMeusProjetos() {
  onSnapshot(query(collection(db, "ordens_servico"), where("devId", "==", devUid)), (snap) => {
    meus = snap.docs.map(d => ({ id: d.id, ...d.data() })).sort(porRecente);
    renderMeus();
    atualizarGanhos(meus);
  }, (err) => { $("listaProjetos").innerHTML = `<p class="vazio-msg">Não foi possível carregar seus projetos (${esc(err.code || err.message)}).</p>`; });
}
$("filtroProjetos").addEventListener("change", renderMeus);

const ETAPAS = ["Aceito", "Em andamento", "Concluído"];
const inicial = (t) => (String(t || "?").trim().charAt(0) || "?").toUpperCase();

/* "faltam 5 dias", "vence hoje", "atrasado há 2 dias", "Entregue" */
function infoPrazo(o) {
  if (o.status === "concluido") return { txt: "Entregue", cls: "ok" };
  if (o.status === "cancelado") return { txt: "Cancelado", cls: "mute" };
  if (!o.prazo) return { txt: "Sem prazo", cls: "mute" };
  const hoje = new Date(); hoje.setHours(0, 0, 0, 0);
  const fim = new Date(o.prazo + "T00:00:00");
  const d = Math.round((fim - hoje) / 86400000);
  if (d < 0) return { txt: `Atrasado há ${-d} dia${d === -1 ? "" : "s"}`, cls: "atraso" };
  if (d === 0) return { txt: "Vence hoje", cls: "alerta" };
  if (d <= 3) return { txt: `Falta${d > 1 ? "m" : ""} ${d} dia${d > 1 ? "s" : ""}`, cls: "alerta" };
  return { txt: `Faltam ${d} dias`, cls: "" };
}

function cardMeuProjeto(o) {
  const st = o.status || "em_andamento";
  const etapa = st === "concluido" ? 3 : st === "em_andamento" ? 2 : st === "cancelado" ? 0 : 1;
  const nome = o.nomeSistema || o.servico || "Projeto";
  const pz = infoPrazo(o);
  const funcs = [...(o.funcionalidades || []), ...(o.personalizados || [])];
  const chips = funcs.slice(0, 4).map(f => `<span class="pc-chip">${esc(f)}</span>`).join("") +
    (funcs.length > 4 ? `<span class="pc-chip pc-chip-mais">+${funcs.length - 4}</span>` : "");
  return `
    <article class="pc pc-${st}">
      <header class="pc-topo">
        <div class="pc-avatar">${esc(inicial(nome))}</div>
        <div class="pc-titulo">
          <h3 title="${esc(nome)}">${esc(nome)}</h3>
          <p>${esc(o.servico || "Sistema")}</p>
        </div>
        <span class="pill pill-${st}">${LABEL_STATUS[st] || esc(st)}</span>
      </header>

      <div class="pc-cliente">
        <span class="pc-cli-av">${esc(inicial(o.clienteNome))}</span>
        <div class="pc-cli-txt"><small>Cliente</small><b>${esc(o.clienteNome || "—")}</b></div>
        ${o.plano === "premium" ? `<span class="pill pill-premium">Premium</span>` : ""}
      </div>

      <div class="pc-etapas" aria-label="Andamento do projeto">
        ${ETAPAS.map((e, i) => `<div class="pc-etapa ${i < etapa ? "feita" : ""} ${i === etapa - 1 && st !== "concluido" ? "atual" : ""}"><i>${i < etapa ? "✓" : i + 1}</i><span>${e}</span></div>`).join("")}
      </div>

      <dl class="pc-info">
        <div><dt>Valor</dt><dd>${brl(o.totalFinal || o.valor)}</dd></div>
        <div><dt>Seu ganho</dt><dd class="ganho-dev">${brl(o.devValor || (o.totalFinal || o.valor) * 0.85)}</dd></div>
        <div><dt>Entrega</dt><dd>${formatarData(o.prazo)}</dd><small class="pz ${pz.cls}">${pz.txt}</small></div>
        <div><dt>Recursos</dt><dd>${funcs.length}</dd><small>${funcs.length === 1 ? "funcionalidade" : "funcionalidades"}</small></div>
      </dl>

      ${chips ? `<div class="pc-chips">${chips}</div>` : ""}

      <footer class="pc-acoes">
        <button class="btn-secundario btn-mini" data-chat="${o.id}">Chat</button>
        <button class="btn-secundario btn-mini" data-det="${o.id}">Detalhes</button>
        ${st === "em_andamento" ? `<button class="btn-sucesso btn-mini pc-concluir" data-concluir="${o.id}">Marcar concluído</button>` : ""}
      </footer>
    </article>`;
}

function renderMeus() {
  const f = $("filtroProjetos").value;
  const lista = f ? meus.filter(o => o.status === f) : meus;
  const el = $("listaProjetos");
  if (!lista.length) { el.innerHTML = `<p class="vazio-msg">${meus.length ? "Nenhum projeto neste filtro." : "Você ainda não aceitou nenhum projeto. Veja a aba “Disponíveis”."}</p>`; return; }
  el.innerHTML = lista.map(cardMeuProjeto).join("");
  el.querySelectorAll("[data-chat]").forEach(b => b.addEventListener("click", () => { irParaAba("chat"); abrirConversa(b.dataset.chat); }));
  el.querySelectorAll("[data-det]").forEach(b => b.addEventListener("click", () => abrirModalProjeto(b.dataset.det, "meus")));
  el.querySelectorAll("[data-concluir]").forEach(b => b.addEventListener("click", () => pedirConclusao(b.dataset.concluir)));
}

/* Concluir: mini tela de confirmação -> carregando -> "Sistema Concluído!" */
let concluirId = null, concluindo = false;
function pedirConclusao(id) {
  const o = meus.find(x => x.id === id); if (!o) return;
  concluirId = id;
  $("mcNome").textContent = `“${o.nomeSistema || o.servico || "este projeto"}”`;
  $("modalConcluir").classList.remove("oculto");
  $("mcConfirmar").focus();
}
// gerencia a conclusão da ordem de serviço  pelo desenvolvedor. atualiza o status do projeto, registra a entrega e incrementa  as 
// estatisticas da plataforma em uma operação em lote. também tenta notificar o cliente pelo chat.
function fecharModalConcluir() { $("modalConcluir").classList.add("oculto"); concluirId = null; }
$("mcCancelar").addEventListener("click", fecharModalConcluir);
$("modalConcluir").addEventListener("click", (e) => { if (e.target.id === "modalConcluir") fecharModalConcluir(); });

$("mcConfirmar").addEventListener("click", async () => {
  const id = concluirId;
  if (!id || concluindo) return;
  concluindo = true;
  fecharModalConcluir();
  iniciarCarregando("Concluindo o projeto...");
  try {
    // Tudo na mesma operação: marca o pedido como concluído, registra a entrega
    // (impede somar duas vezes o mesmo sistema) e soma +1 no contador da home.
    const lote = writeBatch(db);
    lote.update(doc(db, "ordens_servico", id), { status: "concluido" });
    lote.set(doc(db, "entregas", id), { osId: id, devId: devUid, em: serverTimestamp() });
    lote.set(doc(db, "estatisticas", "home"),
      { sistemasEntregues: increment(1), ultimaEntregaOs: id }, { merge: true });
    await Promise.all([lote.commit(), esperar(2300)]);
    await enviarMensagem(db, id, { uid: devUid, nome: devNome, papel: "dev",
      texto: "Marquei o projeto como concluído! Dá uma conferida e, se puder, deixe sua avaliação do meu trabalho. Obrigado pela confiança!" }).catch(() => {});
    await concluirCarregando("Sistema Concluído!");
    toast("Projeto concluído. O cliente já pode te avaliar.", "ok");
  } catch (e) {
    fecharCarregando();
    toast("Não foi possível concluir: " + (e.message || e), "erro");
  }
  concluindo = false;
});

/* ===================================================
   CHAT PRIVADO COM OS CLIENTES
=================================================== */
function ouvirConversas() {
  onSnapshot(query(collection(db, "chats_os"), where("devId", "==", devUid)), (snap) => {
    conversas = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.ultimoTimestamp?.seconds || 9e9) - (a.ultimoTimestamp?.seconds || 9e9));
    renderConversas();
  }, (err) => { $("listaConversas").innerHTML = `<p class="vazio-msg">Não foi possível carregar as conversas (${esc(err.code || err.message)}).</p>`; });
}

function renderConversas() {
  // mantém o cabeçalho da conversa aberta atualizado (os dados podem chegar depois de abrir)
  const aberta = conversas.find(x => x.id === conversaAtiva);
  if (aberta) { $("chatCliente").textContent = aberta.clienteNome || "Cliente"; $("chatProjeto").textContent = aberta.nomeSistema || ""; }
  const total = conversas.reduce((s, c) => s + (c.naoLidoDev || 0), 0);
  const b = $("badgeChat"); b.textContent = total; b.classList.toggle("oculto", !total);
  const el = $("listaConversas");
  if (!conversas.length) { el.innerHTML = `<p class="vazio-msg">Aceite um projeto para começar uma conversa.</p>`; return; }
  el.innerHTML = conversas.map(c => `
    <div class="conversa ${conversaAtiva === c.id ? "ativa" : ""}" data-id="${c.id}">
      <div class="conversa-nome">${esc(c.clienteNome || "Cliente")}</div>
      <div class="conversa-proj">${esc(c.nomeSistema || "")}</div>
      <div class="conversa-prev ${c.naoLidoDev > 0 ? "nao-lido" : ""}">${esc(c.ultimaMensagem || "—")}</div>
      ${c.naoLidoDev > 0 ? `<span class="badge">${c.naoLidoDev}</span>` : ""}
    </div>`).join("");
  el.querySelectorAll(".conversa").forEach(n => n.addEventListener("click", () => abrirConversa(n.dataset.id)));
}

function abrirConversa(osId) {
  conversaAtiva = osId;
  const c = conversas.find(x => x.id === osId);
  $("chatVazio").classList.add("oculto"); $("chatCorpo").classList.remove("oculto");
  $("chatLayout").classList.add("conversa-aberta");
  $("chatCliente").textContent = c?.clienteNome || meus.find(o => o.id === osId)?.clienteNome || "Cliente";
  $("chatProjeto").textContent = c?.nomeSistema || meus.find(o => o.id === osId)?.nomeSistema || "";
  renderConversas();
  if (abaChatVisivel()) marcarComoLido(db, osId, "dev");

  if (desligarMsgs) desligarMsgs();
  const area = $("msgsArea");
  area.innerHTML = `<p class="msg-aviso">Carregando conversa...</p>`;
  desligarMsgs = ouvirMensagens(db, osId, (msgs, err) => {
    if (osId !== conversaAtiva) return;
    if (err) { area.innerHTML = `<p class="msg-aviso">Não foi possível abrir a conversa.</p>`; return; }
    renderMensagens(area, msgs, devUid, `<p class="msg-aviso">Nenhuma mensagem ainda. Envie a primeira atualização!</p>`);
    const ultima = msgs[msgs.length - 1];
    if (abaChatVisivel() && ultima && ultima.autorId !== devUid) marcarComoLido(db, osId, "dev");
  });
  $("inputMsg").focus({ preventScroll: true });
}

$("btnVoltarChat").addEventListener("click", () => $("chatLayout").classList.remove("conversa-aberta"));

let enviando = false;
async function enviar() {
  if (!conversaAtiva || enviando) return;
  const input = $("inputMsg"), texto = input.value.trim();
  const itens = anexosDevChat.itens();
  if (!texto && !itens.length) return;
  enviando = true; $("btnEnviar").disabled = true; anexosDevChat.bloquear(true);
  try {
    await enviarMensagem(db, conversaAtiva, { uid: devUid, nome: devNome, papel: "dev", texto, arquivos: itens, onProgresso: (p) => anexosDevChat.progresso(p) });
    input.value = ""; ajustarCampo(); anexosDevChat.limpar();
  } catch (e) { anexosDevChat.progresso(null); toast(itens.length ? "Não foi possível enviar os anexos. " + (e.message || "") : "Não foi possível enviar a mensagem.", "erro"); }
  enviando = false; $("btnEnviar").disabled = false; anexosDevChat.bloquear(false); input.focus();
}
const anexosDevChat = ligarAnexos(document.querySelector("#chatCorpo .chat-input-area"), $("inputMsg"), { aviso: (m) => toast(m, "erro") });
const ajustarCampo = ligarCampo($("inputMsg"), $("btnEnviar"), enviar);

/* ===================================================
   AVALIAÇÕES RECEBIDAS
=================================================== */
function ouvirAvaliacoes() {
  onSnapshot(query(collection(db, "avaliacoes"), where("devId", "==", devUid)), (snap) => {
    const lista = snap.docs.map(d => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.timestamp?.seconds || 9e9) - (a.timestamp?.seconds || 9e9));
    renderAvaliacoes(lista);
  }, (err) => { $("resumoAvaliacoes").innerHTML = `<p class="vazio-msg">Não foi possível carregar as avaliações (${esc(err.code || err.message)}).</p>`; });
}
const estrelasHtml = n => `<span class="estrelas">${[1, 2, 3, 4, 5].map(i => `<span class="${i <= n ? "on" : ""}">★</span>`).join("")}</span>`;

function renderAvaliacoes(lista) {
  const resumo = $("resumoAvaliacoes"), el = $("listaAvaliacoes");
  if (!lista.length) {
    resumo.innerHTML = `<p class="vazio-msg" style="padding:8px 0">Você ainda não recebeu avaliações. Elas aparecem aqui quando um cliente avalia um projeto concluído.</p>`;
    el.innerHTML = ""; return;
  }
  const media = lista.reduce((s, a) => s + (a.nota || 0), 0) / lista.length;
  const cont = [5, 4, 3, 2, 1].map(n => ({ n, q: lista.filter(a => a.nota === n).length }));
  resumo.innerHTML = `
    <div class="nota-grande">
      <div class="num">${media.toFixed(1).replace(".", ",")}</div>
      ${estrelasHtml(Math.round(media))}
      <div class="qtd">${lista.length} avaliaç${lista.length > 1 ? "ões" : "ão"}</div>
    </div>
    <div class="dist">${cont.map(c => `
      <div class="dist-linha"><span>${c.n}★</span>
        <div class="barra"><div style="width:${(c.q / lista.length) * 100}%"></div></div>
        <span class="n">${c.q}</span></div>`).join("")}
    </div>`;
  el.innerHTML = lista.map(a => {
    const data = a.timestamp?.toDate ? a.timestamp.toDate().toLocaleDateString("pt-BR") : "";
    const proj = meus.find(o => o.id === a.osId);
    return `
      <article class="aval">
        <div class="aval-topo">
          <div><div class="aval-cliente">${esc(a.clienteNome || "Cliente")}</div>
            ${proj ? `<div class="aval-proj">${esc(proj.nomeSistema || proj.servico || "")}</div>` : ""}</div>
          <div style="text-align:right">${estrelasHtml(a.nota)}<div class="aval-data">${data}</div></div>
        </div>
        ${(a.tags || []).length ? `<div class="aval-tags">${a.tags.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
        ${a.comentario ? `<p class="aval-texto">${esc(a.comentario)}</p>` : ""}
      </article>`;
  }).join("");
}

/* ===================================================
   PERFIL
=================================================== */
function preencherPerfil() {
  $("perfilNome").value = perfil.nome || "";
  $("perfilEmail").value = perfil.email || auth.currentUser?.email || "";
  $("perfilTelefone").value = perfil.telefone || "";
  $("perfilExperiencia").value = perfil.experiencia || "1 a 3 anos";
  $("perfilPortfolio").value = perfil.portfolio || "";
  $("perfilBio").value = perfil.bio || "";
  const marcadas = new Set(perfil.especialidades || []);
  $("perfilEspecialidades").innerHTML = ESPECIALIDADES.map(e =>
    `<label class="chip"><input type="checkbox" value="${esc(e)}" ${marcadas.has(e) ? "checked" : ""}><span>${esc(e)}</span></label>`).join("");
}

function feedback(msg, tipo) {
  const el = $("perfilFeedback");
  el.textContent = msg; el.className = "perfil-feedback " + (tipo === "sucesso" ? "fb-sucesso" : "fb-erro");
  clearTimeout(feedback._t); feedback._t = setTimeout(() => { el.className = "perfil-feedback oculto"; }, 4000);
}

$("formPerfil").addEventListener("submit", async (e) => {
  e.preventDefault();
  const especialidades = [...document.querySelectorAll("#perfilEspecialidades input:checked")].map(i => i.value);
  if (!especialidades.length) { feedback("Escolha pelo menos uma especialidade.", "erro"); return; }
  let portfolio = $("perfilPortfolio").value.trim();
  if (portfolio) {
    if (!/^https?:\/\//i.test(portfolio)) portfolio = "https://" + portfolio;
    try { new URL(portfolio); } catch (_) { feedback("O link do portfólio não é válido.", "erro"); return; }
  }
  const dados = {
    nome: $("perfilNome").value.trim(), telefone: $("perfilTelefone").value.trim(),
    experiencia: $("perfilExperiencia").value, portfolio, especialidades,
    bio: $("perfilBio").value.trim().slice(0, 280)
  };
  if (!dados.nome) { feedback("Informe seu nome.", "erro"); return; }
  try {
    await updateDoc(doc(db, "usuarios", devUid), dados);
    perfil = { ...perfil, ...dados }; devNome = dados.nome; $("devNome").textContent = devNome;
    feedback("Perfil atualizado!", "sucesso");
  } catch (err) { feedback("Erro ao salvar: " + err.message, "erro"); }
});

$("formSenha").addEventListener("submit", async (e) => {
  e.preventDefault();
  const nova = $("novaSenha").value;
  if (nova.length < 6) { feedback("A senha deve ter pelo menos 6 caracteres.", "erro"); return; }
  if (nova !== $("confirmarSenha").value) { feedback("As senhas não coincidem.", "erro"); return; }
  try {
    await updatePassword(auth.currentUser, nova);
    $("novaSenha").value = ""; $("confirmarSenha").value = "";
    feedback("Senha alterada com sucesso!", "sucesso");
  } catch (err) {
    feedback(err.code === "auth/requires-recent-login" ? "Por segurança, faça login novamente antes de trocar a senha." : "Erro: " + err.message, "erro");
  }
});
