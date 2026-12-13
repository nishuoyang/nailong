-- AlterTable
ALTER TABLE "User" ADD COLUMN "last_seen_at" DATETIME;

-- CreateTable
CREATE TABLE "ChannelPost" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "author_id" TEXT NOT NULL,
    "persona_id" TEXT,
    "content" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "scheduled_at" DATETIME,
    "published_at" DATETIME,
    "like_count" INTEGER NOT NULL DEFAULT 0,
    "source" TEXT NOT NULL DEFAULT 'admin',
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "ChannelPost_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "User" ("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "ChannelPost_persona_id_fkey" FOREIGN KEY ("persona_id") REFERENCES "ChannelPersona" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ChannelPostImage" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "post_id" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "source_url" TEXT,
    "artist" TEXT,
    "platform" TEXT,
    "license" TEXT,
    "caption" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "ChannelPostImage_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "ChannelPost" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ChannelPersona" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "codename" TEXT NOT NULL,
    "title" TEXT,
    "avatar_url" TEXT,
    "traits" TEXT NOT NULL,
    "prompt_seed" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0
);

-- CreateTable
CREATE TABLE "ChannelTrack" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "artist" TEXT,
    "album" TEXT,
    "audio_url" TEXT NOT NULL,
    "cover_url" TEXT,
    "source_name" TEXT,
    "source_url" TEXT,
    "duration" INTEGER,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "uploaded_by" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "ChannelPostTrack" (
    "post_id" TEXT NOT NULL PRIMARY KEY,
    "track_id" TEXT NOT NULL,
    CONSTRAINT "ChannelPostTrack_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "ChannelPost" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ChannelPostTrack_track_id_fkey" FOREIGN KEY ("track_id") REFERENCES "ChannelTrack" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ChannelLike" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "post_id" TEXT NOT NULL,
    "user_id" TEXT NOT NULL,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ChannelLike_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "ChannelPost" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ChannelLike_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE INDEX "ChannelPost_status_scheduled_at_idx" ON "ChannelPost"("status", "scheduled_at");

-- CreateIndex
CREATE INDEX "ChannelPost_status_published_at_idx" ON "ChannelPost"("status", "published_at");

-- CreateIndex
CREATE INDEX "ChannelPost_author_id_created_at_idx" ON "ChannelPost"("author_id", "created_at");

-- CreateIndex
CREATE INDEX "ChannelPostImage_post_id_sort_order_idx" ON "ChannelPostImage"("post_id", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelPersona_codename_key" ON "ChannelPersona"("codename");

-- CreateIndex
CREATE INDEX "ChannelPersona_is_active_idx" ON "ChannelPersona"("is_active");

-- CreateIndex
CREATE INDEX "ChannelTrack_status_created_at_idx" ON "ChannelTrack"("status", "created_at");

-- CreateIndex
CREATE INDEX "ChannelPostTrack_track_id_idx" ON "ChannelPostTrack"("track_id");

-- CreateIndex
CREATE INDEX "ChannelLike_post_id_idx" ON "ChannelLike"("post_id");

-- CreateIndex
CREATE INDEX "ChannelLike_user_id_created_at_idx" ON "ChannelLike"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "ChannelLike_post_id_user_id_key" ON "ChannelLike"("post_id", "user_id");
