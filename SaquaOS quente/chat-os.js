/* ===================================================
   CHAT PRIVADO POR PROJETO (cliente <-> desenvolvedor)
   Usado por /cliente e /dev.
   Estrutura no Firestore:
     chats_os/{osId}                  -> metadados da conversa (participantes, última msg, não lidas)
     chats_os/{osId}/mensagens/{id}   -> mensagens (texto e/ou anexos)
   Anexos (fotos, vídeos, arquivos, pastas .zip) ficam no Firebase Storage em
     chats_os/{osId}/...   e a mensagem guarda só o link: anexos: [{nome, url, tipo, mime, tamanho}]
   O id da conversa é sempre o id da ordem de serviço.
=================================================== */
import { storage } from "./firebase.js";
import {
  collection, doc, onSnapshot, query, orderBy, writeBatch,
  serverTimestamp, increment, updateDoc
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { ref, uploadBytesResumable, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-storage.js";

export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const LIMITE = 2000;
export const MAX_ARQUIVO = 25 * 1024 * 1024;   // 25 MB por arquivo
const MAX_ANEXOS = 10;                          // por mensagem

const tipoDoArquivo = (mime = "") => mime.startsWith("image/") ? "imagem" : mime.startsWith("video/") ? "video" : "arquivo";
function tamanhoTxt(b) {
  b = Number(b) || 0;
  if (b < 1024) return b + " B";
  if (b < 1024 * 1024) return (b / 1024).toFixed(0) + " KB";
  return (b / 1024 / 1024).toFixed(1).replace(".", ",") + " MB";
}
const seguro = (u) => { try { const x = new URL(u); return x.protocol === "https:" && x.hostname.endsWith("googleapis.com"); } catch (_) { return false; } };

/* Escuta as mensagens de um projeto. Retorna a função para parar de escutar. */
// monitora as mensagens de ordem de serviços em tempo real,
// organizando as cronologicamente para manter a comunicaçao
// entre cliente e desenvolvedor atualizada.
export function ouvirMensagens(db, osId, callback) {
  const q = query(collection(db, "chats_os", osId, "mensagens"), orderBy("timestamp", "asc"));
  return onSnapshot(q, (snap) => callback(snap.docs.map(d => ({ id: d.id, ...d.data() }))),
    (err) => { console.error("Chat:", err); callback(null, err); });
}

/* ---------- upload ---------- */
async function carregarJSZip() {
  if (window.JSZip) return window.JSZip;
  await new Promise((ok, erro) => {
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/jszip/3.10.1/jszip.min.js";
    s.onload = ok; s.onerror = () => erro(new Error("Não foi possível preparar a pasta para envio."));
    document.head.appendChild(s);
  });
  return window.JSZip;
}

/* Pasta -> um único arquivo .zip */
async function compactarPasta(item) {
  const JSZip = await carregarJSZip();
  const z = new JSZip();
  item.arquivos.forEach(f => z.file(f.webkitRelativePath || f.name, f));
  const blob = await z.generateAsync({ type: "blob", compression: "DEFLATE" });
  return new File([blob], item.nome + ".zip", { type: "application/zip" });
}

async function enviarArquivo(osId, file, aoProgredir) {
  const nomeSeguro = file.name.replace(/[^\w.\-]+/g, "_").slice(-80) || "arquivo";
  const caminho = `chats_os/${osId}/${Date.now()}_${Math.random().toString(36).slice(2, 8)}_${nomeSeguro}`;
  const task = uploadBytesResumable(ref(storage, caminho), file, { contentType: file.type || "application/octet-stream" });
  await new Promise((ok, erro) => task.on("state_changed", (s) => aoProgredir(s.bytesTransferred), erro, ok));
  const url = await getDownloadURL(task.snapshot.ref);
  return { nome: file.name, url, tipo: tipoDoArquivo(file.type), mime: file.type || "", tamanho: file.size };
}

/* Envia uma mensagem (texto e/ou anexos) e atualiza o resumo da conversa. */
export async function enviarMensagem(db, osId, { uid, nome, papel, texto, arquivos = [], onProgresso }) {
  texto = String(texto || "").trim().slice(0, LIMITE);
  if (!texto && !arquivos.length) return false;

  // 1) prepara os arquivos (pastas viram .zip) e envia para o Storage
  const anexos = [];
  if (arquivos.length) {
    const files = [];
    for (const it of arquivos) {
      const f = it.tipo === "pasta" ? await compactarPasta(it) : it.file;
      if (f.size > MAX_ARQUIVO) throw new Error(`"${f.name}" passa de ${tamanhoTxt(MAX_ARQUIVO)}.`);
      files.push(f);
    }
    const total = files.reduce((s, f) => s + f.size, 0) || 1;
    const feitos = new Array(files.length).fill(0);
    const avisar = () => onProgresso?.(Math.min(100, Math.round(feitos.reduce((a, b) => a + b, 0) / total * 100)));
    onProgresso?.(0);
    const resultados = await Promise.all(files.map((f, i) => enviarArquivo(osId, f, (b) => { feitos[i] = b; avisar(); })));
    anexos.push(...resultados);
  }

  // 2) grava a mensagem + atualiza a conversa
  const resumo = texto || (anexos.length === 1
    ? (anexos[0].tipo === "imagem" ? "Foto" : anexos[0].tipo === "video" ? "Video" : anexos[0].nome)
    : `${anexos.length} arquivos`);
  const outro = papel === "dev" ? "naoLidoCliente" : "naoLidoDev";
  const msg = { texto, autorId: uid, autorNome: nome, autorRole: papel, timestamp: serverTimestamp() };
  if (anexos.length) msg.anexos = anexos;
  const batch = writeBatch(db);
  batch.set(doc(collection(db, "chats_os", osId, "mensagens")), msg);
  batch.update(doc(db, "chats_os", osId), {
    ultimaMensagem: resumo.slice(0, 120),
    ultimoTimestamp: serverTimestamp(),
    [outro]: increment(1)
  });
  await batch.commit();
  return true;
}

/* Zera o contador de não lidas de quem está olhando a conversa. */
export function marcarComoLido(db, osId, papel) {
  const campo = papel === "dev" ? "naoLidoDev" : "naoLidoCliente";
  return updateDoc(doc(db, "chats_os", osId), { [campo]: 0 }).catch(() => {});
}

/* ---------- desenho das mensagens ---------- */
function anexosHtml(m) {
  const lista = (m.anexos || []).filter(a => seguro(a.url));
  if (!lista.length) return "";
  return `<div class="msg-anexos">` + lista.map(a => {
    const u = esc(a.url), n = esc(a.nome || "arquivo");
    if (a.tipo === "imagem") return `<a class="anexo-img" href="${u}" target="_blank" rel="noopener"><img src="${u}" alt="${n}" loading="lazy"></a>`;
    if (a.tipo === "video") return `<video class="anexo-video" src="${u}" controls preload="metadata"></video>`;
    const zip = /\.zip$/i.test(a.nome || "");
    return `<a class="anexo-arq" href="${u}" target="_blank" rel="noopener">
      <span class="anexo-ico"><svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg></span>
      <span class="anexo-info"><b>${n}</b><small>${tamanhoTxt(a.tamanho)}</small></span>
      <span class="anexo-baixar"><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg></span></a>`;
  }).join("") + `</div>`;
}

/* Desenha as mensagens (com separador de dia) dentro de `area`. */
export function renderMensagens(area, msgs, meuId, vazioHtml) {
  if (!msgs || !msgs.length) {
    area.innerHTML = vazioHtml || `<p class="msg-aviso">Nenhuma mensagem ainda.</p>`;
    return;
  }
  const hoje = new Date().toDateString();
  const ontem = new Date(Date.now() - 86400000).toDateString();
  let ultimoDia = "";
  area.innerHTML = msgs.map(m => {
    const dt = m.timestamp?.toDate ? m.timestamp.toDate() : new Date();
    const dia = dt.toDateString();
    let sep = "";
    if (dia !== ultimoDia) {
      ultimoDia = dia;
      const rotulo = dia === hoje ? "Hoje" : dia === ontem ? "Ontem" : dt.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
      sep = `<div class="msg-dia"><span>${rotulo}</span></div>`;
    }
    const hora = m.timestamp?.toDate ? dt.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" }) : "enviando…";
    const eu = m.autorId === meuId;
    return `${sep}<div class="msg ${eu ? "msg-eu" : "msg-deles"}">
      ${eu ? "" : `<div class="msg-autor">${esc(m.autorNome || "")}</div>`}
      ${m.texto ? `<div class="msg-texto">${esc(m.texto)}</div>` : ""}
      ${anexosHtml(m)}
      <div class="msg-hora">${hora}</div>
    </div>`;
  }).join("");
  area.scrollTop = area.scrollHeight;
  area.querySelectorAll("img").forEach(i => i.addEventListener("load", () => { area.scrollTop = area.scrollHeight; }, { once: true }));
}

/* ---------- campo de texto + botão de anexar ---------- */
/* Campo de texto: Enter envia, Shift+Enter quebra linha, altura cresce sozinha. */
export function ligarCampo(input, botao, enviar) {
  const ajustar = () => { input.style.height = "auto"; input.style.height = Math.min(input.scrollHeight, 120) + "px"; };
  input.addEventListener("input", ajustar);
  input.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); enviar(); }
  });
  botao.addEventListener("click", enviar);
  return ajustar;
}

const CLIPE = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66l-9.2 9.19a2 2 0 01-2.83-2.83l8.49-8.48"/></svg>`;

/* Põe o clipe (foto / arquivo / pasta) ao lado do campo de mensagem.
   areaInput = a div .chat-input-area. Retorna os controles para a tela. */
export function ligarAnexos(areaInput, textarea, { aviso = (m) => alert(m) } = {}) {
  let itens = [], seq = 0, bloqueado = false;

  const wrap = document.createElement("div");
  wrap.className = "anexo-wrap";
  wrap.innerHTML = `
    <button type="button" class="btn-anexo" aria-label="Anexar foto, arquivo ou pasta" title="Anexar">${CLIPE}</button>
    <div class="anexo-menu oculto">
      <button type="button" data-o="midia"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg> <span>Foto ou video</span></button>
      <button type="button" data-o="arquivo"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/></svg> <span>Arquivo</span></button>
      <button type="button" data-o="pasta"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/></svg> <span>Pasta</span></button>
    </div>
    <input type="file" class="oculto" data-i="midia" accept="image/*,video/*" multiple>
    <input type="file" class="oculto" data-i="arquivo" multiple>
    <input type="file" class="oculto" data-i="pasta" webkitdirectory multiple>`;
  areaInput.insertBefore(wrap, areaInput.firstChild);
  areaInput.classList.add("com-anexos");

  const tray = document.createElement("div");
  tray.className = "anexos-tray oculto";
  areaInput.parentNode.insertBefore(tray, areaInput);

  const menu = wrap.querySelector(".anexo-menu");
  wrap.querySelector(".btn-anexo").addEventListener("click", (e) => { e.stopPropagation(); if (!bloqueado) menu.classList.toggle("oculto"); });
  document.addEventListener("click", (e) => { if (!wrap.contains(e.target)) menu.classList.add("oculto"); });
  menu.querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
    menu.classList.add("oculto");
    const inp = wrap.querySelector(`input[data-i="${b.dataset.o}"]`);
    inp.value = ""; inp.click();
  }));

  function adicionar(files) {
    for (const f of files) {
      if (itens.length >= MAX_ANEXOS) { aviso(`Máximo de ${MAX_ANEXOS} anexos por mensagem.`); break; }
      if (f.size > MAX_ARQUIVO) { aviso(`"${f.name}" passa de ${tamanhoTxt(MAX_ARQUIVO)} e não foi adicionado.`); continue; }
      itens.push({ id: ++seq, tipo: "arquivo", nome: f.name, tamanho: f.size, file: f,
        preview: f.type.startsWith("image/") ? URL.createObjectURL(f) : null, mime: f.type });
    }
    desenhar();
  }

  wrap.querySelector('input[data-i="midia"]').addEventListener("change", (e) => adicionar([...e.target.files]));
  wrap.querySelector('input[data-i="arquivo"]').addEventListener("change", (e) => adicionar([...e.target.files]));
  wrap.querySelector('input[data-i="pasta"]').addEventListener("change", (e) => {
    const arquivos = [...e.target.files].filter(f => f.name !== ".DS_Store" && f.name !== "Thumbs.db");
    if (!arquivos.length) { aviso("Essa pasta está vazia."); return; }
    const nome = (arquivos[0].webkitRelativePath || "pasta").split("/")[0] || "pasta";
    const tamanho = arquivos.reduce((s, f) => s + f.size, 0);
    if (tamanho > MAX_ARQUIVO * 2) { aviso(`A pasta "${nome}" é muito grande (${tamanhoTxt(tamanho)}).`); return; }
    if (itens.length >= MAX_ANEXOS) { aviso(`Máximo de ${MAX_ANEXOS} anexos por mensagem.`); return; }
    itens.push({ id: ++seq, tipo: "pasta", nome, tamanho, arquivos, qtd: arquivos.length });
    desenhar();
  });

  /* colar print/imagem direto no campo */
  textarea.addEventListener("paste", (e) => {
    const files = [...(e.clipboardData?.files || [])];
    if (files.length) { e.preventDefault(); adicionar(files); }
  });

  function desenhar() {
    tray.classList.toggle("oculto", !itens.length);
    tray.innerHTML = itens.map(it => `
      <div class="anexo-chip" data-id="${it.id}">
        ${it.preview ? `<img src="${it.preview}" alt="">` : `<span class="chip-ico"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2">${it.tipo === "pasta" ? '<path d="M22 19a2 2 0 01-2 2H4a2 2 0 01-2-2V5a2 2 0 012-2h5l2 3h9a2 2 0 012 2z"/>' : it.mime?.startsWith("video/") ? '<polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2"/>' : '<path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z"/><polyline points="14 2 14 8 20 8"/>'}</svg></span>`}
        <span class="chip-info"><b>${esc(it.nome)}</b><small>${it.tipo === "pasta" ? it.qtd + " arquivo" + (it.qtd > 1 ? "s" : "") + " · " : ""}${tamanhoTxt(it.tamanho)}</small></span>
        <button type="button" class="chip-x" aria-label="Remover" ${bloqueado ? "disabled" : ""}>×</button>
      </div>`).join("") + `<div class="anexos-prog oculto"><div></div></div>`;
    tray.querySelectorAll(".chip-x").forEach(b => b.addEventListener("click", () => {
      const id = Number(b.closest(".anexo-chip").dataset.id);
      const it = itens.find(x => x.id === id); if (it?.preview) URL.revokeObjectURL(it.preview);
      itens = itens.filter(x => x.id !== id); desenhar();
    }));
  }

  return {
    itens: () => itens.slice(),
    temItens: () => itens.length > 0,
    limpar() { itens.forEach(i => i.preview && URL.revokeObjectURL(i.preview)); itens = []; desenhar(); },
    bloquear(b) { bloqueado = b; wrap.querySelector(".btn-anexo").disabled = b; tray.querySelectorAll(".chip-x").forEach(x => x.disabled = b); },
    progresso(pct) {
      const p = tray.querySelector(".anexos-prog"); if (!p) return;
      p.classList.toggle("oculto", pct == null);
      if (pct != null) p.firstElementChild.style.width = pct + "%";
    }
  };
}
