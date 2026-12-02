/* Interface do cadastro: escolha do tipo de conta e campos do desenvolvedor.
   Não fala com o Firebase — quem cria a conta é o ../script.js, que lê
   document.body.dataset.tipo ("cliente" ou "dev"). */
const $ = (id) => document.getElementById(id);

const etapaTipo = $("etapaTipo"), etapaForm = $("etapaForm"), camposDev = $("camposDev");

function escolherTipo(tipo) {
  const dev = tipo === "dev";
  document.body.dataset.tipo = dev ? "dev" : "cliente";
  camposDev.classList.toggle("oculto", !dev);
  $("tituloForm").textContent = dev ? "Cadastro de Desenvolvedor" : "Criar Conta";
  $("tipoSelecionadoTxt").textContent = dev ? "Conta de desenvolvedor" : "Conta de cliente";
  etapaTipo.classList.add("oculto");
  etapaForm.classList.remove("oculto");
  history.replaceState(null, "", "?tipo=" + (dev ? "dev" : "cliente"));
  window.scrollTo(0, 0);
}

function voltarParaEscolha() {
  document.body.dataset.tipo = "";
  etapaForm.classList.add("oculto");
  etapaTipo.classList.remove("oculto");
  history.replaceState(null, "", location.pathname);
}

document.querySelectorAll(".tipo-card").forEach(b => b.addEventListener("click", () => escolherTipo(b.dataset.tipo)));
$("btnTrocarTipo").addEventListener("click", voltarParaEscolha);

$("devBio").addEventListener("input", (e) => { $("contadorBio").textContent = e.target.value.length + "/280"; });

/* Permite abrir direto: cadastro.html?tipo=dev */
const tipoUrl = new URLSearchParams(location.search).get("tipo");
if (tipoUrl === "dev" || tipoUrl === "cliente") escolherTipo(tipoUrl);
