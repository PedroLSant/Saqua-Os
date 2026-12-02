/* Tela de carregando reutilizável (pagamento, conclusão de projeto...).
   Uso:
     iniciarCarregando("Processando...");
     ... faz o trabalho ...
     await concluirCarregando("Pagamento Confirmado!");   // mostra o ✓ e fecha sozinha
   Precisa de <link rel="stylesheet" href="../carregando.css">. */
let ov = null;

function garantir() {
  if (ov) return ov;
  ov = document.createElement("div");
  ov.className = "ld-overlay ld-oculto";
  ov.setAttribute("role", "status");
  ov.setAttribute("aria-live", "polite");
  ov.innerHTML = `<div class="ld-box">
    <div class="ld-quadrado"><svg class="ld-check" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 13l4 4L19 7"/></svg></div>
    <p class="ld-texto"></p></div>`;
  document.body.appendChild(ov);
  return ov;
}

export const esperar = (ms) => new Promise(r => setTimeout(r, ms));

export function iniciarCarregando(texto) {
  const o = garantir();
  o.querySelector(".ld-quadrado").classList.remove("ok");
  o.querySelector(".ld-texto").textContent = texto || "Carregando...";
  o.classList.remove("ld-oculto");
}

export function fecharCarregando() { ov?.classList.add("ld-oculto"); }

export async function concluirCarregando(texto, ms = 1700) {
  const o = garantir();
  o.querySelector(".ld-quadrado").classList.add("ok");
  o.querySelector(".ld-texto").textContent = texto;
  await esperar(ms);
  fecharCarregando();
}
