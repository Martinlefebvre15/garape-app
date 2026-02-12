import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getStorage, ref, uploadString } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";

const firebaseConfig = {
  apiKey: "AIzaSyAGp7fnRK1o7XSY0vnMEzM-aU-dLAFrdb4",
  authDomain: "garage-app-2b21b.firebaseapp.com",
  projectId: "garage-app-2b21b",
  storageBucket: "garage-app-2b21b.firebasestorage.app",
  messagingSenderId: "511666148520",
  appId: "1:511666148520:web:673ebace7bd63962925e9d"
};

const app = initializeApp(firebaseConfig);
const storage = getStorage(app);

document.getElementById("test-storage").addEventListener("click", async () => {
  try {
    const fileRef = ref(storage, "test_from_firebase/test.txt");
    await uploadString(fileRef, "hello from firebase page");
    alert("✔ Upload réussi dans Firebase Storage !");
  } catch (error) {
    alert("❌ Erreur : " + error.message);
    console.error(error);
  }
});
