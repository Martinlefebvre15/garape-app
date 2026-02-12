// public/js/auth.js
import { auth } from "../firebase-config.js";
import {
  signInWithEmailAndPassword,
  sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";

const email = document.getElementById("email");
const password = document.getElementById("password");
const error = document.getElementById("error");

document.getElementById("loginBtn").onclick = async () => {
  error.textContent = "";
  try {
    await signInWithEmailAndPassword(auth, email.value.trim(), password.value);
    window.location.href = "admin.html";
  } catch (err) {
    error.textContent = "Erreur : " + (err?.message || err);
  }
};

document.getElementById("resetBtn").onclick = async () => {
  error.textContent = "";
  const mail = email.value.trim();
  if (!mail) {
    error.textContent = "Entre ton email pour recevoir le lien de reset.";
    return;
  }
  try {
    await sendPasswordResetEmail(auth, mail);
    error.textContent = "Email de récupération envoyé ✅";
    error.style.color = "green";
  } catch (err) {
    error.style.color = "#c00";
    error.textContent = "Erreur : " + (err?.message || err);
  }
};
