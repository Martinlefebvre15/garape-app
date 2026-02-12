// public/js/firebase-config-client.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-app.js";
import { getStorage } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";
import { getFirestore } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyAGp7fnRK1o7XSY0vnMEzM-aU-dLAFrdb4",
  authDomain: "garage-app-2b21b.firebaseapp.com",
  projectId: "garage-app-2b21b",
  storageBucket: "garage-app-2b21b.firebasestorage.app",
  messagingSenderId: "511666148520",
  appId: "1:511666148520:web:673ebace7bd63962925e9d"
};

const app = initializeApp(firebaseConfig);

export const storage = getStorage(app);
export const db = getFirestore(app);
