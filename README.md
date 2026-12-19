# Football Vision AI · Montage Streamlit

Double-cliquer sur **Lancer.cmd** dans STREAMLIT. Le navigateur ouvre [le studio local](http://127.0.0.1:8527). Garder la console ouverte pendant le travail. Pour fermer le serveur, appuyer sur Ctrl+C dans cette console. L’éditeur utilise le Python 3.11 du poste, Streamlit, NumPy, OpenCV, FFmpeg et FFprobe. Il ne lance aucune détection, aucun suivi ni aucun modèle.

## Premier montage

1. Test.mp4 s’ouvre depuis le dossier parent. Pour reprendre la démonstration, aller dans **Projets**, choisir **Test · Passe et finition** puis **Ouvrir le montage**. Pour travailler sur une autre source, utiliser **Importer une vidéo**, valider puis attendre la fin de la préparation. Les vidéos importées sont copiées dans medias.
2. Placer les poignées vertes sur la bande des vignettes ou utiliser I et O. Les deux valeurs de l’extrait sont en secondes source. Les flèches du clavier changent d’image. La vitesse et le zoom du lecteur modifient seulement l’aperçu.
3. Mettre en pause et appuyer sur F ou sur **Ajouter un arrêt**. Le premier dessin crée aussi un arrêt. Sa durée par défaut est de cinq secondes. Adapter son nom, son instant, sa durée, le commentaire et l’apparition progressive. Les marqueurs violets se déplacent à la souris. La liste donne l’instant source puis l’instant du montage, avec les arrêts précédents.
4. Cliquer sur les points dans la vidéo. Pour le bloc, les anneaux, la ligne et le polygone, terminer avec Entrée. Les passes et appels nécessitent deux points. Le crayon suit le bouton enfoncé. Le projecteur assombrit le reste de l’image et la loupe agrandit la zone choisie sur le gel. Le hors-jeu se trace manuellement par deux points. Une étiquette et un texte sont placés par un clic.
5. Avec **Sélection**, déplacer le dessin, puis déplacer ses poignées. Les calques permettent de dupliquer, ordonner, masquer, verrouiller, tourner, redimensionner et supprimer. Le bouton Style alterne entre bloc, anneaux et ligne. Ctrl+Z et Ctrl+Y parcourent l’historique.
6. Pour les distances en mètres et les carrés en perspective, cliquer sur **Calibrer cet arrêt** puis sur les quatre coins d’un rectangle de dimensions connues, dans l’ordre indiqué. Saisir les deux longueurs réelles. Sans repères, les distances sont exprimées en pixels. Cette calibration est locale à l’arrêt. Les annotations maintenues sur la vidéo restent fixes dans l’image lors des mouvements de caméra.
7. Le réglage **Maintenir sur la vidéo** s’applique aux dessins en mode Global après le gel. Sous Calques, déroger par dessin avec Effacer, Maintien ou Fondu. Pour ajouter une voix, importer un fichier audio dans **Voix et exports**, puis le sélectionner sur l’arrêt. La voix est coupée ou complétée par du silence à la durée du gel. Muet coupe aussi les voix à l’export.
8. Cliquer sur **Enregistrer** avant de changer de projet, de rafraîchir le navigateur ou de fermer la page. Les fichiers JSON de projets référencent la source et les voix locales. Ne pas déplacer ces fichiers. Un export enregistre aussi le projet. Les sorties portent chacune un nom distinct dans exports.

## Sorties

- **Montage pédagogique** insère les gels avec dessins et son dans l’extrait.
- **Vidéo annotée** conserve la durée de l’extrait. Les annotations globales sans maintien explicite s’affichent pendant la durée réglée de l’arrêt. La loupe est réservée au gel.
- **Extrait brut** coupe la vidéo sans dessin. **Arrêt seul** exporte le gel sélectionné comme clip.
- **Capture PNG** enregistre l’image annotée dans les téléchargements du navigateur. Les MP4 restent dans exports. Pour les télécharger via le navigateur, ouvrir **Voix et exports**, sélectionner un fichier puis préparer son téléchargement.

La taille maximale d’import est réglée à 2 Go. La vidéo est servie localement par Streamlit et peut occuper sa taille en mémoire. Les éventuels fichiers de compatibilité vidéo sont dans medias. Le rendu est à cadence constante, d’après la cadence moyenne du fichier. Contrôler la synchronisation avant d’utiliser un long match ou une vidéo à cadence variable. Le navigateur et FFmpeg peuvent afficher de légères différences de couleur dues au décodage et à la compression H.264.

## Contrôles de développement

Les scénarios de tests sont dans tests. Pour les rejouer sur une copie de travail, définir PW vers le module Node Playwright, et PLAYWRIGHT_BROWSERS_PATH vers les navigateurs installés. Lancer `python tests/measure.py` puis `python verify.py`, `python test_audio.py` et `node tests/run.cjs --extra`. Ces tests créent des montages indépendants et des exports. Ils ne sont pas requis pour ouvrir le studio.
