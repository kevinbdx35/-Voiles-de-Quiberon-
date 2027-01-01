# Voiles de Quiberon : feuille de route jusqu'à la 2.0.0

Document de suivi permanent. Les règles de travail sont dans `CLAUDE.md`. Les numéros de version sont indicatifs : une version ne sort que si son contenu le justifie.

Principe : améliorer peu à peu, publier souvent, ne jamais perdre ce qui fonctionne. La qualité prime sur la quantité de code.

Dernière mise à jour : 1er janvier 2027.

## Versions publiées

| Version | Date | Contenu |
| --- | --- | --- |
| 1.22.1 | 1er janvier 2027 | Pastilles de couleur plus grandes au doigt ; écran des commandes qui dit d'abord, sur écran tactile, où sont les boutons |
| 2.1.0 | 1er janvier 2027 | Courant de surface réel en météo réelle (navigation libre et balades) : il emporte le bateau et s'annonce au départ |
| 2.0.0 | 1er janvier 2027 | Même jeu que la 1.22.5 : la feuille de route est arrivée à son terme |
| 1.22.5 | 1er janvier 2027 | Mer de coup de vent : au-delà de 20 nd, houle plus haute et moutons plus nombreux, plus larges, étirés sous le vent |
| 1.22.4 | 1er janvier 2027 | Sélecteur « Météo réelle / Météo jeu » : en météo jeu, force réglable de 5 à 25 nd (navigation libre et balades), sens réel du vent conservé |
| 1.22.3 | 1er janvier 2027 | Météo réelle affichée en entier (vent moyen, direction, rafales, heure, source) ; panne du service signalée, dernier sens du vent valide gardé |
| 1.22.2 | 1er janvier 2027 | Météo réelle : le vent moyen réel n'est plus plafonné, les risées montent jusqu'aux rafales annoncées |
| 1.22.0 | 1er janvier 2027 | Les voiliers du décor ne tournent plus dans les rochers, quel que soit le vent réel |
| 1.20.1 | 31 décembre 2026 | Fluidité : personnages, oyats et buissons non dessinés au loin, arbres lointains réduits au houppier |
| 1.20.0 | 31 décembre 2026 | Fluidité : ce qui est hors champ n'est plus dessiné (bourg, maisons, rochers, arbres, buissons, oyats, personnages), petites pièces des maisons de l'école masquées au-delà de 1,5 km |
| 1.19.0 | 31 décembre 2026 | Bourg de Port-Haliguen (933 bâtiments, 131 arbres), terre-plein clair derrière les quais, rues et parkings, capitainerie et pavillon des commerces au bord du bassin du Mané, station de carburant sur son ponton |
| 1.18.6 | 31 décembre 2026 | Ombre de contact sur le sable au pied des blocs de la pointe de Beg Rohu |
| 1.18.5 | 31 décembre 2026 | Sable de basse mer varié : plaques humides plus sombres et luisantes, rides de sable visibles de près |
| 1.18.4 | 31 décembre 2026 | Haut de plage en sable sec plus chaud ; oyats sur les plages de sable autres que celle de l'école |
| 1.18.3 | 31 décembre 2026 | Bord net et irrégulier de l'herbe au-dessus des plages, sur toute la côte |
| 1.18.2 | 31 décembre 2026 | Sons continus adoucis à la demande de l'utilisateur, qui coupait le son : souffle du vent dans les oreilles (0,42 à 0,15), eau sur la coque (0,5 à 0,2), enregistrement de mer (0,9 à 0,3), sifflement du gréement (0,3 à 0,1) |
| 1.18.1 | 31 décembre 2026 | Sons (contenu prévu sous le nom « 1.17.0 ») : vrais enregistrements pour l'ambiance de Port-Haliguen, la mer, la pluie, les vagues près de la plage, les goélands, la voile qui fasseye, le gréement, le cliquet, la corne, les coups de pale, l'étrave et le dessalage |
| 1.18.0 | 30 décembre 2026 | Vedette de sauvetage SNS 142 au ponton de la Baie, 90 bateaux amarrés sur les pontons B et C du Porigo. Le reste de la côte et du décor est reporté (voir « 1.18.0 ») |
| 1.16.0 | 30 décembre 2026 | Perte de mémoire au changement de plan d'eau corrigée ; écrans « Réglages », « Mon bateau », « Commandes », « À propos », « Carnet de bord » et résultats au nouveau style |
| 1.15.0 | 30 décembre 2026 | Régate J/80 « Banane de Port-Haliguen » (pavillon Q), Fusion ouvert aux régates de l'Optimist avec ses propres records |
| 1.14.0 | 30 décembre 2026 | 618 bateaux amarrés sur les neuf pontons de Castéro, cinq allées fermées par une ligne de flotteurs, mémoire de la flotte libérée |
| 1.13.0 | 29 décembre 2026 | Mur et porte du Mané infranchissables (règle du jeu), eau retenue dans le bassin du Mané et le vieux port, vieux phare, pontons des bassins fermés |
| 1.12.0 | 29 décembre 2026 | Balade « De port en port », feux de la passe, « À propos » |

Les versions antérieures sont dans l'historique Git (`chore(release)`).

## Règles valables pour toutes les versions

- Plafond de 1 150 000 triangles dans le port, en qualité moyenne.
- Ni l'école ni le téléphone ne ralentissent.
- Avant une demande de publication : `npm test` complet, build, essai sur un vrai téléphone.

## 1.14.0 : bateaux amarrés à Castéro (publiée)

Publiée le 30 décembre 2026, contrôlée en ligne. Détail dans les versions publiées ci-dessus.

## 1.15.0 : régates J/80 et Fusion (publiée)

Publiée le 30 décembre 2026, contrôlée en ligne.

- Terminé : régate J/80 « Banane de Port-Haliguen » (pavillon Q : départ, marque 1, marque 2, porte 3, deux tours, arrivée au vent) ; le Fusion admis aux régates de l'Optimist, avec ses propres records ; les régates en Optimist gardent leurs réglages.
- Parcours contrôlé sur le schéma « Zone B, Région Bretagne » des instructions de course : marques 1 et 2 orange à contourner bâbord, la 2 à gauche de la 1 face au vent ; porte 3 orange, 3A à gauche et 3B à droite ; arrivée au vent. Le schéma n'est pas coté : les distances sont un choix de jeu.
- Contrôles passés : simulation de toutes les régates, dont la banane et cinq régates en Fusion, `npm test`, build.
- Non commencé : changement de parcours en course ; les autres parcours du schéma (pavillons R, R+S, Q+G).
- Non vérifié avant publication : une régate jouée jusqu'à l'arrivée dans le navigateur, et l'essai sur un vrai téléphone.

## 1.16.0 : micro-ajustements (publiée)

Publiée le 30 décembre 2026, contrôlée en ligne, sans essai préalable sur un vrai téléphone. Pause inchangée ; aucune animation modifiée.

## 1.17.0 : sons

En partant de ce que `src/audio.js` fait déjà : vent, eau contre la coque, clapotis, gréement, voiles, manœuvres, oiseaux marins, ambiance des ports. Sons placés dans l'espace, dosés selon la distance, la zone, la météo et l'allure. Ni boucle audible ni effet envahissant. Respect des licences.

Acquis à ne pas toucher : les sons du spi. Avis attendu : le bruit de pluie.

Source des nouveaux sons : BigSoundBank (CC0), comme pour ceux déjà en place ; provenance notée dans `public/sounds/README.md` et `public/licences.txt`.

Retour après publication : en jouant, l'utilisateur trouvait le fond sonore fatigant (« un ventilateur ») ; coupable désigné à l'oreille sur une page d'essai : le souffle du vent dans les oreilles, puis l'eau sur la coque. Corrigé en 1.18.2, jugé « bien plus agréable » ; il signalera en jouant ce qui le dérange encore.

État : publiée le 31 décembre 2026 sous le numéro 1.18.1 (le numéro doit augmenter à chaque mise en ligne), contrôlée en ligne. Écoutée par l'utilisateur sur ordinateur, pas sur téléphone. Il signalera en jouant les sons à reprendre. Branche `sons`, dossier `OCEAN-RACE-3D-sons`.

- Publié : de vrais enregistrements de BigSoundBank remplacent ou complètent les sons synthétisés, qui restent en secours si un fichier manque.
  - Port-Haliguen : vent dans les mâts (selon la distance aux pontons garnis et le vent), fond sonore du port, goélands, amarres qui grincent.
  - Pluie sur l'eau ; petites vagues près de la plage (non contrôlées près de la plage dans le navigateur) ; coups de pale du paddle et du kayak ; éclaboussure du dessalage.
  - Sons générés remplacés avec des enregistrements déjà présents : goélands partout sur la côte, voile qui fasseye (toile du spi), sifflement du gréement du bateau (vent dans les mâts), cliquet de l'écoute au virement et à l'empannage.
  - Corne à gaz au départ et à l'arrivée, fond de mer (vagues enregistrées au bord : à juger au large), paquets d'eau à l'étrave dans le clapot.
  - Restent générés : vent, eau le long de la coque, écume, clapotis, bulles, chocs, échouage, grincements, redressement, bips, carillon de marque (la vraie cloche essayée a été retirée à la demande de l'utilisateur, le 31 décembre 2026), cloches de pénalité et de marque manquée, carillon d'arrivée, clic et lampe.
- Poids : `public/sounds` passe de 1,7 à 6,4 Mo. Les sons se chargent après le premier geste, sans retarder l'affichage ; extraits découpés sans réencodage, faute d'outil pour les compresser davantage.
- Reste possible : réglages selon ses retours ; clapotis contre les coques et tintement des drisses (aucun enregistrement trouvé).

## 1.18.0 : côte et environnement

Rochers, plages, criques, talus, raccords terre-mer ; végétation bretonne et côtière ; quais, pontons, bâtiments et mobilier des ports ; couleurs, matériaux, lumière, atmosphère. Sources fiables, aucune estimation présentée comme une mesure, données géographiques validées inchangées sans accord.

État : publiée le 30 décembre 2026 avec la vedette et le Porigo, contrôlée en ligne. Non commencé et reporté à une version à part, après les sons : rochers, plages, criques, talus, végétation, bâtiments et mobilier des ports, couleurs et lumière.

- Terminé, sur la branche : vedette de sauvetage SNS 142 à couple du ponton de la Baie, côté darse. Longueur 14 m et largeur 5 m d'un site de suivi AIS, non officielles ; hauteurs, tirant d'eau et place le long du ponton : choix de jeu.
- Terminé, sur la branche : marquage « SNS 142 » et « SNSM » ; contacts par cinq disques alignés, comme les bateaux du mouillage (plus étroits que la coque : on peut l'effleurer de près d'un mètre).

- Terminé, sur la branche : vedette SNSM refaite d'après les photos (coque à bouchain et arête, étrave en « < », timonerie longue et basse, mât tripode), proportions à l'œil. Forme jugée « mieux » le 30 décembre 2026 ; reste possible : nom à l'arrière, fenêtres arrondies, amarres.
- Terminé, sur la branche : fente de l'étrave de la vedette fermée (les deux bords de la coque se rejoignent), contrôlée en image, pas encore dans le jeu sur téléphone.
- Terminé, sur la branche : 90 bateaux amarrés sur les pontons B et C du Porigo, posés après ceux de Castéro, dont les 618 bateaux gardent leur empreinte. Aucune allée fermée au Porigo. Le ponton A reste vide : avec des bateaux, les allées môle central-A et A-B ne se remontent plus au vent. Les rangées de C s'arrêtent à 12 m de sa barre en T, pour qu'un kayak ne reste pas pris dans l'angle.
- Test des bateaux amarrés : valeurs de Castéro gardées et vérifiées à part, valeurs du Porigo ajoutées, grille d'accès élargie au Porigo (accord du 30 décembre 2026). Il dure environ trois fois plus longtemps sur la machine chargée.

- Contrôles du 30 décembre 2026 avant demande de publication : `npm test` complet et build passés ; 1 060 048 triangles dans l'avant-port en qualité moyenne (un seul point de vue) ; `npm test` 14 min 12 s sur la machine chargée, dont le test des bateaux amarrés 3 min 10 s mesuré seul. Durée sur le serveur de publication non mesurée. Reste : essai sur téléphone, accord de publication.

### Étude : ouvrir la porte du Mané selon la marée réelle

À étudier seulement ; rien n'est commencé et aucun code du jeu n'a changé.

Valeurs relevées, hauteurs d'eau au-dessus du zéro des cartes. Conversion vers le jeu : zéro des cartes à 3,13 m sous le niveau moyen (valeur fournie pour le projet, à relire dans le code au début de l'étude).

- Ouverture de la porte basculante quand la hauteur d'eau atteint 3,00 m, soit −0,13 m dans le jeu. Source : maree.info, page 102 (Port-Haliguen), lue le 30 décembre 2026.
- Seuil à 1,00 m porte ouverte, soit −2,13 m dans le jeu. Source : même page, qui donne au moins 2 m d'eau à l'ouverture.
- Digue submersible à +3 m, soit −0,13 m dans le jeu. Le relevé du jeu donne −0,07 m : la mesure est gardée. Source : fiche « Port-Haliguen » du Bloc Marine (Figaro Nautisme).
- Largeur du passage : 10 m, contre 9 m estimés dans le jeu. Source : même fiche.
- Accès moyen : de 3 h avant à 3 h après la pleine mer. Source : même fiche.

Limite de la vérification : la fiche du Bloc Marine refuse la lecture automatique. Ses trois valeurs ont été retrouvées par une recherche qui la cite, pas lues sur la page elle-même ; à relire à la main avant de s'en servir. Aucun texte ni image du livret du port n'est repris.

Points à résoudre avant de coder :

- contacts dans le bassin du Mané et dans le vieux port ;
- pontons de ces bassins à rendre solides ;
- bateau présent dans le bassin quand la porte se referme ;
- marée du jeu, réglée par le joueur ou accélérée ;
- message au joueur à l'ouverture et à la fermeture.

## Côte et décor, suite (publiée en 1.19.0)

Publiée le 31 décembre 2026 sous le numéro 1.19.0, contrôlée en ligne (numéro de version affiché sur ordinateur et à 375 px, aucune erreur en console à l'accueil, ponton carburant présent dans le code servi ; 7 min 5 s sur le déploiement). Avant publication : tous les scripts de `npm test` passés (en deux fois), build, au pire 1 083 069 triangles en qualité moyenne sur 24 points de vue du port. Pas d'essai sur un vrai téléphone ; le port n'a pas été regardé dans la version en ligne elle-même. Les étapes suivantes se décalent d'un numéro.

Reste de la 1.18.0, commencé le 31 décembre 2026 avec l'accord de l'utilisateur, par les rochers et les raccords terre-mer. Branche `cote-decor`, dossier `OCEAN-RACE-3D-cote`.

- Fait : état des lieux sur douze captures (plage de l'école, plateau rocheux au nord, pointe de Beg Rohu ; mi-marée et basse mer). Aucun code modifié.
- Publié en 1.18.3 le 31 décembre 2026, contrôlé en ligne (`npm test` complet et build passés, côte de Port-Haliguen contrôlée sur captures, 7 min 10 s sur le déploiement) : l'herbe a un bord net et irrégulier au-dessus des plages, posé par le matériau du relief au lieu du fondu sur une maille. Aux sommets du relief, les teintes sont inchangées. Contrôlé sur captures (Beg Rohu, plage de l'école, côte nord), build passé ; pas de mesure de fluidité (une lecture de texture de plus par pixel de terrain), pas d'essai sur téléphone.
- Écarté : le « carré d'écume » sur le sable est la langue d'une vague qui monte sur la plage, pas un objet égaré. Le corriger demanderait d'amortir les vagues en eau très peu profonde, dans l'affichage et dans la physique : changement profond, non engagé.
- Publié en 1.18.4 le 31 décembre 2026, contrôlé en ligne : haut de plage en sable sec plus chaud (`#d8cba8` au lieu du gris `#bdb5a3`), contrôlé sur captures à Beg Rohu et devant l'école.
- Publié en 1.18.4 le 31 décembre 2026, contrôlé en ligne : 1 294 touffes d'oyat semées le long des autres plages de sable du relevé de Kerbourgnec (2 194 avec celles de l'école, inchangées), hors maisons, terre-plein de Beg Rohu et Port d'Orange ; végétation interprétée. Environ 11 600 triangles de plus, toujours dans le même appel de dessin. Mesuré dans le port en qualité moyenne : 915 109 et 923 453 triangles sur deux points de vue (autres que celui de la mesure à 1 060 048). `npm test` complet et build passés (14 min 9 s en local, 4 min 58 s sur le déploiement) ; pas d'essai sur téléphone.
- Publié en 1.18.5 le 31 décembre 2026, contrôlé en ligne (`npm test` complet et build passés, 7 min 2 s sur le déploiement) : sable de l'estran varié, par le matériau du relief : grandes plaques restées humides, plus sombres et luisantes, et rides visibles de près, sous la laisse de haute mer seulement. Contrôlé sur captures à basse mer (Beg Rohu, plage de l'école, côte nord) et à mi-marée ; fluidité non mesurée, pas d'essai sur téléphone.
- Essayé puis retiré : petites pierres au pied des blocs de Beg Rohu. Peu visibles à côté de blocs de près de 10 m, et d'aspect artificiel. Le pied des rochers reste posé net sur le sable ; une vraie amélioration demanderait d'assombrir le sable à leur contact dans le matériau du relief.
- Publié en 1.18.6 le 31 décembre 2026, contrôlé en ligne (`npm test` complet passé, 9 min 2 s sur le déploiement ; mémoire stable sur trois allers-retours entre plans d'eau : 16 textures et 46 géométries dans la baie) : ombre de contact sur le sable au pied des 194 blocs de la pointe de Beg Rohu, par une carte d'un mètre de maille (448 × 520, un octet par maille) lue par le matériau du relief et rendue avec lui au changement de plan d'eau. Effet discret, contrôlé sur captures ; les positions des blocs sont inchangées. Pas d'essai sur téléphone. Les blocs du reste de la côte n'ont pas cette ombre.
- Constat du 31 décembre 2026 à Port-Haliguen (captures, puis photos de l'utilisateur pour contrôle) : la terre autour du port était nue, sans bâtiment, arbre ni rue. Accord de l'utilisateur pour bâtir le bourg d'après OpenStreetMap, par étapes.
- Terminé, sur la branche, non publié : bourg de Port-Haliguen, 933 bâtiments (901 maisons, 27 immeubles, 5 hangars) et 131 arbres. Emprises et arbres d'OpenStreetMap (`tools/haliguen-town.py`, extrait gardé hors Git) ; hauteurs et teintes interprétées ; souches de cheminée seulement à moins de 250 m du rivage.
- Terminé, sur la branche, non publié : terre-plein clair derrière les quais, sur une centaine de mètres, au sud de la digue de Castéro. Largeur et teinte interprétées d'après les vues aériennes, sans mesure.
- Mesure du 31 décembre 2026, qualité moyenne, pire image sur douze : 1 059 813 triangles depuis le ponton H de Castéro, 834 645 au-dessus des quais, 831 911, 769 503 et 717 801 ailleurs dans le port. Le point de vue de l'ancienne mesure à 1 060 048 n'est pas connu : la marge sous 1 150 000 n'est pas garantie partout.
- Terminé, sur la branche, non publié : rues et parkings du bourg, 266 chaussées (17 km) et 35 parkings d'OpenStreetMap, environ 97 000 m² d'enrobé. Axes et contours de la source ; largeurs interprétées d'après le genre de la voie (6 m à 3 m), la source ne les donne pas. Dessinés par le matériau du relief à partir d'une carte de 2 m de maille (682 × 690, un octet par maille, avec paliers), rendue avec lui au changement de plan d'eau : aucun triangle ni appel de dessin de plus. Sentiers, chemins et trottoirs de l'extrait non utilisés.
- Mesures du 31 décembre 2026 : carte calculée en 30 à 50 ms sur ordinateur ; mémoire stable sur trois allers-retours entre plans d'eau (19 textures et 47 géométries dans la baie, 27 et 76 devant Port-Haliguen) ; aucune erreur en console. Fluidité non mesurée (une lecture de texture de plus par pixel de terrain).
- Contrôles : captures de jour (vues aériennes, rue, parking, depuis la mer : les rues ne se voient pas depuis l'eau, seulement de haut), tests des licences, du relief, du port et du phare, build ; `npm test` complet non relancé, pas d'essai sur téléphone.
- Terminé, sur la branche, non publié : la capitainerie et le pavillon des commerces, au bord du bassin du Mané, dessinés avec leur contour exact d'OpenStreetMap au lieu d'un hangar gris rectangulaire (336 triangles de plus). La source ne les nomme pas : ils sont reconnus sur le plan du port fourni par l'utilisateur. Hauteur (un niveau), rive blanche en débord, baies sombres, toiture plantée des commerces et bande de panneaux solaires de la capitainerie interprétées d'après une vue aérienne, sans mesure. Contrôlé sur captures ; tests des licences, du relief, du port, du bassin et du Mané, build.
- Constat : OpenStreetMap marque « capitainerie » (balisage maritime) un autre bâtiment, côté Porigo (2047, 3158), que le plan du port donne comme services techniques. Il reste dessiné comme une grande maison ; à trancher avec l'utilisateur.
- Terminé, sur la branche, non publié : station de carburant du port, à la demande de l'utilisateur. Un ponton flottant de 29 m contre le môle central, côté ouest (tracé et position de la station d'OpenStreetMap, extrait gardé hors Git), avec une guérite et deux pompes (84 triangles, un appel de dessin de plus). Le ponton est solide, comme les autres : un obstacle de plus dans l'avant-port. Dessiné 3 m vers l'eau, comme les pontons qui longent un quai, pour ne pas monter sur le talus du môle. Largeur non relevée : fourchette de la zone (estimation) ; formes et teintes de la station interprétées. Avec l'accord de l'utilisateur, quatre assertions changent : dans `tests/pontoons.mjs`, 33 → 34 pontons dessinés et 29 → 30 solides ; dans `tests/basin.mjs`, 67 → 69 tronçons solides et leur empreinte (les 67 anciens tronçons sont inchangés au bit près, vérifié).
- Pistes : sentiers et chemins de l'extrait, végétation du talus, mobilier des ports, aire de jeux devant les commerces.

## 1.20.0 : fluidité (première partie publiée)

FPS, temps de chargement, modèles, textures, triangles, ombres, eau, météo, physique, mémoire, GPU, longues sessions, ordinateurs et téléphones. Mesures avant et après. Jamais au détriment de la physique ou du rendu.

Commencée le 31 décembre 2026 avec l'accord de l'utilisateur. Branche `fluidite`, dossier `OCEAN-RACE-3D-fluidite`.

- Mesure de référence (1.19.0, qualité moyenne, carte Intel HD 620 d'un ordinateur portable, machine chargée, une seule série : ordre de grandeur, pas une mesure sur téléphone). En 1280 × 720 : 70 images/s à l'accueil de l'école, 57 depuis le ponton H, 53 depuis la station de carburant, 64 en survol du port. En 390 × 844 : 48, 57, 51 et 57. Calcul du jeu par image : 5 à 7 ms. Changement de plan d'eau : 3,5 à 4,2 s. La résolution dynamique ne s'est pas déclenchée.
- Où partent les triangles (874 000 dans la scène à l'école) : maisons, écoles, fort et mobilier fusionnés en un objet de 194 000 triangles ; un objet instancié de 116 000, jamais écarté du champ ; rochers 89 000 ; relief 69 000 et 21 000 ; mer 56 000 ; deux autres objets instanciés de 30 000 et 20 000 ; personnages de la plage 24 000.
- Terminé, sur la branche : le bourg de Port-Haliguen (28 000 triangles) est sorti de l'objet des maisons de l'école (166 000) : celui des deux qui est hors champ n'est plus dessiné. Rendu identique. Triangles dessinés, avant → après : régate vers le large 539 725 → 345 758 ; régate vers le port 814 449 → 648 628 ; ponton H 830 873 → 665 052 ; école vers la plage 822 671 → 794 525 ; inchangé quand les deux sont dans le champ (pire vue du port : 1 080 321). Un appel de dessin de plus au pire. Mémoire stable sur quatre allers-retours à caméra fixe (une géométrie de plus, sans dérive).
- Terminé, sur la branche : les 966 arbres (116 000 triangles), jusque-là dessinés en entier à chaque image, sont répartis par carrés de 1 200 m ; un carré hors champ n'est plus dessiné. Rendu identique (image comparée avant/après, aucun pixel différent). Triangles dessinés, avant → après : régate vers le large 345 758 → 229 838 ; ponton H 665 052 → 564 852 ; régate vers le port 648 628 → 548 428 ; école vers le nord 769 733 → 681 533 ; école vers le large 838 541 → 766 181 ; survol du port 844 243 → 764 323. Pire vue du port inchangée en triangles (1 080 321), avec 6 appels de dessin de plus (136 → 142) : tout y est dans le champ. Mémoire stable sur quatre allers-retours.
- Terminé, sur la branche : les maisons et ouvrages du côté de l'école (166 000 triangles) et les rochers de la côte (89 000) sont répartis de la même façon par carrés de 1 200 m. Rendu inchangé (écart d'image du même ordre qu'entre deux prises du même code, mer et personnages animés). Triangles dessinés, avant → après : survol du port 764 323 → 522 464 ; école vers le large 766 181 → 652 689 ; école vers le port 809 689 → 705 653 ; école vers le nord 681 533 → 607 947. Mémoire stable sur quatre allers-retours.
- Bilan des trois étapes sur neuf vues fixes, triangles dessinés en 1.19.0 → maintenant : école vers le large 838 541 → 652 689 ; vers la plage 822 671 → 731 893 ; vers le port 861 769 → 705 653 ; vers le nord 797 879 → 607 947 ; ponton H 830 873 → 564 852 ; survol du port 844 243 → 522 464 ; régate vers le port 814 449 → 548 428 ; régate vers le large 539 725 → 229 838. Images par seconde non remesurées : la série de référence est trop bruitée pour chiffrer un gain.
- Terminé, sur la branche, avec l'accord de l'utilisateur (changement de rendu) : du côté de l'école, les petites pièces des maisons (fenêtres, volets, souches, haies, mobilier : tout ce dont la diagonale fait moins de 3 m, 72 000 triangles) ne sont plus dessinées quand la plus proche est à plus de 1,5 km de la caméra ; murs et toits restent. Pire vue du port (depuis la station de carburant, vers le nord) : 1 080 321 → 1 008 243 triangles, 152 appels de dessin contre 135 en 1.19.0. Près de l'école : 1 à 4 appels de plus, triangles inchangés. Captures avant/après à 2 km : aucune différence vue, même au zoom ×4. Non vérifié : le moment où les détails disparaissent quand on s'éloigne en bateau. Mémoire stable sur quatre allers-retours.
- Terminé, sur la branche : buissons de Beg Rohu (30 000 triangles) et oyats (20 000) répartis par carrés de 1 200 m, personnages de la plage (24 000) entourés d'une sphère refaite à chaque image : hors champ, ils ne sont plus dessinés. Triangles dessinés, avant → après : ponton H 564 852 → 490 596 ; survol du port 512 532 → 438 276 ; régate vers le port 548 428 → 474 172 ; régate vers le large 229 838 → 155 582 ; école vers le nord 607 947 → 574 812. Pire vue du port inchangée (1 008 243), 157 appels de dessin. Image de l'école comparée à la 1.19.0 : l'écart se limite au bord des ombres de nuages et à la ligne d'eau, qui bougent d'une prise à l'autre ; maisons, plantes et personnages identiques. Mémoire stable sur quatre allers-retours.
- Contrôles du 31 décembre 2026 : `npm test` complet passé d'une traite après la quatrième étape (10 min 33 s en local) et après la cinquième (9 min 53 s) ; build passé.
- Publié en 1.20.0 le 31 décembre 2026, contrôlé en ligne (numéro de version affiché sur ordinateur et à 375 px, aucune erreur en console à l'accueil, code du découpage présent dans la version servie). Pas d'essai sur un vrai téléphone ; images par seconde non remesurées.
- Publié en 1.20.1 le 31 décembre 2026, contrôlé en ligne (numéro de version sur ordinateur et à 375 px, aucune erreur en console à l'accueil) ; pas d'essai sur un vrai téléphone : personnages de la plage et oyats plus dessinés au-delà de 1,5 km, buissons de Beg Rohu au-delà de 2,5 km ; arbres d'un carré réduits à la masse du houppier (20 triangles au lieu de 120) quand le plus proche est à plus de 1,5 km. Pire vue du port : 1 008 243 → 850 487 triangles, 157 → 149 appels de dessin (1 080 321 et 135 en 1.19.0). Autres vues : inchangées ou −13 000 à −17 000. Captures de la côte de l'école à 2 km et 1,6 km, zoom ×4 compris : aucune différence vue. Non vérifié : le passage d'une forme à l'autre en s'approchant en bateau. Mémoire stable sur quatre allers-retours.
- Contrôle du 31 décembre 2026 après ces deux étapes : `npm test` complet passé d'une traite (11 min 39 s en local), build passé. Reflet de la mer examiné : relief et ouvrages du port, maisons et arbres déjà exclus ; pas touché.
- Mesuré dans la pire vue : les ombres ne coûtent que 272 triangles par image ; le reflet de la mer 188 470 triangles, une image sur trois, dans une cible de 512×288.
- Suite possible, à décider après une mesure sur un vrai téléphone, à l'école et dans le port : bateaux amarrés vus de près, reflet de la mer.
- À faire par l'utilisateur : une mesure sur un vrai téléphone, à l'école et dans le port.

État : première partie publiée ; la suite attend une mesure sur téléphone.

## 1.21.0 : navigation et physique

Comportement des bateaux, réponse au vent, manœuvres, voiles, eau, sensation de vitesse. Changements ciblés, comparés au comportement antérieur. Tout changement profond demande un accord.

Après tout changement de physique : rejouer toutes les régates et toutes les balades, car les adversaires en dépendent.

État : close sans changement. Le 31 décembre 2026, après la mesure de référence, l'utilisateur a jugé que tout va bien à la barre : aucun réglage de physique, rien à publier sous ce numéro.

- Terminé : mesure de référence, sans toucher au code, avec un barreur de test qui tient un cap et borde au réglage optimal sans jamais choquer ni se rappeler autrement que le modèle (ce n'est pas un joueur : ses chavirages par bonne brise ne sont pas des défauts). Aux trois vents du jeu (8, 12 et 16,5 nd), par bateau : vitesse et gîte de 35° à 175° du vent, meilleur angle de près et de portant, temps pour atteindre 90 % de la vitesse au travers, durée et perte de vitesse d'un virement.
- Relevés à 12 nd (vitesse au près à 45°, au travers, virement, vitesse perdue) : Optimist 3,6 / 5,5 nd, 2,3 s, 3,6 → 1,8 ; Fusion 3,9 / 6,5 nd, 2,1 s, 3,9 → 2,2 ; Topaz 6,4 / 10,3 nd, 3,2 s, 6,4 → 2,5 ; J/80 5,6 / 6,7 nd, 2,7 s, 5,5 → 3,7 ; Birdyfish 5,7 / 18,0 nd (en vol), 1,8 s, 5,7 → 3,6.
- Points relevés, à juger par l'utilisateur à la barre, aucun n'est un défaut établi : dériveurs (Optimist, Fusion, Topaz) dont le meilleur près est à 50° du vent, J/80 à 40° ; Topaz en solitaire couché à 16,5 nd du près au largue si la voile n'est jamais choquée ; Topaz qui perd 60 % de sa vitesse au virement et met 10 s à la retrouver.
- La mesure de référence reste utile pour comparer si un réglage est demandé plus tard.

## 1.22.0 : stabilisation

Derniers défauts, cohérence visuelle, ergonomie, interactions entre fonctions, stabilité. Aucune fonctionnalité majeure nouvelle.

État : en cours (accord du 31 décembre 2026).

- Terminé : passage complet du jeu, sur ordinateur et à 375 px. Sept écrans du menu, puis navigation libre, balade et régate lancées et mises en pause : aucune erreur de console, aucun débordement, aucun bouton sans nom, style cohérent. Dix changements de plan d'eau de suite et une régate laissée six minutes : mémoire GPU et tas JavaScript stables. Défauts mineurs relevés, non corrigés : pastilles de couleur de « Mon bateau » de 38 px, liens fins dans « À propos ».
- Publié en 1.22.0 le 1er janvier 2027, contrôlé en ligne (numéro de version sur ordinateur et à 375 px, aucune erreur en console à l'accueil, correction présente dans le code servi) : défaut signalé par l'utilisateur, un voilier du décor à coque rouge tournait dans les rochers devant l'École nationale de voile. Cause : avec la météo réelle, les bateaux du décor tournent autour du parcours avec le vent ; leur place n'était contrôlée que par la profondeur, pas par les roches, et la recherche d'eau libre s'arrêtait à 900 m. Correction : `searoom` (`src/places/kerbourgnec.js`) exige une eau sans roches sur tout le cercle parcouru, avec une marge de 14 m, et cherche jusqu'à 1 600 m. Balayage de 72 directions de vent à trois marées sur les trois plans d'eau réels : avant, 357 placements sur 1 296 touchaient une zone de roches ou moins de 1,2 m de fond (Kerbourgnec 165, baie 192 ; Port-Haliguen non compté avant) ; après, aucun sur les trois plans d'eau. Positions par défaut (sans météo réelle) inchangées. Pire calcul de placement : 65 ms, une fois par changement de marée.
- Vérifié ensuite, sans changement de code : en régate face au vent réel (72 directions, trois marées, trois plans d'eau), aucune bouée ni porte dans une zone de roches ou par moins de 0,8 m de fond, aucun bateau du décor dans les roches. `npm test` complet passé avant publication (14 min en local, machine chargée ; 9 min 10 s sur le déploiement).
- Non vérifié : la route réellement suivie par les adversaires entre deux bouées, et les semi-rigides de Beg Rohu.
- Publié en 1.22.1 le 1er janvier 2027, contrôlé en ligne (numéro de version sur ordinateur et à 375 px, aucune erreur en console à l'accueil) : pastilles de couleur de « Mon bateau » portées de 38 à 44 px sur écran tactile seulement (à la souris, elles restent à 38 px pour que les neuf coques tiennent sur une ligne). Contrôlé sur ordinateur et à 375 px. Liens d'« À propos » laissés tels quels : ce sont des liens dans une phrase, les agrandir casserait le texte.
- Terminé (contrôles, sans changement de code) : carnet de bord, écran des commandes et résultats d'une régate vus sur ordinateur et à 375 px, sans erreur ni débordement. L'arrivée de la régate a été provoquée par script, pas courue. Sur téléphone, l'écran des commandes s'ouvrait sur les touches du clavier, l'explication tactile étant tout en bas : sur écran tactile, une phrase en tête dit maintenant que l'on barre avec les boutons du bas de l'écran (publié en 1.22.1 ; ordinateur inchangé).
- Terminé (contrôle) : session de 30 minutes en navigation libre sur ordinateur (Intel HD 620), bateau laissé sans barreur. 53 à 60 images/s du début à la fin, tas JavaScript entre 148 et 154 Mo, 20 textures et 104 géométries constantes après le départ, aucune erreur de console. Non fait sur téléphone.
- `npm test` complet passé avant la 1.22.1 : 13 min en local, 5 min 18 s sur le déploiement tests compris.
- En pause à la demande de l'utilisateur depuis le 1er janvier 2027, après la 1.22.1.
- Publié en 1.22.2 le 1er janvier 2027, contrôlé en ligne (numéro de version, aucune erreur en console à l'accueil, message de plafond absent du code servi) : défaut signalé par l'utilisateur un jour de tempête, la « Météo réelle » affichait 14 nd. Cause : `readWeather` (`src/weather.js`) plafonnait les rafales à 24 nd (« au-delà, un dériveur ne sortirait pas ») et ramenait le vent moyen en conséquence ; 29,3 nd avec rafales à 57,1 nd (Open-Meteo, 14 h 45) devenaient 15,3 nd, et la jauge lisait 14 nd entre deux risées. Correction demandée par l'utilisateur : plus de plafond ni de plancher, le vent moyen reçu va tel quel à la simulation ; l'irrégularité des risées monte jusqu'à 4 (rafales jouées jusqu'à 2,1 fois le vent moyen, limite du modèle de risées) ; sous un temps à grains, le grain et les risées se partagent l'écart jusqu'à la rafale annoncée au lieu de s'ajouter. Assertions de `tests/weather.mjs` qui vérifiaient le plafond remplacées par celles du vent non plafonné (changement voulu par la demande). Mesuré hors jeu, barreur de test : à 29 nd et rafales à 57, Optimist, Fusion et Topaz dessalent en quelques secondes au près et au travers, le J/80 tient ; aucune valeur non finie de 0 à 60 nd, tous bateaux. Le ciel, la mer et les sons plafonnent toujours à 20 nd (`Wind.strength`) : une tempête ne se voit pas plus qu'un vent de 20 nd. Comparaison du jour : MET Norway donnait 36 à 40 nd de 295° au même point, Open-Meteo 29 nd de 295° ; ce sont deux modèles, pas des mesures de station.
- Publié en 1.22.3 le 1er janvier 2027, contrôlé en ligne : l'écran de départ annonce « Météo réelle », l'heure des données, la source (Open-Meteo), le vent moyen avec sa direction en degrés et les rafales. Service injoignable : les dernières données lues sont gardées (dernier sens du vent valide) et la panne est dite, au menu et en route ; sans aucune donnée, le message dit que la météo réelle est indisponible et que le départ se fait aux conditions habituelles du parcours.
- Publié en 1.22.4 le 1er janvier 2027 contrôlé en ligne sur ordinateur et à 375 px (numéro de version, sélecteur et note « Météo jeu » présents, aucune erreur en console) : sélecteur « Météo réelle / Météo jeu » sur les trois écrans de départ. Météo jeu : le sens du vent reste le vrai et suit ses évolutions, seule la force est réglée, de 5 à 25 nd au curseur en navigation libre et en balade (12 nd au départ), par les trois crans habituels en régate pour garder les records. Le mode actif est dit au menu, dans le message de départ et sur la jauge (« Vent réel » ou « Vent jeu »). Mesuré hors jeu à 5 et 25 nd : tous les bateaux naviguent ; à 25 nd le Topaz et l'Optimist peuvent dessaler si la voile n'est pas choquée.
- `npm test` complet passé avant chacune des trois versions (26 à 45 min en local sur machine très chargée ; 7 à 9 min sur le déploiement), build passé. Contrôlé dans le navigateur sur ordinateur et à 375 px. Pas d'essai sur un vrai téléphone.
- Publié en 1.22.5 le 1er janvier 2027, contrôlé en ligne (numéro de version sur ordinateur et à 375 px, aucune erreur en console à l'accueil, shader présent dans le code servi) : mer de coup de vent. `Wind.gale` vaut 0 jusqu'à 20 nd et 1 à 45 nd ; il s'ajoute à la force pour la houle (`Waves.configure`) et pour les moutons du shader de l'eau (plus fréquents, plus larges, écume étirée sous le vent). À 20 nd et en dessous, rien ne change (assertion dans `tests/weather.mjs`) ; la physique n'est pas touchée, la houle ne sert qu'à l'affichage et à la flottaison visuelle. Vu sur captures d'ordinateur à 16,5, 29 et 45 nd : effet net à 45 nd, discret à 29 nd (houle 28 % plus haute). `npm test` complet passé (37 min en local, machine chargée ; 7 min 8 s sur le déploiement). Ciel et sons inchangés. Pas de capture à 375 px de la mer elle-même, pas d'essai sur téléphone, fluidité non mesurée (quelques opérations de plus dans le shader, aucun triangle ni appel de dessin ajouté).
- Contrôle du 1er janvier 2027 pour la 2.0.0, sans changement de code : une régate (Kerbourgnec, Optimist, ordinateur) et deux balades (« Port d'Orange » et « De port en port », à 375 px) jouées jusqu'au compte rendu dans le navigateur, barre tenue par un pilote automatique et temps accéléré, sans erreur de console. Ce n'est pas un essai de joueur.
- État des lieux du rendu fait le 1er janvier 2027 à la demande de l'utilisateur (liste « photoréalisme ») : ACES, ciel procédural et environnement reflété, eau avec reflet, hauts-fonds, écume et scintillement, brume, ombre serrée sur le bateau, matériaux physiques, sillage, embruns et champ de vision selon la vitesse existent déjà. Absents : post-traitement (halo lumineux, occlusion) et panneau de réglage. Déconseillés : vagues de Gerstner (la houle de `src/waves.js` est partagée avec la flottaison), occlusion ambiante sur téléphone, nouvelle dépendance de post-traitement. Non lancés, à la demande seulement : panneau de réglage en développement (`lil-gui` fourni avec three), halo lumineux en qualité haute.
- Non fait : direction du vent réglable à la main (écartée par l'utilisateur : le sens reste le vrai).
- À faire : défauts signalés par l'utilisateur en jouant.

## 2.0.0 : critères proposés (à valider)

1. Aucune erreur dans la console du navigateur, de l'accueil à la fin d'une balade et d'une régate.
2. Toutes les balades et toutes les régates se terminent, avec chaque bateau qui y a droit.
3. `npm test` complet et build passent ; `npm test` dure moins de 10 minutes, pour garder une marge sous la limite de 15 minutes du déploiement.
4. Plafond de 1 150 000 triangles tenu dans le port.
5. Fluidité mesurée sur un vrai téléphone, à l'école et dans le port : seuil à proposer après une vraie mesure.
6. Dix changements de plan d'eau de suite sans hausse de la mémoire GPU.
7. Une session de 30 minutes sans ralentissement ni blocage.
8. Tous les écrans au même style, lisibles sur ordinateur et à 375 px de large.
9. Jeu essayé sur Chrome, Firefox et Safari, dont un iPhone. Ce qui n'a pas pu l'être est indiqué.
10. Aucune régression connue ouverte dans la liste ci-dessous.

### État des critères au 1er janvier 2027, avant la 2.0.0

L'utilisateur a dit avoir essayé le jeu (« c'est ok ») et a demandé la publication. Critères non modifiés.

1. Tenu sur une régate et deux balades jouées jusqu'au compte rendu par un pilote automatique, temps accéléré, dans Chromium.
2. Tenu par `npm test` (toutes les régates et toutes les balades, chaque bateau) ; trois parcours rejoués dans le navigateur.
3. `npm test` et build passent ; 7 à 9 min sur les cinq déploiements du jour : sous 10 minutes, sans marge.
4. Tenu à la dernière mesure (850 487 triangles au pire, 1.20.1) ; non remesuré depuis.
5. Pas de chiffre : l'utilisateur a essayé sur son téléphone et juge le jeu bon ; aucun seuil fixé.
6. Tenu (mesuré en 1.22.0).
7. Tenu sur ordinateur (1.22.0) ; pas sur téléphone.
8. Tenu (1.16.0, recontrôlé en 1.22.0 et pour les écrans de départ en 1.22.4).
9. Chromium : tout le long. Firefox (version de test, ordinateur et 375 px) : accueil, « Naviguer », départ en mer, rendu correct, aucune erreur. Safari et iPhone : non essayés par l'assistant.
10. Aucune régression connue.

Publiée le 1er janvier 2027 à la demande de l'utilisateur (« push »), contrôlée en ligne : « Version 2.0.0 » sur ordinateur et à 375 px, aucune erreur en console à l'accueil, 9 min 5 s sur le déploiement tests compris. Aucun changement de code depuis la 1.22.5, dont `npm test` complet était passé. Restent non vérifiés : Safari et iPhone, fluidité chiffrée sur téléphone.

## Après la 2.0.0 : trois idées retenues par l'utilisateur le 1er janvier 2027

Accord donné pour les courants, les bateaux amarrés restants et le halo lumineux. Seuls les courants sont publiés (2.1.0).

- Courants, publié en 2.1.0 le 1er janvier 2027, contrôlé en ligne (numéro de version sur ordinateur et à 375 px, courant affiché dans la note de météo réelle, aucune erreur en console ; 6 min 56 s sur le déploiement) : le service marin d'Open-Meteo donne un courant de surface modélisé (marée, vent et vagues réunis, maille d'environ 9 km, soit une seule valeur pour la baie ; direction vers laquelle il porte). Ce n'est pas un atlas de courants de marée : le jour de l'essai, par tempête d'ouest, il portait à l'est toute la journée sans renverse. En météo réelle, navigation libre et balades, il emporte le bateau (`Simulation`, même échelle de distance que la route). Choix de jeu, pas une mesure : il s'efface sur les petits fonds (nul sous 2 m, entier au-delà de 8 m) et dans l'eau retenue des bassins ; le vent apparent n'en tient pas compte. Eau immobile en régate et en météo jeu. Annoncé au menu et au départ (« Courant 1,1 nd portant à l'est »). `npm test` complet passé (28 min en local, machine chargée), build passé. Balade « Port d'Orange » jouée jusqu'au bout par le pilote automatique avec 1,1 nd de courant, sans erreur. Non fait : essai sur téléphone.
- Halo lumineux, sur la branche `halo` (partie de `courants`), NON publié malgré l'accord : mesuré en alternance sur l'Intel HD 620, résolution fixe, il coûte 6 à 7 ms par image en 1280 × 800 (25 ms contre 19) et environ 13 ms en 1920 × 1080 (45 contre 32), pour un effet à peine visible de jour. À reprendre seulement si ce coût baisse (tampon sans anticrénelage, halo à résolution réduite) ou si l'utilisateur l'accepte. Détail : en qualité haute seulement, le rendu passe par un tampon en demi-flottants anticrénelé (4 échantillons), une passe de halo (force 0,3, rayon 0,55, seuil 2,2 : seuls les éclats du soleil et les feux de nuit rayonnent) et une passe de sortie, avec les modules fournis par three. Vu sur captures d'ordinateur : de jour, image équivalente à celle sans halo ; de nuit, feux légèrement auréolés. Qualités moyenne et basse : même chemin de rendu qu'avant. Le fichier de three grossit de 21 ko (5 ko compressés) pour tous. Non mesuré : fluidité (14 appels de dessin de plus, tampon plus lourd), vue face au soleil, téléphone. Les embruns et les feux de nuit, qui n'étaient pas passés par la courbe de ton, le sont en qualité haute.
- Bateaux amarrés restants, non commencé, bloqué sur une décision : au Porigo, B et C sont garnis depuis la 1.18.0 et A reste vide exprès (allées impossibles à remonter au vent). Restent le Mané et le vieux port, dont les pontons n'ont aucune emprise de places dans `pontoons.data.js` (`berths: null`) : y poser des bateaux demande d'estimer ces emprises, et de changer les assertions de `tests/berths.mjs` (nombre total, empreinte, « pas de bateau là où le relevé n'en porte pas »). Les deux demandent l'accord de l'utilisateur.

## Problèmes connus


- **Port-Haliguen** : bande d'eau de 1,2 m entre le quai de Castéro et son ponton d'accès, où seul un paddle passe. Déjà dans la 1.13.0.
- **Durée des tests** : 9 min 20 s sur le déploiement de la 1.18.2, 11 min en local machine chargée ; auparavant : `npm test` a duré 8 min 30 s sur le déploiement de la 1.18.0 et 7 min sur celui de la 1.18.1 (limite : 15 minutes ; objectif de la 2.0.0 : moins de 10). Le test des bateaux amarrés en prend environ 3.

## Idées hors feuille de route (ne pas lancer sans demande)

Bateaux amarrés au Porigo et au vieux port, catways, ponton devant le mur du Mané, courants de marée, moniteur qui conseille, vibrations Android, rappel manuel, course contre un fantôme, jeu à plusieurs, compteur de joueurs.
