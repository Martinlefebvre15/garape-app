import { useEffect, useState } from "react";
import { CarImageGallery } from "./components/car-image-gallery";
import { CarSpecificationsCompact } from "./components/car-specifications-compact";
import { CarEquipmentCompact } from "./components/car-equipment-compact";
import { Badge } from "./components/ui/badge";
import {
  Calendar,
  Gauge,
  Fuel,
  Cog,
  PaintBucket,
  Phone,
  MapPin,
  Mail,
} from "lucide-react";

import { ref, getDownloadURL } from "firebase/storage";
import { storage, db } from "../firebase-config";
import { doc, getDoc, collection, getDocs } from "firebase/firestore";

// ---------------------------
// Helpers communs (alignés HTML)
// ---------------------------

const TVA_IMEXO = 0.20;

function norm(value: any): string {
  return String(value ?? "").trim();
}

function isObj(x: any): x is Record<string, any> {
  return x && typeof x === "object" && !Array.isArray(x);
}

function equipLabel(it: any): string {
  if (it === null || it === undefined) return "";
  if (typeof it === "string") return norm(it);
  if (isObj(it)) {
    return norm(
      it.intitule || it.label || it.nom || it.value || ""
    );
  }
  return norm(String(it));
}

function normalizeEquipArray(val: any): any[] {
  if (Array.isArray(val)) return val;

  if (typeof val === "string") {
    const s = val.trim();
    if (!s) return [];
    const parts = s
      .split(/\r?\n|;|,(?!\d)/g)
      .map((x) => x.trim())
      .filter(Boolean);
    return parts.length ? parts : [s];
  }

  if (isObj(val)) {
    if (Array.isArray((val as any).list)) return (val as any).list;
    if (Array.isArray((val as any).items)) return (val as any).items;
  }

  return [];
}

function getEquipments(v: any) {
  // Blocs normalisés principaux
  const serie = normalizeEquipArray(v?.equipements_serie);
  const options = normalizeEquipArray(v?.equipements_options);
  const absents = normalizeEquipArray(v?.equipements_absents);

  // Sources supplémentaires (toujours ajoutées),
  // pour couvrir tous les flux (Autojulien, ATB, Auto-Gestion, etc.)
  const extraSerie = [
    ...normalizeEquipArray(v?.equipements), // ATB : string "equipements"
    ...normalizeEquipArray(v?.equipments), // Autojulien : array "equipments"
    ...normalizeEquipArray(v?.serie),
    ...normalizeEquipArray(v?.equipement || v?.equipment),
    ...normalizeEquipArray(v?.raw?.equipments),
    ...normalizeEquipArray(v?.raw?.equipements),
  ];

  // On fusionne les séries + extras dans la partie "série"
  const serieAll = [...serie, ...extraSerie];

  return {
    serie: serieAll,
    options,
    absents,
  };
}

// ---------------------------
// Détection flux Auto-Gestion
// (alignée sur la logique HTML)
// ---------------------------

function normalizeKey(value: any): string {
  return norm(value)
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "");
}

function getRawSource(v: any): string {
  if (!v) return "";
  return (
    v.source ??
    v.provider ??
    v.fournisseur ??
    v.vendor ??
    v.feed ??
    v.flux ??
    v.stock_source ??
    v.import_source ??
    ""
  );
}

function getSourceKey(v: any): string {
  const raw = getRawSource(v);
  const k = normalizeKey(raw);

  if (k.includes("autogestion") || (k.includes("auto") && k.includes("gestion"))) {
    return "autogestion";
  }
  if (k.includes("imexso")) {
    return "imexso";
  }
  return k;
}

function isAutoGestion(v: any): boolean {
  return getSourceKey(v) === "autogestion";
}

export default function App() {
  const [vehicle, setVehicle] = useState<any>(null);
  const [finalPrice, setFinalPrice] = useState<number | null>(null);
  const [copied, setCopied] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    const loadVehicle = async () => {
      try {
        const params = new URLSearchParams(window.location.search);
        const id = params.get("id");

        // 🔥 Chargement JSON depuis Firebase Storage
        const fileRef = ref(storage, "vehicules_final.json");
        const url = await getDownloadURL(fileRef);
        const res = await fetch(url, { cache: "no-store" });
        const data = await res.json();

        const list = Array.isArray(data?.vehicules)
          ? data.vehicules
          : [];

        const found = list.find(
          (v: any) =>
            String(v.id) === String(id) ||
            String(v.reference) === String(id)
        );

        if (!found) return;

        setVehicle(found);

        // ==========================
        // 🔥 LOGIQUE MARGES (adaptée HTML)
        // ==========================

        let basePrice = Number(found.prix_original ?? found.prix ?? 0);

        // 0️⃣ bis – TVA IMEXSO (identique cartes HTML)
        if (getSourceKey(found) === "imexso" && Number.isFinite(basePrice)) {
          basePrice = Math.round(basePrice * (1 + TVA_IMEXO));
        }

        // 0️⃣ Auto-Gestion : aucune marge appliquée (ni manuelle, ni carrosserie)
        if (isAutoGestion(found)) {
          setFinalPrice(basePrice || null);
          return;
        }

        // 1️⃣ Marge manuelle prioritaire
        const snapVehicule = await getDoc(doc(db, "vehicules", found.id));
        if (snapVehicule.exists()) {
          const manual = snapVehicule.data()?.marge_manuelle;

          if (manual?.valeur !== undefined) {
            const val = Number(manual.valeur);

            if (manual.type === "percent") {
              setFinalPrice(Math.round(basePrice * (1 + val / 100)));
              return;
            }

            if (manual.type === "fixe" || manual.type === "fixed") {
              setFinalPrice(Math.round(basePrice + val));
              return;
            }
          }
        }

        // 2️⃣ Marge carrosserie
        const snapMarges = await getDocs(collection(db, "marges_types"));

        snapMarges.forEach((docSnap) => {
          if (docSnap.id === (found.carrosserie || "sans carrosserie")) {
            const data = docSnap.data();
            const marge = data?.occasion || data;

            if (marge?.value != null) {
              if (marge.type === "percent") {
                basePrice = Math.round(
                  basePrice * (1 + marge.value / 100)
                );
              } else {
                basePrice = Math.round(
                  basePrice + marge.value
                );
              }
            }
          }
        });

        setFinalPrice(basePrice);

      } catch (err) {
        console.error("Erreur chargement véhicule :", err);
      }
    };

    loadVehicle();
  }, []);

  if (!vehicle) {
    return (
      <div className="min-h-screen flex items-center justify-center text-xl">
        Chargement du véhicule...
      </div>
    );
  }

  const carImages =
    vehicle.photos && vehicle.photos.length > 0
      ? vehicle.photos
      : ["https://via.placeholder.com/800x600"];

  const specifications = {
    general: [
      { label: "Marque", value: vehicle.marque },
      { label: "Modèle", value: vehicle.modele },
      { label: "Version", value: vehicle.finition },
      { label: "1ère mise en circulation", value: vehicle.date_mec },
      {
        label: "Kilométrage",
        value: vehicle.kilometrage
          ? vehicle.kilometrage + " km"
          : "",
      },
    ],
    technical: [
      { label: "Carburant", value: vehicle.energie },
      { label: "Boîte", value: vehicle.boite_de_vitesse },
      { label: "CO2", value: vehicle.emission_co2 },
      { label: "Puissance", value: vehicle.puissance_reelle },
    ],
    dimensions: [
      { label: "Nombre de portes", value: vehicle.nb_portes },
      { label: "Nombre de places", value: vehicle.nb_places },
      { label: "Couleur", value: vehicle.couleur },
      { label: "Carrosserie", value: vehicle.carrosserie },
    ],
  };

  const eq = getEquipments(vehicle);
  const comfort = eq.serie.map(equipLabel).map(norm).filter(Boolean);
  const others = [...eq.options, ...eq.absents]
    .map(equipLabel)
    .map(norm)
    .filter(Boolean);

  const equipment = {
    confort: comfort,
    securite: [],
    multimedia: [],
    autre: others,
  };

  const params = new URLSearchParams(window.location.search);
  const backParam = params.get("back");

  const handleBack = () => {
    if (backParam) {
      window.location.href = decodeURIComponent(backParam);
    } else {
      window.history.back();
    }
  };

  const handleCopyLink = async () => {
    const url = window.location.href;

    try {
      if (navigator.clipboard && (window as any).isSecureContext !== false) {
        await navigator.clipboard.writeText(url);
      } else {
        const input = document.createElement("input");
        input.value = url;
        document.body.appendChild(input);
        input.select();
        document.execCommand("copy");
        document.body.removeChild(input);
      }
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch (e) {
      console.warn("Copie du lien impossible", e);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <header className="topbar">
        <div className="site-header-inner">
          <a
            href="https://www.autojulien-maubeuge.fr/"
            className="site-logo"
          >
            <img
              src="https://static.wixstatic.com/media/a74654_fc5948af3457497a8ff669b43577a5df~mv2.png"
              alt="Auto's Julien"
            />
          </a>
          <nav className="site-nav" aria-label="Navigation principale">
            <a href="https://www.autojulien-maubeuge.fr/">Accueil</a>
            <a href="#" className="active">
              Nos véhicules
            </a>
            <a href="https://www.autojulien-maubeuge.fr/about">
              Qui sommes nous
            </a>
            <a href="https://www.autojulien-maubeuge.fr/blank-1-1-1-1">
              Carte grise
            </a>
            <a href="https://www.autojulien-maubeuge.fr/contact">Contact</a>
          </nav>
          <a
            href="https://www.autojulien-maubeuge.fr/contact"
            className="site-contact-btn desktop-only"
          >
            Contact
          </a>
          <button
            type="button"
            aria-label="Ouvrir le menu"
            className={`site-menu-toggle ${
              mobileMenuOpen ? "is-open" : ""
            }`}
            onClick={() => setMobileMenuOpen((v) => !v)}
          >
            <span className="site-menu-toggle-icon" />
          </button>
        </div>
      </header>

      {/* Menu mobile plein écran */}
      <div
        className={`site-mobile-menu ${
          mobileMenuOpen ? "open" : ""
        }`}
        aria-hidden={mobileMenuOpen ? "false" : "true"}
      >
        <button
          type="button"
          aria-label="Fermer le menu"
          className="site-mobile-menu-close"
          onClick={() => setMobileMenuOpen(false)}
        >
          <span />
        </button>
        <nav
          className="site-mobile-menu-nav"
          aria-label="Navigation principale mobile"
        >
          <a href="https://www.autojulien-maubeuge.fr/">
            Accueil
          </a>
          <a href="#" className="active">
            Nos véhicules
          </a>
          <a href="https://www.autojulien-maubeuge.fr/about">
            Qui sommes nous
          </a>
          <a href="https://www.autojulien-maubeuge.fr/blank-1-1-1-1">
            Carte grise
          </a>
          <a href="https://www.autojulien-maubeuge.fr/contact">
            Contact
          </a>
        </nav>
      </div>

      <main className="container mx-auto px-4 py-8">
        <div className="mb-4 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleBack}
            className="inline-flex items-center gap-2 text-sm font-medium px-3 py-1.5 rounded-full bg-gray-900 text-white hover:bg-black transition-colors"
          >
            <span>←</span>
            <span>Retour au catalogue</span>
          </button>
          <button
            type="button"
            onClick={handleCopyLink}
            className="inline-flex items-center gap-2 text-xs sm:text-sm font-medium px-3 py-1.5 rounded-full bg-white text-gray-900 border border-gray-300 hover:bg-gray-50 transition-colors"
          >
            <span>🔗</span>
            <span>
              {copied
                ? "Lien copié"
                : "Copier le lien de l'annonce"}
            </span>
          </button>
        </div>
        <div className="mb-6">
          <div className="flex items-start justify-between mb-4">
            <div>
              <h2 className="text-3xl font-bold text-gray-900 mb-2">
                {vehicle.marque} {vehicle.modele} {vehicle.finition}
              </h2>
              <p className="text-gray-600 text-sm mb-1">
                Référence : {vehicle.reference || vehicle.id}
              </p>
              {vehicle.date_mec && (
                <p className="text-gray-600 text-sm">
                  1ère mise en circulation : {vehicle.date_mec}
                </p>
              )}
            </div>

            <div className="text-right">
              <div className="text-3xl font-bold text-blue-900 mb-1">
                {finalPrice !== null
                  ? finalPrice.toLocaleString("fr-FR") + " €"
                  : ""}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 mb-6">
            <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-lg shadow-sm">
              <Calendar className="h-4 w-4 text-blue-600" />
              <span className="text-sm">{vehicle.date_mec}</span>
            </div>
            <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-lg shadow-sm">
              <Gauge className="h-4 w-4 text-blue-600" />
              <span className="text-sm">
                {vehicle.kilometrage} km
              </span>
            </div>
            <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-lg shadow-sm">
              <Fuel className="h-4 w-4 text-blue-600" />
              <span className="text-sm">{vehicle.energie}</span>
            </div>
            <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-lg shadow-sm">
              <Cog className="h-4 w-4 text-blue-600" />
              <span className="text-sm">
                {vehicle.boite_de_vitesse}
              </span>
            </div>
            <div className="flex items-center gap-2 bg-white px-4 py-2 rounded-lg shadow-sm">
              <PaintBucket className="h-4 w-4 text-blue-600" />
              <span className="text-sm">{vehicle.couleur}</span>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <CarImageGallery images={carImages} />

            <div className="bg-white rounded-lg shadow-sm p-6">
              <h3 className="text-xl font-semibold mb-4">
                Description
              </h3>
              <p className="text-gray-700 leading-relaxed">
                {vehicle.description || "Aucune description."}
              </p>
            </div>
          </div>

          <div className="lg:col-span-1">
            <div className="sticky top-4 space-y-6">
              <CarSpecificationsCompact
                specifications={specifications}
              />
              <CarEquipmentCompact equipment={equipment} />

              <div className="bg-red-500 text-white rounded-lg shadow-sm p-6">
                <h3 className="font-semibold mb-4">
                  Contactez-nous
                </h3>
                <div className="space-y-3 text-sm">
                  <div className="flex items-center gap-3">
                    <Phone className="h-4 w-4 text-white" />
                    03 27 64 00 61
                  </div>
                  
                  <div className="flex items-start gap-3">
                    <MapPin className="h-4 w-4 text-white mt-0.5" />
                    1 Rue Saint-Antoine, 59600 Maubeuge
                  </div>

                  <div className="flex items-start gap-3">
                    <Mail className="h-4 w-4 text-white mt-0.5" />
                    autojulien@orange.fr
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </main>

      {/* Footer aligné sur client-v2 */}
      <section className="site-footer-cta">
        <div className="site-footer-cta-inner">
          <div>
            <h2>Contactez-nous ou rendez-nous visite</h2>
          </div>
          <div>
            <p>
              Besoin d’un essai, d’une estimation de reprise ou
              d’une information sur un véhicule ? Notre équipe est
              là pour vous répondre rapidement et efficacement.
            </p>
            <a
              href="https://www.autojulien-maubeuge.fr/contact"
              className="site-contact-btn"
            >
              Contactez-nous
            </a>
          </div>
        </div>
      </section>

      <footer className="site-footer-main">
        <div className="site-footer-main-inner">
          <div>
            <div className="site-footer-logo">
              <a href="https://www.autojulien-maubeuge.fr/">
                <img
                  src="https://static.wixstatic.com/media/a74654_fc5948af3457497a8ff669b43577a5df~mv2.png"
                  alt="Auto's Julien"
                />
              </a>
            </div>
          </div>
          <div>
            <div className="site-footer-col-title">Menu</div>
            <div className="site-footer-links">
              <a href="https://www.autojulien-maubeuge.fr/">
                Accueil
              </a>
              <a href="https://www.autojulien-maubeuge.fr/about">
                Qui sommes nous
              </a>
              <a href="#">Nos véhicules</a>
              <a href="https://www.autojulien-maubeuge.fr/contact">
                Contact
              </a>
            </div>
          </div>
          <div>
            <div className="site-footer-col-title">Contact</div>
            <div className="site-footer-contact">
              03 27 64 00 61
              <br />
              1 Rue Saint-Antoine, 59600 Maubeuge
            </div>
          </div>
          <div>
            <div className="site-footer-col-title">Légal</div>
            <div className="site-footer-links">
              <a href="https://www.autojulien-maubeuge.fr/privacy-policy">
                Mentions légales
              </a>
              <a href="https://www.autojulien-maubeuge.fr/terms-and-conditions">
                Termes &amp; conditions
              </a>
            </div>
          </div>
        </div>
        <div className="site-footer-bottom">
          <span>© 2025 Auto's Julien</span>
          <span>Site réalisé par Martin Lefebvre</span>
        </div>
      </footer>
    </div>
  );
}