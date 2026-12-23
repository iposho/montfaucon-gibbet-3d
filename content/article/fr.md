---
title: Montfaucon dans le navigateur : les dessous techniques de la reconstitution 3D
description: Visite technique de la reconstitution 3D interactive du gibet de Montfaucon avec Three.js : maçonnerie instanciée, shaders d’altération, éclairage tiré du ciel, chaîne de post-traitement, qualité adaptative et mesures sur un vrai GPU.
---

Le gibet royal de Montfaucon a été démoli en 1760. Il en reste la description d’Henri Sauval, les dessins d’Eugène Viollet-le-Duc et quelques images plus anciennes. À partir de ces documents, j’ai construit un panorama interactif qui tourne dans le navigateur : environ 16 000 lignes de TypeScript et de GLSL sur Three.js, sans moteur de jeu et sans modèle tout fait du monument. Cet article explique comment l’ensemble est assemblé, quelles décisions ont tenu et lesquelles ont dû être refaites après mesure.

![La scène 3D de Montfaucon dans le navigateur : massif de pierre, piliers et silhouette de Paris](/assets/readme-hero.jpg)
*La scène finale : une maçonnerie faite de blocs séparés, le ciel comme source de lumière, le brouillard de hauteur et Paris au loin.*

Les outils : React 19, TypeScript, Three.js 0.187, GLSL, l’API Web Audio, Tailwind CSS 4, Vite 8 et Playwright pour les tests visuels. Le code source est public : [github.com/iposho/montfaucon-gibbet-3d](https://github.com/iposho/montfaucon-gibbet-3d).

## Ce qui est modélisé

Le gibet de pierre est élevé peu après 1303, sous Philippe IV le Bel, sur une butte au nord-est de l’enceinte de Charles V, au bord de la route de Paris à Meaux. C’est aujourd’hui le 10e arrondissement, près de la place du Colonel-Fabien. Les exécutions cessent vers 1627–1629, après la construction de l’hôpital Saint-Louis voisin.

Le modèle repose sur deux sources. Les dimensions viennent de Sauval (publié en 1724), la forme de l’article « Fourches patibulaires » du dictionnaire de Viollet-le-Duc (1854–1868) :

- un massif de pierre d’environ 14 × 10–12 m, haut de 4,6 m dans le modèle (les sources donnent de 4 à 6 m) ;
- 16 piliers d’environ 10 m sur trois côtés du massif, le quatrième restant ouvert et occupé par l’escalier ;
- trois étages de poutres de chêne garnies de chaînes ;
- un charnier voûté à l’intérieur du massif et une trappe au centre de la plate-forme, par laquelle on y jetait les restes.

![Coupe et plan de Montfaucon d’après Viollet-le-Duc](/assets/aistudio/image_e290122c.png)
*Coupe et plan tirés du dictionnaire de Viollet-le-Duc : le dessin principal que suit la géométrie.*

> La restitution de Viollet-le-Duc est plus stricte et plus symétrique que les images anciennes. La miniature de Jean Fouquet (vers 1460), la gravure de Chastillon (1608) et Sauval lui-même montrent deux étages de poutres et un massif plus bas. Le modèle en a trois : je suis Viollet-le-Duc de façon délibérée et je le signale dans l’interface, à la rubrique Archives.

## Architecture de l’application

L’interface et le moteur 3D sont strictement séparés. React gère l’état des panneaux, la langue et les fiches des repères. La classe `MontfauconSceneController` détient le moteur de rendu, le graphe de scène, les lumières, le post-traitement et la boucle d’animation. React ne sait rien de Three.js : il appelle les méthodes du contrôleur (`setAtmosphere`, `setTimeOfDay`, `setCutaway`, `setFreeView`) et reçoit en retour les coordonnées à l’écran des huit repères.

| Module | Rôle |
| --- | --- |
| `MontfauconScene.ts` | rendu, caméra, lumières, régulateur de qualité, boucle `tick()` |
| `monument.ts` | massif, 16 piliers, poutres, chaînes, escalier, charnier |
| `terrain.ts` | relief de la butte (`groundHeightAt`), route, rochers, arbres |
| `surroundings.ts` | ciel, croix de chemin, Paris, hôpital, corbeaux |
| `realismShaders.ts` | altération de la pierre, humidité, brouillard de hauteur |
| `postProcessing.ts` | chaîne de post-traitement |
| `mergeStatic.ts` | fusion des maillages statiques par matériau |
| `ambientAudio.ts` | son spatial procédural |

Les repères sont projetés à l’écran à chaque image ; ce code n’alloue donc rien : vecteurs et tampons sont créés une fois, hors de la boucle. Quand la caméra n’a pas bougé, l’écriture dans le DOM est tout simplement sautée.

## Une maçonnerie de blocs, pas une boîte texturée

Plaquez une texture de pierre sur un `BoxGeometry` et l’arête sort parfaitement droite, ce que l’œil repère aussitôt. Le massif, les corniches, l’arc et chaque pilier sont donc assemblés bloc par bloc avec `InstancedMesh`.

Le générateur `createSculptedStoneBlockGeo(variant)` produit trois formes de bloc : taillé net, à l’angle ébréché, et entaillé. À la pose, chaque instance reçoit un léger décalage et une inclinaison, et, par l’attribut `aStoneUv`, son propre décalage et sa propre rotation de texture. Deux pierres voisines ne se ressemblent jamais, alors qu’il n’existe que trois géométries. Un noyau sombre en retrait (`mortarCoreMat`), placé sous les blocs, se lit comme des joints de mortier.

Les détails viennent de la planche : une assise de socle en saillie, une corniche, un escalier ouvert de vingt marches entre deux parapets et un arc brisé au-dessus de son pied. Les poutres de chêne sont engagées dans les piliers et fléchissent un peu (environ 3 cm par travée), avec des colliers de fer forgé aux extrémités.

### La coupe du massif

Le mur ouest occupe un groupe à part, `cutawayWallGroup`. En mode coupe, il s’efface par transparence et glisse vers le bas, découvrant la voûte brisée du charnier, le tas d’ossements et les rais de lumière venus de la grille. Si c’est un préréglage de caméra qui a activé la coupe, elle se désactive seule dès que la caméra s’éloigne à plus de 25 m du charnier et revient en deçà de 18 m. Une coupe activée à la main n’est jamais annulée.

![Le charnier sous le massif en mode coupe](/assets/share/vault.jpg)
*Mode coupe : le mur ouest est retiré et la voûte de l’ossuaire apparaît.*

## Matériaux : un socle procédural et des scans Poly Haven

Les matériaux fonctionnent sur deux niveaux. Au démarrage, `textures.ts` génère des textures PBR procédurales de 1024×1024 : bruit FBM pour la couleur, filtre de Sobel pour les normales, textures de rugosité et d’occlusion séparées. La première image n’attend donc jamais le réseau.

Pendant la construction de la géométrie, `pbrTextures.ts` télécharge des scans de Poly Haven (licence CC0) et les substitue aux textures procédurales. Si le réseau est indisponible, la scène garde simplement ses matériaux procéduraux. Chaque jeu compte trois fichiers : couleur, normales et une texture ARM compactée (occlusion dans le rouge, rugosité dans le vert, métal dans le bleu).

| Jeu | Source Poly Haven | Usage |
| --- | --- | --- |
| `limestone` | `rock_05` | blocs du massif et des piliers, dallage, croix, rochers |
| `wood` | `rough_wood` | poutres, échelles, vantaux de la porte |
| `iron` | `rusty_metal_02` | chaînes, crochets, grille, gonds |
| `ground` | `grass_ground` | surface de la butte |
| `road` | `gravel_ground_01` | route de Meaux |
| `paris_*` | enduit, ardoise, brique, tuile | maisons, murs et toits du Paris lointain |

Le poids a dû être réduit deux fois. D’abord, la conversion du JPG au WebP a ramené les jeux 2K de 19,5 à 10,6 Mo. Ensuite, j’ai passé le sol et la route en 1K : ils couvrent la moitié de l’écran, mais sous le shader d’altération la différence avec le 2K ne se voit pas, et la paire pesait 7,8 Mo au lieu de 1,8. L’ensemble des textures représente maintenant environ 8 Mo.

## Shaders d’altération

Même une bonne texture 2K finit par se répéter sur un long mur. J’étends les matériaux standard de Three.js par `onBeforeCompile` : mes fragments GLSL sont insérés dans le shader d’origine de `MeshStandardMaterial`, tandis que l’éclairage, les ombres et l’éclairage d’environnement restent tels quels.

Ce que fait le correctif de `realismShaders.ts` :

- un bruit en coordonnées du monde module la couleur et la rugosité, si bien que la répétition de la texture ne se remarque plus ;
- les faces tournées vers le soleil (`dot(worldNormal, uSunDir)`) sont plus sèches et plus chaudes, les faces à l’ombre plus sombres et plus humides ;
- au pied de la maçonnerie, la pierre fonce et prend une teinte olive, et la crasse s’accumule sous les corniches ;
- des coulures de rouille descendent sous les étages de poutres, la suie monte au-dessus des torches du portail, et les fientes marquent le haut des piliers ;
- la mousse est faite de trois échelles de bruit (zone, touffe, moucheture) et se loge dans les joints sombres ;
- un paramètre commun `uWetness` monte pendant la pluie et retombe lentement ensuite.

La mousse a dû être réécrite. Dans la première version, elle couvrait un bloc entier d’un vert uni à bord net et ressemblait à de la peinture. Elle suit désormais la luminosité de la pierre et en conserve le grain.

À moins de 18 m, un effet de parallaxe (Parallax Occlusion Mapping) en quatre pas s’active. Il n’y a pas de carte de hauteur séparée : le canal rouge de la texture ARM, l’occlusion déjà chargée, sert de hauteur. La parallaxe est coupée sur mobile.

### Le brouillard de hauteur

Le `FogExp2` d’origine ne dépend que de la distance et voile autant la vallée que le sommet des piliers. J’ai ajouté à la densité un terme qui décroît avec la hauteur :

```glsl
float mfHeightTerm = exp(-max(0.0, vMfWorldPos.y - uHeightFogBase) * uHeightFogFalloff);
float mfEffectiveDensity = fogDensity + uHeightFogDensity * mfHeightTerm;
float fogFactor = 1.0 - exp(-mfEffectiveDensity * mfEffectiveDensity * vFogDepth * vFogDepth);
```

La brume reste au pied de la butte, tandis que piliers et poutres se détachent nettement sur le ciel. Le même fragment est greffé sur tous les matériaux de la scène, arbres et ville lointaine compris ; sans cela, certains objets ressortiraient du brouillard.

## Lumière : le ciel comme source d’éclairage

Une erreur courante dans les scènes d’extérieur sous Three.js consiste à utiliser `RoomEnvironment`. On obtient alors sur le métal les reflets blancs et rectangulaires de boîtes à lumière de studio. Dans `skyEnvironment.ts`, la carte d’environnement est tirée du ciel lui-même : une petite scène contient un dôme avec un dégradé de l’horizon au zénith, des trouées de nuages, un disque solaire et la lumière renvoyée par le sol, et l’on en tire un PMREM :

```ts
const pmrem = new THREE.PMREMGenerator(renderer);
pmrem.compileEquirectangularShader();
const envRT = pmrem.fromScene(envScene, 0.02);
```

La carte est reconstruite à chaque changement de temps. Le fer forgé et le calcaire mouillé prennent aussitôt des reflets de la couleur du ciel qui les surplombe.

La lumière directe est une seule `DirectionalLight`, avec une carte d’ombres de 2048×2048 sur ordinateur et de 1024×1024 sur téléphone. Le volume d’ombre est resserré à ±22 m autour du monument, soit environ 2 cm par texel : les ombres des chaînes et des crochets restent nettes. La carte d’ombres n’est pas redessinée à chaque image (`autoUpdate = false`), seulement quand le soleil a bougé ou qu’un objet portant une ombre a changé.

### Météo et heure du jour

Il existe cinq ambiances : jour couvert, coucher de soleil, brume du matin, nuit de lune et orage. Chacune réunit les couleurs du ciel, du brouillard et de la lumière, ainsi que l’intensité de la pluie, l’ombre des nuages et les éclairs. Le curseur de l’heure ne change pas d’ambiance ; il mélange les deux ambiances voisines en une ambiance intermédiaire à chaque appel de `setTimeOfDay(t)`.

L’orage réunit plusieurs éléments coordonnés : un éclair en zigzag fait de `LineSegments`, un flash du dôme céleste, une brève hausse de l’exposition et de l’éclairage d’environnement, puis le tonnerre avec un retard, comme pour une vraie distance à l’impact. La pierre se mouille peu à peu et des gouttes tombent des poutres et des chaînes.

L’adaptation de l’œil fonctionne ainsi : une passe distincte rend l’image HDR dans une cible de 16×16, le contrôleur la lit avec `readRenderTargetPixelsAsync` et ajuste l’exposition en douceur entre 0,85 et 1,2. En entrant dans le charnier obscur, l’image s’éclaircit en une ou deux secondes, pas d’un coup.

## Post-traitement

L’image traverse un `EffectComposer`. Les passes, dans l’ordre :

1. `RenderPass` rend la scène dans un tampon HDR en demi-précision.
2. `GTAOPass` ajoute l’occlusion dans les joints des blocs, sous les poutres et sur les marches ; 65 % de la résolution, 8 échantillons.
3. `SunShaftsPass` trace en espace écran les rayons du soleil ou de la lune, en demi-résolution.
4. `DistanceBlurShader` applique une légère profondeur de champ à la seule géométrie située au-delà de 55–140 m ; il réutilise le tampon de profondeur déjà calculé pour le GTAO.
5. `UnrealBloomPass` ajoute un halo discret en quart de résolution ; il est sauté par simple temps couvert.
6. `LuminanceMeterPass` mesure la luminosité pour l’adaptation de l’œil.
7. `CinematicGradeShader` applique vignettage, grain et virage séparé des hautes lumières et des ombres.
8. `OutputPass` applique la courbe tonale Khronos PBR Neutral et sort en sRGB.
9. `SMAAPass` lisse l’image terminée.

Cette dernière étape est née d’une mesure. Le lissage reposait d’abord sur un MSAA matériel 4× appliqué aux tampons HDR. Une décomposition du coût par effet, sur une vraie carte graphique (1440×812, densité de pixels 1,5), a montré que le MSAA était la part la plus chère de l’image : 68 ms sur 102. Le GTAO et la profondeur de champ réunis venaient ensuite, avec 58 ms. Suréchantillonner quatre fois des tampons en demi-précision coûtait plus que tout le reste du rendu. Le remplacer par un SMAA sur l’image finale a supprimé l’essentiel de cette charge.

La courbe tonale a changé elle aussi. Avec ACES, la pierre près des torches virait au rouge brique ; c’est donc Neutral qui est utilisée, et un paramètre d’adresse, `?tm=aces` ou `?tm=agx`, reste disponible pour comparer.

## Une scène vivante

Une butte immobile a l’air d’une maquette. La scène contient donc beaucoup de petits mouvements, presque tous calculés par la carte graphique :

- l’herbe est un seul `InstancedMesh` et un seul appel de dessin ; l’ondulation est calculée dans le vertex shader ;
- les branches et le feuillage des arbres bougent grâce à un module commun, `windSway.ts`, greffé sur les matériaux existants ;
- des corbeaux tournent au-dessus des piliers et se posent sur les poutres : ils picorent, sautillent et croassent, et chaque cri est lié à un oiseau précis ;
- des voyageurs marchent sur la route, des moulins tournent près du Paris lointain, la fumée monte des cheminées, et les fenêtres brillent la nuit et pendant l’orage ;
- les chaînes se balancent selon la force du vent réglée par un curseur de l’interface.

Les modèles de corbeaux, d’ossements et de voyageur sont des fichiers GLB de Poly Pizza ; le crâne est compressé avec meshopt (676 → 304 Ko). Tout le reste est construit par le code.

Il existe aussi une vue libre à la première personne : souris et touches `W A S D`, et sur téléphone un doigt pour regarder, deux pour se déplacer. Les limites sont réunies dans `FREE_VIEW_LIMITS` : pas moins de 1,7 m au-dessus du terrain, pas plus de 55 m de haut, pas plus de 88 m de la butte. Le massif et ses piliers sont pleins, mais on peut les survoler.

![Vue depuis la butte vers le Paris médiéval](/assets/share/parisView.jpg)
*La vue vers Paris. La ville est dessinée à environ 260 m de la butte, et non aux 3,5 km réels : la scène est comprimée pour le cadrage.*

## Du son sans un seul fichier audio

Tout le son est synthétisé avec l’API Web Audio. Le vent est un bruit rose filtré dont le volume et le timbre sont modulés par un oscillateur basse fréquence, avec des rafales aléatoires. Les grincements de chaînes et les croassements sont assemblés à partir d’oscillateurs et de salves de bruit. Le tonnerre est un coup sourd suivi d’une longue traîne de bruit.

Les sources sont placées dans l’espace : cris et grincements passent par un `PannerNode` en modèle HRTF, et le contrôleur transmet à chaque image la position de la caméra à `setListener`. Faites le tour du monument : les chaînes s’entendent du côté où elles pendent.

## Performances : des mesures aux décisions

Presque toutes les décisions de cette partie ont suivi une mesure au lieu de la précéder. Quatre outils sont intégrés à la scène :

| Touche | Effet |
| --- | --- |
| `P` | affichage : images par seconde, durée d’image, temps GPU, appels de dessin, triangles |
| `B` | parcours automatique de toutes les caméras et ambiances |
| `G` | décomposition du coût : durée médiane d’image avec chaque effet désactivé tour à tour |
| `J` | recherche des à-coups : images plus longues que 2,5 médianes et ce avec quoi elles coïncident |

Le temps GPU vient de l’extension `EXT_disjoint_timer_query_webgl2` (Chrome et Edge). C’est important : quand un portable en mode économie d’énergie plafonne à 30 images, la durée d’image ne dit rien de la charge réelle, alors que le temps GPU la donne.

### Ce que les mesures ont entraîné

**Appels de dessin.** Le profileur affichait 1 200 à 1 800 appels par image : chaque rameau, chaque maillon et chaque maison du Paris lointain formait son propre maillage. `mergeStaticByMaterial` parcourt un sous-arbre, regroupe les maillages par matériau, options d’ombre et disposition d’attributs, puis fige leurs transformations dans une seule géométrie. Les groupes animés ou commutables portent le drapeau `userData.noMerge`. Résultat : environ 500 objets de scène au lieu de 3 040, et 440 à 640 appels.

**Remplissage des pixels.** Après la fusion, il est apparu que l’image est limitée par le fragment shader et non par la géométrie. D’où le plafond de densité de pixels à 1,5 sur ordinateur, le GTAO à 65 % de la résolution et l’abandon à distance des couches fines du shader de pierre : pores, lichen et coulures ne sont plus calculés au-delà de 24–60 m.

**Démarrage.** L’initialisation s’exécutait autrefois d’un seul bloc synchrone, et l’utilisateur regardait un écran noir pendant une ou deux secondes. `init()` est maintenant découpé en étapes (rendu, matériaux, terrain, monument, environs, shaders, textures), la main étant rendue au navigateur entre chacune :

```ts
function yieldFrame(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => resolve()));
}
```

L’écran de chargement affiche l’étape et un pourcentage en trois langues, et les textures se téléchargent en parallèle de la construction de la géométrie.

### Le régulateur de qualité adaptatif

On ne peut pas deviner la carte graphique à l’avance ; la qualité se règle donc en cours de route. Il y a cinq niveaux :

| Niveau | Densité de pixels | Lissage | Profondeur de champ | GTAO et rayons | Halo | Détail de la pierre |
| --- | --- | --- | --- | --- | --- | --- |
| 0 | 1,5 | SMAA | oui | oui | oui | 1 |
| 1 | 1,25 | SMAA | non | oui | oui | 1 |
| 2 | 1,0 | SMAA | non | oui | oui | 0,5 |
| 3 | 1,0 | SMAA | non | non | oui | 0,5 |
| 4 | 0,8 | aucun | non | non | non | 0 |

Le régulateur fait la moyenne de la durée d’image sur des fenêtres de 45 images. Au-dessus de 21 ms en moyenne, le niveau baisse ; en dessous de 10,5 ms, il remonte, mais pas avant 45 secondes après une baisse, pour que la qualité ne fasse pas le yoyo :

```ts
if (avgMs > 21 && this.qualityTier < QUALITY_TIERS.length - 1) {
  this.qualityNoUpgradeUntil = now + 45000;
  this.applyQualityTier(this.qualityTier + 1);
} else if (avgMs < 10.5 && this.qualityTier > 0 && now > this.qualityNoUpgradeUntil) {
  this.qualityNoUpgradeUntil = now + 20000;
  this.applyQualityTier(this.qualityTier - 1);
}
```

Pendant un vol de caméra et tant que l’utilisateur fait glisser la scène, la fenêtre est remise à zéro : ces images ne sont pas représentatives. Trois images de suite dépassant une demi-seconde font baisser le niveau immédiatement. La touche `Q` fixe un niveau à la main.

Les chiffres, sans fard : la dernière mesure sur un portable donnait 14 à 18 images par seconde au niveau 0 et 34 à 46 au niveau 2. C’était avant le remplacement du MSAA par le SMAA, et la nouvelle mesure reste à faire. L’objectif, 60 images stables au niveau automatique sur un portable de milieu de gamme, n’est pas encore confirmé.

### Téléphones et rendu logiciel

Les appareils à pointeur grossier ou à écran étroit reçoivent un profil allégé : densité de pixels plafonnée à 1,25, ombres en 1024×1024, textures 1K, ni parallaxe ni chaîne de post-traitement. Si le navigateur rend en logiciel (SwiftShader ou llvmpipe), la densité tombe à 1 et les ombres sont coupées. Quand l’onglet est masqué, le rendu est en pause.

## Le site autour de la scène

Une scène WebGL seule est invisible pour les moteurs de recherche et les aperçus de liens ; une petite couche statique l’entoure donc.

- **La langue dans l’adresse.** Le russe est à la racine, l’anglais sous `/en/`, le français sous `/fr/`. Après la compilation, `scripts/prerender.ts` écrit un `index.html` par langue avec son titre, sa description, ses `hreflang`, son JSON-LD et le texte historique dans `#root`. React remplace ce texte par l’application au chargement.
- **Liens profonds.** `#vault`, `#entrance`, `#parisView` et l’identifiant de n’importe quel repère ouvrent la vue correspondante. L’adresse suit la vue en cours.
- **Un aperçu par vue.** Le fragment d’une adresse n’atteint jamais le serveur ; les sept vues ont donc de minuscules pages `/view/<id>/` dotées de leur propre image Open Graph. Elles redirigent vers l’application et sont exclues de l’indexation.
- **Les polices** sont servies depuis le même domaine (`@fontsource`), sans requête tierce au chargement.

### Tests visuels

`npm run e2e` lance Playwright dans un Chromium sans interface, en WebGL logiciel. Le test ouvre chacune des sept vues, vérifie que la caméra est arrivée sur le préréglage et que la console est propre, puis compare le canevas à une capture de référence, avec une tolérance de 10 % pour les nuages et les voyageurs en marche.

Il y avait un piège : sur un rendu logiciel lent, le régulateur baissait la qualité, et une même vue s’écartait de la référence de 15 %. Les tests sont désormais pris à un niveau fixé. Le contrôle de la console a aussi trouvé une vraie erreur : le crâne compressé, aux attributs Int16, ne pouvait pas fusionner avec les autres ossements en Float32, et il a fallu apprendre à `mergeStaticByMaterial` à convertir ces attributs.

## Ce qui n’a pas marché et la suite

- **Three.js est bloqué en 0.187.** La version 0.188 a retiré le `GTAOPass` pour WebGL et n’a gardé que la variante WebGPU. Aller plus loin suppose d’écrire une passe d’occlusion maison ou de migrer vers le moteur WebGPU.
- **Le KTX2 n’est pas fait.** Les jeux 2K restants (calcaire, bois, fer, environ 3,3 Mo) sont toujours en WebP : aucun encodeur Basis n’est intégré à la compilation.
- **Les à-coups restent inexpliqués.** Le parcours `B` montrait un 95e centile de 150 à 200 ms pour une image moyenne de 40 ms. La touche `J` a été écrite exactement pour cela, mais la cause n’est pas trouvée.
- **Les reflets dans les flaques** ne viennent pour l’instant que de la carte d’environnement. De vrais reflets en espace écran ou planaires sont prévus.
- **Sources primaires.** Les textes sont vérifiés d’après les Wikipédia française et anglaise, mais les chiffres de Sauval et la capacité doivent encore être confrontés à Sauval lui-même.

Le projet est diffusé sous licence CC BY-NC-SA 4.0. Les textures Poly Haven sont en CC0. Le code source, le journal des modifications et la comparaison source par source se trouvent dans le [dépôt](https://github.com/iposho/montfaucon-gibbet-3d).
