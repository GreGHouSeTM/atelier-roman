# Feuille de route — Atelier Roman

## Fait

**Fondations**
- Application locale (Next.js 16, React 19) servie sur `127.0.0.1`, interface en français, anglais et russe, thème clair et sombre.
- Design system unique (`globals.css`, `src/components/ui`), barre latérale du parcours en cinq étapes.
- État du roman partagé et enregistré automatiquement (`useProject`), mémoire du roman tenue à jour en arrière-plan.
- Moteur d'IA unique : Gemini et Groq en streaming, relance, bascule automatique, JSON validé, mode démonstration sans clé.

**Parcours**
- Préparer : brief, personnages, univers, avec propositions de l'IA champ par champ.
- Construire : plan en chapitres et scènes, génération du plan et premier jet des scènes.
- Écrire : manuscrit avec assistant, propositions avant/après à accepter ou refuser, notes ancrées, historique des versions de scène.
- Réviser : diagnostic de chapitre, analyse du roman, cohérence.
- Publier : métadonnées, couvertures typographiques ou image, aperçu, EPUB 3 validé par EPUBCheck, Word, impression PDF, Markdown, texte, traduction en copie.

**Autour du roman**
- Bibliothèque en couvertures, duplication, export, suppression confirmée.
- Sauvegarde automatique sur disque (une copie par jour, 30 jours), restauration depuis la Bibliothèque et les Réglages, copie de sécurité avant tout remplacement.
- Import Word, texte, Markdown, fichiers Atelier Roman et format structuré pour IA externe, avec détection des chapitres et des scènes, aperçu et gestion des conflits.
- Réglages : clés d'IA sans éditer de fichier, test de connexion, mémoire du roman, sauvegardes, mises à jour.
- Mise à jour automatique depuis GitHub (Windows), avec retour en arrière en cas d'échec.
- Lanceur Windows sur la version de production, préparée automatiquement à chaque nouvelle version.
- Tests de bout en bout par domaine et intégration continue sur la version de production.

## Idées pour la suite

- **Application Windows autonome** (Tauri ou Electron) : un vrai programme installable, sans Node.js ni fenêtre de commande.
- **Mises à jour hors Windows** (macOS, Linux) et sans jeton, si le dépôt devient public ou passe par des « releases ».
- **Sauvegarde dans un dossier synchronisé** au choix de l'auteur (OneDrive, Dropbox) depuis les Réglages, avec rappel quand la dernière copie est ancienne.
- **Import EPUB et ODT**, et export d'un chapitre isolé pour un relecteur.
- **Sagas** : plusieurs tomes partageant personnages et univers.
- **Génération longue en arrière-plan** qui continue après la fermeture de l'onglet.
- **Synchronisation entre appareils**, chiffrée, avec résolution de conflits scène par scène.
