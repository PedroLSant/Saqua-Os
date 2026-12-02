import { auth, db } from "../firebase.js";
import { onAuthStateChanged, signOut } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

const authNav = document.getElementById("auth-nav");
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const ICONES = {
  pedido: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 8l-9-5-9 5 9 5 9-5z"/><path d="M3 8v8l9 5 9-5V8"/><path d="M12 13v8"/></svg>',
  chat: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12z"/></svg>',
  sistema: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 5v14M5 12h14"/></svg>',
  sair: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5"/><path d="M21 12H9"/></svg>'
};

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    authNav.innerHTML = `<a href="../login/login.html">Fazer Login</a>`;
    return;
  }

  let nome = user.displayName;
  let role = "cliente";
  const foto = user.photoURL || "https://cdn-icons-png.flaticon.com/512/149/149071.png";

  try {
    const snap = await getDoc(doc(db, "usuarios", user.uid));
    if (snap.exists()) { role = snap.data().role || "cliente"; if (!nome) nome = snap.data().nome; }
  } catch (e) { /* usa o nome padrão */ }
  const ehDev = role === "dev";
  document.getElementById("btnVoltarDev")?.remove();
  if (ehDev) {
    // Seta para o desenvolvedor voltar ao painel depois de dar uma olhada no site
    const voltar = document.createElement("a");
    voltar.id = "btnVoltarDev"; voltar.className = "btn-voltar-dev"; voltar.href = "/dev/index.html";
    voltar.setAttribute("aria-label", "Voltar ao painel do desenvolvedor");
    voltar.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M19 12H5"/><path d="M12 19l-7-7 7-7"/></svg><span>Painel do desenvolvedor</span>`;
    document.body.appendChild(voltar);
  }
  nome = nome || "Usuário";
  const primeiro = nome.split(" ")[0];

  authNav.innerHTML = `
    <div class="perfil-container">
      <button class="perfil-btn" id="btnMenu" aria-haspopup="true" aria-expanded="false">
        <img src="${esc(foto)}" class="avatar-topo" alt="">
        <span class="nome-topo">Olá, ${esc(primeiro)}</span>
        <svg class="perfil-seta" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>
      </button>

      <div class="dropdown-menu oculto" id="dropdownMenu" role="menu">
        <div class="dropdown-cabecalho">
          <img src="${esc(foto)}" alt="">
          <div>
            <strong>${esc(nome)}</strong>
            <span>${esc(user.email || "")}</span>
          </div>
        </div>
        <div class="dropdown-lista">
          ${ehDev ? `
          <a href="/dev/index.html" class="dropdown-item" role="menuitem">${ICONES.pedido}<span>Painel do desenvolvedor</span></a>
          <a href="/dev/index.html#disponiveis" class="dropdown-item" role="menuitem">${ICONES.sistema}<span>Projetos disponíveis</span></a>
          <a href="/dev/index.html#chat" class="dropdown-item" role="menuitem">${ICONES.chat}<span>Chat com clientes</span></a>` : `
          <a href="/cliente/index.html" class="dropdown-item" role="menuitem">${ICONES.pedido}<span>Meu pedido</span></a>
          <a href="/cliente/index.html#dev" class="dropdown-item" role="menuitem">${ICONES.chat}<span>Meu desenvolvedor</span></a>
          <a href="/sistema/sistema.html" class="dropdown-item" role="menuitem">${ICONES.sistema}<span>Criar novo sistema</span></a>`}
        </div>
        <div class="dropdown-divider"></div>
        <div class="dropdown-lista">
          <button class="dropdown-item dropdown-sair" id="btnSair" role="menuitem">${ICONES.sair}<span>Sair</span></button>
        </div>
      </div>
    </div>
  `;

  const btn = document.getElementById("btnMenu");
  const menu = document.getElementById("dropdownMenu");
  const abrir = (v) => { menu.classList.toggle("oculto", !v); btn.setAttribute("aria-expanded", v); btn.classList.toggle("aberto", v); };

  btn.addEventListener("click", (e) => { e.stopPropagation(); abrir(menu.classList.contains("oculto")); });
  menu.addEventListener("click", (e) => e.stopPropagation());
  document.addEventListener("click", () => abrir(false));
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") abrir(false); });

  document.getElementById("btnSair").addEventListener("click", () => {
    signOut(auth).then(() => window.location.reload());
  });
});
