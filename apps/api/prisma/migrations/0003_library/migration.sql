-- CreateEnum
CREATE TYPE "LibraryKind" AS ENUM ('STUDENT_TEXT', 'TEACHER_GUIDE');

-- CreateTable
CREATE TABLE "library_resources" (
    "id" UUID NOT NULL,
    "institutionId" UUID NOT NULL,
    "kind" "LibraryKind" NOT NULL,
    "title" TEXT NOT NULL,
    "publisher" TEXT,
    "edition" TEXT,
    "gradeLevelId" UUID,
    "subjectId" UUID,
    "courseSubjectId" UUID,
    "fileId" UUID NOT NULL,
    "pageCount" INTEGER,
    "uploadedById" UUID NOT NULL,
    "rightsConfirmed" BOOLEAN NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "library_resources_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "library_units" (
    "id" UUID NOT NULL,
    "resourceId" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "startPage" INTEGER NOT NULL,
    "endPage" INTEGER NOT NULL,

    CONSTRAINT "library_units_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "library_resources_fileId_key" ON "library_resources"("fileId");

-- CreateIndex
CREATE INDEX "library_resources_institutionId_gradeLevelId_subjectId_idx" ON "library_resources"("institutionId", "gradeLevelId", "subjectId");

-- CreateIndex
CREATE INDEX "library_resources_courseSubjectId_idx" ON "library_resources"("courseSubjectId");

-- CreateIndex
CREATE UNIQUE INDEX "library_units_resourceId_number_key" ON "library_units"("resourceId", "number");

-- AddForeignKey
ALTER TABLE "library_resources" ADD CONSTRAINT "library_resources_institutionId_fkey" FOREIGN KEY ("institutionId") REFERENCES "institutions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_resources" ADD CONSTRAINT "library_resources_gradeLevelId_fkey" FOREIGN KEY ("gradeLevelId") REFERENCES "grade_levels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_resources" ADD CONSTRAINT "library_resources_subjectId_fkey" FOREIGN KEY ("subjectId") REFERENCES "subjects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_resources" ADD CONSTRAINT "library_resources_courseSubjectId_fkey" FOREIGN KEY ("courseSubjectId") REFERENCES "course_subjects"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_resources" ADD CONSTRAINT "library_resources_fileId_fkey" FOREIGN KEY ("fileId") REFERENCES "file_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_resources" ADD CONSTRAINT "library_resources_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "library_units" ADD CONSTRAINT "library_units_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "library_resources"("id") ON DELETE CASCADE ON UPDATE CASCADE;
