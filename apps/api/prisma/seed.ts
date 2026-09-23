import argon2 from "argon2";
import { prisma } from "../src/lib/prisma.js";
import { wikipediaService } from "../src/services/wikipedia.service.js";
import { DEFAULT_DROP_RATES } from "@wikicard/shared";
import type { Prisma } from "../generated/prisma/client.js";

const demoArticles = [
  "France","Paris","Tour Eiffel","Arc de triomphe de l'Étoile","Château de Versailles","Mont Saint-Michel","Musée du Louvre","Cathédrale Notre-Dame de Paris","Marseille","Lyon","Lille","Bordeaux","Toulouse","Nice","Strasbourg",
  "Napoléon Ier","Charles de Gaulle","Jeanne d'Arc","Louis XIV","Marie Curie","Victor Hugo","Molière","Claude Monet","Édith Piaf","Zinédine Zidane","Kylian Mbappé","Thomas Pesquet","Aya Nakamura","Daft Punk","Omar Sy",
  "Albert Einstein","Isaac Newton","Galilée (savant)","Nikola Tesla","Alan Turing","Ada Lovelace","Stephen Hawking","Léonard de Vinci","Wolfgang Amadeus Mozart","Ludwig van Beethoven","Michael Jackson","Elvis Presley","Taylor Swift","Beyoncé","Rihanna",
  "Internet","World Wide Web","Linux","Microsoft Windows","Android","iOS","Python (langage)","JavaScript","C (langage)","Intelligence artificielle","Apprentissage automatique","ChatGPT","OpenAI","Nvidia","GeForce","PlayStation 5","Xbox Series","Nintendo Switch",
  "Minecraft","Fortnite","Grand Theft Auto V","The Legend of Zelda: Breath of the Wild","Super Mario Bros.","Tetris","Pokémon","League of Legends","Counter-Strike 2","Valorant","Among Us","Roblox","The Last of Us","Elden Ring","Cyberpunk 2077",
  "Star Wars","Harry Potter","Le Seigneur des anneaux","Marvel Cinematic Universe","Game of Thrones","Breaking Bad","Stranger Things","Friends","Les Simpson","South Park","Naruto","One Piece","Dragon Ball","Attack on Titan","Demon Slayer",
  "Football","Jeux olympiques","Coupe du monde de football","Ligue des champions de l'UEFA","Formule 1","Tour de France","Tennis","Rafael Nadal","Roger Federer","Novak Djokovic","Lionel Messi","Cristiano Ronaldo","Michael Jordan","LeBron James","Usain Bolt",
  "Terre","Lune","Soleil","Mars (planète)","Système solaire","Voie lactée","Trou noir","Univers","Dinosaure","Tyrannosaurus","Chat","Chien","Lion","Loup","Requin blanc",
  "Seconde Guerre mondiale","Première Guerre mondiale","Révolution française","Empire romain","Grèce antique","Égypte antique","Guerre froide","Chute du mur de Berlin","Attentats du 11 septembre 2001","Débarquement de Normandie",
  "Café","Chocolat","Pizza","Sushi","Croissant","Baguette (pain)","Coca-Cola","McDonald's","LEGO","IKEA","Apple","Google","Amazon","Tesla (automobile)","Ferrari",
  "New York","Londres","Tokyo","Rome","Barcelone","Los Angeles","Las Vegas","Dubaï (ville)","Sydney","Rio de Janeiro","Machu Picchu","Grande Muraille","Pyramides de Gizeh","Colisée","Statue de la Liberté",
  "Mona Lisa","La Nuit étoilée","Le Petit Prince","1984 (roman)","Titanic (film, 1997)","Avatar (film, 2009)","Jurassic Park","Matrix","Interstellar","Inception","Toy Story","Shrek","Le Roi lion","Spider-Man","Batman"
] as const;

const quests = [
  { key: "daily-open-3", title: "Rituel d'ouverture", description: "Ouvrir 3 packs aujourd'hui", cadence: "DAILY", eventType: "OPEN_PACK", target: 3, creditReward: 350n, xpReward: 120 },
  { key: "daily-five-cards", title: "Nouvelles pages", description: "Obtenir 5 cartes aujourd'hui", cadence: "DAILY", eventType: "OBTAIN_CARD", target: 5, creditReward: 200n, xpReward: 80 },
  { key: "weekly-open-30", title: "Archiviste", description: "Ouvrir 30 packs cette semaine", cadence: "WEEKLY", eventType: "OPEN_PACK", target: 30, creditReward: 2500n, xpReward: 900, packReward: 2 },
  { key: "weekly-win-10", title: "Duelliste", description: "Gagner 10 combats cette semaine", cadence: "WEEKLY", eventType: "BATTLE_WIN", target: 10, creditReward: 3000n, xpReward: 1200 },
  { key: "achievement-legendary", title: "Page d'or", description: "Obtenir une carte Légendaire", cadence: "ACHIEVEMENT", eventType: "OBTAIN_LEGENDARY", target: 1, creditReward: 5000n, xpReward: 1800 },
] as const;

async function seedUser(input: { email: string; username: string; password: string; role?: "USER" | "VIP" | "ADMIN"; credits: bigint }) {
  const passwordHash = await argon2.hash(input.password, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
  return prisma.user.upsert({
    where: { email: input.email },
    create: { email: input.email, username: input.username, passwordHash, role: input.role ?? "USER", packCount: 20, wallet: { create: { balance: input.credits, entries: { create: { amount: input.credits, balanceBefore: 0n, balanceAfter: input.credits, type: "SYSTEM_REWARD", originType: "Seed", idempotencyKey: `seed-wallet:${input.email}` } } } } },
    update: { username: input.username, passwordHash, role: input.role ?? "USER", status: "ACTIVE" },
  });
}

async function main() {
  for (const [rarity, dropRate] of Object.entries(DEFAULT_DROP_RATES)) {
    await prisma.rarityConfig.upsert({
      where: { rarity: rarity as any },
      create: { rarity: rarity as any, dropRate, minScore: ({ BASIC: 0, COMMON: .23, ULTRA_COMMON: .38, RARE: .53, ULTRA_RARE: .68, LEGENDARY: .82, MYTHIC: .92 } as Record<string, number>)[rarity] ?? 0 },
      update: { dropRate },
    });
  }
  const configs: Record<string, Prisma.InputJsonValue> = {
    packMax: 20, packsPerMinute: 2, cardsPerPack: 5, pityThreshold: 20, pityMinimumRarity: "ULTRA_RARE",
    auctionAntiSnipeWindowSeconds: 30, auctionAntiSnipeExtensionSeconds: 45, deckSize: 5,
  };
  for (const [key, value] of Object.entries(configs)) await prisma.gameConfig.upsert({ where: { key }, create: { key, value }, update: { value } });
  for (const quest of quests) await prisma.quest.upsert({ where: { key: quest.key }, create: quest as any, update: { ...quest, active: true } as any });

  const admin = await seedUser({ email: "admin@wikicard.local", username: "WikiAdmin", password: "WikiCard-Admin-2026!", role: "ADMIN", credits: 100_000n });
  const alice = await seedUser({ email: "alice@wikicard.local", username: "Alice", password: "WikiCard-Demo-2026!", credits: 20_000n });
  const bob = await seedUser({ email: "bob@wikicard.local", username: "Bob", password: "WikiCard-Demo-2026!", role: "VIP", credits: 25_000n });
  await prisma.guild.upsert({
    where: { name: "Les Encyclopédistes" },
    create: { ownerId: alice.id, name: "Les Encyclopédistes", tag: "WIKI", description: "Guilde de démonstration WikiCard", members: { create: [{ userId: alice.id, role: "OWNER" }, { userId: bob.id, role: "MEMBER" }] } },
    update: { ownerId: alice.id, active: true },
  });

  const target = Math.max(0, Math.min(demoArticles.length, Number(process.env.WIKICARD_SEED_CARD_COUNT ?? "120")));
  const titles = demoArticles.slice(0, target);
  let completed = 0;
  for (const title of titles) {
    try {
      await wikipediaService.hydrate(title);
      completed += 1;
      if (completed % 10 === 0) console.log(`[seed] hydrated ${completed}/${target} French Wikipedia cards`);
      await new Promise((resolve) => setTimeout(resolve, 120));
    } catch (error) {
      console.warn(`[seed] skipped ${title}:`, error instanceof Error ? error.message : error);
    }
  }
  console.log(`[seed] ready: ${completed} cards, demo users: ${admin.username}, ${alice.username}, ${bob.username}`);
}

main().finally(() => prisma.$disconnect());
