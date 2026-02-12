// public/js/vehicule-client.js
import { storage, db } from "./firebase-config-client.js";
import { ref, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";
import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";



const TVA_IMEXO = 0.20;


const STORAGE_PATH = "vehicules_final.json";

const params = new URLSearchParams(window.location.search);
const id = params.get("id");
const back = params.get("back");

const $ = (id) => document.getElementById(id);

const backLink   = $("backLink");
const titleEl    = $("title");
const subtitleEl = $("subtitle");

// (optionnel) ligne de référence sous le sous-titre
const refLine = $("refLine");

const mainPhoto = $("mainPhoto");
const thumbsEl  = $("thumbs");
const prevBtn   = $("prevBtn");
const nextBtn   = $("nextBtn");

const chipsEl   = $("chips");
const detailsEl = $("details");

const eqSerie   = $("eqSerie");
const eqOptions = $("eqOptions");
const eqAbsents = $("eqAbsents");

if (back && backLink) {
  backLink.href = decodeURIComponent(back);
}



// ------------------ Utils ------------------
function norm(s){ return String(s ?? "").trim(); }
function isObj(x){ return x && typeof x === "object" && !Array.isArray(x); }

function toNum(v){
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const n = Number(String(v).replace(/\s/g,"").replace(",",".")); 
  return Number.isFinite(n) ? n : null;
}
function fmtNum(v){
  const n = toNum(v);
  return n === null ? "" : n.toLocaleString("fr-FR");
}

function chip(label, value){
  const val = norm(value);
  if (!val) return "";
  return `<span class="chip"><strong>${label}:</strong> ${val}</span>`;
}

function kv(label, value){
  const val = norm(value);
  if (!val) return "";
  return `
    <div class="kv">
      <div class="k">${label}</div>
      <div class="v">${val}</div>
    </div>
  `;
}

// ✅ Référence “quel que soit le flux”
function getVehiculeRef(v){
  return (
    norm(v?.reference) ||
    norm(v?.ref) ||
    norm(v?.code) ||
    norm(v?.stock_id) ||
    norm(v?.vehicle_id) ||
    norm(v?.raw?.vehicle_id) ||
    norm(v?.id) ||
    ""
  );
}

// ✅ Supprime champs d'origine / fournisseur
function stripOriginFields(v){
  if (!v || typeof v !== "object") return;

  delete v.source;
  delete v.provider;
  delete v.fournisseur;
  delete v.vendor;
  delete v.feed;
  delete v.flux;
  delete v.stock_source;
  delete v.import_source;

  delete v.origine;
  delete v.origin;
  delete v.provenance;

  delete v.pays_origine;
  delete v.paysOrigine;
  delete v.country_origin;
  delete v.countryOrigin;
  delete v.countryOfOrigin;
  delete v.origine_pays;
  delete v.origin_country;
  delete v.originCountry;
}

// ------------------ Auto-Gestion + 0km ------------------
function normalizeKey(s){
  return norm(s).toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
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

// 🔒 Vérifie si le fournisseur est visible côté client (config admin)
async function isSupplierVisible(v){
  const source = norm(getRawSource(v));
  if (!source) return true; // sécurité

  const docId = source.replace(/\s+/g, "_").toUpperCase();
  const refDoc = doc(db, "display_suppliers", docId);
  const snap = await getDoc(refDoc);

  if (!snap.exists()) return true; // pas configuré = visible
  return snap.data().visible !== false;
}


function isAutoGestion(v){
  const k = normalizeKey(getRawSource(v));
  return k.includes("autogestion") || (k.includes("auto") && k.includes("gestion"));
}

// ===================
// MARGES – LOGIQUE IDENTIQUE ADMIN
// ===================

const MARGES_BY_TYPE = new Map();




function getSourceKey(v){
  const raw = norm(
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

  return raw
    .toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}



function getBasePrice(v){
  const base = (v?.prix_original ?? v?.prix ?? null);
  if (base === null) return null;

  const sourceKey = getSourceKey(v);

  // 🔥 TVA française pour IMEXO
  if (sourceKey.includes("imexso")) {
    return Math.round(base * (1 + TVA_IMEXO));
  }

  return base;
}


function getEffectivePrice(v){
  return v?._price_with_margin ?? getBasePrice(v);
}

function isZeroKm(v){
  const km = toNum(v?.kilometrage);
  return km !== null && km <= 50;
}

function normalizeMargeDoc(data){
  if (!data) return { occasion: null, neuf: null };

  if (data.occasion || data.neuf){
    return {
      occasion: data.occasion?.value != null ? data.occasion : null,
      neuf: data.neuf?.value != null ? data.neuf : null
    };
  }

  if (data.type && data.value != null){
    return { occasion: data, neuf: null };
  }

  return { occasion: null, neuf: null };
}

async function loadMargesFromFirestore(){
  MARGES_BY_TYPE.clear();

  const snap = await getDocs(collection(db, "marges_types"));
  snap.forEach(docSnap => {
    const key = docSnap.id.trim();

    MARGES_BY_TYPE.set(key, normalizeMargeDoc(docSnap.data()));
  });

  console.log("✅ Marges client chargées :", MARGES_BY_TYPE);
}


// 🔥 Charge UNIQUEMENT la marge manuelle du véhicule courant
async function loadMargeManuelleVehicule(vehiculeId){
  if (!vehiculeId) return null;

  try {
    const snap = await getDoc(doc(db, "vehicules", String(vehiculeId)));
    if (!snap.exists()) return null;

    return snap.data()?.marge_manuelle ?? null;
  } catch (e) {
    console.warn("Marge manuelle non accessible côté client", e);
    return null;
  }
}


function applyMarginToVehicule(v){

  const base = toNum(getBasePrice(v));
  if (base === null){
    v._price_with_margin = null;
    return;
  }

  // -------------------------------------------------
  // 🔒 Auto-Gestion : jamais de marge
  // -------------------------------------------------
  if (isAutoGestion(v)){
    v._price_with_margin = base;
    return;
  }

  // -------------------------------------------------
  // 🟠 PRIORITÉ ABSOLUE : marge manuelle Firestore
  // -------------------------------------------------
  const manual = v._marge_manuelle;

  if (manual?.valeur !== undefined){
    const val  = toNum(manual.valeur);
    const type = manual.type;

    if (val !== null && type){
      let out = base;
      if (type === "percent") out = Math.round(base * (1 + val / 100));
      if (type === "fixe" || type === "fixed") out = Math.round(base + val);

      v._price_with_margin = out;
      return; // ⛔ stop : pas de marge carrosserie
    }
  }

  // -------------------------------------------------
  // 🟡 Marge globale par carrosserie (logique existante)
  // -------------------------------------------------
  const carKey = norm(v?.carrosserie) || "sans carrosserie";
  const mDoc = MARGES_BY_TYPE.get(carKey);

  if (!mDoc){
    v._price_with_margin = base;
    return;
  }

  const target = isZeroKm(v) ? "neuf" : "occasion";
  const other  = target === "neuf" ? "occasion" : "neuf";

  const m = mDoc[target] || mDoc[other];
  if (!m || m.value == null){
    v._price_with_margin = base;
    return;
  }

  v._price_with_margin =
    m.type === "percent"
      ? Math.round(base * (1 + m.value / 100))
      : Math.round(base + m.value);
}








// ------------------ Equipements ------------------

// (string OU objet {intitule} OU autres)
function equipLabel(it){
  if (it === null || it === undefined) return "";
  if (typeof it === "string") return norm(it);
  if (isObj(it)) return norm(it.intitule || it.label || it.nom || it.value || "");
  return norm(String(it));
}

// Convertit un gros texte d'équipements en liste (fallback)
function splitEquipementsString(str){
  const s = norm(str);
  if (!s) return [];
  // séparateurs fréquents
  return s
    .split(/[,;|\n\r]+/g)
    .map(x => x.trim())
    .filter(Boolean);
}

// ✅ source équipements série “smart” (Auto-Gestion + autres flux)
function getEquipementsSerieAny(v){
  // format normalisé (objets ou strings)
  if (Array.isArray(v?.equipements_serie) && v.equipements_serie.length) return v.equipements_serie;

  // ✅ Auto-Gestion : raw.equipments (tableau de strings)
  if (Array.isArray(v?.raw?.equipments) && v.raw.equipments.length) return v.raw.equipments;

  // certains flux : equipements en texte
  if (typeof v?.equipements === "string" && v.equipements.trim()) return splitEquipementsString(v.equipements);

  // d’autres variantes possibles (au cas où)
  if (Array.isArray(v?.equipments) && v.equipments.length) return v.equipments;

  return [];
}

function fillEquipList(ul, arr){
  if (!ul) return;

  ul.innerHTML = "";
  const list = Array.isArray(arr) ? arr : [];
  const clean = list.map(equipLabel).filter(Boolean);

  if (!clean.length){
    ul.innerHTML = "<li>-</li>";
    return;
  }

  for (const txt of clean){
    const li = document.createElement("li");
    li.textContent = txt;
    ul.appendChild(li);
  }
}

let currentVehicule = null;
// ------------------ Galerie ------------------

// 🔄 Correction orientation images (Auto Gestion uniquement)
// 🔄 Correction orientation image – cas spécifique Auto Gestion
function fixImageOrientation(img){
  if (!img || !currentVehicule) return;

  // 🎯 Correction ciblée APRILIA SR GT 125
  const ref = getVehiculeRef(currentVehicule);

  if (ref === "2170005"){
    img.style.transform = "rotate(-90deg)";
    img.style.transformOrigin = "center center";
    img.style.objectFit = "contain";
  }
}




let photos = [];
let idx = 0;

function renderPhoto(){
  if (!mainPhoto) return;

  // reset rotation
  mainPhoto.style.transform = "";

  mainPhoto.src = photos[idx] || "";
  fixImageOrientation(mainPhoto);

  if (thumbsEl){
    [...thumbsEl.querySelectorAll("img")].forEach((img, i) => {
      img.classList.toggle("active", i === idx);
    });
  }
}


// ===================
// Navigation galerie (prev / next)
// ===================
if (prevBtn && nextBtn){
  prevBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!photos.length) return;

    idx = (idx - 1 + photos.length) % photos.length;
    renderPhoto();
  });

  nextBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (!photos.length) return;

    idx = (idx + 1) % photos.length;
    renderPhoto();
  });
}



function buildThumbs(){
  if (!thumbsEl) return;

  thumbsEl.innerHTML = "";

  const ref = currentVehicule ? getVehiculeRef(currentVehicule) : "";

  photos.forEach((src, i) => {

    // wrapper
    const wrap = document.createElement("div");
    wrap.className = "thumb-wrap" + (i === 0 ? " active" : "");

    const img = document.createElement("img");
    img.src = src;

    // 🎯 correction ciblée
    if (ref === "2170005"){
      wrap.classList.add("rotated");
    }

    img.onclick = () => {
      idx = i;
      renderPhoto();
    };

    wrap.appendChild(img);
    thumbsEl.appendChild(wrap);
  });
}






// ------------------ Load ------------------
async function loadOne(){
  try{
    // 1️⃣ Charger le JSON
    const fileRef = ref(storage, STORAGE_PATH);
    const url = await getDownloadURL(fileRef);
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json();

    const vehicules = Array.isArray(data?.vehicules) ? data.vehicules : [];
    const v = vehicules.find(x => String(x?.id) === String(id));

    // 2️⃣ Sécurité visibilité fournisseur
    if (!v || !(await isSupplierVisible(v))){
      titleEl.textContent = "Véhicule indisponible";
      subtitleEl.textContent = "Ce véhicule n’est pas visible actuellement.";
      return;
    }

    currentVehicule = v;
    


    await loadMargesFromFirestore();
    v._marge_manuelle = await loadMargeManuelleVehicule(v.id);
    applyMarginToVehicule(v);


    // 4️⃣ PRIX FINAL → UNE SEULE SOURCE
    const finalPrice = getEffectivePrice(v);

    console.log("✅ PRICE CHECK FICHE", {
      vehicule: `${v.marque} ${v.modele}`,
      base: getBasePrice(v),
      with_margin: v._price_with_margin,
      final: finalPrice
    });

    // 5️⃣ Nettoyage champs inutiles
    stripOriginFields(v);

    // 6️⃣ Titres
    const refTxt = getVehiculeRef(v);

    titleEl.textContent = `${norm(v.marque)} ${norm(v.modele)}`.trim();
    subtitleEl.textContent = [
      norm(v.finition),
      norm(v.energie),
      norm(v.boite_de_vitesse)
    ].filter(Boolean).join(" • ");

    if (refLine){
      refLine.innerHTML = refTxt ? `Réf : <strong>${refTxt}</strong>` : "";
    }

    // 7️⃣ Photos
    const pMain  = Array.isArray(v.photos) ? v.photos.filter(Boolean) : [];
    const pFrais = Array.isArray(v.photos_frais) ? v.photos_frais.filter(Boolean) : [];
    photos = [...pMain, ...pFrais];

    if (!photos.length){
      mainPhoto.style.display = "none";
      prevBtn.style.display = "none";
      nextBtn.style.display = "none";
      thumbsEl.innerHTML = "<div style='color:#666'>Aucune photo</div>";
    } else {
      idx = 0;
      buildThumbs();
      renderPhoto();
    }

    // 8️⃣ Résumé
    chipsEl.innerHTML = [
      refTxt ? chip("Réf", refTxt) : "",
      chip("Prix", finalPrice !== null ? `${fmtNum(finalPrice)} €` : ""),
      chip("Km", v.kilometrage !== undefined ? `${fmtNum(v.kilometrage)} km` : ""),
      chip("Énergie", v.energie),
      chip("Boîte", v.boite_de_vitesse),
      chip("Carrosserie", v.carrosserie),
      chip("Finition", v.finition),
      chip("Date MEC", v.date_mec),
    ].filter(Boolean).join("");

    // 9️⃣ Détails
    detailsEl.innerHTML = [
      refTxt ? kv("Référence", refTxt) : "",
      kv("Marque", v.marque),
      kv("Modèle", v.modele),
      kv("Version", v.modele_version),
      kv("Finition", v.finition),
      kv("Énergie", v.energie),
      kv("Boîte", v.boite_de_vitesse),
      kv("Carrosserie", v.carrosserie),
      kv("Date MEC", v.date_mec),
      kv("Kilométrage", v.kilometrage ? `${fmtNum(v.kilometrage)} km` : ""),
      kv("Prix", finalPrice !== null ? `${fmtNum(finalPrice)} €` : "")
    ].filter(Boolean).join("");

    // 🔟 Équipements
    fillEquipList(eqSerie, getEquipementsSerieAny(v));
    fillEquipList(eqOptions, v.equipements_options);
    fillEquipList(eqAbsents, v.equipements_absents);

  } catch(err){
    console.error(err);
    titleEl.textContent = "Erreur";
    subtitleEl.textContent = "Impossible de charger (voir console).";
  }


  // 🔗 Synchronise l'URL Wix avec le véhicule affiché
if (window.parent !== window) {
  window.parent.postMessage(
    {
      type: "GARAGE_NAV",
      page: "vehicule",
      id: id
    },
    "*"
  );
}




// ===================
// Bouton copier lien (COMPATIBLE IFRAME WIX)
// ===================
const copyBtn = document.getElementById("copyLinkBtn");

if (copyBtn && id){
  copyBtn.addEventListener("click", (e) => {
    e.stopPropagation();

    const shareUrl = `https://garage-app-2b21b.web.app/vehicule-client.html?id=${encodeURIComponent(id)}`;

    copyVehicleLink(shareUrl);

    copyBtn.classList.add("copied");
    setTimeout(() => copyBtn.classList.remove("copied"), 1500);
  });
}

// 🔒 Copie iframe-safe (fallback automatique)
function copyVehicleLink(url){
  // tentative moderne
  if (navigator.clipboard && window.isSecureContext){
    navigator.clipboard.writeText(url)
      .catch(() => fallbackCopy(url));
  } else {
    fallbackCopy(url);
  }
}

function fallbackCopy(url){
  const input = document.createElement("input");
  input.value = url;
  document.body.appendChild(input);
  input.select();
  input.setSelectionRange(0, 99999);

  try{
    document.execCommand("copy");
  } catch(e){
    console.warn("Copie bloquée iframe", e);
  }

  document.body.removeChild(input);
}







}

loadOne();