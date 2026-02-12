console.log("✅ display.js chargé");

import { db, storage } from "../firebase-config.js";
import {
  doc,
  getDoc,
  setDoc
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import {
  ref,
  getDownloadURL
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";

const container = document.getElementById("suppliers");
const COLLECTION = "display_suppliers";
const STORAGE_PATH = "vehicules_final.json";

// ------------------ Utils ------------------
function norm(s){
  return String(s ?? "").trim();
}

function normalizeDocId(name){
  return norm(name).replace(/\s+/g, "_").toUpperCase();
}

function getRawSource(v){
  return (
    v?.source ??
    v?.provider ??
    v?.fournisseur ??
    v?.vendor ??
    v?.feed ??
    v?.flux ??
    v?.stock_source ??
    v?.import_source ??
    ""
  );
}

// ------------------ Main ------------------
async function init(){
  container.innerHTML = "";

  // 1️⃣ Charger vehicules_final.json depuis Firebase Storage
  const fileRef = ref(storage, STORAGE_PATH);
  const url = await getDownloadURL(fileRef);
  const res = await fetch(url, { cache: "no-store" });
  const data = await res.json();

  const vehicules = Array.isArray(data?.vehicules) ? data.vehicules : [];

  // 2️⃣ Extraire fournisseurs uniques
  const suppliersMap = new Map();

  for (const v of vehicules){
    const raw = norm(getRawSource(v));
    if (!raw) continue;

    const docId = normalizeDocId(raw);
    if (!suppliersMap.has(docId)){
      suppliersMap.set(docId, raw);
    }
  }

  // 3️⃣ Créer / lire Firestore + UI
  for (const [docId, label] of suppliersMap.entries()){
    const refDoc = doc(db, COLLECTION, docId);
    const snap = await getDoc(refDoc);

    // crée le doc s’il n’existe pas
    if (!snap.exists()){
      await setDoc(refDoc, { visible: true });
    }

    const data = (await getDoc(refDoc)).data();

    // UI
    const wrapper = document.createElement("div");
    wrapper.className = "supplier-item";

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = data.visible !== false;

    checkbox.addEventListener("change", async () => {
      await setDoc(refDoc, { visible: checkbox.checked }, { merge: true });
    });

    const labelEl = document.createElement("label");
    labelEl.textContent = label;

    wrapper.appendChild(checkbox);
    wrapper.appendChild(labelEl);
    container.appendChild(wrapper);
  }

  if (!suppliersMap.size){
    container.innerHTML = "<p>Aucun fournisseur détecté.</p>";
  }
}

init().catch(err => {
  console.error("❌ Erreur display.js :", err);
  container.innerHTML =
    "<p style='color:red'>Erreur de chargement des fournisseurs</p>";
});
