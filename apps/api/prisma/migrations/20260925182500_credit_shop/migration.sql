ALTER TYPE "WalletTransactionType" ADD VALUE IF NOT EXISTS 'SHOP_PURCHASE';

ALTER TABLE "PackOpening"
ADD COLUMN "packKey" TEXT NOT NULL DEFAULT 'STANDARD';

CREATE TABLE "UserPackInventory" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "packKey" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserPackInventory_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "UserShopUpgrade" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "level" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "UserShopUpgrade_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "ShopPurchase" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "sku" TEXT NOT NULL,
    "productType" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL,
    "unitPrice" BIGINT NOT NULL,
    "totalPrice" BIGINT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShopPurchase_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "UserPackInventory_userId_packKey_key" ON "UserPackInventory"("userId", "packKey");
CREATE INDEX "UserPackInventory_userId_idx" ON "UserPackInventory"("userId");
CREATE UNIQUE INDEX "UserShopUpgrade_userId_key_key" ON "UserShopUpgrade"("userId", "key");
CREATE INDEX "UserShopUpgrade_userId_idx" ON "UserShopUpgrade"("userId");
CREATE UNIQUE INDEX "ShopPurchase_idempotencyKey_key" ON "ShopPurchase"("idempotencyKey");
CREATE INDEX "ShopPurchase_userId_sku_createdAt_idx" ON "ShopPurchase"("userId", "sku", "createdAt" DESC);
CREATE INDEX "ShopPurchase_createdAt_idx" ON "ShopPurchase"("createdAt" DESC);

ALTER TABLE "UserPackInventory"
ADD CONSTRAINT "UserPackInventory_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "UserShopUpgrade"
ADD CONSTRAINT "UserShopUpgrade_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "ShopPurchase"
ADD CONSTRAINT "ShopPurchase_userId_fkey"
FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;
