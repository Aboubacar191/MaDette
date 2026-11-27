// Génère les PNG de l'icône PWA à partir du SVG source. À relancer uniquement si
// public/icons/icon.svg change. sharp n'est nécessaire qu'ici, jamais au runtime du serveur.
import sharp from "sharp";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const __dirname = dirname(fileURLToPath(import.meta.url));
const SRC = join(__dirname, "../public/icons/icon.svg");
const svg = readFileSync(SRC);

const cibles = [
  { fichier: "icon-192.png", taille: 192 },
  { fichier: "icon-512.png", taille: 512 },
  // Maskable : le SVG source garde déjà son dessin dans la zone de sécurité centrale.
  { fichier: "icon-maskable-512.png", taille: 512 },
];

for (const { fichier, taille } of cibles) {
  const dest = join(__dirname, "../public/icons", fichier);
  await sharp(svg, { density: 384 }).resize(taille, taille).png().toFile(dest);
  console.log(`généré : ${fichier} (${taille}x${taille})`);
}
