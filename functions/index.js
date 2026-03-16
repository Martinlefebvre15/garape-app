/**
 * functions/index.js (Gen2)
 * Node 20 recommandé
 *
 * 1) Toutes les 3h :
 *   - IMEXSO: récupère CSV via script PHP InfinityFree
 *   - ATB: récupère XML via URL
 *   - MC: récupère JSON via API publique + filtre véhicules sans photos
 *   - AUTO-GESTION: récupère LISTE + DETAILS (car photos dans le détail)
 *
 *   => écrit/écrase :
 *     - flux_bruts/imexso/latest_imexso.csv
 *     - flux_bruts/atb_auto/latest_atb.xml
 *     - flux_bruts/mc_automobiles/latest_mc.json
 *     - flux_bruts/autogestion/latest_autogestion.json
 *
 * 2) Dès qu’un "latest_*" est mis à jour :
 *   - lit les 4 fichiers
 *   - normalise/fusionne
 *   - filtre véhicules sans photos
 *   - écrit/écrase : vehicules_final.json
 */

const admin = require("firebase-admin");
admin.initializeApp();

const { onSchedule } = require("firebase-functions/v2/scheduler");
const { onObjectFinalized } = require("firebase-functions/v2/storage");
const { onRequest } = require("firebase-functions/v2/https");
const { logger } = require("firebase-functions");

const { XMLParser } = require("fast-xml-parser");
const Papa = require("papaparse");

const OAuth = require("oauth-1.0a");
const crypto = require("crypto");

const bucket = admin.storage().bucket();
const BUCKET_NAME = bucket.name;

// -----------------------
// Paths Storage
// -----------------------
const PATH_IMEXSO = "flux_bruts/imexso/latest_imexso.csv";
const PATH_ATB = "flux_bruts/atb_auto/latest_atb.xml";
const PATH_MC = "flux_bruts/mc_automobiles/latest_mc.json";
const PATH_AG = "flux_bruts/autogestion/latest_autogestion.json";
const PATH_OUT = "vehicules_final.json";

// -----------------------
// Helpers fetch
// -----------------------
async function fetchTextOrThrow(url, label, fetchOptions = {}) {
  const res = await fetch(url, { method: "GET", ...fetchOptions });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`[${label}] HTTP ${res.status} - ${url} - ${body.slice(0, 300)}`);
  }
  return await res.text();
}

async function fetchJsonOrThrow(url, label, fetchOptions = {}) {
  const res = await fetch(url, { method: "GET", ...fetchOptions });
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    throw new Error(`[${label}] HTTP ${res.status} - ${url} - ${text.slice(0, 300)}`);
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    throw new Error(`[${label}] JSON invalide - ${url} - ${text.slice(0, 300)}`);
  }
}

async function saveToBucket(path, content, contentType) {
  await bucket.file(path).save(content, {
    contentType,
    resumable: false,
    metadata: { cacheControl: "no-cache" },
  });
}

// -----------------------
// Utils normalisation
// -----------------------
function str(v) {
  if (v === null || v === undefined) return "";
  return String(v).trim();
}
function arr(v) {
  if (!v) return [];
  return Array.isArray(v) ? v : [v];
}
function toInt(v) {
  if (v === null || v === undefined) return "";
  const n = parseInt(String(v).replace(/[^\d-]/g, ""), 10);
  return Number.isFinite(n) ? n : "";
}
function hasPhotos(v) {
  const photos = v?.photos;
  return Array.isArray(photos) && photos.length > 0 && photos.some((p) => str(p).length > 0);
}

// Identifiant stable : VIN > source+reference > source+immat > fallback
function buildId(v) {
  const vin = str(v.vin);
  if (vin) return `VIN:${vin}`;
  const ref = str(v.reference);
  const src = str(v.source);
  if (src && ref) return `${src}:${ref}`;
  const imm = str(v.immat);
  if (src && imm) return `${src}:IMM:${imm}`;
  return `UNK:${src}:${str(v.marque)}:${str(v.modele)}:${str(v.kilometrage)}:${str(v.prix)}`;
}

// -----------------------
// Helpers deep-find
// -----------------------
function isObject(x) {
  return x && typeof x === "object" && !Array.isArray(x);
}

function deepGetFirst(node, wantedKeysLower) {
  if (!node) return "";
  if (Array.isArray(node)) {
    for (const it of node) {
      const v = deepGetFirst(it, wantedKeysLower);
      if (str(v)) return v;
    }
    return "";
  }
  if (!isObject(node)) return "";

  for (const [k, v] of Object.entries(node)) {
    const kl = String(k).toLowerCase();

    if (wantedKeysLower.includes(kl)) {
      if (isObject(v)) {
        const tryVal = v["@_url"] || v.url || v.href || v.link || v["#text"] || "";
        if (str(tryVal)) return tryVal;
      }
      if (Array.isArray(v)) {
        const inside = deepGetFirst(v, wantedKeysLower);
        if (str(inside)) return inside;
      }
      if (str(v)) return v;
    }

    const inside = deepGetFirst(v, wantedKeysLower);
    if (str(inside)) return inside;
  }

  return "";
}

function deepCollectUrls(node) {
  const urls = [];
  function walk(n) {
    if (!n) return;

    if (typeof n === "string") {
      const s = n.trim();
      if (/^https?:\/\//i.test(s)) urls.push(s);
      return;
    }

    if (Array.isArray(n)) {
      for (const it of n) walk(it);
      return;
    }

    if (!isObject(n)) return;

    for (const [k, v] of Object.entries(n)) {
      if (k === "@_url" || k.toLowerCase().includes("url")) {
        if (typeof v === "string" && /^https?:\/\//i.test(v.trim())) urls.push(v.trim());
      }
      if (typeof v === "string" && /^https?:\/\//i.test(v.trim())) urls.push(v.trim());
      walk(v);
    }
  }
  walk(node);
  return Array.from(new Set(urls));
}

// -----------------------
// Structure cible
// -----------------------
function normalizeBase({ source, raw }) {
  return {
    reference: "",
    vin: "",
    marque: "",
    modele: "",
    modele_version: "",
    finition: "",
    type: "",
    energie: "",
    carrosserie: "",
    boite_de_vitesse: "",
    nb_places: "",
    nb_portes: "",
    puissance_reelle: "",
    puissance_fiscale: "",
    couleur: "",
    emission_co2: "",
    poids: "",
    millesime: "",

    equipements_serie: [],
    equipements_absents: [],
    equipements_options: [],

    date_mec: "",
    immat: "",
    kilometrage: "",
    photos: [],
    tour_360_url: "",

    stock: "",
    prix: "",
    taux_tva: "",
    frais: "",

    expertise: "",
    expertise_details: {},

    photos_frais: [],
    valeur_neuve: "",
    localisation: "",
    emplacement: "",
    date_arrivee_prevue: "",
    date_entree_parc: "",
    code_autoradio: "",
    papiers: "",
    origine: "",

    prix_final: "",
    prix_original: "",
    visible: true,

    source,
    id: "",
    raw,
    extra_fields: {},
  };
}

// -----------------------
// Normalisation MC
// -----------------------
function normalizeMcVehicle(mc) {
  const v = normalizeBase({ source: "MC Automobile", raw: mc });

  v.reference = str(mc.reference);
  v.vin = str(mc.vin);
  v.marque = str(mc.marque);
  v.modele = str(mc.modele);
  v.modele_version = str(mc.modele_version);
  v.finition = str(mc.finition);
  v.type = str(mc.type);
  v.energie = str(mc.energie);
  v.carrosserie = str(mc.carrosserie);
  v.boite_de_vitesse = str(mc.boite_de_vitesse);
  v.nb_places = str(mc.nb_places);
  v.nb_portes = str(mc.nb_portes);
  v.puissance_reelle = str(mc.puissance_reelle);
  v.puissance_fiscale = str(mc.puissance_fiscale);
  v.couleur = str(mc.couleur);
  v.emission_co2 = str(mc.emission_co2);
  v.poids = str(mc.poids);
  v.millesime = str(mc.millesime);

  v.equipements_serie = arr(mc.equipements_serie).map((x) => ({ intitule: str(x?.intitule ?? x) })).filter((x) => x.intitule);
  v.equipements_absents = arr(mc.equipements_absents).map((x) => ({ intitule: str(x?.intitule ?? x) })).filter((x) => x.intitule);
  v.equipements_options = arr(mc.equipements_options).map((x) => ({ intitule: str(x?.intitule ?? x) })).filter((x) => x.intitule);

  v.date_mec = str(mc.date_mec);
  v.immat = str(mc.immat);
  v.kilometrage = str(mc.kilometrage);

  v.photos = arr(mc.photos).map(str).filter(Boolean);
  v.tour_360_url = str(mc.tour_360_url);

  v.stock = str(mc.stock);
  v.prix = toInt(mc.prix);
  v.taux_tva = str(mc.taux_tva);
  v.frais = str(mc.frais);

  v.expertise = str(mc.expertise);
  v.expertise_details = mc.expertise_details && typeof mc.expertise_details === "object" ? mc.expertise_details : {};

  v.photos_frais = arr(mc.photos_frais).map(str).filter(Boolean);
  v.valeur_neuve = str(mc.valeur_neuve);
  v.localisation = str(mc.localisation);
  v.emplacement = str(mc.emplacement);
  v.date_arrivee_prevue = str(mc.date_arrivee_prevue);
  v.date_entree_parc = str(mc.date_entree_parc);
  v.code_autoradio = str(mc.code_autoradio);
  v.papiers = str(mc.papiers);
  v.origine = str(mc.origine);

  v.prix_original = toInt(mc.prix_original || mc.prix);
  v.prix_final = toInt(mc.prix_final || mc.prix);
  v.visible = mc.visible === false ? false : true;

  v.id = buildId(v);
  return v;
}

// -----------------------
// Normalisation IMEXSO (CSV)
// -----------------------
const IMEXSO_SYNONYMS = {
  reference: ["reference", "ref", "id", "vehicle_id"],
  vin: ["vin", "num_serie", "numero_serie", "chassis"],
  marque: ["marque", "make", "brand"],
  modele: ["modele", "model"],
  finition: ["finition", "version", "trim"],
  energie: ["energie", "fuel", "carburant"],
  boite_de_vitesse: ["boite_de_vitesse", "boite", "transmission", "gearbox"],
  carrosserie: ["carrosserie", "body", "categorie"],
  date_mec: ["date_mec", "date_1ere_mec", "mec", "mise_en_circulation"],
  kilometrage: ["kilometrage", "km", "mileage"],
  prix: ["prix", "price", "prix_ttc", "prix_ht"],
  immat: ["immat", "immatriculation", "plate"],
  photos: ["photos", "images", "photo_urls", "photo", "image", "url_photos", "photos_urls", "photos_url"],
};

function pickBySynonyms(row, synonyms) {
  const keys = Object.keys(row || {});
  for (const syn of synonyms) {
    const found = keys.find((k) => k.toLowerCase().trim() === syn.toLowerCase().trim());
    if (found) return row[found];
  }
  return "";
}

function parsePhotosGeneric(val) {
  if (!val) return [];
  if (Array.isArray(val)) return val.map(str).filter(Boolean);

  const s = str(val);
  if (!s) return [];

  // JSON array ?
  if (s.startsWith("[") && s.endsWith("]")) {
    try {
      const j = JSON.parse(s);
      if (Array.isArray(j)) return j.map(str).filter(Boolean);
    } catch (_) {}
  }

  // Split séparateurs communs (IMEXSO a souvent ; )
  return s.split(/[|;,]\s*/g).map(str).filter(Boolean);
}

function normalizeImexsoRow(row) {
  const v = normalizeBase({ source: "IMEXSO", raw: row });

  v.reference = str(pickBySynonyms(row, IMEXSO_SYNONYMS.reference));
  v.vin = str(pickBySynonyms(row, IMEXSO_SYNONYMS.vin));
  v.marque = str(pickBySynonyms(row, IMEXSO_SYNONYMS.marque));
  v.modele = str(pickBySynonyms(row, IMEXSO_SYNONYMS.modele));
  v.finition = str(pickBySynonyms(row, IMEXSO_SYNONYMS.finition));
  v.energie = str(pickBySynonyms(row, IMEXSO_SYNONYMS.energie));
  v.boite_de_vitesse = str(pickBySynonyms(row, IMEXSO_SYNONYMS.boite_de_vitesse));
  v.carrosserie = str(pickBySynonyms(row, IMEXSO_SYNONYMS.carrosserie));
  v.date_mec = str(pickBySynonyms(row, IMEXSO_SYNONYMS.date_mec));
  v.kilometrage = str(pickBySynonyms(row, IMEXSO_SYNONYMS.kilometrage));
  v.immat = str(pickBySynonyms(row, IMEXSO_SYNONYMS.immat));
  v.prix = toInt(pickBySynonyms(row, IMEXSO_SYNONYMS.prix));

  // photos via colonne header
  v.photos = parsePhotosGeneric(pickBySynonyms(row, IMEXSO_SYNONYMS.photos));

  v.prix_original = v.prix;
  v.prix_final = v.prix;
  v.visible = true;

  for (const [k, val] of Object.entries(row || {})) {
    const low = String(k).toLowerCase().trim();
    const isMapped = Object.values(IMEXSO_SYNONYMS).some((list) =>
      list.some((x) => x.toLowerCase().trim() === low)
    );
    if (!isMapped) v.extra_fields[k] = val;
  }

  v.id = buildId(v);
  return v;
}

/**
 * ✅ IMEXSO sans header (parse en array)
 * D’après ton cas : colonne T contient les photos
 * => colonne T = index 19 (0-based)
 */
function normalizeImexsoRowByPosition(cols) {
  const v = normalizeBase({ source: "IMEXSO", raw: cols });

  // Mapping “best effort” basé sur ton format (à ajuster si besoin)
  v.reference = str(cols?.[0]);
  v.marque = str(cols?.[1]);
  v.modele = str(cols?.[2]);
  v.finition = str(cols?.[3]);
  v.energie = str(cols?.[4]);

  v.modele_version = str(cols?.[7]);
  v.millesime = str(cols?.[9]);
  v.boite_de_vitesse = str(cols?.[10]);
  v.couleur = str(cols?.[11]);
  v.kilometrage = str(cols?.[12]);
  v.emission_co2 = str(cols?.[13]);
  v.prix = toInt(cols?.[14]);

  // ✅ photos en colonne T
  const photosCell = cols?.[19] ?? "";
  v.photos = parsePhotosGeneric(photosCell);

  v.prix_original = v.prix;
  v.prix_final = v.prix;
  v.visible = true;

  v.id = buildId(v);
  return v;
}

// -----------------------
// Normalisation ATB (XML)
// -----------------------
function normalizeAtbVehicle(node) {
  const v = normalizeBase({ source: "ATB Auto", raw: node });

  v.reference =
    str(node.reference || node.ref || node.id) ||
    str(deepGetFirst(node, ["reference", "ref", "id"]));

  v.vin =
    str(node.vin || node.chassis) ||
    str(deepGetFirst(node, ["vin", "chassis"]));

  v.marque =
    str(node.marque || node.make || node.brand) ||
    str(deepGetFirst(node, ["marque", "make", "brand"]));

  v.modele =
    str(node.modele || node.model) ||
    str(deepGetFirst(node, ["modele", "model"]));

  v.finition =
    str(node.finition || node.version || node.trim) ||
    str(deepGetFirst(node, ["finition", "version", "trim"]));

  v.energie =
    str(node.energie || node.fuel || node.carburant) ||
    str(deepGetFirst(node, ["energie", "fuel", "carburant"]));

  v.boite_de_vitesse =
    str(node.boite_de_vitesse || node.transmission || node.gearbox) ||
    str(deepGetFirst(node, ["boite_de_vitesse", "transmission", "gearbox"]));

  v.carrosserie =
    str(node.carrosserie || node.body || node.categorie) ||
    str(deepGetFirst(node, ["carrosserie", "body", "categorie"]));

  v.date_mec =
    str(node.date_mec || node.mise_en_circulation) ||
    str(deepGetFirst(node, ["date_mec", "mise_en_circulation", "date_1ere_mec"]));

  v.kilometrage =
    str(node.kilometrage || node.km || node.mileage) ||
    str(deepGetFirst(node, ["kilometrage", "km", "mileage"]));

  v.immat =
    str(node.immat || node.immatriculation || node.plate) ||
    str(deepGetFirst(node, ["immat", "immatriculation", "plate"]));

  v.prix =
    toInt(node.prix_vente_atb_ttc) ||
    toInt(node.prix_vente_atb_ht) ||
    toInt(node.prix || node.price) ||
    toInt(deepGetFirst(node, [
      "prix_vente_atb_ttc",
      "prix_vente_atb_ht",
      "prix",
      "price"
    ]));



  let photos = [];
  const directPhotosNode =
    node.photos || node.photo || node.images || node.image || node.pictures || node.picture;

  if (directPhotosNode) photos = deepCollectUrls(directPhotosNode);
  if (photos.length === 0) photos = deepCollectUrls(node);

  v.photos = photos.map(str).filter(Boolean);

  v.prix_original = v.prix;
  v.prix_final = v.prix;
  v.visible = true;

  v.id = buildId(v);
  return v;
}

// -----------------------
// Normalisation AUTO-GESTION (DETAIL)
// -----------------------
function normalizeAutogestionVehicle(node) {
  const v = normalizeBase({ source: "Auto-Gestion", raw: node });

  v.reference = str(node.vehicle_id || node.id || node.vehicleId);
  v.marque = str(node.carmaker);
  v.modele = str(node.model || node.mmodel || node.smodel);
  v.modele_version = str(node.motorisation || node.version_lbc);
  v.finition = str(node.finishing || node.finishing_foreign);
  v.energie = str(node.energy);
  v.boite_de_vitesse = str(node.transmission);
  v.carrosserie = str(node?.siv?.body_J2 || node?.siv?.body_J3);
  v.couleur = str(node.color);
  v.kilometrage = str(node.mileage);
  v.immat = str(node?.siv?.numberplate_A || node.numberplate);
  v.puissance_fiscale = str(node?.siv?.administrative_power_P6);
  v.nb_places = str(node?.siv?.seats_S1 || node.seats);
  v.emission_co2 = str(node.co2);
  // Pour Auto-Gestion, certains véhicules n'ont que l'année (`year`)
  // On la remonte dans `date_mec` et `millesime` pour qu'elle soit exploitable côté client.
  const agYear = str(node.year);
  const firstReg = str(node.first_registration_tms);
  v.date_mec = firstReg || agYear;
  v.millesime = agYear || v.millesime;
  v.prix = toInt(node?.ad?.price);

  v.photos = arr(node.photos).map(str).filter(Boolean);

  v.extra_fields = {
    status: node.status,
    title: node.title,
    vo_number: node.vo_number,
    company_id: node.company_id,
    company_name: node.company_name,
    park_id: node.park_id,
    park: node.park,
    location: node.location,
    ad: node.ad || null,
    siv: node.siv || null,
    condition: node.condition || null,
    estimate: node.estimate || null,
  };

  v.prix_original = v.prix;
  v.prix_final = v.prix;
  v.visible = true;

  // Auto-gestion: pas toujours de VIN => id stable basé sur reference
  v.id = buildId({ ...v, vin: "" });

  return v;
}

// -----------------------
// Lire les fichiers Storage
// -----------------------
async function downloadText(path) {
  const [buf] = await bucket.file(path).download();
  return buf.toString("utf8");
}

async function readLatestMc() {
  const txt = await downloadText(PATH_MC);
  const data = JSON.parse(txt);
  return Array.isArray(data) ? data : [];
}

async function readLatestAutogestion() {
  const txt = await downloadText(PATH_AG);
  const data = JSON.parse(txt);
  return Array.isArray(data) ? data : [];
}

/**
 * ✅ IMEXSO : supporte CSV avec header OU sans header
 * - si header → objets
 * - si pas header → arrays (positions)
 */
async function readLatestImexso() {
  const txt = await downloadText(PATH_IMEXSO);

  const firstLine = (txt.split("\n")[0] || "").toLowerCase();
  const looksLikeHeader =
    firstLine.includes("marque") ||
    firstLine.includes("modele") ||
    firstLine.includes("vin") ||
    firstLine.includes("reference");

  if (looksLikeHeader) {
    const parsed = Papa.parse(txt, { header: true, skipEmptyLines: true });
    return Array.isArray(parsed.data) ? parsed.data : [];
  }

  const parsed = Papa.parse(txt, { header: false, skipEmptyLines: true });
  return Array.isArray(parsed.data) ? parsed.data : [];
}

/**
 * ATB : détection robuste des véhicules
 * - Ne dépend pas du nom des tags (vehicule/vehicle)
 * - Ne déduplique PAS ici
 */
async function readLatestAtb() {
  const xml = await downloadText(PATH_ATB);

  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: "@_",
    parseTagValue: true,
    trimValues: true,
  });

  const obj = parser.parse(xml);
  const candidates = [];

  const VEHICLE_KEYS = [
    "vin", "chassis", "reference", "ref", "id",
    "marque", "make", "modele", "model",
    "version", "finition",
    "energie", "fuel", "carburant",
    "prix", "price",
    "kilometrage", "km", "mileage",
    "immat", "immatriculation",
    "photo", "photos", "image", "images", "pictures", "picture",
  ];

  function scoreVehicle(o) {
    if (!o || typeof o !== "object") return 0;
    const keys = Object.keys(o).map((k) => k.toLowerCase());
    let score = 0;
    for (const k of VEHICLE_KEYS) if (keys.includes(k)) score++;
    if (keys.includes("photos") || keys.includes("images") || keys.includes("pictures")) score += 2;
    return score;
  }

  function walk(node) {
    if (!node) return;

    if (Array.isArray(node)) {
      for (const it of node) walk(it);
      return;
    }

    if (typeof node !== "object") return;

    const s = scoreVehicle(node);
    if (s >= 3) candidates.push(node);

    for (const v of Object.values(node)) walk(v);
  }

  walk(obj);

  logger.info("[ATB] Candidates detected (no dedup here)", { count: candidates.length });
  return candidates;
}

// -----------------------
// Merge -> vehicules_final.json
// -----------------------
async function mergeAllToFinalJson(triggeredBy) {
  logger.info("[MERGE] Start", { triggeredBy, bucket: BUCKET_NAME });

  let mcRaw = [];
  let imexsoRaw = [];
  let atbRaw = [];
  let agRaw = [];

  try { mcRaw = await readLatestMc(); } catch (e) { logger.warn("[MERGE] MC read failed", e); }
  try { imexsoRaw = await readLatestImexso(); } catch (e) { logger.warn("[MERGE] IMEXSO read failed", e); }
  try { atbRaw = await readLatestAtb(); } catch (e) { logger.warn("[MERGE] ATB read failed", e); }
  try { agRaw = await readLatestAutogestion(); } catch (e) { logger.warn("[MERGE] AUTOGESTION read failed", e); }

  // Debug IMEXSO (colonne T)
  if (Array.isArray(imexsoRaw?.[0])) {
    logger.info("[IMEXSO DEBUG] first row shape", {
      columns: imexsoRaw[0].length,
      colT: imexsoRaw[0][19],
    });
  }

  const mc = mcRaw.map(normalizeMcVehicle);

  const imexso = imexsoRaw.map((r) => {
    if (Array.isArray(r)) return normalizeImexsoRowByPosition(r);
    return normalizeImexsoRow(r);
  });

  const atb = atbRaw.map(normalizeAtbVehicle);
  const autogestion = agRaw.map(normalizeAutogestionVehicle);

  // ✅ on garde uniquement les véhicules avec photos (comme avant)
  const all = [...mc, ...imexso, ...atb, ...autogestion].filter(hasPhotos);

  // dédup par id
  const unique = new Map();
  for (const v of all) {
    if (!unique.has(v.id)) unique.set(v.id, v);
  }
  const finalVehicles = Array.from(unique.values());

  const out = {
    generated_at: new Date().toISOString(),
    source_files: {
      imexso: PATH_IMEXSO,
      atb: PATH_ATB,
      mc: PATH_MC,
      autogestion: PATH_AG,
    },
    counts: {
      mc_total: mc.length,
      imexso_total: imexso.length,
      atb_total: atb.length,
      autogestion_total: autogestion.length,
      kept_with_photos: finalVehicles.length,
    },
    vehicules: finalVehicles,
  };

  const json = JSON.stringify(out, null, 2);
  await saveToBucket(PATH_OUT, json, "application/json; charset=utf-8");

  logger.info("[MERGE] Done", {
    outFile: PATH_OUT,
    kept: finalVehicles.length,
    counts: out.counts,
  });
}

// -----------------------
// Schedule commun (imports)
// -----------------------
const SCHEDULE = { schedule: "every 3 hours", timeZone: "Europe/Paris" };

// =======================
// 1) IMEXSO import
// =======================
exports.cronImportImexso = onSchedule(SCHEDULE, async () => {
  // Ajout de ?i=1 pour récupérer l'ensemble du stock IMEXSO
  const url = "https://app-garage.lovestoblog.com/imexso_latest.php?i=1";
  logger.info("[IMEXSO] Start", { url, outPath: PATH_IMEXSO });

  const csv = await fetchTextOrThrow(url, "IMEXSO");
  if (!csv || csv.trim().length === 0) throw new Error("[IMEXSO] CSV vide");

  await saveToBucket(PATH_IMEXSO, csv, "text/csv; charset=utf-8");
  logger.info("[IMEXSO] Done", { bytes: Buffer.byteLength(csv, "utf8") });
});

// =======================
// 2) ATB import
// =======================
exports.cronImportAtb = onSchedule(SCHEDULE, async () => {
  const url = "https://flux.atbauto.com/v2/359487.xml";
  logger.info("[ATB] Start", { url, outPath: PATH_ATB });

  const xml = await fetchTextOrThrow(url, "ATB");
  if (!xml || xml.trim().length === 0) throw new Error("[ATB] XML vide");

  await saveToBucket(PATH_ATB, xml, "application/xml; charset=utf-8");
  logger.info("[ATB] Done", { bytes: Buffer.byteLength(xml, "utf8") });
});

// =======================
// 3) MC import (filtre sans photos)
// =======================
exports.cronImportMc = onSchedule(SCHEDULE, async () => {
  const url = "https://api.mcautomobiles.com/vehicules?format=json";
  logger.info("[MC] Start", { url, outPath: PATH_MC });

  const data = await fetchJsonOrThrow(url, "MC");
  if (!Array.isArray(data)) throw new Error("[MC] Réponse inattendue : pas un tableau");

  const filtered = data.filter((v) => v && Array.isArray(v.photos) && v.photos.length > 0);
  const json = JSON.stringify(filtered, null, 2);

  await saveToBucket(PATH_MC, json, "application/json; charset=utf-8");
  logger.info("[MC] Done", { total: data.length, kept: filtered.length });
});

// =======================
// 4) AUTO-GESTION import (LIST + DETAILS)
// =======================
exports.cronImportAutogestion = onSchedule(SCHEDULE, async () => {
  const CONSUMER_KEY = process.env.AUTOGESTION_CONSUMER_KEY || "Hhd6AweNPwhYDokbkb6kxhPhYL63keNu";
  const CONSUMER_SECRET = process.env.AUTOGESTION_CONSUMER_SECRET || "YqFNu9WUoHMHRUuBjepU3fJHLkWc5diF";

  const API_URL = "https://www.auto-gestion.net/ag-api";
  const urlList = `${API_URL}/ag_vehicle`;

  logger.info("[AUTO-GESTION] Start (LIST + DETAILS)", { urlList, outPath: PATH_AG });

  const oauth = OAuth({
    consumer: { key: CONSUMER_KEY, secret: CONSUMER_SECRET },
    signature_method: "HMAC-SHA1",
    hash_function(base_string, key) {
      return crypto.createHmac("sha1", key).update(base_string).digest("base64");
    },
  });

  const signedGet = async (url) => {
    const authHeader = oauth.toHeader(oauth.authorize({ url, method: "GET" }));
    return await fetchJsonOrThrow(url, "AUTO-GESTION", {
      headers: {
        Authorization: authHeader.Authorization,
        Accept: "application/json",
      },
    });
  };

  // 1) LISTE
  const listData = await signedGet(urlList);
  const list = Array.isArray(listData)
    ? listData
    : Array.isArray(listData?.data)
    ? listData.data
    : Array.isArray(listData?.items)
    ? listData.items
    : [];

  const ids = list
    .map((x) => x?.vehicle_id || x?.id || x?.vehicleId)
    .map((x) => String(x || "").trim())
    .filter(Boolean);

  logger.info("[AUTO-GESTION] Vehicle IDs found", { count: ids.length });

  // 2) DETAILS (avec photos)
  const CONCURRENCY = 5;
  const detailed = [];

  for (let i = 0; i < ids.length; i += CONCURRENCY) {
    const batch = ids.slice(i, i + CONCURRENCY);

    const results = await Promise.allSettled(
      batch.map(async (id) => {
        const urlDetail = `${API_URL}/ag_vehicle/${id}`;
        return await signedGet(urlDetail);
      })
    );

    for (const r of results) {
      if (r.status === "fulfilled" && r.value) detailed.push(r.value);
      else {
        logger.warn("[AUTO-GESTION] Detail failed", {
          reason: r.status === "rejected" ? r.reason?.message : "unknown",
        });
      }
    }
  }

  const kept = detailed.filter((v) => v && Array.isArray(v.photos) && v.photos.length > 0);
  const json = JSON.stringify(kept, null, 2);

  await saveToBucket(PATH_AG, json, "application/json; charset=utf-8");

  logger.info("[AUTO-GESTION] Done (DETAILS saved)", {
    ids_total: ids.length,
    detailed_total: detailed.length,
    kept_with_photos: kept.length,
    bytes: Buffer.byteLength(json, "utf8"),
  });
});

// -----------------------
// Storage Trigger : dès qu'un latest est écrit -> merge
// -----------------------
exports.onLatestUpdated = onObjectFinalized({ bucket: BUCKET_NAME }, async (event) => {
  const p = event.data.name || "";

  const isLatest = p === PATH_IMEXSO || p === PATH_ATB || p === PATH_MC || p === PATH_AG;
  if (!isLatest) return;

  if (p === PATH_OUT) return; // évite boucle

  await mergeAllToFinalJson(p);
});

// -----------------------
// Test manuel : imports + merge
// -----------------------
exports.runImportsNow = onRequest(
  {
    region: "europe-west1",
    timeoutSeconds: 540, // imports + merge peuvent être longs
  },
  async (req, res) => {
  try {
    logger.info("[TEST] Lancement manuel des imports + merge");

    await exports.cronImportImexso.run();
    await exports.cronImportAtb.run();
    await exports.cronImportMc.run();
    await exports.cronImportAutogestion.run();

    await mergeAllToFinalJson("manual_runImportsNow");

    res.status(200).json({
      status: "OK",
      message: "Imports + merge exécutés avec succès (IMEXSO/ATB/MC/AUTO-GESTION)",
      outFile: PATH_OUT,
      time: new Date().toISOString(),
    });
  } catch (error) {
    logger.error("[TEST] Erreur", error);
    res.status(500).json({ status: "ERROR", message: error.message });
  }
});
