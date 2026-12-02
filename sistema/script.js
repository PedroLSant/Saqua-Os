import { auth, db } from "../firebase.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";
import { TIPOS, FUNCIONALIDADES, MAX_PERSONALIZADOS } from "../precos.js";

const $ = (id) => document.getElementById(id);
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

let clienteUid = null, clienteNome = "";
let personalizados = [];

onAuthStateChanged(auth, async (user) => {
  if (!user) { alert("Faça login para continuar."); window.location.href = "/login/login.html"; return; }
  clienteUid = user.uid;
  try {
    const snap = await getDoc(doc(db, "usuarios", user.uid));
    clienteNome = (snap.exists() && snap.data().nome) || user.displayName || user.email;
  } catch (_) { clienteNome = user.displayName || user.email || "Cliente"; }
});

/* ---------- monta o formulário (sem mostrar nenhum preço) ---------- */
$("tipoSistema").innerHTML = `<option value="">Selecione...</option>` + Object.keys(TIPOS).map(t => `<option>${esc(t)}</option>`).join("");

$("listaFuncs").innerHTML = FUNCIONALIDADES.map(f =>
  `<label><input type="checkbox" value="${esc(f.nome)}"> ${esc(f.nome)}</label>`).join("");

/* ---------- pedidos diferentes (sob medida) ---------- */
function desenharPers() {
  $("persLista").innerHTML = personalizados.map((t, i) =>
    `<span class="pers-chip">${esc(t)}<button type="button" data-i="${i}" aria-label="Remover">×</button></span>`).join("");
  $("persLista").querySelectorAll("button").forEach(b => b.addEventListener("click", () => {
    personalizados.splice(Number(b.dataset.i), 1); desenharPers();
  }));
}
function adicionarPers() {
  const txt = $("persInput").value.trim();
  if (!txt) return;
  if (personalizados.length >= MAX_PERSONALIZADOS) { alert(`Você pode adicionar até ${MAX_PERSONALIZADOS} pedidos diferentes. Descreva os demais na observação.`); return; }
  if (!personalizados.some(p => p.toLowerCase() === txt.toLowerCase())) personalizados.push(txt);
  $("persInput").value = ""; desenharPers(); $("persInput").focus();
}
$("persAdd").addEventListener("click", adicionarPers);
$("persInput").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); adicionarPers(); } });

/* ---------- segue para o pagamento (onde o valor aparece) ---------- */
$("formPedido").addEventListener("submit", (e) => {
  e.preventDefault();
  if (!clienteUid) { alert("Aguarde um instante, estamos carregando sua conta."); return; }
  // se ele digitou algo diferente e não clicou em "Adicionar", inclui mesmo assim
  if ($("persInput").value.trim()) adicionarPers();

  sessionStorage.setItem("pedido", JSON.stringify({
    clienteId: clienteUid, clienteNome,
    nomeSistema: $("nomeSistema").value.trim(),
    descricao: $("descricao").value.trim(),
    servico: $("tipoSistema").value,
    funcionalidades: [...document.querySelectorAll("#listaFuncs input:checked")].map(cb => cb.value),
    personalizados
  }));
  window.location.href = "/pagamento/pagamento.html";
});
