/*
  Warnings:

  - The primary key for the `EmailOtp` table will be changed. If it partially fails, the table could be left without primary key constraint.
  - Added the required column `role` to the `EmailOtp` table without a default value. This is not possible if the table is not empty.

*/
-- CreateEnum
CREATE TYPE "OtpRole" AS ENUM ('REGISTER', 'RESET');

-- AlterTable
ALTER TABLE "EmailOtp" DROP CONSTRAINT "EmailOtp_pkey",
ADD COLUMN     "role" "OtpRole" NOT NULL,
ADD CONSTRAINT "EmailOtp_pkey" PRIMARY KEY ("email", "role");

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "passwordChangedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "ProjectFile" (
    "projectId" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProjectFile_pkey" PRIMARY KEY ("projectId","path")
);

-- CreateIndex
CREATE INDEX "EmailOtp_expiresAt_idx" ON "EmailOtp"("expiresAt");

-- AddForeignKey
ALTER TABLE "ProjectFile" ADD CONSTRAINT "ProjectFile_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
