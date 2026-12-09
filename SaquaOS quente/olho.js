/* Coloca um olhinho dentro de todo campo de senha da página.
   Basta incluir <link rel="stylesheet" href="../olho.css"> e <script src="../olho.js" defer></script>. */
(function () {
  const ABERTO = '<svg class="olho-aberto" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8S1 12 1 12z"/><circle cx="12" cy="12" r="3"/></svg>';
  const FECHADO = '<svg class="olho-fechado" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0112 20c-7 0-11-8-11-8a18.45 18.45 0 015.06-5.94"/><path d="M9.9 4.24A9.12 9.12 0 0112 4c7 0 11 8 11 8a18.5 18.5 0 01-2.16 3.19"/><path d="M14.12 14.12a3 3 0 11-4.24-4.24"/><path d="M1 1l22 22"/></svg>';

  function adicionar(input) {
    if (input.dataset.olho) return;
    input.dataset.olho = "1";
    const wrap = document.createElement("span");
    wrap.className = "senha-wrap";
    input.parentNode.insertBefore(wrap, input);
    wrap.appendChild(input);

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn-olho";
    btn.setAttribute("aria-label", "Mostrar senha");
    btn.innerHTML = ABERTO + FECHADO;
    btn.addEventListener("click", () => {
      const mostrar = input.type === "password";
      input.type = mostrar ? "text" : "password";
      btn.classList.toggle("visivel", mostrar);
      btn.setAttribute("aria-label", mostrar ? "Ocultar senha" : "Mostrar senha");
      input.focus();
    });
    wrap.appendChild(btn);
  }

  const iniciar = () => document.querySelectorAll('input[type="password"]').forEach(adicionar);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", iniciar);
  else iniciar();
})();
