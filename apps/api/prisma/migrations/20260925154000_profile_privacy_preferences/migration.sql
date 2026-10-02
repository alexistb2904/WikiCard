ALTER TABLE "User"
ADD COLUMN "publicAvatarVisible" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "adminLeaderboardVisible" BOOLEAN NOT NULL DEFAULT false;
