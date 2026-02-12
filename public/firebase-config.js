// public/firebase-config.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

export const firebaseConfig = {
  apiKey: "AIzaSyAGp7fnRK1o7XSY0vnMEzM-aU-dLAFrdb4",
  authDomain: "garage-app-2b21b.firebaseapp.com",
  projectId: "garage-app-2b21b",
  storageBucket: "garage-app-2b21b.firebasestorage.app",
  messagingSenderId: "511666148520",
  appId: "1:511666148520:web:673ebace7bd63962925e9d"
};

export const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const storage = getStorage(app);
export const db = getFirestore(app);
