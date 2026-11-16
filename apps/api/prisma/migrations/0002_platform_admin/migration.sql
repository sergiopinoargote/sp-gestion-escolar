-- Institución activa de la sesión, para el administrador de plataforma.
ALTER TABLE "refresh_tokens" ADD COLUMN "activeInstitutionId" UUID;
