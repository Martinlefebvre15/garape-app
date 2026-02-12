// /htdocs/garage-admin.js

// Import Firebase SDK (version modules)
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getStorage,
  ref,
  uploadString,
  listAll,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-storage.js";

// Configuration Firebase (celle qui marche déjà avec ton test Storage)
const firebaseConfig = {
  apiKey: "AIzaSyAGp7fnRK1o7XSY0vnMEzM-aU-dLAFrdb4",
  authDomain: "garage-app-2b21b.firebaseapp.com",
  projectId: "garage-app-2b21b",
  storageBucket: "garage-app-2b21b.firebasestorage.app",
  messagingSenderId: "511666148520",
  appId: "1:511666148520:web:673ebace7bd63962925e9d"
};

// Init Firebase
const app = initializeApp(firebaseConfig);
const storage = getStorage(app);

// =====================
// 1) IMEXSO
// =====================

// Références HTML IMEXSO
const btnImportImexso = document.getElementById("btn-import-imexso");
const importStatus = document.getElementById("import-status");
const btnListImexso = document.getElementById("btn-list-imexso");
const imexsoFilesList = document.getElementById("imexso-files-list");

// Script PHP IMEXSO sur ton serveur
const IMEXSO_LATEST_URL = "/imexso_latest.php";

// Importer le dernier CSV IMEXSO dans Storage
async function importLatestImexsoToFirebase() {
  importStatus.textContent = "Import IMEXSO en cours...";
  try {
    const response = await fetch(IMEXSO_LATEST_URL);
    if (!response.ok) {
      throw new Error("Erreur HTTP " + response.status);
    }

    const csvText = await response.text();
    if (!csvText || csvText.trim().length === 0) {
      throw new Error("Le fichier CSV IMEXSO est vide ou introuvable.");
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `imexso_${timestamp}.csv`;
    const fileRef = ref(storage, `flux_bruts/imexso/${filename}`);

    await uploadString(fileRef, csvText, "raw");

    importStatus.textContent = `Import IMEXSO terminé : ${filename}`;
  } catch (error) {
    console.error(error);
    importStatus.textContent = "Erreur IMEXSO : " + error.message;
  }
}

// Lister les fichiers IMEXSO stockés dans Storage
async function listImexsoFiles() {
  imexsoFilesList.innerHTML = "<li>Chargement...</li>";
  try {
    const dirRef = ref(storage, "flux_bruts/imexso");
    const res = await listAll(dirRef);

    if (res.items.length === 0) {
      imexsoFilesList.innerHTML = "<li>Aucun fichier IMEXSO.</li>";
      return;
    }

    imexsoFilesList.innerHTML = "";
    for (const itemRef of res.items) {
      const url = await getDownloadURL(itemRef);
      const li = document.createElement("li");
      li.innerHTML = `<a href="${url}" target="_blank">${itemRef.name}</a>`;
      imexsoFilesList.appendChild(li);
    }
  } catch (error) {
    console.error(error);
    imexsoFilesList.innerHTML = "<li>Erreur listing IMEXSO : " + error.message + "</li>";
  }
}

// =====================
// 2) ATB AUTO
// =====================

// Références HTML ATB
const btnImportAtb = document.getElementById("btn-import-atb");
const importAtbStatus = document.getElementById("import-atb-status");
const btnListAtb = document.getElementById("btn-list-atb");
const atbFilesList = document.getElementById("atb-files-list");

// Script PHP ATB sur ton serveur
const ATB_FETCH_URL = "/atb_fetch.php";

// Importer le flux ATB dans Storage
async function importAtbToFirebase() {
  importAtbStatus.textContent = "Import ATB en cours...";
  try {
    const response = await fetch(ATB_FETCH_URL);
    if (!response.ok) {
      throw new Error("Erreur HTTP " + response.status);
    }

    const xmlText = await response.text();
    if (!xmlText || xmlText.trim().length === 0) {
      throw new Error("Le flux ATB est vide ou introuvable.");
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `atb_${timestamp}.xml`;
    const fileRef = ref(storage, `flux_bruts/atb_auto/${filename}`);

    await uploadString(fileRef, xmlText, "raw");

    importAtbStatus.textContent = `Import ATB terminé : ${filename}`;
  } catch (error) {
    console.error(error);
    importAtbStatus.textContent = "Erreur ATB : " + error.message;
  }
}

// Lister les fichiers ATB stockés dans Storage
async function listAtbFiles() {
  atbFilesList.innerHTML = "<li>Chargement...</li>";
  try {
    const dirRef = ref(storage, "flux_bruts/atb_auto");
    const res = await listAll(dirRef);

    if (res.items.length === 0) {
      atbFilesList.innerHTML = "<li>Aucun fichier ATB.</li>";
      return;
    }

    atbFilesList.innerHTML = "";
    for (const itemRef of res.items) {
      const url = await getDownloadURL(itemRef);
      const li = document.createElement("li");
      li.innerHTML = `<a href="${url}" target="_blank">${itemRef.name}</a>`;
      atbFilesList.appendChild(li);
    }
  } catch (error) {
    console.error(error);
    atbFilesList.innerHTML = "<li>Erreur listing ATB : " + error.message + "</li>";
  }
}

// =====================
// 3) MC AUTOMOBILES (API publique)
// =====================

// Références HTML MC
const btnImportMc = document.getElementById("btn-import-mc");
const importMcStatus = document.getElementById("import-mc-status");
const btnListMc = document.getElementById("btn-list-mc");
const mcFilesList = document.getElementById("mc-files-list");

// Script PHP MC sur ton serveur
const MC_FETCH_URL = "/mc_fetch.php";

// Importer le flux MC dans Storage
async function importMcToFirebase() {
  importMcStatus.textContent = "Import MC en cours...";
  try {
    const response = await fetch(MC_FETCH_URL);
    if (!response.ok) {
      throw new Error("Erreur HTTP " + response.status);
    }

    const jsonText = await response.text();
    if (!jsonText || jsonText.trim().length === 0) {
      throw new Error("Le flux MC est vide ou introuvable.");
    }

    const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
    const filename = `mc_${timestamp}.json`;
    const fileRef = ref(storage, `flux_bruts/mc_automobiles/${filename}`);

    await uploadString(fileRef, jsonText, "raw");

    importMcStatus.textContent = `Import MC terminé : ${filename}`;
  } catch (error) {
    console.error(error);
    importMcStatus.textContent = "Erreur MC : " + error.message;
  }
}

// Lister les fichiers MC stockés dans Storage
async function listMcFiles() {
  mcFilesList.innerHTML = "<li>Chargement...</li>";
  try {
    const dirRef = ref(storage, "flux_bruts/mc_automobiles");
    const res = await listAll(dirRef);

    if (res.items.length === 0) {
      mcFilesList.innerHTML = "<li>Aucun fichier MC.</li>";
      return;
    }

    mcFilesList.innerHTML = "";
    for (const itemRef of res.items) {
      const url = await getDownloadURL(itemRef);
      const li = document.createElement("li");
      li.innerHTML = `<a href="${url}" target="_blank">${itemRef.name}</a>`;
      mcFilesList.appendChild(li);
    }
  } catch (error) {
    console.error(error);
    mcFilesList.innerHTML = "<li>Erreur listing MC : " + error.message + "</li>";
  }
}

// =====================
// 4) Écouteurs d'événements
// =====================

// IMEXSO
if (btnImportImexso) {
  btnImportImexso.addEventListener("click", importLatestImexsoToFirebase);
}
if (btnListImexso) {
  btnListImexso.addEventListener("click", listImexsoFiles);
}

// ATB
if (btnImportAtb) {
  btnImportAtb.addEventListener("click", importAtbToFirebase);
}
if (btnListAtb) {
  btnListAtb.addEventListener("click", listAtbFiles);
}

// MC
if (btnImportMc) {
  btnImportMc.addEventListener("click", importMcToFirebase);
}
if (btnListMc) {
  btnListMc.addEventListener("click", listMcFiles);
}
