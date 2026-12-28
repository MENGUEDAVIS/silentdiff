# Collecte, agents et preuves

Lorsqu’une politique change, SilentDiff doit pouvoir montrer le passage qui a changé même si le fournisseur IA est indisponible. Le signal de collecte, la version observée et le commentaire du modèle jouent trois rôles différents.

## Politique de sortie

| Chemin | Contrôle observé | Critère pour l’étendre |
|---|---|---|
| Lecture éditeur | domain/url et adapters/public-document valident URL et réponses DNS, lient la connexion HTTPS aux adresses validées, limitent le corps et la sortie gzip à 4 Mio. Une reprise transitoire partage l’échéance | Revalider chaque destination de redirection, borner sa chaîne, vérifier type, volume, interruption et adresses publiques à chaque étape |
| Recherche et découverte | discovery-site, discovery-context-dev, web-context-dev, research-destination et reading-context. Réservation puis règlement des crédits pour le chemin de lecture | Décrire par adaptateur les domaines transmis, les délais et le comportement du prestataire face aux redirections |
| Suivi planifié | monitor-context-dev, changes-context-dev, check-source et persistent-cycle. Séparer événement distant et capture locale | Utiliser des réponses synthétiques pour prouver la conservation de la référence à chaque interruption |
| Logos, archives et imports | brand-context-dev, wayback, popular-catalogue et import local des noms d’applications ont des finalités distinctes | Répertorier types, limites et conservation. Ne jamais transmettre les cookies internes à un éditeur ou le texte collé au service de logos |

Tout nouveau lecteur doit employer la politique publique commune, réserver un délai global et une concurrence bornée, refuser les destinations internes, locales et de métadonnées, contrôler les types et tailles avant extraction et fermer le flux en cas d’abandon. Les clés restent attachées à l’adaptateur du fournisseur prévu. Un document privé, un PDF ou une archive ne doit entrer dans aucune bibliothèque publique par défaut. Exiger une décision explicite de conservation, un traitement isolé et un nettoyage vérifiable avant d’étendre les formats.

## Autorité des modèles

| Service | Entrées et sortie | Outils et limites observés |
|---|---|---|
| research-agent | Question et contexte, candidats publics, plan d’action structuré | Schéma discriminé, recherche thématique, carte, lecture par identifiant, précision ou fin. Jusqu’à 15 recherches et 6 pages, sous réserve du budget restant |
| document-agent | Question, passages numérotés, révision éventuelle. Réponse et références, résultat partiel possible | Réservation avant appels, sélection bornée, jusqu’à 16 références. Vérifier que les identifiants correspondent à la version choisie |
| legal-agent | Extraits et conditions, synthèse puis contrôle par extrait | Réservation, structure et longueurs validées. Conserver dates, exceptions, marché, acteur et limites. Une synthèse reste à interpréter |
| ai-explainer | Différence de texte, explication avec citations | Comparaison déterministe indépendante, contrôle des extraits, repli si le JSON ou les citations sont invalides. Fournisseur configurable |

Le service applicatif décide des lectures permises et des écritures. Aucune sortie du modèle ne vaut consentement, autorisation d’administration, abonnement ou instruction de payer. Traiter pages, métadonnées, résultats, OCR et texte utilisateur comme données non fiables. Les futurs outils doivent exposer des opérations limitées avec schémas, quota, journal minimal et arrêt explicite.

Context peut recevoir des domaines, requêtes de recherche et URL de lecture. Bedrock peut recevoir la question, des précisions de pays et d’activité et le texte des pages. Les adaptateurs d’explication proposent aussi Anthropic, OpenAI, Gemini et Grok. Un fournisseur proposé n’est pas nécessairement actif. Vérifier les charges utiles sur doubles locaux, y compris les chemins de reprise, et documenter les politiques de rétention contractuelles avant activation. Exclure jetons, profils complets, fichiers bruts, identifiants et listes personnelles non nécessaires.

Aucun serveur MCP d’exécution identifié dans src. Les outils de développement ne confèrent aucun droit au produit. Pour tout ajout, consigner origine, version revue, responsable des mises à jour, capacités et portée des identifiants. Isoler les secrets par environnement. Exiger une confirmation humaine pour les écritures externes sensibles, les changements de droits et les dépenses hors budget.

## Intégrité et ressources

Les migrations 0020 et 0022 séparent la page de ses versions. L’empreinte de l’URL et celle du texte déterminent la version, avec horodatage de capture et sections. Une date d’observation ne prouve pas une date d’effet. Conserver la dernière capture valide, le rattachement des citations et les versions antérieures lors d’une correction. Vérifier séparément la portée produit et territoire, ainsi que la traçabilité de chaque correction. Les tests capture-quality, footprint, document-agent, legal-research, research-agent, phase6-security-ai-email et postgres-monitoring couvrent des cas distincts. Une citation exacte ne garantit pas une interprétation exacte.

| Ressource | Unité et mécanisme | Limite de la preuve |
|---|---|---|
| Context | Crédits mensuels et nombre de moniteurs réglables, ledger et réservations. Vérifier aussi la limite par source et jour | Les réglages d’instance et la facture ne sont pas observés |
| Bedrock | Plafond quotidien de lecture configurable, réservation concurrente testée dans postgres-monitoring | Compter séparément appels, jetons et coût monétaire par modèle |
| Courrier | Éligibilité, consentement, file et clé d’idempotence par livraison | Rapprocher les envois ambigus avant relance, confirmer plafonds et rebonds |
| Base et worker | Unicité, transactions, échéances et reprise des tâches | Mesurer stockage, rétention, concurrence multi-instance et âge des réservations |

Inventorier les plafonds par personne, navigateur, opération, fournisseur et instance avant toute hausse. Aucun budget organisationnel confirmé. Refuser une dépense si le solde est inconnu. Pour une opération interrompue, distinguer absence d’envoi, consommation confirmée et état incertain avant de libérer ou réutiliser une réservation.
