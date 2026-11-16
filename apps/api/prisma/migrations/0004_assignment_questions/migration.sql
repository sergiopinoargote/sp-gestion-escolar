-- CreateEnum
CREATE TYPE "QuestionKind" AS ENUM ('TEXT', 'MULTIPLE_CHOICE', 'TRUE_FALSE', 'FILE');

-- AlterTable
ALTER TABLE "submission_files" ADD COLUMN     "questionId" UUID;

-- CreateTable
CREATE TABLE "assignment_questions" (
    "id" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "order" INTEGER NOT NULL,
    "kind" "QuestionKind" NOT NULL,
    "prompt" TEXT NOT NULL,
    "options" JSONB,
    "correct" JSONB,
    "points" DECIMAL(6,2) NOT NULL,
    "resourceId" UUID,
    "pageFrom" INTEGER,
    "pageTo" INTEGER,

    CONSTRAINT "assignment_questions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "submission_answers" (
    "id" UUID NOT NULL,
    "submissionId" UUID NOT NULL,
    "questionId" UUID NOT NULL,
    "answer" JSONB,
    "autoPoints" DECIMAL(6,2),
    "teacherPoints" DECIMAL(6,2),
    "comment" TEXT,

    CONSTRAINT "submission_answers_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assignment_questions_assignmentId_order_key" ON "assignment_questions"("assignmentId", "order");

-- CreateIndex
CREATE UNIQUE INDEX "submission_answers_submissionId_questionId_key" ON "submission_answers"("submissionId", "questionId");

-- AddForeignKey
ALTER TABLE "submission_files" ADD CONSTRAINT "submission_files_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "assignment_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_questions" ADD CONSTRAINT "assignment_questions_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "assignments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignment_questions" ADD CONSTRAINT "assignment_questions_resourceId_fkey" FOREIGN KEY ("resourceId") REFERENCES "library_resources"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_answers" ADD CONSTRAINT "submission_answers_submissionId_fkey" FOREIGN KEY ("submissionId") REFERENCES "submissions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "submission_answers" ADD CONSTRAINT "submission_answers_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "assignment_questions"("id") ON DELETE CASCADE ON UPDATE CASCADE;
