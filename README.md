# Voiles de Quiberon

**[Jouer en ligne](https://kevinbdx35.github.io/-Voiles-de-Quiberon-/)**

Jeu de voile en 3D dans le navigateur : régates contre cinq adversaires IA, balades et navigation libre en baie de Quiberon. Three.js, Vite et JavaScript, sans moteur physique externe.

```bash
npm install
npm run dev      # http://localhost:5173
```

`npm run build` produit `dist/`, `npm run preview` le sert. `npm test` fait courir la flotte d'IA sans navigateur sur tous les parcours et les trois forces de vent, et vérifie la validation des bouées (`npm test -- 1` pour une version courte).

## Naviguer

| Touche | Action |
| --- | --- |
| Z, W, ↑ | Border et se mettre au rappel : accélérer |
| S, ↓ | Choquer l'écoute : ralentir |
| Q, A, ← / D, → | Bâbord / tribord |
| Espace | Virement ou empannage assisté |
| E | Réglage de voile assisté ou manuel |
| C, molette, glisser | Caméra, zoom, orbite |
| R | Redresser ou replacer le bateau |
| Échap | Pause |

Sur téléphone, la barre est progressive : posez le pouce sur la piste en bas à gauche et glissez. Un petit écart corrige le cap, un grand donne toute la barre. Les flèches restent disponibles dans Réglages.

Un voilier ne remonte pas face au vent : le secteur rouge du cadran est interdit. Pour monter, tirez des bords à environ 45° du vent. Les taches sombres sur l'eau sont de vraies risées : elles descendent le vent, avec 3 nœuds de plus environ en brise moyenne. Un message annonce celles qui arrivent sur votre route (réglable dans Réglages).

## Simulation

- **Voile** : portance et traînée calculées sur le vent apparent. La polaire, l'angle mort et le réglage optimal en découlent (`node tests/polar.mjs` l'affiche).
- **Coque** : résistance, dérive, inertie, gîte, rappel, dessalage. La stabilité est maximale vers 33° et s'annule vers 66° : par vent fort, une écoute bloquée ou un empannage brutal couche le bateau. On le redresse avec R, il repart plein d'eau et se vide en une quinzaine de secondes. Unités réelles ; seuls les déplacements sont accélérés (`SPEED_SCALE` dans `src/config.js`) pour garder du rythme.
- **Vent** : bascules, rafales localisées et dévent derrière les autres voiles.
- **Bouées** : règle de la ficelle. Il faut franchir le rayon d'entrée puis le rayon de sortie de la marque, du bon côté et dans le bon sens.
- **Pénalités** : bouée touchée 5 s ; collision 3 ou 5 s pour le bateau en tort (tribord prioritaire, puis sous le vent, puis bateau rattrapé).
- **IA** : même physique que le joueur, cinq profils dans `src/ai/strategy.js`.

## Navigation libre

Ni bouées, ni chrono limite, ni pénalités, et deux plans d'eau au choix (`WATERS` dans `src/config.js`), indépendants du parcours choisi dans « Régater » :

- **Baie de Quiberon** : la vraie côte et ses balises, de Port d'Orange à Port-Haliguen, avec la vraie marée. Deux cercles qui se recouvrent : 1 650 m autour du départ, devant la plage de Kerbourgnec, et 1 350 m autour d'un point au nord-est de Port-Haliguen (`beyond` dans `src/config.js`). On peut ainsi s'éloigner jusqu'à 4 km et entrer dans le port, dont les digues, les quais et les pontons arrêtent les bateaux.
- **Pleine eau** : de l'eau libre devant une côte imaginaire, sans roche ni marée. 650 m de rayon.

La touche M agrandit la carte. La carte suit le bateau avec sa trace, et une flèche indique le retour (l'école de voile dans la Baie de Quiberon, le point de départ en Pleine eau).

## Balades et carnet de bord

Cinq sorties à objectifs partent devant l'école de Kerbourgnec, avec le bateau choisi, à voile ou à la pagaie (`src/outings.js`) :

- **Port d'Orange** : longer la côte jusqu'au bout du môle et revenir, en passant au large des roches à l'aller comme au retour. La marée réelle s'applique ; le môle est solide, et le port assèche à basse mer.
- **Tour des balises** : l'Ours de Kerbourgnec, l'Ours de Kerret, Pierres Noires par le nord, le large de la pointe, puis l'école. La marée réelle s'applique, et la distance de passage s'élargit si le bateau manque d'eau près d'une balise.
- **Avant la basse mer** : virer la bouée F et rentrer avant que l'arrivée manque d'eau. Le délai dépend du bateau et du vent.
- **L'Ours à découvert** : attendre que la roche dépasse de 80 cm, en faire le tour, puis rentrer.
- **De port en port** : un aller simple de 5,2 km, par le môle de Port d'Orange, le large de la pointe et Pierres Noires, jusqu'à l'avant-port de Port-Haliguen. La marée réelle s'applique. C'est la seule balade qui ouvre le second plan d'eau, et la seule qui ne finit pas à l'école. `tests/crossing.mjs` la fait terminer à chaque bateau.

« Avant la basse mer » et « L'Ours à découvert » ont leur propre marée, accélérée : la descente se joue en quelques minutes, puis la mer reste étale. Chaque balade terminée ou perdue est notée au carnet (200 dernières), dans le navigateur, avec un record par bateau. Une balade abandonnée n'est pas notée.

## Heure et nuit

« Heure réelle » place le soleil là où il est vraiment à Quiberon, dans tous les modes (`src/sun.js`, calcul d'almanach, sans réseau), avec une lumière dorée puis orangée quand il descend. S'il fait nuit, seul le J/80 part de nuit, en navigation libre ou en balade ; les autres sorties gardent la lumière du crépuscule.

Le réglage « Moment » propose aussi une nuit de pleine lune, en navigation libre et en balade, avec le J/80 seulement : c'est le seul bateau du jeu à porter des feux de route (feu rouge et vert à l'avant, visible sur 112,5° de chaque bord, et feu blanc à l'arrière, visible sur 135°). Leur emplacement suit le [cahier des charges de construction du J/80](https://www.rzvnaarden.nl/bestanden/j80standardbuildingspecifications.pdf), point 39 : feu avant fixé sur le pont, feu arrière sur le balcon arrière. Le document ne donne pas de cotes : la position au centimètre est interprétée. Les feux de La Teignouse, de Port-Haliguen, de Sud Banc Quiberon, de Basse Nouvelle et de NE Teignouse suivent les rythmes, couleurs, secteurs et portées relevés dans OpenSeaMap (`src/places/lights.data.js`). Les bouées dont la portée n'est pas renseignée reçoivent 4,5 milles. La durée de chaque éclat est interprétée, comme les fenêtres du village et les lumières lointaines. **Les balises proches n'ont pas de feu dans la réalité** : la touche L allume une lampe qui fait briller leur bande réfléchissante (supposée). **Ne pas utiliser pour naviguer.**

## Sillages

Chaque bateau a sa signature (`WAKES` dans `src/wake.js`) : écume courte et large pour l'Optimist, trace plate entre deux liserés quand le Fusion plane, deux traces fines pour le Topaz (une seule quand une coque vole), longue traînée et vagues d'arrière en travers pour le J/80, deux filets d'écume derrière les foils du Birdyfish en vol, une simple ride et des remous de pagaie pour le paddle et le kayak. L'espacement de ces vagues suit la vitesse, comme en eau profonde (2πv²/g). S'y ajoute le relief en V que toute coque lève derrière elle (vagues de Kelvin, 19,5° de chaque bord), presque effacé quand le Birdyfish vole. L'écume et ce relief sont dessinés dans l'aspect de l'eau : ils ne secouent pas les autres bateaux.

## Kerbourgnec, Saint-Pierre-Quiberon

Deux parcours se courent devant la plage de Kerbourgnec : « École de Kerbourgnec » et « Baie de Quiberon », plus long. Le relief et les fonds viennent du relevé laser Litto3D Bretagne 2018-2021 (« Shom - IGN, 2024. https://doi.org/10.17183/L3D_BZH_2018_2021 », Licence Ouverte 2.0), le balisage et la position des roches d'OpenSeaMap. Les niveaux suivent les Références altimétriques maritimes du Shom à Port-Haliguen : niveau moyen à 3,13 m, basse mer moyenne à 0,75 m en vive-eau et 2,00 m en morte-eau. Sans marée réelle, l'eau reste au niveau moyen. **Ne pas utiliser pour naviguer.** Le trait de côte, l'emplacement et l'emprise des maisons et de l'école, les bois et l'horizon viennent d'OpenStreetMap ; les façades, l'enseigne et les bateaux sur le sable sont interprétés, d'après l'allure générale du club de la SRSP (Société des Régates de Saint-Pierre-Quiberon). Au sud, l'École nationale de voile de Beg Rohu (aujourd'hui Institut national du nautisme) est modelée sur l'emprise réelle de ses bâtiments (`src/places/begrohu.js`), d'après les photos qu'elle publie ; les hauteurs et les détails sont estimés. Les rues, parkings, sentiers, haies, bois, murets, bancs et rochers plats autour des deux écoles suivent OpenStreetMap (`src/places/surroundings.js`) ; les voitures, les bateaux à terre, les buissons et les oyats sont interprétés. Port d'Orange (`src/places/orange.js`) reprend le tracé réel du môle, du quai et de la cale, avec une allure tirée de photos de Wikimedia Commons ; les hauteurs et l'emplacement des bateaux au mouillage sont estimés. Les bateaux du décor, au mouillage, à terre et en route (`src/places/boats.js`), sont des types courants et ne reproduisent aucun modèle précis. Le guidon qui flotte sur l'école est redessiné d'après celui de la SRSP. Les plateaux rocheux de l'estran (`src/places/foreshore.data.js`) sont relevés par couleur, à 5 m près, sur la photographie aérienne BD ORTHO © IGN (Licence Ouverte 2.0) ; la forme de chaque rocher est interprétée. Le phare de la Teignouse (`src/places/teignouse.js`) est dans sa vraie direction, dessiné d'après photo, rapproché et agrandi. Les côtes lointaines sont rapprochées. Près du sable, la dérive touche et le bateau ralentit.

Données © contributeurs OpenStreetMap, licence ODbL. `tools/kerbourgnec.py` régénère `src/places/kerbourgnec.data.js`.

## Architecture

`simulation.js`, `physics.js`, `wind.js`, `waves.js`, `race.js` et `ai/` ne dépendent ni du DOM ni de Three.js. `scene.js`, `water.js`, `sky.js`, `wake.js`, `boat.js`, `paddle.js`, `sail.js`, `sailor.js`, `buoy.js` et `camera.js` gèrent le rendu ; `ui/` l'interface ; `game.js` relie le tout.

Modèles, textures et sons sont générés par le code. Police Archivo (OFL), icônes Phosphor (MIT).

## Fusion Plus

Deuxième bateau, à choisir dans « Mon bateau », en solo ou à deux, pour la navigation libre. Les courses et l'entraînement se font en Optimist.

- Longueur, largeur, poids et surfaces de voile (5,25 m² et 1,75 m²) : fiche du constructeur.
- Stabilité, rappel, résistance, mât, dérive et safran : estimés, d'après photos et par comparaison avec l'Optimist.
- Forme de la coque, accastillage et couleurs des voiles : relevés sur les photos de l'essai de BoatNews et de revendeurs. Aucune photo ni logo n'est repris.
- Chiffres physiques de chaque bateau : `src/classes.js`. Modèle 3D : `src/fusion.js`. Polaire : `node tests/polar.mjs fusion` (ou `fusion1` en solo).

## Topaz 16

Catamaran de sport, à choisir dans « Mon bateau », en solo ou à deux, pour la navigation libre. C'est la version 16 CX, avec gennaker.

- Longueur, largeur, grand-voile (11,58 m²) et foc (2,67 m²) : [fiche World Sailing](https://www.sailing.org/tools/documents/TopazCat16Brochure2018-[9794].pdf). Poids armé (140 kg) et gennaker (11,18 m²) : fiches de vente, qui ne donnent pas toutes les mêmes chiffres.
- Coques, mât, voiles et couleurs : d'après les deux photos de cette fiche, sans les reprendre. Mât, safrans, stabilité et résistance : estimés.
- Il lève une coque par bonne brise, l'équipage sort au trapèze, les étraves plongent quand on borde trop au largue (`dive` dans `src/physics.js`), et il vire lentement. Choquer fait reculer l'équipage et soulage les étraves.
- Modèle 3D : `src/topaz.js`. Chiffres : `src/classes.js`. Tests : `node tests/topaz.mjs`.

## Birdyfish

Dériveur à foils à deux, à choisir dans « Mon bateau », pour la navigation libre. Il vole.

- Longueur (4,70 m), largeurs (1,88 m, 4,20 m foils descendus), poids armé (145 kg), tirant d'eau (1 m), mât, foc (4,3 m²) et code 0 (11 m²) : [site du constructeur](https://www.birdyfish.com/birdyfish/). Pour la grand-voile, la page annonce 9 m² et le tableau comparatif 9,7 m² : le jeu prend 9,7 m².
- Vol réglé sur les chiffres du constructeur : décollage par 8 nœuds de vent au travers (sous code 0) à 8 nœuds de vitesse, 15 à 20 nœuds en vol, 27 au plus. Traînée des foils, stabilité et rappel : estimés.
- Coque, foils et voiles : modélisés d'après les photos du constructeur, sans les reprendre.
- Il faut le garder à plat : trop gîté, le foil au vent sort de l'eau et décroche (`stall` dans `src/physics.js`), et la coque retombe. Bordé à fond sous code 0 par 17 nœuds de vent, il finit par dessaler. Dans un virement, il se pose puis redécolle.
- Le code 0 reste à poste, roulé sur son emmagasineur : la touche du spi le déroule.
- Modèle 3D : `src/birdyfish.js`. Chiffres : `src/classes.js`. Tests : `node tests/birdyfish.mjs`.

## J/80

Quillard de 8 m, à choisir dans « Mon bateau », pour la navigation libre. Toujours mené à quatre.

- Dimensions, poids, lest (675 kg), voilure (21 m² et 14 m²), plan de pont et plan de voilure : [manuel J Europe](https://yachting.web.cern.ch/documentation/keelboats/files/j80/J80_Owner_Guide_Europe.pdf). Spi de 65 m² : fiches de vente.
- Vitesses : résistance réglée sur le diagramme du [guide J/Boats](https://yachting.web.cern.ch/documentation/keelboats/files/j80/J80_User_Guide.pdf). `node tests/j80.mjs` mesure l'écart. Stabilité, inertie et départ au lof : estimés.
- Il ne chavire pas. Trop gîté sous spi, le safran décroche et il part au lof (`broach` dans `src/physics.js`) : choquer en grand, puis abattre.
- Il lui faut 1,50 m d'eau.
- Modèle 3D : `src/j80.js`. Couleurs du spi et détails d'après des photos du domaine public (Wikimedia Commons), non reprises.

## Paddle et kayak

À choisir dans « Mon bateau », pour la navigation libre et les balades seulement : un paddle de randonnée, et un kayak ouvert à une ou deux places. Ni voile ni gouvernail : le vent ne fait que freiner, pousser ou faire dériver.

- Sans rien toucher, on pagaie tranquillement. `Z` pagaie plus fort, tant que le souffle tient (la jauge, à droite du cadran). `S` freine, recule et stabilise. `Q` et `D` tournent, même à l'arrêt, en pagayant du côté opposé. Espace fait demi-tour sur place. `E` passe à la pagaie à la demande.
- Vitesses sans vent, allure tranquille puis effort : environ 2,6 et 3,6 nœuds en paddle, 3 et 4,1 en kayak seul, 3,3 et 4,5 à deux. Face à 12 nœuds de vent, le paddle tombe vers 1,6 nœud.
- Un virage lancé dans le clapot fait perdre l'équilibre : on tombe du paddle dès 12 nœuds de vent, bien plus rarement du kayak. `R` remonte à bord ; un kayak ouvert se vide tout seul.
- Dimensions courantes ; poussée, résistance, prise au vent et équilibre estimés. Le départ de nuit n'est pas possible : ils n'ont pas de feux.
- Physique : `stepPaddle` dans `src/physics.js`. Modèles et gestes : `src/paddle.js`. Tests : `node tests/paddle.mjs`.

## Dessaler

Par 12 nœuds et plus, l'empannage brutal est la faute qui couche le bateau : au vent arrière, choquer en grand (S) puis tourner barre à fond. Enchaîner les virages serrés déséquilibre l'équipage (`grip` dans `src/physics.js`). La barre espace fait un empannage propre, sans risque.

## Spi

Fusion Plus, Topaz 16 et J/80, en navigation libre : touche `G` ou bouton spi. Sur le Fusion, spi asymétrique de 8,8 m² ([fiche du spi Fusion II](https://www.marconyachting.com/fr/fusion-2/1839-spi-fusion-ii-.html) ; la fiche du Fusion Plus annonce 7 m²) sur bout-dehors rétractable. Contour, couleur, sigle et hauteur sont relevés sur des photos du Fusion II ; le creux et le comportement sont estimés.

- Il s'envoie à partir de 80° du vent, en 3 s à deux et 5,5 s en solo. Il est le plus efficace entre 100 et 150°.
- L'équipier règle son écoute ; `S` la choque avec celle de la grand-voile.
- Trop près du vent il bat et freine ; en vent arrière il est déventé par la grand-voile ; lofer par bonne brise couche le bateau.
- Après un dessalage, il est rangé au redressement.
- Chaque bateau a sa coupe (`CUTS` dans `src/kite.js`), d'après des photos sous spi : grand dôme rond à bord d'attaque très bombé pour le Fusion, toile tendue à bas arrondi pour le Topaz (coutures d'après un plan 3D de voile, silhouette d'après des photos du 16 CX ; largeur à mi-hauteur estimée), spi ample à chute haute pour le J/80. `tests/kite.mjs` vérifie que la toile dessinée fait la surface réelle (8,8, 11,18, 65 m², et 11 m² pour le code 0 du Birdyfish), à 6 % près au largue.
- J/80 : le foc s'enroule en 2,5 s une fois le spi établi et se déroule avant qu'on l'affale, comme le demande le [manuel J Europe](https://yachting.web.cern.ch/documentation/keelboats/files/j80/J80_Owner_Guide_Europe.pdf).

## Météo réelle

**Le sens du vent et la hauteur de la marée sont réels dans tous les modes** (`src/conditions.js`). Les régates tournent face au vent du jour ; à Kerbourgnec, le parcours glisse vers le large (500 m au plus) si la mer est trop basse pour garder 1,70 m d'eau autour des bouées. Une régate garde le vent de son départ ; en navigation libre, il évolue toutes les onze minutes. Exceptions : le décor du menu, et les deux balades à marée accélérée.

La force du vent reste au choix. Le quatrième choix, « Météo réelle », prend aussi la force, le ciel et la pluie du moment, en navigation libre dans la Baie de Quiberon.

- Source : [Open-Meteo](https://open-meteo.com/) (CC BY 4.0, sans clé, usage non commercial). Ce sont des modèles de prévision, pas des mesures de capteurs.
- Le navigateur du joueur contacte Open-Meteo directement, à l'ouverture du jeu puis au plus toutes les dix minutes, au moment d'un départ ou d'une longue sortie. Seule la position fixe du plan d'eau est transmise.
- Vent borné entre 4 nœuds et des rafales d'environ 24 nœuds ; le jeu l'indique. La pluie n'est rendue que par un ciel gris.
- Vagues : la hauteur annoncée vaut pour le large, le clapot du jeu en est déduit selon que le vent vient de terre ou du large.
- Marée : hauteurs horaires d'Open-Meteo (modèle à 8 km), recalées sur leur moyenne de deux semaines. Heures et hauteurs approchées ; elles ne remplacent pas l'annuaire du SHOM. La plage, les roches, les fonds et la carte suivent le niveau en temps réel, et le départ recule vers le large à marée basse. Les courants de marée ne sont pas simulés.
- Hors connexion : vent habituel du parcours, à mi-marée ; « Météo réelle » devient « Jolie brise ».
- Wind Morbihan n'est pas utilisé : ses conditions interdisent l'extraction automatique sans accord.

La pluie, les averses et la brume suivent la même source, en navigation libre et en balade avec « Météo réelle » (`src/showers.js` pour les règles, `src/rain.js` pour les gouttes) :

- **Pluie** : quantité du dernier quart d'heure (mm/h). Elle se voit, s'entend et raccourcit la vue.
- **Averses et orages** : ils passent en grains, annoncés à l'écran. Le vent monte alors vers la rafale réelle. Le moment exact de chaque grain est tiré au sort, le service ne le donne pas.
- **Brume** : la visibilité annoncée, avec un minimum de 200 m pour le jeu.

## Licence

© 2026 kevinbdx35, tous droits réservés : on peut jouer librement en ligne, mais pas copier, modifier ni republier le jeu sans accord écrit. Les données géographiques, les sons, la police, les icônes et les bibliothèques gardent leur propre licence. Détail dans [LICENSE](LICENSE). Le site publie aussi `public/licences.txt`, avec le texte complet des licences de tiers ; `tests/licences.mjs` échoue s'il n'est plus à jour.
