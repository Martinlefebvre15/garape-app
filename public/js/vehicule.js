// public/js/vehicule.js
import { auth, storage, db } from "../firebase-config.js";
import { onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-auth.js";
import { ref, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";
import {
  doc,
  getDoc,
  setDoc,
  deleteField
} from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";





const STORAGE_PATH = "vehicules_final.json";

onAuthStateChanged(auth, user => {
  if (!user) window.location.href = "index.html";
});

const params = new URLSearchParams(window.location.search);
const id = params.get("id");
const back = params.get("back");

function $(id){
  return document.getElementById(id);
}

const margeManuelleValeur  = $("margeManuelleValeur");
const margeManuelleType   = $("margeManuelleType");
const saveMargeManuelle   = $("saveMargeManuelle");
const removeMargeManuelle = $("removeMargeManuelle");
const margeStatus         = $("margeStatus");

const backLink   = $("backLink");
const titleEl    = $("title");
const subtitleEl = $("subtitle");

const mainPhoto = $("mainPhoto");
const thumbsEl  = $("thumbs");
const prevBtn   = $("prevBtn");
const nextBtn   = $("nextBtn");

const chipsEl   = $("chips");
const detailsEl = $("details");

const eqSerie   = $("eqSerie");
const eqOptions = $("eqOptions");
const eqAbsents = $("eqAbsents");

const toggleRaw = $("toggleRaw");
const rawEl     = $("raw");

if (back && backLink) backLink.href = back;

function norm(s){ return String(s ?? "").trim(); }

// ✅ NORMALISATION CARROSSERIE (identique admin.js)
function getCarrosserieKey(v){
  const raw = norm(v?.carrosserie);
  return raw ? raw.toLowerCase() : "sans carrosserie";
}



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

// ✅ NEW: récupère une référence “quel que soit le flux”
function getVehiculeRef(v){
  return (
    norm(v?.reference) ||
    norm(v?.ref) ||
    norm(v?.code) ||
    norm(v?.stock_id) ||
    norm(v?.vehicle_id) ||
    norm(v?.id) ||
    ""
  );
}

// équipements (string OU objet {intitule})
function equipLabel(it){
  if (it === null || it === undefined) return "";
  if (typeof it === "string") return it;
  if (isObj(it)) return norm(it.intitule || it.label || it.nom || it.value || "");
  return String(it);
}

function normalizeEquipArray(val){
  // array => ok
  if (Array.isArray(val)) return val;

  // string => split intelligent (rare mais possible selon flux)
  if (typeof val === "string"){
    const s = val.trim();
    if (!s) return [];
    // split par lignes / ; / , si c'est une grosse liste
    const parts = s.split(/\r?\n|;|,(?!\d)/g).map(x => x.trim()).filter(Boolean);
    return parts.length ? parts : [s];
  }

  // objet => parfois {list:[...]} etc
  if (isObj(val)){
    if (Array.isArray(val.list)) return val.list;
    if (Array.isArray(val.items)) return val.items;
  }

  return [];
}

function fillEquipList(ul, arr){
  ul.innerHTML = "";
  const list = normalizeEquipArray(arr);
  const clean = list.map(equipLabel).map(norm).filter(Boolean);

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

// ✅ NEW: fallback équipements (Auto-Gestion = equipments)
// On garde la priorité aux champs normalisés, mais si vides => fallback.
function getEquipments(v){
  const serie   = normalizeEquipArray(v?.equipements_serie);
  const options = normalizeEquipArray(v?.equipements_options);
  const absents = normalizeEquipArray(v?.equipements_absents);

  const hasAny =
    (serie && serie.length) ||
    (options && options.length) ||
    (absents && absents.length);

  if (hasAny){
    return { serie, options, absents };
  }

  // ---- FALLBACKS fournisseurs ----
  // Auto-Gestion (souvent)
  const ag = normalizeEquipArray(v?.equipments);
  if (ag.length){
    return { serie: ag, options: [], absents: [] };
  }

  // autres noms possibles (selon flux)
  const eq1 = normalizeEquipArray(v?.equipements);
  if (eq1.length){
    return { serie: eq1, options: [], absents: [] };
  }

  const opt1 = normalizeEquipArray(v?.options);
  const ser1 = normalizeEquipArray(v?.serie);
  if (ser1.length || opt1.length){
    return { serie: ser1, options: opt1, absents: [] };
  }

  // parfois dans un champ générique
  const eq2 = normalizeEquipArray(v?.equipement || v?.equipment);
  if (eq2.length){
    return { serie: eq2, options: [], absents: [] };
  }

  return { serie: [], options: [], absents: [] };
}

// expertise_details -> tableau kv (ignore vides)
function renderObjectAsTable(obj){
  if (!isObj(obj)) return "";
  const entries = Object.entries(obj)
    .map(([k,v]) => [norm(k), norm(v)])
    .filter(([k,v]) => k && v);

  if (!entries.length) return "";
  return entries.map(([k,v]) => kv(k, v)).join("");
}

// ------------------ fournisseur Auto-Gestion ------------------
function normalizeKey(s){
  return norm(s).toLowerCase()
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}
function isAutoGestion(v){
  const k = normalizeKey(v?.source ?? v?.provider ?? v?.fournisseur ?? "");
  return k.includes("autogestion") || (k.includes("auto") && k.includes("gestion"));
}
function isZeroKm(v){
  const km = toNum(v?.kilometrage);
  if (km === null) return false;
  return km <= 50;
}

// ------------------ marges ------------------
function normalizeMargeDoc(data){
  if (!data) return { occasion: null, neuf: null };

  if (data.occasion || data.neuf){
    const occ = data.occasion && data.occasion.type ? { type: data.occasion.type, value: toNum(data.occasion.value) } : null;
    const neuf = data.neuf && data.neuf.type ? { type: data.neuf.type, value: toNum(data.neuf.value) } : null;

    return {
      occasion: (occ && occ.value !== null) ? occ : null,
      neuf: (neuf && neuf.value !== null) ? neuf : null
    };
  }

  if (data.type && data.value !== undefined){
    const val = toNum(data.value);
    return { occasion: (val !== null ? { type: data.type, value: val } : null), neuf: null };
  }

  return { occasion: null, neuf: null };
}

// ✅ calc prix base + marge (Firestore) + règle Auto-Gestion
async function computePriceWithMargin(v){

  // -------------------------------
  // BASE
  // -------------------------------
  const base = toNum(v?.prix_final ?? v?.prix_original ?? v?.prix);
  if (base === null){
    return { base: null, final: null, margin: null, label: "" };
  }

  // -------------------------------
  // 🔒 Auto-Gestion : jamais de marge
  // -------------------------------
  if (isAutoGestion(v)){
    return {
      base,
      final: base,
      margin: null,
      label: "Auto-Gestion : pas de marge"
    };
  }

  // -------------------------------
  // 🟠 PRIORITÉ ABSOLUE :
  // Marge manuelle par véhicule
  // -------------------------------
  if (v?.marge_manuelle?.valeur){
    const val  = toNum(v.marge_manuelle.valeur);
    const type = v.marge_manuelle.type;

    if (val === null || !type){
      return { base, final: base, margin: null, label: "" };
    }

    const final =
      type === "percent"
        ? Math.round(base * (1 + val / 100))
        : Math.round(base + val);

    return {
      base,
      final,
      margin: { type, value: val },
      label: "Marge spécifique"
    };
  }

  // -------------------------------
  // Marge globale par type
  // -------------------------------
  // -------------------------------
// 🟡 Marge globale par carrosserie
// (avec fallback "sans carrosserie")
// -------------------------------
const carKey = getCarrosserieKey(v);

const snap = await getDoc(doc(db, "marges_types", carKey));
if (!snap.exists()){
  return { base, final: base, margin: null, label: "" };
}

  if (!snap.exists()){
    return { base, final: base, margin: null, label: "" };
  }

  const data = normalizeMargeDoc(snap.data());

  const target = isZeroKm(v) ? "neuf" : "occasion";
  const other  = target === "neuf" ? "occasion" : "neuf";

  let m = data[target] || null;
  let usedLabel = (target === "neuf") ? "0 km" : "Occasion";

  if (!m && data[other]){
    m = data[other];
    usedLabel = (other === "neuf") ? "0 km" : "Occasion";
  }

  if (!m || !m.type || toNum(m.value) === null){
    return { base, final: base, margin: null, label: "" };
  }

  const val = toNum(m.value);
  const final =
    m.type === "percent"
      ? Math.round(base * (1 + val / 100))
      : Math.round(base + val);

  return {
    base,
    final,
    margin: { type: m.type, value: val },
    label: usedLabel
  };
}


// Galerie
let photos = [];
let idx = 0;

function renderPhoto(){
  mainPhoto.src = photos[idx] || "";
  [...thumbsEl.querySelectorAll("img")].forEach((img, i) => {
    img.classList.toggle("active", i === idx);
  });
}
function buildThumbs(){
  thumbsEl.innerHTML = "";
  photos.forEach((src, i) => {
    const img = document.createElement("img");
    img.src = src;
    img.className = "thumb" + (i === 0 ? " active" : "");
    img.onclick = () => { idx = i; renderPhoto(); };
    thumbsEl.appendChild(img);
  });
}

prevBtn.onclick = () => { if (!photos.length) return; idx = (idx - 1 + photos.length) % photos.length; renderPhoto(); };
nextBtn.onclick = () => { if (!photos.length) return; idx = (idx + 1) % photos.length; renderPhoto(); };

toggleRaw.onclick = () => {
  const visible = rawEl.style.display !== "none";
  rawEl.style.display = visible ? "none" : "block";
  toggleRaw.textContent = visible ? "Afficher" : "Masquer";
};

async function loadOne(){
  try{
    const fileRef = ref(storage, STORAGE_PATH);
    const url = await getDownloadURL(fileRef);
    const res = await fetch(url, { cache: "no-store" });
    const data = await res.json();

    const vehicules = Array.isArray(data?.vehicules) ? data.vehicules : [];
    const v = vehicules.find(x => String(x?.id) === String(id));

    // ❌ véhicule introuvable
    if (!v){
      titleEl.textContent = "Véhicule non trouvé";
      subtitleEl.textContent = "ID invalide ou véhicule absent du fichier.";
      return;
    }

    // -------------------------------------------------
    // 🔁 FUSION RÈGLES FIRESTORE (COMME MARGES CARROSSERIE)
    // -------------------------------------------------
    const vehiculeSnap = await getDoc(doc(db, "vehicules", id));
    if (vehiculeSnap.exists()) {
      const rules = vehiculeSnap.data();

      if (rules?.marge_manuelle) {
        v.marge_manuelle = rules.marge_manuelle;
      }
    }

    // 🎯 UI marge manuelle
    if (v.marge_manuelle) {
      margeManuelleValeur.value = v.marge_manuelle.valeur;
      margeManuelleType.value  = v.marge_manuelle.type;
      margeStatus.textContent  = "🟠 Marge spécifique active (prioritaire)";
    } else {
      margeManuelleValeur.value = "";
      margeManuelleType.value  = "fixe";
      margeStatus.textContent  = "⚪ Aucune marge spécifique (marge globale appliquée)";
    }

    // -------------------------------------------------
    // TITRES
    // -------------------------------------------------
    const refTxt = getVehiculeRef(v);

    titleEl.textContent = `${norm(v.marque)} ${norm(v.modele)}`.trim();
    subtitleEl.textContent = [
      norm(v.source),
      refTxt ? `Réf: ${refTxt}` : "",
      norm(v.immat)
    ].filter(Boolean).join(" • ");

    // -------------------------------------------------
    // PHOTOS
    // -------------------------------------------------
    const pMain = Array.isArray(v.photos) ? v.photos.filter(Boolean) : [];
    const pFrais = Array.isArray(v.photos_frais) ? v.photos_frais.filter(Boolean) : [];
    photos = [...pMain, ...pFrais];

    if (!photos.length){
      mainPhoto.style.display = "none";
      prevBtn.style.display = "none";
      nextBtn.style.display = "none";
      thumbsEl.innerHTML = "<div style='color:#666'>Aucune photo</div>";
    } else {
      mainPhoto.style.display = "";
      prevBtn.style.display = "";
      nextBtn.style.display = "";
      idx = 0;
      buildThumbs();
      renderPhoto();
    }

    // -------------------------------------------------
    // PRIX + MARGES
    // -------------------------------------------------
    const priceObj = await computePriceWithMargin(v);
    const base = priceObj.base;
    const final = priceObj.final;

    const expertiseLink = norm(v.expertise);

    chipsEl.innerHTML = [
      refTxt ? chip("Réf", refTxt) : "",
      chip("Prix avec marge", final !== null ? `${fmtNum(final)} €` : ""),
      priceObj.margin ? chip("Prix base", base !== null ? `${fmtNum(base)} €` : "") : "",
      priceObj.margin
        ? chip(
            "Marge",
            `${priceObj.label ? `${priceObj.label} ` : ""}${
              priceObj.margin.type === "percent"
                ? `+${priceObj.margin.value}%`
                : `+${fmtNum(priceObj.margin.value)} €`
            }`
          )
        : "",
      (!priceObj.margin && priceObj.label) ? chip("Marge", priceObj.label) : "",

      chip("Km", v.kilometrage !== undefined ? `${fmtNum(v.kilometrage)} km` : ""),
      chip("Énergie", v.energie),
      chip("Boîte", v.boite_de_vitesse),
      chip("Carrosserie", v.carrosserie),
      chip("Finition", v.finition),
      chip("Date MEC", v.date_mec),
      chip("Arrivée parc", v.date_entree_parc || v.date_arrivee_prevue),
      chip("Emplacement", v.emplacement || v.localisation),
    ].filter(Boolean).join("");

    // -------------------------------------------------
    // DÉTAILS
    // -------------------------------------------------
    const detailsGeneral = [
      kv("Source", v.source),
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

      kv("Prix (avec marge)", final !== null ? `${fmtNum(final)} €` : ""),
      kv("Prix base", base !== null ? `${fmtNum(base)} €` : ""),
      priceObj.margin
        ? kv(
            "Marge appliquée",
            `${priceObj.label ? `${priceObj.label} ` : ""}${
              priceObj.margin.type === "percent"
                ? `+${priceObj.margin.value}%`
                : `+${fmtNum(priceObj.margin.value)} €`
            }`
          )
        : "",
      (!priceObj.margin && priceObj.label) ? kv("Marge", priceObj.label) : "",

      kv("Valeur neuve", v.valeur_neuve ? `${fmtNum(v.valeur_neuve)} €` : ""),
      kv("VIN", v.vin),
      kv("Immat", v.immat),
      kv("ID", v.id),
    ].join("");

    const expertiseBlock = expertiseLink
      ? `<div style="margin-top:14px;">
           ${kv(
             "Expertise (lien)",
             `<a href="${expertiseLink}" target="_blank" rel="noopener noreferrer">${expertiseLink}</a>`
           )}
         </div>`
      : "";

    const expertiseDetailsBlock = v.expertise_details
      ? `<div style="margin-top:14px;">
           <div style="font-weight:700;margin-bottom:8px;">Détails expertise</div>
           ${renderObjectAsTable(v.expertise_details)}
         </div>`
      : "";

    detailsEl.innerHTML = detailsGeneral + expertiseBlock + expertiseDetailsBlock;

    // -------------------------------------------------
    // ÉQUIPEMENTS
    // -------------------------------------------------
    const eq = getEquipments(v);
    fillEquipList(eqSerie, eq.serie);
    fillEquipList(eqOptions, eq.options);
    fillEquipList(eqAbsents, eq.absents);

    // -------------------------------------------------
    // RAW JSON
    // -------------------------------------------------
    rawEl.textContent = JSON.stringify(v, null, 2);

  } catch(err){
    console.error(err);
    titleEl.textContent = "Erreur";
    subtitleEl.textContent = "Impossible de charger le fichier (voir console).";
  }
}



saveMargeManuelle?.addEventListener("click", async () => {
  const valeur = toNum(margeManuelleValeur.value);
  const type   = margeManuelleType.value;

  if (valeur === null || valeur <= 0) {
    alert("Valeur de marge invalide");
    return;
  }

  await setDoc(
    doc(db, "vehicules", id),
    {
      marge_manuelle: {
        valeur,
        type
      }
    },
    { merge: true }
  );


  margeStatus.textContent = "🟠 Marge spécifique active (prioritaire)";
  alert("Marge spécifique enregistrée");
  await loadOne();

});

removeMargeManuelle?.addEventListener("click", async () => {
  await setDoc(
    doc(db, "vehicules", id),
    {
      marge_manuelle: deleteField()
    },
    { merge: true }
  );


  margeManuelleValeur.value = "";
  margeManuelleType.value  = "fixe";
  margeStatus.textContent  = "⚪ Aucune marge spécifique (marge globale appliquée)";

  alert("Marge spécifique enregistrée");
  await loadOne();
});



loadOne();
