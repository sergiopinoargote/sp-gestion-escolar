-- CreateIndex
CREATE INDEX "absence_justifications_attachmentId_idx" ON "absence_justifications"("attachmentId");

-- CreateIndex
CREATE INDEX "assignment_attachments_fileId_idx" ON "assignment_attachments"("fileId");

-- CreateIndex
CREATE INDEX "submission_files_fileId_idx" ON "submission_files"("fileId");

-- CreateIndex
CREATE INDEX "users_email_idx" ON "users"("email");
