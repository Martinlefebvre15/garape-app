

import { storage, db } from "./firebase-config-client.js";
import { ref, getDownloadURL } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-storage.js";
import { collection, getDocs } from "https://www.gstatic.com/firebasejs/10.7.1/firebase-firestore.js";

// ===========================
// Référentiel marques / modèles Leboncoin
// ===========================


const STORAGE_PATH = "vehicules_final.json";

const PAGE_SIZE = 60;
let currentPage = 1;

// ✅ Carte contact toutes les 12 cards
const CONTACT_URL = "https://lefebvrepro15.wixstudio.com/autojulienv2/contact";
const CONTACT_EVERY = 12;
const PHONE_NUMBER = "03 27 64 00 61";

// ✅ 0 km : seuil km (tu peux modifier)
const ZERO_KM_MAX = 50;

const statusText = document.getElementById("statusText");
const countText  = document.getElementById("countText");
const cardsEl    = document.getElementById("cards");
const pagerEl    = document.getElementById("pager");

const qEl         = document.getElementById("q");
const refEl       = document.getElementById("ref");
const sortEl      = document.getElementById("sort");
const resetBtn    = document.getElementById("resetBtn");

// filtres
const marqueEl    = document.getElementById("marque");       // multiple (hidden)
const modeleEl    = document.getElementById("modele");       // multiple (hidden)
const energieEl   = document.getElementById("energie");      // multiple (hidden)
const boiteEl     = document.getElementById("boite");        // single
const carrosEl    = document.getElementById("carrosserie");  // multiple (hidden)

const priceMinEl  = document.getElementById("priceMin");
const priceMaxEl  = document.getElementById("priceMax");
const kmMaxEl     = document.getElementById("kmMax");
const yearMinEl   = document.getElementById("yearMin");
const yearMaxEl   = document.getElementById("yearMax");

const refreshBtn = document.getElementById("refreshBtn");

// ===========================
// Référentiel marques / modèles Leboncoin
// ===========================
let REFERENTIEL = {};

async function loadReferentiel(){
  const res = await fetch("/data/referentiel_marques_modeles_leboncoin_FINAL.json", {
    cache: "no-store"
  });

  if (!res.ok) {
    throw new Error("Impossible de charger le référentiel marques/modèles");
  }

  REFERENTIEL = await res.json();
}



if (refreshBtn) refreshBtn.onclick = () => loadVehicules();





// ===========================
// Page courante depuis l’URL
// ===========================
const params = new URLSearchParams(window.location.search);
const pageParam = parseInt(params.get("page"), 10);

if (!isNaN(pageParam) && pageParam > 0){
  currentPage = pageParam;
}





let ALL = [];
let INDEX = null;

// ✅ doc complet de marge par carrosserie
// key = carrosserie lower
// value = { occasion: {type,value}|null, neuf:{type,value}|null }
let MARGES_BY_TYPE = new Map();




// ===========================
// Utils
// ===========================
const TVA_IMEXO = 0.20;
function normStr(s){ return String(s ?? "").trim(); }
function lower(s){ return normStr(s).toLowerCase(); }

function toNum(v){
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const x = Number(String(v).replace(/\s/g,"").replace(",",".")); 
  return Number.isFinite(x) ? x : null;
}
function safeNumber(val){
  const n = toNum(val);
  if (n === null) return "";
  return n.toLocaleString("fr-FR");
}
function parseYear(date_mec){
  const s = normStr(date_mec);
  const m = s.match(/(19|20)\d{2}/);
  return m ? Number(m[0]) : null;
}
function pickPhoto(v){
  const photos = v?.photos;
  if (Array.isArray(photos) && photos.length) return photos[0];
  return "";
}





// ===========================
// URL state (filtres + page)
// ===========================
function updateURLState(){
  const params = new URLSearchParams();

  // page
  if (currentPage > 1) params.set("page", currentPage);

  // recherche
  if (qEl.value) params.set("q", qEl.value);
  if (refEl.value) params.set("ref", refEl.value);

  // tri
  if (sortEl.value && sortEl.value !== "newest") {
    params.set("sort", sortEl.value);
  }

  // filtres multi
  const setMulti = (key, values) => {
    if (values.length) params.set(key, values.join(","));
  };

  setMulti("marque", getSelectedValues(marqueEl));
  setMulti("modele", getSelectedValues(modeleEl));
  setMulti("energie", getSelectedValues(energieEl));
  setMulti("carrosserie", getSelectedValues(carrosEl));

  // filtres simples
  if (boiteEl.value) params.set("boite", boiteEl.value);
  if (priceMinEl.value) params.set("pmin", priceMinEl.value);
  if (priceMaxEl.value) params.set("pmax", priceMaxEl.value);
  if (kmMaxEl.value) params.set("km", kmMaxEl.value);
  if (yearMinEl.value) params.set("ymin", yearMinEl.value);
  if (yearMaxEl.value) params.set("ymax", yearMaxEl.value);

  const newUrl = `${location.pathname}?${params.toString()}`;
  history.replaceState(null, "", newUrl);
}

function restoreStateFromURL(){
  const p = new URLSearchParams(window.location.search);

  if (p.get("page")) currentPage = parseInt(p.get("page"), 10) || 1;
  if (p.get("q")) qEl.value = p.get("q");
  if (p.get("ref")) refEl.value = p.get("ref");
  if (p.get("sort")) sortEl.value = p.get("sort");

  const restoreMulti = (el, key) => {
    const v = p.get(key);
    if (!v) return;
    const values = v.split(",");
    Array.from(el.options).forEach(o => {
      o.selected = values.includes(o.value);
    });
  };

  restoreMulti(marqueEl, "marque");
  restoreMulti(modeleEl, "modele");
  restoreMulti(energieEl, "energie");
  restoreMulti(carrosEl, "carrosserie");

  if (p.get("boite")) boiteEl.value = p.get("boite");
  if (p.get("pmin")) priceMinEl.value = p.get("pmin");
  if (p.get("pmax")) priceMaxEl.value = p.get("pmax");
  if (p.get("km")) kmMaxEl.value = p.get("km");
  if (p.get("ymin")) yearMinEl.value = p.get("ymin");
  if (p.get("ymax")) yearMaxEl.value = p.get("ymax");
}








function needsRotationFix(v){
  const ref = getVehiculeRef(v);
  return ref === "2170005"; // APRILIA SR GT 125
}


// ✅ "fouille" large dans toutes les infos utiles
function buildTextBlob(v){
  const parts = [];
  const push = (x) => { if (x !== null && x !== undefined && String(x).trim() !== "") parts.push(String(x)); };

  push(v?.marque);
  push(v?.modele);
  push(v?.modele_version);
  push(v?.finition);
  push(v?.carrosserie);
  push(v?.energie);
  push(v?.boite_de_vitesse);
  push(v?.type);
  push(v?.categorie);
  push(v?.genre);
  push(v?.reference);
  push(v?.immat);
  push(v?.vin);
  push(v?.titre);
  push(v?.title);
  push(v?.designation);
  push(v?.nom);
  push(v?.modele_complet);

  if (Array.isArray(v?.equipements_serie)) parts.push(v.equipements_serie.join(" "));
  if (Array.isArray(v?.equipements_options)) parts.push(v.equipements_options.join(" "));

  return parts.join(" | ").toLowerCase();
}

// base interne
function getBasePrice(v){
  const base = (v?.prix_original ?? v?.prix ?? null);
  if (base === null) return null;

  // 🔥 TVA française appliquée aux véhicules IMEXO
  if (v?._sourceKey === "imexso") {
    return Math.round(base * (1 + TVA_IMEXO));
  }

  return base;
}


function getEffectivePrice(v){
  if (v?._price_with_margin !== null && v?._price_with_margin !== undefined) return v._price_with_margin;
  return getBasePrice(v);
}

// ===========================
// Normalisations demandées
// ===========================

// ✅ AJOUT GPL + E85
const ENERGIES_CANON = [
  "diesel",
  "electrique",
  "essence",
  "essence gpl",
  "E85 bioéthanol",
  "hybride",
  "hybride rechargeable",
  "autre energie"
];

// ✅ carrosseries client : SUV+4x4 regroupés + cabriolet + VSP + moto
const CARROS_CANON = [
  "SUV / 4x4",
  "berline",
  "citadine",
  "break",
  "monospace",
  "crossover",
  "cabriolet",
  "véhicule sans permis",
  "moto"
];

// ✅ NOUVELLE normalisation énergie : hyb en priorité (pas de confusion hyb/elec) + GPL + E85
function normalizeEnergy(raw){
  const s = lower(raw);
  if (!s) return "autre energie";

  // 1) Hybride rechargeable (prioritaire)
  if (
    s.includes("hybride rechargeable") ||
    s.includes("plug-in") ||
    s.includes("plug in") ||
    s.includes("phev") ||
    s.includes("rechargeable")
  ) return "hybride rechargeable";

  // 2) Hybride simple (prioritaire vs électrique)
  if (
    s.includes("hybride") ||
    s.includes("hybrid") ||
    s.includes("hev") ||
    s.includes("mhev") ||
    s.includes("m-hybrid") ||
    s.includes("m hybrid")
  ) return "hybride";

  // 3) GPL
  if (s.includes("gpl") || s.includes("lpg")) return "essence gpl";

  // 4) E85 / bioéthanol
  if (
    s.includes("e85") ||
    s.includes("bioéthanol") ||
    s.includes("bioethanol") ||
    s.includes("ethanol") ||
    s.includes("éthanol")
  ) return "E85 bioéthanol";

  // 5) Electrique (uniquement après avoir exclu l'hybride)
  if (
    s.includes("electrique") ||
    s.includes("électrique") ||
    s.includes(" full electric") ||
    s.includes("100% électrique") ||
    /(^|\W)ev(\W|$)/.test(s)
  ) return "electrique";

  // 6) Diesel / Essence
  if (s.includes("diesel") || s.includes("gazole") || s.includes("gasoil")) return "diesel";
  if (s.includes("essence") || s.includes("sans plomb") || s === "sp") return "essence";

  return "autre energie";
}

function getBoiteForDisplay(v){
  // 1️⃣ champs directs possibles
  const direct =
    v?.boite_de_vitesse ||
    v?.boite ||
    v?.transmission ||
    v?.gearbox ||
    "";

  let canon = normalizeBoite(direct);
  if (canon) return canon;

  // 2️⃣ fouille texte (titre, finition, etc.)
  const t = buildTextBlob(v);

  if (
    t.includes("automatique") ||
    t.includes("bva") ||
    t.includes("dsg") ||
    t.includes("dct") ||
    t.includes("robot") ||
    t.includes("tiptronic")
  ) return "automatique";

  if (
    t.includes("manuelle") ||
    t.includes("bvm")
  ) return "manuelle";

  return ""; // pas de faux fallback
}


function normalizeBoite(raw){
  const s = lower(raw);
  if (!s) return "";

  // =========================
  // AUTOMATIQUE — toutes variantes réelles
  // =========================
  const autoPatterns = [
    // génériques
    "auto",
    "automatique",
    "boîte automatique",
    "boite automatique",
    "boîte de vitesses automatique",
    "boite de vitesses automatique",

    // classiques
    "bva",
    "dsg",
    "dct",
    "edc",
    "powershift",
    "tiptronic",

    // robotisées / séquentielles
    "robot",
    "rob",       // ROB, ROB6, ROB7
    "seq",       // SEQ, SEQ8
    "séquentielle",

    // convertisseur / AT
    "at",        // AT, AT6, AT8
    "eat",       // EAT6, EAT8

    // CVT
    "cvt",
    "e-cvt",
    "ecvt",
    "variation continue",

    // PSA / hybrides
    "e-dcs",
    "e dcs",
    "etg",

    // Audi / autres
    "a6",
    "a7"
  ];

  for (const p of autoPatterns){
    if (s.includes(p)) return "automatique";
  }

  // =========================
  // MANUELLE
  // =========================
  const manuPatterns = [
    "bvm",
    "manuelle",
    "manuel",
    "boîte manuelle",
    "boite manuelle",
    "boîte de vitesses manuelle",
    "boite de vitesses manuelle",

    // rapports
    "5 vitesses",
    "6 vitesses",
    "7 vitesses",
    "5v",
    "6v",
    "7v"
  ];

  for (const p of manuPatterns){
    if (s.includes(p)) return "manuelle";
  }

  return "";
}




// ===========================
// Détections avancées (fouille infos brutes)
// ===========================
function isMoto(v){
  const car = lower(v?.carrosserie);
  if (car.includes("moto")) return true;

  const t = buildTextBlob(v);

  // ✅ on évite les faux positifs de type "moteur/motor"
  const badFalsePos = ["moteur", "motorisation", "motor", "motors"];
  const hasOnlyMotorWords =
    badFalsePos.some(w => t.includes(w)) &&
    !t.includes("moto ") && !t.includes("moto|") && !t.includes("motocycle") && !t.includes("scooter");

  if (hasOnlyMotorWords) return false;

  const motoBrands = [
    "brp", "can-am", "can am", "harley", "yamaha", "honda", "kawasaki",
    "suzuki", "ducati", "bmw motorrad", "ktm", "triumph", "piaggio",
    "vespa", "aprilia", "husqvarna", "benelli", "mv agusta", "royal enfield"
  ];

  const motoKw = [
    "motocycle", "scooter", "quad", "trike",
    "2 roues", "2roues", "deux roues",
    "ryker", "spyder",
    " moto", "moto ", "|moto|", "|moto ", " moto|"
  ];

  if (motoBrands.some(k => t.includes(k))) return true;
  if (motoKw.some(k => t.includes(k))) return true;

  return false;
}

function isVSP(v){
  const t = buildTextBlob(v);

  const vspBrands = [
    "aixam", "ligier", "microcar", "chatenet", "bellier", "casalini",
    "jdm", "minaute", "minauto", "grecav"
  ];

  const vspKw = [
    "sans permis", "véhicule sans permis", "voiture sans permis",
    "vsp", "v.s.p", "l6e", "l7e", "quadricycle", "quadricycle léger",
    "45 km/h", "45km/h"
  ];

  if (vspBrands.some(k => t.includes(k))) return true;
  if (vspKw.some(k => t.includes(k))) return true;

  return false;
}

function isCabriolet(v){
  const t = buildTextBlob(v);
  const cabKw = ["cabriolet", "cabrio", "roadster", "spider", "spyder"];
  if (cabKw.some(k => t.includes(k))) return true;

  const car = lower(v?.carrosserie);
  if (car.includes("cabr")) return true;

  return false;
}

function getCarrosserieForDisplay(v){
  const c = normalizeCarrosserie(v);
  return c ? c : "SUV / 4x4"; // fallback visuel safe
}


// ✅ normalisation carrosserie finale
function normalizeCarrosserie(v){
  // catégories spéciales en priorité
  if (isMoto(v)) return "moto";
  if (isVSP(v)) return "véhicule sans permis";
  if (isCabriolet(v)) return "cabriolet";

  const s = lower(v?.carrosserie);

  if (s.includes("crossover")) return "crossover";
  if (s.includes("mono")) return "monospace";
  if (s.includes("break")) return "break";
  if (s.includes("citadin")) return "citadine";
  if (s.includes("berline")) return "berline";

  // ✅ SUV + 4x4 => même catégorie
  const has4x4 = s.includes("4x4") || s.includes("4 x 4");
  const hasSuv = s.includes("suv");
  if (hasSuv || has4x4) return "SUV / 4x4";

  // fallback: fouille texte
  const t = buildTextBlob(v);
  if (t.includes("suv") || t.includes("4x4") || t.includes("4 x 4")) return "SUV / 4x4";
  if (t.includes("crossover")) return "crossover";
  if (t.includes("monospace")) return "monospace";
  if (t.includes("break")) return "break";
  if (t.includes("citadine")) return "citadine";
  if (t.includes("berline")) return "berline";

  return "";
}

// ===========================
// Multi-select helpers
// ===========================
function getSelectedValues(selectEl){
  return Array.from(selectEl.selectedOptions).map(o => o.value).filter(Boolean);
}

function fillSelectMultiple(selectEl, values){
  if (!selectEl) return;
  const prev = new Set(getSelectedValues(selectEl));

  selectEl.innerHTML = "";
  for (const v of values){
    const opt = document.createElement("option");
    opt.value = v;
    opt.textContent = v;
    if (prev.has(v)) opt.selected = true;
    selectEl.appendChild(opt);
  }

  if (selectEl._msRefresh) selectEl._msRefresh();
}

// ===========================
// UI dropdown multi (checkboxes)
// ===========================
function attachMultiDropdown(selectEl, { placeholder = "Toutes", searchable = true } = {}) {
  if (!selectEl) return;
  if (selectEl._msAttached) return;
  selectEl._msAttached = true;

  const wrap = document.createElement("div");
  wrap.className = "ms-wrap";

  const btn = document.createElement("button");
  btn.type = "button";
  btn.className = "ms-btn";

  const txt = document.createElement("span");
  txt.className = "ms-text";
  txt.textContent = placeholder;

  const chevron = document.createElement("span");
  chevron.textContent = "▾";

  btn.append(txt, chevron);

  const panel = document.createElement("div");
  panel.className = "ms-panel";

  let search = null;
  if (searchable) {
    search = document.createElement("input");
    search.className = "ms-search";
    search.placeholder = "Rechercher...";
    panel.appendChild(search);
  }

  const list = document.createElement("div");
  panel.appendChild(list);

  const actions = document.createElement("div");
  actions.className = "ms-actions";

  const btnAll = document.createElement("button");
  btnAll.type = "button";
  btnAll.textContent = "Tout";

  const btnNone = document.createElement("button");
  btnNone.type = "button";
  btnNone.textContent = "Aucun";

  actions.append(btnAll, btnNone);
  panel.appendChild(actions);

  selectEl.parentNode.insertBefore(wrap, selectEl);
  wrap.appendChild(btn);
  wrap.appendChild(panel);

  function updateButtonText() {
    const selected = Array.from(selectEl.options).filter(o => o.selected).map(o => o.value);

    if (selected.length === 0) txt.textContent = placeholder;
    else if (selected.length <= 2) txt.textContent = selected.join(", ");
    else txt.textContent = `${selected.length} sélectionnés`;
  }

  function renderList(filterText = "") {
    const ft = (filterText || "").toLowerCase().trim();
    list.innerHTML = "";

    Array.from(selectEl.options).forEach(opt => {
      if (!opt.value) return;
      if (ft && !opt.value.toLowerCase().includes(ft)) return;

      const row = document.createElement("label");
      row.className = "ms-item";

      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = opt.selected;

      const span = document.createElement("span");
      span.textContent = opt.value;

      cb.addEventListener("change", () => {
        opt.selected = cb.checked;
        updateButtonText();
        selectEl.dispatchEvent(new Event("change", { bubbles: true }));
      });

      row.append(cb, span);
      list.appendChild(row);
    });

    updateButtonText();
  }

  btn.addEventListener("click", (e) => {
    e.preventDefault();
    document.querySelectorAll(".ms-wrap.open").forEach(w => { if (w !== wrap) w.classList.remove("open"); });
    wrap.classList.toggle("open");
    if (wrap.classList.contains("open")) {
      renderList(search?.value || "");
      if (search) setTimeout(() => search.focus(), 0);
    }
  });

  if (search) search.addEventListener("input", () => renderList(search.value));

  btnAll.addEventListener("click", () => {
    Array.from(selectEl.options).forEach(o => { if (o.value) o.selected = true; });
    renderList(search?.value || "");
    selectEl.dispatchEvent(new Event("change", { bubbles: true }));
  });

  btnNone.addEventListener("click", () => {
    Array.from(selectEl.options).forEach(o => (o.selected = false));
    renderList(search?.value || "");
    selectEl.dispatchEvent(new Event("change", { bubbles: true }));
  });

  document.addEventListener("click", (e) => {
    if (!wrap.contains(e.target)) wrap.classList.remove("open");
  });

  selectEl._msRefresh = () => renderList(search?.value || "");

  updateButtonText();
  renderList("");
}

// ===========================
// Source/provider helpers (pour trier Auto-Gestion en premier)
// + suppression "Origine" partout (champs)
// ===========================
function normalizeKey(s){
  return normStr(s).toLowerCase()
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

function getSourceKey(v){
  if (v && v._sourceKey) return v._sourceKey;

  const raw = getRawSource(v);
  const k = normalizeKey(raw);

  if (k.includes("autogestion") || (k.includes("auto") && k.includes("gestion"))) return "autogestion";
  return k;
}

// ✅ supprime les champs d'origine / provenance / fournisseur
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

// ===========================
// Marges (0km vs occasion + ignore Auto-Gestion)
// ✅ FIX: marge basée sur carrosserie CANON (break/suv/…)
// ===========================
function isZeroKm(v){
  const km = toNum(v?.kilometrage);
  if (km === null) return false;
  return km <= ZERO_KM_MAX;
}

function normalizeMargeDoc(data){
  if (!data) return { occasion: null, neuf: null };

  // nouveau format
  if (data.occasion || data.neuf){
    const occ = data.occasion && data.occasion.type ? { type: data.occasion.type, value: toNum(data.occasion.value) } : null;
    const neuf = data.neuf && data.neuf.type ? { type: data.neuf.type, value: toNum(data.neuf.value) } : null;

    return {
      occasion: (occ && occ.value !== null) ? occ : null,
      neuf: (neuf && neuf.value !== null) ? neuf : null
    };
  }

  // fallback ancien format => considéré comme "occasion"
  if (data.type && data.value !== undefined){
    const val = toNum(data.value);
    return { occasion: (val !== null ? { type: data.type, value: val } : null), neuf: null };
  }

  return { occasion: null, neuf: null };
}

function getCarrosserieForMargin(v){
  const c = normStr(v?.carrosserie);
  return c ? c : "sans carrosserie";
}


function applyMarginToVehicule(v){

  const base = toNum(getBasePrice(v));
  if (base === null){
    v._price_with_margin = null;
    return;
  }

  // 🔒 Auto-Gestion : jamais de marge
  if (getSourceKey(v) === "autogestion"){
    v._price_with_margin = base;
    return;
  }

  // 🟠 PRIORITÉ ABSOLUE : marge manuelle Firestore
  const manual = v._marge_manuelle;
  if (manual?.valeur != null){
    const val = toNum(manual.valeur);
    if (val !== null){
      if (manual.type === "fixe"){
        v._price_with_margin = Math.round(base + val);
        return;
      }
      if (manual.type === "percent"){
        v._price_with_margin = Math.round(base * (1 + val / 100));
        return;
      }
    }
  }

  // 🟡 Marge par carrosserie (logique existante)
  const key = getCarrosserieForMargin(v);
  const mDoc = MARGES_BY_TYPE.get(key);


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



function applyMarginsToAll(){
  for (const v of ALL) applyMarginToVehicule(v);
}

// ===========================
// Index marques/modèles
// ===========================
function buildIndex(list){
  const marques = new Set();
  const marqueToModeles = new Map();

  for (const v of list){
    const marque = normStr(v.marque);
    const modele = normStr(v.modele);

    if (marque) marques.add(marque);

    if (marque && modele){
      if (!marqueToModeles.has(marque)) marqueToModeles.set(marque, new Set());
      marqueToModeles.get(marque).add(modele);
    }
  }

  const sortAlpha = (a,b) => a.localeCompare(b, "fr", { sensitivity:"base" });

  return {
    marques: Array.from(marques).sort(sortAlpha),
    marqueToModeles
  };
}

// modèles selon marques (multi)
function fillModelesByMarques(){
  const selectedMarques = new Set(getSelectedValues(marqueEl));
  const modeles = new Set();

  // pas de marque sélectionnée → pas de modèle
  if (selectedMarques.size === 0){
    fillSelectMultiple(modeleEl, []);
    modeleEl.disabled = true;
    return;
  }

  modeleEl.disabled = false;

  // on récupère UNIQUEMENT les modèles présents dans le stock
  ALL.forEach(v => {
    const marque = normStr(v.marque);
    const modele = normStr(v.modele);

    if (!marque || !modele) return;
    if (!selectedMarques.has(marque)) return;

    modeles.add(modele);
  });

  const modelesArr = Array.from(modeles)
    .sort((a,b)=>a.localeCompare(b, "fr", { sensitivity: "base" }));

  fillSelectMultiple(modeleEl, modelesArr);

  if (modeleEl._msRefresh) modeleEl._msRefresh();
}

// ===========================
// Cards
// ===========================
function getVehiculeRef(v){
  return (
    normStr(v?.reference) ||
    normStr(v?.ref) ||
    normStr(v?.id) ||
    normStr(v?.code) ||
    normStr(v?.stock_id) ||
    normStr(v?.vehicle_id) ||
    ""
  );
}

function createCard(v){
  const card = document.createElement("div");
  card.className = "card";

  const photo = pickPhoto(v);
  const rotateClass = needsRotationFix(v) ? "rotate-fix" : "";
  const marque = v?.marque ?? "";
  const modele = v?.modele ?? "";

  // ✅ énergie basée sur les données brutes (titre/finition/etc)
  // ✅ énergie basée sur les données brutes (titre/finition/etc)
  const energieCanon = normalizeEnergy(buildTextBlob(v));

  // 🔍 DEBUG BOITE MCAUTOMOBILE
  if (getSourceKey(v) !== "imexso") {
    console.log("🔍 MCA BOITE DEBUG", {
      marque: v.marque,
      modele: v.modele,
      boite_de_vitesse: v.boite_de_vitesse,
      boite: v.boite,
      transmission: v.transmission,
      gearbox: v.gearbox,
      titre: v.titre,
      title: v.title,
      designation: v.designation,
      modele_complet: v.modele_complet,
      textBlob: buildTextBlob(v)
    });
  }

  const boiteCanon = getBoiteForDisplay(v);
  const carrosCanon = getCarrosserieForDisplay(v);



  
  
  const km = v?.kilometrage ?? "";



  console.log("💰 CARD PRICE CHECK", {
  vehicule: `${v.marque} ${v.modele}`,
  base: getBasePrice(v),
  with_margin: v._price_with_margin,
  effective: getEffectivePrice(v)
  });



  const priceVal = getEffectivePrice(v);
  const priceTxt = priceVal !== null ? `${safeNumber(priceVal)} €` : "";

  const refTxt = getVehiculeRef(v);

  card.innerHTML = `
    <div class="card-photo">
      <img src="${photo}" alt="" class="${rotateClass}">
    </div>

    <div class="content">
      <h3>${marque} ${modele}</h3>

      ${refTxt ? `<div style="font-size:12px;color:#666;margin:-2px 0 8px 0;">Réf : <strong>${refTxt}</strong></div>` : ""}

      <div class="meta">
        <span>${safeNumber(km)} km</span>
        <span>${energieCanon}</span>
      </div>
      <div class="badges">
        ${carrosCanon ? `<span class="badge">${carrosCanon}</span>` : ""}
        ${boiteCanon ? `<span class="badge">${boiteCanon}</span>` : ""}
      </div>
      <div class="price">${priceTxt}</div>
    </div>
  `;

  card.onclick = () => {
    const vid = encodeURIComponent(v?.id ?? "");
    const backUrl = location.pathname + location.search;
    window.location.href = `vehicule-client.html?id=${vid}&back=${encodeURIComponent(backUrl)}`;
  };


  return card;
}

// ✅ carte contact enrichie + ✅ border bleu 2px (#3C3AFF)
function createContactCard(){
  const card = document.createElement("div");
  card.className = "card contact-card";
  card.style.border = "2px solid #3C3AFF";

  card.innerHTML = `
    <div class="content">
      <h3 style="margin-bottom:6px;">Besoin d’un conseil ?</h3>

      <div style="font-size:12px;color:#444;line-height:1.4;margin-bottom:10px;">
        Notre équipe vous accompagne pour répondre à vos questions
        et vous proposer une solution rapide (reprise, achat, carte grise).
      </div>

      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;">
        <span class="badge">Reprise</span>
        <span class="badge">Achat</span>
        <span class="badge">Carte grise</span>
      </div>

      <div style="border:1px solid #eee;background:#fafafa;border-radius:10px;padding:10px;margin-bottom:12px;">
        <div style="font-size:13px;color:#111;margin-bottom:2px;"><strong>Réponse rapide</strong></div>
        <div style="font-size:12px;color:#666;">On revient vers vous dès que possible (souvent dans la journée).</div>
      </div>

      <div style="display:flex;gap:10px;flex-wrap:wrap;">
        <button type="button" class="contactCardBtn"
          style="padding:10px 12px;border-radius:10px;border:1px solid #111;background:#111;color:#fff;cursor:pointer;flex:1;min-width:140px;">
          Demander un contact
        </button>

        <a class="contactCallBtn"
          href="tel:${PHONE_NUMBER.replace(/\s/g,'')}"
          style="display:inline-flex;align-items:center;justify-content:center;padding:10px 12px;border-radius:10px;border:1px solid #ddd;background:#fff;color:#111;text-decoration:none;flex:1;min-width:140px;">
          Appeler
        </a>
      </div>
    </div>
  `;

  const btn = card.querySelector(".contactCardBtn");
  btn.addEventListener("click", (e) => {
    e.stopPropagation();
    window.open(CONTACT_URL, "_blank");
  });

  card.addEventListener("click", (e) => {
    if (e.target.closest("a,button")) return;
    window.open(CONTACT_URL, "_blank");
  });

  return card;
}

// ===========================
// Matching filtres
// ===========================
function matches(v){

  const refQuery = lower(refEl?.value);

  // 🆕 1️⃣ PRIORITÉ ABSOLUE À LA RÉFÉRENCE
  if (refQuery){
    const ref = lower(getVehiculeRef(v));
    if (!ref.includes(refQuery)) return false;
  }

  // 🔎 2️⃣ Recherche texte UNIQUEMENT si pas de référence
  const q = lower(qEl.value);
  if (q && !refQuery){
    const hay = [
      v.marque,
      v.modele,
      v.modele_version,
      v.finition
    ].map(lower).join(" | ");

    if (!hay.includes(q)) return false;
  }



  const selectedMarques = new Set(getSelectedValues(marqueEl));
  const selectedModeles = new Set(getSelectedValues(modeleEl));
  const selectedEnergies = new Set(getSelectedValues(energieEl));
  const selectedCarros = new Set(getSelectedValues(carrosEl));

  if (selectedMarques.size && !selectedMarques.has(normStr(v.marque))) return false;
  if (selectedModeles.size && !selectedModeles.has(normStr(v.modele))) return false;

  const eCanon = normalizeEnergy(buildTextBlob(v));
  if (selectedEnergies.size && !selectedEnergies.has(eCanon)) return false;

  const bCanon = normalizeBoite(v.boite_de_vitesse);
  if (boiteEl.value && bCanon !== boiteEl.value) return false;

  const cCanon = normalizeCarrosserie(v);
  if (selectedCarros.size && !selectedCarros.has(cCanon)) return false;

  const pmin = toNum(priceMinEl.value);
  const pmax = toNum(priceMaxEl.value);
  const kmmax= toNum(kmMaxEl.value);
  const ymin = toNum(yearMinEl.value);
  const ymax = toNum(yearMaxEl.value);

  const price = toNum(getEffectivePrice(v));
  if (pmin !== null && (price === null || price < pmin)) return false;
  if (pmax !== null && (price === null || price > pmax)) return false;

  const km = toNum(v.kilometrage);
  if (kmmax !== null && (km === null || km > kmmax)) return false;

  const year = parseYear(v.date_mec);
  if (ymin !== null && (year === null || year < ymin)) return false;
  if (ymax !== null && (year === null || year > ymax)) return false;

  return true;
}

// ===========================
// Sorting
// ===========================
function sortList(list){
  const mode = sortEl.value;

  const byNewest = (a,b) => (parseYear(b.date_mec) ?? -1) - (parseYear(a.date_mec) ?? -1);
  const byPriceAsc  = (a,b) => (toNum(getEffectivePrice(a)) ?? 1e18) - (toNum(getEffectivePrice(b)) ?? 1e18);
  const byPriceDesc = (a,b) => (toNum(getEffectivePrice(b)) ?? -1) - (toNum(getEffectivePrice(a)) ?? -1);
  const byKmAsc     = (a,b) => (toNum(a.kilometrage) ?? 1e18) - (toNum(b.kilometrage) ?? 1e18);
  const byKmDesc    = (a,b) => (toNum(b.kilometrage) ?? -1) - (toNum(a.kilometrage) ?? -1);

  // ✅ priorité Auto-Gestion (peu importe le tri choisi)
  const byAutoGestionFirst = (a,b) => {
    const aIs = getSourceKey(a) === "autogestion";
    const bIs = getSourceKey(b) === "autogestion";
    if (aIs && !bIs) return -1;
    if (!aIs && bIs) return 1;
    return 0;
  };

  list.sort((a,b) => {
    const p = byAutoGestionFirst(a,b);
    if (p !== 0) return p;

    if (mode === "price_asc")  return byPriceAsc(a,b);
    if (mode === "price_desc") return byPriceDesc(a,b);
    if (mode === "km_asc")     return byKmAsc(a,b);
    if (mode === "km_desc")    return byKmDesc(a,b);
    return byNewest(a,b);
  });

  return list;
}

// ===========================
// Pagination
// ===========================
function makeBtn(label, onClick, opts={}){
  const b = document.createElement("button");
  b.textContent = label;
  if (opts.active) b.classList.add("active");
  if (opts.disabled) b.disabled = true;
  b.onclick = onClick;
  return b;
}
function scrollTop(){
  // 1️⃣ scroll window
  window.scrollTo({ top: 0, behavior: "smooth" });

  // 2️⃣ fallback document
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;

  // 3️⃣ sécurité iframe (si contenu dans un conteneur scrollable)
  const panel = document.querySelector("header.topbar");
  if (panel) {
    panel.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}



function renderPager(totalItems){
  pagerEl.innerHTML = "";
  const totalPages = Math.max(1, Math.ceil(totalItems / PAGE_SIZE));

  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  pagerEl.appendChild(makeBtn("←", () => { currentPage--; scrollTop(); render(); updateURLState(); }, { disabled: currentPage === 1 }));

  const windowSize = 2;
  const pages = [1, totalPages];
  for (let p = currentPage - windowSize; p <= currentPage + windowSize; p++){
    if (p >= 1 && p <= totalPages) pages.push(p);
  }
  const uniq = Array.from(new Set(pages)).sort((a,b)=>a-b);

  let last = 0;
  for (const p of uniq){
    if (p - last > 1){
      const span = document.createElement("span");
      span.className = "dots";
      span.textContent = "…";
      pagerEl.appendChild(span);
    }
    pagerEl.appendChild(makeBtn(String(p), () => { currentPage = p; scrollTop(); render(); updateURLState(); }, { active: p === currentPage }));
    last = p;
  }

  pagerEl.appendChild(makeBtn("→", () => { currentPage++; scrollTop(); render(); updateURLState(); }, { disabled: currentPage === totalPages }));
}

function render(){
  if (!cardsEl) return;

  const filtered = ALL.filter(matches);
  sortList(filtered);

  countText.textContent = `${filtered.length.toLocaleString("fr-FR")} véhicule(s)`;

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  if (currentPage > totalPages) currentPage = totalPages;
  if (currentPage < 1) currentPage = 1;

  const start = (currentPage - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);

  cardsEl.innerHTML = "";
  const frag = document.createDocumentFragment();

  for (let i = 0; i < pageItems.length; i++){
    frag.appendChild(createCard(pageItems[i]));

    if ((i + 1) % CONTACT_EVERY === 0){
      frag.appendChild(createContactCard());
    }
  }

  cardsEl.appendChild(frag);

  renderPager(filtered.length);
}

// ===========================
// Events
// ===========================
function wireEvents(){
  const debounced = (() => {
    let t;
    return () => {
      clearTimeout(t);
      t = setTimeout(() => { currentPage = 1; scrollTop(); render(); updateURLState(); }, 150);
    };
  })();

  qEl.addEventListener("input", debounced);
  refEl.addEventListener("input", debounced); //
  sortEl.addEventListener("change", () => { currentPage = 1; scrollTop(); render(); updateURLState(); });

  marqueEl.addEventListener("change", () => { fillModelesByMarques(); currentPage = 1; scrollTop(); render(); updateURLState(); });
  modeleEl.addEventListener("change", () => { currentPage = 1; scrollTop(); render(); updateURLState(); });
  energieEl.addEventListener("change", () => { currentPage = 1; scrollTop(); render(); updateURLState(); });
  boiteEl.addEventListener("change", () => { currentPage = 1; scrollTop(); render(); updateURLState(); });
  carrosEl.addEventListener("change", () => { currentPage = 1; scrollTop(); render(); updateURLState(); });

  priceMinEl.addEventListener("input", debounced);
  priceMaxEl.addEventListener("input", debounced);
  kmMaxEl.addEventListener("input", debounced);
  yearMinEl.addEventListener("input", debounced);
  yearMaxEl.addEventListener("input", debounced);

  resetBtn.addEventListener("click", () => {
    qEl.value = "";
    refEl.value = "";
    sortEl.value = "newest";

    [marqueEl, modeleEl, energieEl, carrosEl].forEach(sel => {
      Array.from(sel.options).forEach(o => (o.selected = false));
    });

    boiteEl.value = "";
    priceMinEl.value = "";
    priceMaxEl.value = "";
    kmMaxEl.value = "";
    yearMinEl.value = "";
    yearMaxEl.value = "";

    fillModelesByMarques();

    [marqueEl, modeleEl, energieEl, carrosEl].forEach(sel => {
      if (sel._msRefresh) sel._msRefresh();
    });

    currentPage = 1;
    scrollTop();
    render();
    updateURLState();
  });
}

// ===========================
// Data load
// ===========================
async function loadMargesFromFirestore(){
  MARGES_BY_TYPE.clear();
  const snap = await getDocs(collection(db, "marges_types"));

  snap.forEach(docSnap => {
    const key = (docSnap.id || "").trim();
    if (!key) return;
    MARGES_BY_TYPE.set(key, normalizeMargeDoc(docSnap.data()));
  });
}

// ===========================
// Marges manuelles par véhicule (Firestore)
// ===========================
async function loadMargesManuellesVehicules(){
  const snap = await getDocs(collection(db, "vehicules"));
  const map = new Map();

  snap.forEach(d => {
    const m = d.data()?.marge_manuelle;
    if (m?.valeur != null){
      map.set(String(d.id), m);
    }
  });

  return map;
}


async function loadVehicules(){
  statusText.textContent = "";
  countText.textContent = "";

  try{
    // ===========================
    // 1️⃣ Charger les véhicules
    // ===========================
    const fileRef = ref(storage, STORAGE_PATH);
    const url = await getDownloadURL(fileRef);

    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);

    const data = await res.json();
    ALL = Array.isArray(data?.vehicules) ? data.vehicules : [];

    // ===========================
    // 2️⃣ Pré-calculs source
    // ===========================
    ALL.forEach(v => {
      v._sourceKey = getSourceKey(v);
    });

    // ===========================
    // 3️⃣ Marges
    // ===========================
    await loadMargesFromFirestore();
    const margesVehicules = await loadMargesManuellesVehicules();

    ALL.forEach(v => {
      v._marge_manuelle = margesVehicules.get(String(v.id)) ?? null;
    });

    applyMarginsToAll();

    // ===========================
    // 4️⃣ Nettoyage champs origine
    // ===========================
    ALL.forEach(stripOriginFields);

    // ===========================
    // 5️⃣ 🔗 Charger le référentiel Leboncoin
    // ===========================
    await loadReferentiel();

    // ===========================
    // 6️⃣ Filtres — marques & modèles (RÉFÉRENTIEL)
    // ===========================
    const marques = Object.keys(REFERENTIEL)
      .sort((a,b)=>a.localeCompare(b,"fr",{ sensitivity:"base" }));

    fillSelectMultiple(marqueEl, marques);

    // modèles vides tant qu’aucune marque sélectionnée
    fillSelectMultiple(modeleEl, []);

    // autres filtres inchangés
    fillSelectMultiple(energieEl, ENERGIES_CANON);
    fillSelectMultiple(carrosEl, CARROS_CANON);

    // ===========================
    // 7️⃣ UI multi-select
    // ===========================
    attachMultiDropdown(marqueEl,  { placeholder: "Toutes marques" });
    attachMultiDropdown(modeleEl,  { placeholder: "Tous modèles" });
    attachMultiDropdown(energieEl, { placeholder: "Toutes énergies" });
    attachMultiDropdown(carrosEl,  { placeholder: "Toutes carrosseries" });

    [marqueEl, modeleEl, energieEl, carrosEl].forEach(sel => {
      if (sel._msRefresh) sel._msRefresh();
    });

    // ===========================
    // 8️⃣ Restaurer état URL
    // ===========================
    restoreStateFromURL();

    fillModelesByMarques();

    [marqueEl, modeleEl, energieEl, carrosEl].forEach(sel => {
      if (sel._msRefresh) sel._msRefresh();
    });

    // ===========================
    // 9️⃣ Render final
    // ===========================
    render();

  } catch(err){
    console.error(err);
    statusText.textContent = "Erreur ❌ (voir console)";
  }
}


wireEvents();
loadVehicules();




