-- CreateTable
CREATE TABLE "month_closings" (
    "id" UUID NOT NULL,
    "space_id" UUID NOT NULL,
    "month" CHAR(7) NOT NULL,
    "sent_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "month_closings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "month_closings_space_id_month_key" ON "month_closings"("space_id", "month");

-- AddForeignKey
ALTER TABLE "month_closings" ADD CONSTRAINT "month_closings_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "spaces"("id") ON DELETE CASCADE ON UPDATE CASCADE;
