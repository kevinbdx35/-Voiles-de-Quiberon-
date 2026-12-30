# Voiles de Quiberon : règles permanentes

À lire avant chaque intervention. Le jeu est en période de finition.

La direction du projet jusqu'à la version 2.0.0 et l'état d'avancement sont dans `FEUILLE-DE-ROUTE.md` : le lire en début d'intervention, le mettre à jour en fin d'intervention.

Répondre en français.

## 1. Zéro régression (priorité absolue)

- Ne jamais dégrader ce qui est validé : balades, régates, bateaux, physique, décor. Les cinq balades publiées sont validées.
- Ne jamais corriger un problème en en créant un autre.
- Une régression se corrige avant toute publication.
- Ne jamais masquer un échec de test ni contourner un contrôle. Un seuil ou une assertion de test ne change jamais sans accord.
- Au moindre doute sur une régression : s'arrêter et prévenir.

## 2. Petits morceaux

- Une amélioration à la fois, avec un objectif précis et le moins de fichiers possible.
- Dans une version dont le contenu est validé, les petites améliorations s'enchaînent sans demander : chacune est contrôlée, puis commitée séparément sur la branche de travail.
- S'arrêter quand la version est prête, ou dans un cas de la section 10. Ne jamais commencer la version suivante sans accord.
- Pas de refonte ni de réécriture d'un système qui fonctionne.
- Préserver les travaux locaux en cours : ne rien supprimer, écraser, remiser ou réinitialiser.
- Ne jamais modifier un autre projet.

## 3. Une session par dossier

- Une seule session de travail par dossier.
- Un second chantier a sa propre branche et son propre dossier (`git worktree`).
- Au démarrage, des changements trouvés sans en être l'auteur ne se touchent pas : ils se signalent.

## 4. Contrôles proportionnés

- Pendant le travail : contrôler ce qui est directement touché, puis les interactions probables, puis un contrôle général à la mesure du changement.
- Avant toute demande de publication : `npm test` complet, `npm run build`, puis un essai de l'utilisateur sur un vrai téléphone.
- Ne pas relancer des tests identiques sans raison.
- Physique, navigation, collisions, relief, géographie : garder les vérifications approfondies.
- `npm test` enchaîne les scripts de `tests/` ; un seul se lance par `node tests/<nom>.mjs`. Le déploiement s'arrête à 15 minutes : surveiller la durée de `npm test`.

## 5. Three.js

- Version du projet : three 0.188, WebGLRenderer, Vite, modules JavaScript sans autre dépendance.
- Avant d'écrire du code Three.js, consulter les compétences et la documentation disponibles.
- Optimisations utiles et mesurées seulement ; pas de géométrie, matériau, lumière ou calcul inutile.
- Surveiller la mémoire et le GPU ; libérer ce qui n'est plus utilisé (géométries, matériaux, textures, maillages instanciés), notamment au changement de plan d'eau.
- Ne jamais gagner en performance au détriment du réalisme ou de la physique sans validation.

## 6. Outils déjà installés

- Utiliser d'abord les compétences, MCP et outils présents, et seulement ceux qui servent la tâche.
- Ne rien installer (plugin, compétence, MCP, dépendance) et ne rien réinstaller sans autorisation.
- Ne pas désactiver ni reconfigurer un outil existant sans accord.
- Un outil indisponible se signale ; ne jamais prétendre l'avoir utilisé.
- N'envoyer aucune information personnelle à un service externe.

## 7. Fluidité

- Objectifs permanents : FPS stables, temps de chargement, mémoire, longues sessions, ordinateurs et téléphones.
- Mesurer avant et après quand c'est pertinent (appels de dessin, triangles, temps de rendu, chargement). Pas de gain annoncé sans résultat concret.
- Chaque version garde le plafond de 1 150 000 triangles dans le port (qualité moyenne), et ne ralentit ni l'école ni le téléphone.

## 8. Réalisme et immersion

- Améliorer peu à peu la côte, le relief, les plages, les ports, la mer, la lumière, la météo et les sons, en gardant leur cohérence entre eux.
- Préserver la cohérence géographique et ce qui est validé.
- Ne pas inventer de dimensions ni de positions pour combler une lacune ; ne pas présenter une estimation comme une mesure ; garder les commentaires de provenance.
- Les photos, plans et vues satellite servent à contrôler, jamais à relever une mesure sans accord, et n'entrent pas dans le dépôt.
- Ne déplacer aucun ouvrage (digues, épis, quais, passe) sans demande.

## 9. Commits et mise en ligne

Sur une branche de travail :

- commit et push permis sans demander, si les contrôles passent et après la vérification du dépôt public ;
- fichiers ajoutés un par un, jamais en bloc.

Toujours avec un accord explicite, valable pour une seule version : `main`, numéro de version, tag, publication, fusion et suppression de branche.

Pour publier : terminer, contrôler, présenter un bilan court, attendre l'accord, puis publier et contrôler rapidement la version en ligne.

- Jamais de publication avec une régression connue.
- Chaque push sur `main` teste puis publie le site.
- `main` avance uniquement en fast-forward, jamais de push forcé.
- Dépôt public : avant tout push, vérifier qu'aucun commit ne contient d'information personnelle, de chemin local, d'adresse réseau, de clé, de photo ni de gros fichier source.
- Restent hors de Git : `RAPPORT-DE-PORT-EN-PORT.md`, les images `image*.png` de la racine, les dossiers de sources et de référence voisins du dépôt.
- Le numéro de version de `package.json` et `package-lock.json` augmente à chaque mise en ligne.

## 10. Autonomie et accords

Prendre seul les décisions techniques mineures, sans multiplier les études.

L'accord reste obligatoire pour :

- commencer une nouvelle version de la feuille de route ;
- un changement important d'architecture ;
- un changement profond de la navigation ou de la physique ;
- un changement géographique important ;
- une fonctionnalité majeure non prévue ;
- toute installation (dépendance, plugin, compétence, MCP, outil) ;
- toute décision irréversible ;
- tout changement de seuil ou d'assertion de test ;
- `main`, version, tag, publication, fusion et suppression de branche.

## 11. Communication

- Concret et court ; pas de long rapport de vérification répétitif.
- Signaler clairement tout problème, toute régression, et ce qui n'a pas pu être vérifié.
- Proposer la prochaine petite amélioration pertinente.

## 12. Suivi

- `FEUILLE-DE-ROUTE.md` distingue : terminé, en cours, à faire, problèmes connus, versions publiées.
- Une étude ou une intention ne vaut pas « terminé ». « Publié » ne s'écrit qu'après contrôle de la version en ligne.
