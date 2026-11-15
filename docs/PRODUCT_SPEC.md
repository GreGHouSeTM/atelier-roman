# Spécification produit — Atelier Roman

## Principes validés

1. **Deux modes, un seul projet.** Le mode Simple réduit la charge cognitive et expose les choix fondamentaux. Le mode Avancé donne accès à tous les paramètres. Changer de mode ne supprime jamais les valeurs déjà renseignées.
2. **Chaque champ est pilotable par l'auteur ou par l'IA.** Chaque champ de la configuration avancée propose une action IA individuelle. Une action globale peut compléter les champs vides. Par défaut, l'IA ne remplace jamais une valeur déjà fournie.
3. **Trois langues d'interface.** Français, anglais et russe. La langue de l'interface est indépendante de la langue choisie pour le roman.
4. **Local-first.** Les manuscrits et paramètres restent dans le stockage local de l'application. La clé IA est utilisée côté serveur uniquement.
5. **Génération non destructive.** Les propositions de l'IA sont toujours séparées des décisions validées par l'auteur. Les futures réécritures devront être annulables et versionnées.
6. **Échelle sans plafond produit arbitraire.** Les œuvres longues sont structurées en tomes, chapitres et scènes. Les limites de contexte, de débit, de génération et de budget des fournisseurs restent gérées techniquement.

## Mode Simple

Champs visibles : titre, pitch, genre, tonalité, langue de l'œuvre et longueur cible. Le bouton de remplissage IA complète les autres champs en arrière-plan, sans forcer l'utilisateur à passer en mode Avancé.

## Mode Avancé

Tous les champs : titre, sous-titre, pitch, synopsis, genre, sous-genre, thèmes, tonalité, point de vue, temps narratif, lieu, époque, public cible, nom/âge/profession du protagoniste, conflit central, direction de la fin, notes stylistiques, nombre de mots, nombre de chapitres et langue du roman.

Chaque champ a son action IA individuelle. Les champs des fiches de personnages et de lieux, ainsi que les titres, résumés et objectifs des chapitres/scènes, disposent également d’une proposition IA à la demande. Le panneau de consigne supplémentaire est transmis aux suggestions individuelles et globales.

## Localisation

La langue de l'interface est stockée séparément de la langue de l'œuvre. Les éléments à localiser à terme incluent tous les libellés, menus, validations, erreurs, aides, statuts de génération, exports et textes système visibles. Les prompts sont rédigés dans la langue du roman et la langue de l'interface sert à localiser les explications destinées à l'auteur.

## Règle d'écrasement

- Suggestion d'un champ : remplace uniquement le champ explicitement demandé, après action de l'auteur.
- Remplissage global : complète uniquement les champs vides.
- Régénération d'un champ rempli : autorisée uniquement via l'action individuelle sur ce champ.
- Aucune action IA ne doit modifier les autres champs ou le manuscrit sans action explicite.
