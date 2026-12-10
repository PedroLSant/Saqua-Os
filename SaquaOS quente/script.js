import { auth, db } from "./firebase.js";
import {
  signInWithEmailAndPassword, GoogleAuthProvider, signInWithPopup,
  createUserWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";
import { doc, setDoc, getDoc, serverTimestamp } from "https://www.gstatic.com/firebasejs/10.8.0/firebase-firestore.js";

import { entrarComoDono } from "./dono-auth.js";
const provider = new GoogleAuthProvider();
const $ = (id) => document.getElementById(id);

/* Acesso do painel do dono */
const OWNER_LOGIN = "saquaos7@gmail.com", OWNER_SENHA = "saquaos";

function erroAmigavel(e) {
  const m = {
    "auth/invalid-credential": "E-mail ou senha incorretos.",
    "auth/invalid-email": "Digite um e-mail válido.",
    "auth/user-not-found": "Não existe conta com esse e-mail.",
    "auth/wrong-password": "E-mail ou senha incorretos.",
    "auth/email-already-in-use": "Esse e-mail já está cadastrado.",
    "auth/weak-password": "A senha precisa ter pelo menos 6 caracteres.",
    "auth/too-many-requests": "Muitas tentativas. Aguarde um pouco e tente de novo.",
    "auth/network-request-failed": "Sem conexão com a internet.",
    "auth/popup-closed-by-user": "A janela do Google foi fechada."
  };
  return m[e.code] || ("Ocorreu um erro: " + e.message);
}


/* Quadradinho girando -> "Cadastro concluído" -> redireciona */
function mostrarCarregando(txt) {
  const ov = $("cadOverlay"); if (!ov) return;
  $("cadQuadrado").classList.remove("ok");
  $("cadTexto").textContent = txt || "Criando seu cadastro...";
  ov.classList.remove("oculto");
}
function esconderCarregando() { $("cadOverlay")?.classList.add("oculto"); }
async function concluirCadastro(destino) {
  const ov = $("cadOverlay");
  if (!ov) { window.location.href = destino; return; }
  await new Promise(r => setTimeout(r, 900));          // deixa o quadrado girar um instante
  $("cadQuadrado").classList.add("ok");
  $("cadTexto").textContent = "Cadastro concluído!";
  await new Promise(r => setTimeout(r, 1500));
  window.location.href = destino;
}
// consulta o perfil do usuario no firebase e direciona.
// para a pagina correspondente ao seu tipo de conta.
async function redirecionarPorRole(uid) {
  const snap = await getDoc(doc(db, "usuarios", uid));
  const role = snap.exists() ? snap.data().role : "cliente";
  const destino = { dev: "/dev/index.html" };
  window.location.href = destino[role] || "/inicio/inicio.html";
}

/* Lê e valida os campos exclusivos do desenvolvedor (tela de cadastro). */
function lerDadosDev() {
  const especialidades = [...document.querySelectorAll("#chipsEspecialidades input:checked")].map(i => i.value);
  if (!especialidades.length) return { erro: "Escolha pelo menos uma especialidade." };

  let portfolio = ($("devPortfolio")?.value || "").trim();
  if (portfolio) {
    if (!/^https?:\/\//i.test(portfolio)) portfolio = "https://" + portfolio;
    try { new URL(portfolio); } catch (_) { return { erro: "O link do portfólio não é válido." }; }
  }
  return {
    dados: {
      especialidades,
      experiencia: $("devExperiencia")?.value || "",
      portfolio,
      bio: ($("devBio")?.value || "").trim().slice(0, 280)
    }
  };
}

/* Card de erro do login (cai para alert se a tela não tiver o card) */
function mostrarErroLogin(titulo, detalhe) {
  const card = $("erroLogin");
  if (!card) { alert(titulo + (detalhe ? "\n" + detalhe : "")); return; }
  $("erroTitulo").textContent = titulo;
  $("erroDetalhe").textContent = detalhe || "";
  $("erroDetalhe").classList.toggle("oculto", !detalhe);
  card.classList.add("oculto"); void card.offsetWidth;   // reinicia a animação a cada erro
  card.classList.remove("oculto");
  ["loginEmail", "loginSenha"].forEach(id => $(id)?.classList.add("invalido"));
}
function esconderErroLogin() {
  $("erroLogin")?.classList.add("oculto");
  ["loginEmail", "loginSenha"].forEach(id => $(id)?.classList.remove("invalido"));
}
$("erroFechar")?.addEventListener("click", esconderErroLogin);
["loginEmail", "loginSenha"].forEach(id => $(id)?.addEventListener("input", esconderErroLogin));

const ERROS_CREDENCIAL = ["auth/invalid-credential", "auth/user-not-found", "auth/wrong-password", "auth/invalid-email", "auth/missing-password"];

/* LOGIN */
const loginBtn = $("btnLogin");
if (loginBtn) {
  const entrar = async (e) => {
    e?.preventDefault();
    const email = $("loginEmail").value.trim();
    const senha = $("loginSenha").value;

    if (email.toLowerCase() === OWNER_LOGIN) {
      if (senha !== OWNER_SENHA) { mostrarErroLogin("E-mail ou senha incorretos", "Confira os dados e tente novamente."); return; }
      loginBtn.disabled = true;
      try {
        await entrarComoDono(auth, OWNER_LOGIN, OWNER_SENHA);   // login real no Firebase (as regras liberam os dados)
        sessionStorage.setItem("saquaos_owner", "1");
        window.location.href = "/saquaos7/index.html";
      } catch (error) {
        mostrarErroLogin("Não foi possível entrar", erroAmigavel(error));
        loginBtn.disabled = false;
      }
      return;
    }
    if (!email || !senha) { mostrarErroLogin("Preencha e-mail e senha", "Os dois campos são obrigatórios para entrar."); return; }

    loginBtn.disabled = true;
    try {
      sessionStorage.removeItem("saquaos_owner");
      const cred = await signInWithEmailAndPassword(auth, email, senha);
      await redirecionarPorRole(cred.user.uid);
    } catch (error) {
      if (ERROS_CREDENCIAL.includes(error.code)) mostrarErroLogin("E-mail ou senha incorretos", "Confira os dados e tente novamente.");
      else mostrarErroLogin("Não foi possível entrar", erroAmigavel(error));
      loginBtn.disabled = false;
    }
  };
  loginBtn.addEventListener("click", entrar);
  $("loginSenha").addEventListener("keydown", (e) => { if (e.key === "Enter") entrar(e); });
}

/* GOOGLE */
const btnGoogle = $("btnGoogle");
if (btnGoogle) {
  btnGoogle.addEventListener("click", async () => {
    // Na tela de cadastro vale o tipo escolhido; no login, contas novas viram cliente.
    const naTelaCadastro = !!$("btnCadastrar");
    const tipo = naTelaCadastro ? (document.body.dataset.tipo || "") : "cliente";
    if (naTelaCadastro && !tipo) { alert("Escolha o tipo de conta primeiro."); return; }

    let extra = {};
    if (tipo === "dev") {
      const r = lerDadosDev();
      if (r.erro) { alert(r.erro); return; }
      extra = r.dados;
    }

    try {
      const { user } = await signInWithPopup(auth, provider);
      const ref = doc(db, "usuarios", user.uid);
      const snap = await getDoc(ref);
      if (!snap.exists()) {
        if (naTelaCadastro) mostrarCarregando();
        await setDoc(ref, {
          nome: user.displayName, email: user.email, foto: user.photoURL, uid: user.uid,
          role: tipo === "dev" ? "dev" : "cliente", criadoEm: serverTimestamp(), ...extra
        });
        if (naTelaCadastro) { await concluirCadastro(tipo === "dev" ? "/dev/index.html" : "/inicio/inicio.html"); return; }
      }
      // Conta já existente mantém o tipo que ela já tinha.
      await redirecionarPorRole(user.uid);
    } catch (error) {
      esconderCarregando();
      alert(erroAmigavel(error));
    }
  });
}

/* CADASTRO */
const btnCadastrar = $("btnCadastrar");
if (btnCadastrar) {
  btnCadastrar.addEventListener("click", async (e) => {
    e.preventDefault();
    const tipo = document.body.dataset.tipo || "";
    if (!tipo) { alert("Escolha o tipo de conta primeiro."); return; }

    const nome = $("nome").value.trim(), email = $("email").value.trim();
    const telefone = $("telefone").value.trim(), nascimento = $("nascimento").value;
    const genero = $("genero").value, senha = $("senha").value;

    if (!nome || !email) { alert("Preencha nome e e-mail."); return; }
    if (senha.length < 6) { alert("A senha precisa ter pelo menos 6 caracteres."); return; }
    if (senha !== $("confirmarSenha").value) { alert("As senhas não coincidem!"); return; }

    let extra = {};
    if (tipo === "dev") {
      if (!telefone) { alert("Informe um telefone de contato."); return; }
      const r = lerDadosDev();
      if (r.erro) { alert(r.erro); return; }
      extra = r.dados;
    }

    btnCadastrar.disabled = true;
    mostrarCarregando();
    try {
      const { user } = await createUserWithEmailAndPassword(auth, email, senha);
      await setDoc(doc(db, "usuarios", user.uid), {
        nome, email, telefone, nascimento, genero, uid: user.uid,
        role: tipo === "dev" ? "dev" : "cliente", criadoEm: serverTimestamp(), ...extra
      });
      await concluirCadastro(tipo === "dev" ? "/dev/index.html" : "/inicio/inicio.html");
    } catch (error) {
      esconderCarregando();
      alert(erroAmigavel(error));
      btnCadastrar.disabled = false;
    }
  });
}
