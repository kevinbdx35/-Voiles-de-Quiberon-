# Voiles de Quiberon : feuille de route jusqu'à la 2.0.0

Document de suivi permanent. Les règles de travail sont dans `CLAUDE.md`. Les numéros de version sont indicatifs : une version ne sort que si son contenu le justifie.

Principe : améliorer peu à peu, publier souvent, ne jamais perdre ce qui fonctionne. La qualité prime sur la quantité de code.

Dernière mise à jour : 30 décembre 2026.

## Versions publiées

| Version | Date | Contenu |
| --- | --- | --- |
| 1.13.0 | 29 décembre 2026 | Mur et porte du Mané infranchissables (règle du jeu), eau retenue dans le bassin du Mané et le vieux port, vieux phare, pontons des bassins fermés |
| 1.12.0 | 29 décembre 2026 | Balade « De port en port », feux de la passe, « À propos » |

Les versions antérieures sont dans l'historique Git (`chore(release)`).

## Règles valables pour toutes les versions

- Plafond de 1 150 000 triangles dans le port, en qualité moyenne.
- Ni l'école ni le téléphone ne ralentissent.
- Avant une demande de publication : `npm test` complet, build, essai sur un vrai téléphone.

## 1.14.0 : bateaux amarrés à Castéro (en cours)

Branche `bateaux-castero-suite`.

- Terminé, sur la branche : 618 bateaux sur les neuf pontons (H 83, I 65, D 35, E 99, F 89, G 97, J 56, K 50, L 44), H et I inchangés ; allées D-E, E-F, F-G, J-K et K-L fermées par une ligne de flotteurs ; passage derrière la racine de H et I fermé ; G-H, H-I et I-J ouvertes avec un chenal de 20 m ; mémoire de la flotte libérée au changement de plan d'eau.
- Places laissées vides par choix de jeu : les 20 premiers mètres de K côté quai, le début de L dans l'angle avec K, la dernière place du grand tronçon de L.
- Contrôles passés : test des pontons (tirage par défaut, puis matrice complète), test des allées, `npm test`, build ; 1 110 000 triangles au plus dans le port.
- Reste : essai sur un vrai téléphone, puis accord de publication.

## 1.15.0 : régates J/80 et Fusion (en cours)

Branche `regates-j80-fusion`.

- Terminé, sur la branche : régate J/80 « Banane de Port-Haliguen » (pavillon Q : départ, marque 1, marque 2, porte 3, deux tours, arrivée au vent) ; le Fusion admis aux régates de l'Optimist, avec ses propres records ; les régates en Optimist gardent leurs réglages.
- Parcours contrôlé sur le schéma « Zone B, Région Bretagne » des instructions de course : marques 1 et 2 orange à contourner bâbord, la 2 à gauche de la 1 face au vent ; porte 3 orange, 3A à gauche et 3B à droite ; arrivée au vent. Le schéma n'est pas coté : les distances sont un choix de jeu.
- Contrôles passés : simulation de toutes les régates, dont la banane et cinq régates en Fusion, `npm test`, build.
- Non commencé : changement de parcours en course ; les autres parcours du schéma (pavillons R, R+S, Q+G).
- Reste : essai sur un vrai téléphone, puis accord de publication.

## 1.16.0 : micro-ajustements

- Écrans restés à l'ancien style : « Mon bateau », « Réglages », pause, résultats.
- Petits défauts visuels, détails des bateaux, imperfections des ports, lisibilité, petits problèmes de navigation, corrections ponctuelles. Une intervention = un défaut.
- Correction de la perte de 27 tampons GPU à chaque changement de plan d'eau.

Branche `micro-ajustements`.

- Terminé, sur la branche : perte de tampons GPU corrigée (les maillages instanciés du décor sont libérés) ; nombre de tampons stable sur cinq allers-retours.
- En cours : audit des écrans « Mon bateau », « Réglages », pause et résultats, à valider avant de les modifier.

## 1.17.0 : sons

En partant de ce que `src/audio.js` fait déjà : vent, eau contre la coque, clapotis, gréement, voiles, manœuvres, oiseaux marins, ambiance des ports. Sons placés dans l'espace, dosés selon la distance, la zone, la météo et l'allure. Ni boucle audible ni effet envahissant. Respect des licences.

Acquis à ne pas toucher : les sons du spi. Avis attendu : le bruit de pluie.

État : non commencé.

## 1.18.0 : côte et environnement

Rochers, plages, criques, talus, raccords terre-mer ; végétation bretonne et côtière ; quais, pontons, bâtiments et mobilier des ports ; couleurs, matériaux, lumière, atmosphère. Sources fiables, aucune estimation présentée comme une mesure, données géographiques validées inchangées sans accord.

État : non commencé.

## 1.19.0 : fluidité

FPS, temps de chargement, modèles, textures, triangles, ombres, eau, météo, physique, mémoire, GPU, longues sessions, ordinateurs et téléphones. Mesures avant et après. Jamais au détriment de la physique ou du rendu.

État : non commencé.

## 1.20.0 : navigation et physique

Comportement des bateaux, réponse au vent, manœuvres, voiles, eau, sensation de vitesse. Changements ciblés, comparés au comportement antérieur. Tout changement profond demande un accord.

Après tout changement de physique : rejouer toutes les régates et toutes les balades, car les adversaires en dépendent.

État : non commencé.

## 1.21.0 : stabilisation

Derniers défauts, cohérence visuelle, ergonomie, interactions entre fonctions, stabilité. Aucune fonctionnalité majeure nouvelle.

État : non commencé.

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

## Problèmes connus

- **Mémoire** : 27 tampons GPU perdus à chaque aller-retour entre plans d'eau, jusqu'à la 1.15.0. Corrigé sur la branche de la 1.16.0, pas encore publié.
- **Port-Haliguen** : bande d'eau de 1,2 m entre le quai de Castéro et son ponton d'accès, où seul un paddle passe. Déjà dans la 1.13.0.
- **Durée des tests** : avec le test des pontons étendu, `npm test` dure environ moitié plus longtemps qu'avant. À mesurer sur une machine au repos et sur le déploiement.

## Idées hors feuille de route (ne pas lancer sans demande)

Bateaux amarrés au Porigo et au vieux port, catways, ponton devant le mur du Mané, courants de marée, moniteur qui conseille, vibrations Android, rappel manuel, course contre un fantôme, jeu à plusieurs, compteur de joueurs.
