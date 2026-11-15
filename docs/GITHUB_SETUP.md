# Publier Atelier Roman dans un dépôt GitHub privé

Le dossier contient déjà un dépôt Git local sur la branche `main`. Aucun dépôt existant du compte n'a été réutilisé : le projet doit avoir son propre dépôt.

## 1. Créer le dépôt distant

Sur GitHub, choisir **New repository** et créer un dépôt nommé `atelier-roman` avec la visibilité **Private**.

Ne pas cocher les options d'initialisation README, `.gitignore` ou licence : le dépôt local possède déjà ces fichiers et son historique.

## 2. Ajouter le dépôt distant

Dans PowerShell, depuis le dossier `atelier-roman`, remplacer `OWNER` par le nom du compte ou de l'organisation GitHub :

```powershell
git remote add origin https://github.com/OWNER/atelier-roman.git
git push -u origin main
```

Si un remote `origin` existe déjà, vérifier son URL avant de le modifier :

```powershell
git remote -v
```

## 3. Vérifier les secrets

Le fichier `.env.local` est ignoré par Git. La clé `GEMINI_API_KEY` ne doit jamais être commitée ni ajoutée à une variable `NEXT_PUBLIC_*`.

Le dépôt doit rester privé. Les manuscrits, exports et sauvegardes sont des données personnelles et ne doivent pas être ajoutés au dépôt de code.
