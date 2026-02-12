// public/app.js
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import { getStorage, ref, uploadString, listAll, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";
import { firebaseConfig } from "./firebase-config.js";

// 1) Init Firebase
const app = initializeApp(firebaseConfig);
const storage = getStorage(app);

// 2) HTML
const btnImportImexso = document.getElementById("btn-import-imexso");
const importStatus = document.getElementById("import-status");
const btnListImexso = document.getElementById("btn-list-imexso");
const imexsoFilesList = document.getElementById("imexso-files-list");

// Script PHP sur InfinityFree
const IMEXSO_LATEST_URL = "https://app-garage.lovestoblog.com/imexso_latest.php";

// 3) Importer le dernier CSV IMEXSO dans Storage
async function importLatestImexsoToFirebase() {
  importStatus.textContent = "Import en cours...";
  try {
    const response = await fetch(IMEXSO_LATEST_URL);
    if (!response.ok) {
      throw new Error("Erreur HTTP " + response.status);
    }

    const csvText = await response.text();
    if (!csvText || csvText.trim().length === 0) {
      throw new Error("Le fichier CSV est vide ou introuvable.");
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `imexso_${timestamp}.csv`;

    const fileRef = ref(storage, `flux_bruts/imexso/${filename}`);
    await uploadString(fileRef, csvText, "raw");

    importStatus.textContent = `Import terminé : ${filename}`;
  } catch (err) {
    console.error(err);
    importStatus.textContent = "Erreur : " + err.message;
  }
}

// 4) Lister les fichiers IMEXSO stockés dans Storage
async function listImexsoFiles() {
  imexsoFilesList.innerHTML = "<li>Chargement...</li>";
  try {
    const dirRef = ref(storage, "flux_bruts/imexso");
    const res = await listAll(dirRef);

    if (res.items.length === 0) {
      imexsoFilesList.innerHTML = "<li>Aucun fichier trouvé.</li>";
      return;
    }

    imexsoFilesList.innerHTML = "";
    for (const itemRef of res.items) {
      const url = await getDownloadURL(itemRef);
      const li = document.createElement("li");
      li.innerHTML = `<a href="${url}" target="_blank">${itemRef.name}</a>`;
      imexsoFilesList.appendChild(li);
    }
  } catch (err) {
    console.error(err);
    imexsoFilesList.innerHTML = "<li>Erreur : " + err.message + "</li>";
  }
}

btnImportImexso.addEventListener("click", importLatestImexsoToFirebase);
btnListImexso.addEventListener("click", listImexsoFiles);
