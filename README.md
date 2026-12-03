# Memento

Le temps qui passe, en cases. Memento est une micro-application web légère et auto-hébergée qui montre où l’on en est : dans la semaine, dans l’année, dans une vie de 80 ans (en semaines ou jour par jour). Pensée pour le téléphone, installable comme une appli (PWA). Fichiers statiques et service worker, sans serveur, sans compte, sans compilation : tout se passe dans le navigateur et fonctionne hors ligne.

## Les échelles

On passe d’une échelle à l’autre en **pinçant l’écran**, n’importe où (deux doigts sur écran tactile, pincement du pavé tactile sur ordinateur), avec les boutons **− / +** de la barre du bas, avec les touches **−** et **+** du clavier, ou en touchant un des points de la barre.

| Échelle      | Cases                                   | Ce qu’on lit                                                      |
| ------------ | --------------------------------------- | ----------------------------------------------------------------- |
| **Mois**     | les 12 mois de l’année                  | mois en cours rempli au prorata, jours restants                   |
| **Semaines** | les 52 ou 53 semaines ISO de l’année    | *vue par défaut* : semaine en cours, écoulées, restantes          |
| **Années**   | 80 cases, une par année de vie          | âge, prochain anniversaire, part des 80 ans                       |
| **Vie en semaines** | 80 × 52 = 4 160 semaines depuis la naissance | semaines vécues, semaines jusqu’à 80 ans              |
| **Vie en jours**    | ≈ 29 220 jours depuis la naissance, une bande par année | jours vécus, jours jusqu’à 80 ans, prochain millier de jours |

`+` rapproche (vers Mois), `−` élargit (vers Vie en jours). L’échelle choisie est retenue et se retrouve dans l’adresse (`#mois`, `#semaines`, `#annees`, `#vie`, `#jours`).

Le pincement agit sur tout l’écran (en-tête, chiffres, grille, barre du bas), pas seulement sur la grille ; il est inactif quand un dialogue est ouvert. Le zoom natif du navigateur est donc remplacé par le changement d’échelle (le zoom clavier ctrl + / ctrl − du navigateur reste disponible sur ordinateur).

Dans chaque grille :

- **gris plein** : écoulé ;
- **ambre** : en cours, rempli selon l’avancement ;
- **vide** : à venir ;
- **point vert** : contient un jalon.

Au-dessus de la grille, une barre d’avancement (année ou vie) et trois chiffres clés.

## Jalons

Toucher une case ouvre son détail : dates, état (« écoulé il y a 3 semaines », « en cours, encore 4 jours », « dans 2 mois »), et les jalons de la période. On peut y **ajouter un jalon** (date + nom) : il apparaît sur toutes les échelles qui couvrent sa date. La liste complète, avec suppression, est dans les réglages.

## Réglages (icône ⚙︎)

- **Date de naissance** : demandée au premier lancement (on peut passer), modifiable à tout moment. Sans elle, les vues Années, Vie en semaines et Vie en jours invitent à la saisir.
- **Tous les jalons** : liste et suppression.
- **Sauvegarde** : export / import d’un fichier JSON, pour garder ses données ou les passer sur un autre appareil (le cache du navigateur peut être vidé).
- **Effacer les données de cet appareil**.

## Calculs

- Semaines **ISO 8601** (lundi → dimanche, semaine 1 = celle du 4 janvier) : une année compte 52 ou 53 semaines.
- Vue Vie en semaines : chaque ligne est une année d’âge, d’un anniversaire au suivant, découpée en 52 semaines ; la 52ᵉ absorbe le jour ou les deux jours restants. Cela garde des lignes alignées sur l’âge.
- Vue Vie en jours : chaque année d’âge (d’un anniversaire au suivant, 365 ou 366 jours) forme une bande de 3 lignes de 122 jours, soit environ 4 mois par ligne. Avec près de 30 000 cases, cette vue est dessinée sur un `<canvas>` plutôt qu’en éléments HTML, pour rester fluide sur téléphone ; toucher un jour ouvre son détail.
- Les dates sont traitées en jours calendaires (pas d’heure) : les changements d’heure ne décalent rien. Un 29 février devient un 28 les années non bissextiles.
- L’affichage se met à jour à minuit et au retour sur l’appli.

## Charte graphique

- **Logo** : une grille de 3 × 3 cases, quatre écoulées, une ambre (le présent), quatre à venir. Fichiers : `favicon.svg`, `favicon.ico`, `icons/`.
- **Couleurs** (thème sombre uniquement) :

  | Rôle            | Couleur   |
  | --------------- | --------- |
  | Fond            | `#0B0C0E` |
  | Surface         | `#141619` |
  | Ligne           | `#262A30` |
  | Encre           | `#ECE8E1` |
  | Écoulé          | `#8C8780` |
  | Présent         | `#E8A33D` |
  | À venir         | `#17191D` |
  | Jalon           | `#6FB7A8` |
  | Suppression     | `#FF7B70` |

- **Typographie** : *Fraunces* (titres et chiffres), *Figtree* (texte), via Google Fonts.
- **Mouvement** : la case en cours respire doucement ; la grille suit le pincement (depuis le point entre les doigts) et glisse d’une échelle à l’autre. Tout est coupé si le système demande moins d’animations.

---

## Lancer et héberger

Aucune installation : ce sont des fichiers statiques.

- En local : `npx serve .` puis `http://localhost:3000` (ou `python3 -m http.server`).
- En ligne : n’importe quel hébergement statique (GitHub Pages, Netlify, un serveur web…). Le service worker et l’installation demandent du HTTPS (ou `localhost`).

Les modules JavaScript ne se chargent pas en ouvrant `index.html` directement depuis le disque (`file://`) : passer par un petit serveur.

Après une mise à jour des fichiers, changer `VERSION` dans `sw.js` pour que les appareils récupèrent la nouvelle version.

## Données personnelles

La date de naissance et les jalons sont des **données personnelles**.

- Elles **ne quittent jamais le navigateur** (`localStorage`) : pas de serveur, pas de compte, pas de mesure d’audience. Seules les polices sont chargées depuis Google Fonts (à auto-héberger si l’on veut zéro appel externe).
- L’export produit un fichier sur l’appareil, que l’utilisateur garde où il veut.
- « Effacer les données de cet appareil » supprime tout.

## Structure

```
index.html
css/style.css
js/app.js                vues (mois, semaines, années, vie en semaines, vie en jours), rendu de la grille, détail d'une case, jalons, réglages
js/time-core.js          calcul du temps : jours calendaires, semaines ISO, âge, mise en forme française
js/gestures.js           zoom au geste sur tout l’écran : pincement tactile, pavé tactile, clavier
js/store.js              stockage dans le navigateur : préférences, jalons, export / import
sw.js                    service worker : hors ligne, cache des polices
manifest.webmanifest     installation sur l’écran d’accueil, raccourcis
icons/                   icônes de l’appli et badge
```

Données du navigateur (`localStorage`) :

```
memento:prefs        { birthDate: "AAAA-MM-JJ" | null, zoom: "mois" | "semaines" | "annees" | "vie" | "jours", hintSeen, welcomed }
memento:milestones   [{ id, date: "AAAA-MM-JJ", label, createdAt }]  (500 au plus)
```
