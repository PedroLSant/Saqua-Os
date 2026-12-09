// Login real do dono no Firebase Auth (e-mail + senha).
// Na primeira vez a conta é criada automaticamente; depois só entra.
import {
  signInWithEmailAndPassword, createUserWithEmailAndPassword
} from "https://www.gstatic.com/firebasejs/10.8.0/firebase-auth.js";

export async function entrarComoDono(auth, email, senha) {
  try {
    return await signInWithEmailAndPassword(auth, email, senha);
  } catch (e) {
    if (e.code === "auth/user-not-found" || e.code === "auth/invalid-credential") {
      try { return await createUserWithEmailAndPassword(auth, email, senha); }
      catch (e2) {
        if (e2.code === "auth/email-already-in-use") throw e; // conta existe com outra senha
        throw e2;
      }
    }
    throw e;
  }
}
