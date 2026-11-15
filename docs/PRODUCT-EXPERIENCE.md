# Atelier Roman — direction produit et expérience

Version de référence : 0.2.8  
Objectif : transformer le socle fonctionnel en un studio d'écriture cohérent, lisible et sûr, sans réduire sa puissance.

## Promesse produit

Atelier Roman accompagne un auteur de l'idée au livre prêt à partager. L'application doit expliquer le prochain pas sans imposer une méthode unique. L'IA propose ; l'auteur décide. Le projet reste local dans le navigateur, et les actions qui changent un texte doivent être explicites et réversibles quand c'est possible.

## Principes non négociables

1. **Progressive disclosure** — l'essentiel est visible ; les paramètres rares et les options expertes sont repliés.
2. **Une source de vérité** — une donnée narrative est éditée à un endroit de référence et réutilisée ailleurs en lecture.
3. **Auteur aux commandes** — aucune génération, réécriture ou correction ne remplace un texte existant sans aperçu et validation.
4. **État toujours lisible** — sauvegarde, génération, erreur, progression et protections doivent être explicites.
5. **Cohérence entre écrans** — navigation, en-têtes, champs, cartes, dialogues et boutons suivent les mêmes règles.
6. **Respect du travail déjà écrit** — IndexedDB, identifiants, annotations, historiques et métadonnées doivent être conservés lors d'une refonte.
7. **Responsive réel** — les tâches principales restent confortables au clavier, à la souris et sur écran étroit.

## Architecture de l'information

### Navigation principale d'un projet
- Vue d'ensemble : état du projet et raccourcis vers le prochain travail utile.
- Écriture : manuscrit libre ou scène sélectionnée.
- Plan : chapitres, scènes, objectifs et points de bascule.
- Personnages : fiches et relations narratives.
- Univers : lieux, règles et éléments de décor.

### Outils complémentaires
- Brief : référence du projet, synopsis et consignes.
- Génération : rédaction assistée scène par scène, reprise et pause.
- Révision : analyse d'un chapitre, notes de l'auteur, comparaison et validation.
- Analyse : contrôles structurels, observations et corrections groupées réversibles.
- Publication : métadonnées et exports.

## Modèle éditorial du brief

- **Idée de départ** : note spontanée de l'auteur. Elle peut rester brute et facultative.
- **Pitch** : présentation courte du concept et de ses enjeux, sans dérouler toute l'intrigue. Facultatif dans l'espace de travail.
- **Synopsis** : récit de l'histoire du début à la fin, y compris le dénouement. Référence principale des outils d'analyse et de planification.
- Le synopsis est édité dans le Brief, pas dans une seconde fenêtre concurrente.

## Parcours par écran et critères d'acceptation

### Bibliothèque
- L'action principale est de créer ou reprendre un roman.
- Recherche, import et sauvegarde restent secondaires mais faciles à trouver.
- Les données du navigateur ne sont jamais effacées lors d'une mise à jour de l'application.

### Création
- Un texte libre suffit pour démarrer.
- Langue et consigne personnelle sont facultatives.
- Une proposition IA est prévisualisée avant la création.
- Créer sans IA reste possible.

### Vue d'ensemble
- Afficher le titre, l'état et les indicateurs utiles du projet.
- Les cartes sont des raccourcis ; elles ne dupliquent pas des éditeurs complets.

### Brief
- Titre et synopsis sont prioritaires.
- Idée de départ, pitch et consignes détaillées restent repliés.
- Aucun champ existant n'est supprimé des données.

### Plan
- Distinguer la structure prévue du texte réellement rédigé.
- Verrouiller ou protéger les chapitres non remplaçables.
- Sauvegarder les lots générés et signaler le progrès et les erreurs.
- Ne pas confondre génération de plan et génération de prose.

### Génération
- Montrer le total de scènes, celles terminées et les mots produits.
- Offrir pause et reprise.
- Ignorer les scènes déjà rédigées en reprise.

### Studio
- La surface d'écriture domine l'écran.
- Le document sélectionné et son contexte sont identifiables.
- Le statut de sauvegarde est immédiat et vérifiable.
- Annotations, réécriture de sélection et continuation IA ne doivent jamais remplacer silencieusement le reste du texte.

### Personnages et univers
- Les formulaires utilisent les mêmes tailles, labels, états et actions IA.
- L'auteur peut enrichir un champ sans écraser les autres.
- Les identités de personnages et leurs noms historiques restent synchronisés.

### Révision et analyse
- Distinguer diagnostic, proposition, comparaison et application.
- Toute correction est examinable et sélectionnable.
- Les propositions conflictuelles sont signalées et ne peuvent pas être appliquées ensemble.
- L'historique permet un retour arrière sans écraser les modifications manuelles postérieures.

### Publication, import et paramètres
- L'import présente un aperçu et crée un nouveau projet sans remplacer un roman existant.
- Les exports indiquent clairement le format et ses limites.
- Les clés API et le jeton GitHub restent côté serveur / stockage sécurisé, jamais dans l'interface ou le dépôt.

## Système visuel

- Palette sombre à dominante vert profond, surface chaude, accent laiton discret.
- Titres éditoriaux avec sérif ; contrôles et textes utilitaires avec une police sans sérif lisible.
- Contraste renforcé pour les textes secondaires.
- Un seul niveau d'action primaire par zone.
- Contrôles tactiles d'au moins 40 px lorsque cela est pertinent.
- État de focus visible, mouvement réduit respecté, zones tactiles confortables.
- Pas de décor gratuit qui repousse le travail utile sous la ligne de flottaison.

## Qualité et validation

Avant toute publication :
- Vérifier le typage TypeScript et le build de production.
- Exécuter les parcours E2E : sauvegarde locale, modification du plan, réécriture de sélection, annotations, analyse éditoriale, annulation, import et mise à jour.
- Vérifier les écrans principaux à 390 px sans débordement horizontal.
- Vérifier le menu secondaire fermé par défaut et utilisable au clavier.
- Vérifier que les données persistées avant la refonte sont toujours lisibles.

## État de la feuille de route

0.2.8 consolide la hiérarchie visuelle, la navigation, le brief progressif et les premiers critères E2E. Les prochains incréments doivent traiter l'éditeur riche (sans sacrifier la sauvegarde locale), la mémoire narrative persistante, les fils d'intrigue et la chronologie, les sagas, les versions/branches et les exports éditoriaux avancés. Aucun de ces chantiers ne doit être simulé par une simple retouche graphique.
