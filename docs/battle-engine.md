# BattleEngine — `duel-v1`

Une bataille utilise deux decks de cinq instances de cartes réellement possédées. Chaque carte ne peut être jouée qu'une fois. Les choix sont simultanés : Redis conserve brièvement un choix en attente, puis PostgreSQL fige le tour une fois les deux actions reçues.

Le résultat d'une manche est déterministe à partir de `seed`, numéro de tour et statistiques persistées. La rareté ne décide pas seule du résultat : ATK, DEF, Power, profil offensif/défensif et une variation seedée légère composent le score.

Chaque partie persiste : `battleEngineVersion`, seed, joueurs/decks, tours, actions, résultat et score. Une bataille peut donc être rejouée/auditée après coup.

Le serveur valide ownership, deck, carte non déjà utilisée, participant et état de partie. Le frontend n'envoie qu'une intention (`cardInstanceId`). Il ne calcule jamais le vainqueur.
