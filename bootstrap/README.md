# Import de la source Atelier Roman

Le workflow `.github/workflows/import-source.yml` attend le fichier :

`bootstrap/atelier-roman-source-clean.zip`

Après son ajout sur la branche `main`, GitHub Actions vérifie son SHA-256, extrait le projet et crée automatiquement un commit à la racine du dépôt.

SHA-256 attendu :

`88a321d22018e1e87e080b8b519557acd2911430bd58f364e0bb673dc524bd61`

L'archive fournie par le mainteneur ne contient ni `.git`, ni `node_modules`, ni secret API.
