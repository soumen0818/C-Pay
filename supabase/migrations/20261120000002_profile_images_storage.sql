-- Migration: 20261120000002_profile_images_storage.sql
-- Issue: #226 — profile-images storage bucket is used but never defined; uploads fail / are insecure
--
-- Fixes:
--   1. Defines 'profile-images' bucket with 5MB file_size_limit and image MIME type allow-list.
--   2. Sets up RLS policies on storage.objects:
--      - Public SELECT for profile-images objects.
--      - INSERT, UPDATE, DELETE strictly scoped to the owner's folder:
--        (storage.foldername(name))[1] = auth.uid()::text
--
-- The storage schema, storage.foldername() and RLS on storage.objects are
-- provided by Supabase and owned by supabase_storage_admin. Migrations run as
-- postgres, which cannot create objects in that schema or alter that table
-- ("permission denied for schema storage"), so this migration only creates the
-- bucket and the policies. Earlier versions of this file also recreated those
-- built-ins; databases that already applied it are unaffected by this edit.

BEGIN;

-- Create or update the profile-images storage bucket
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'profile-images',
  'profile-images',
  true,
  5242880, -- 5 MB file size limit
  ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif']::text[]
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

-- 1. Anyone can view profile avatars (public bucket for peer discovery and payments)
DROP POLICY IF EXISTS "profile_images_select_public" ON storage.objects;
CREATE POLICY "profile_images_select_public" ON storage.objects
FOR SELECT
USING (bucket_id = 'profile-images');

-- 2. Authenticated users can insert avatars only into their own user folder: <auth.uid>/...
DROP POLICY IF EXISTS "profile_images_insert_own" ON storage.objects;
CREATE POLICY "profile_images_insert_own" ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'profile-images'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- 3. Authenticated users can update/overwrite avatars only in their own folder
DROP POLICY IF EXISTS "profile_images_update_own" ON storage.objects;
CREATE POLICY "profile_images_update_own" ON storage.objects
FOR UPDATE
TO authenticated
USING (
  bucket_id = 'profile-images'
  AND (storage.foldername(name))[1] = auth.uid()::text
)
WITH CHECK (
  bucket_id = 'profile-images'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

-- 4. Authenticated users can delete avatars only in their own folder
DROP POLICY IF EXISTS "profile_images_delete_own" ON storage.objects;
CREATE POLICY "profile_images_delete_own" ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'profile-images'
  AND (storage.foldername(name))[1] = auth.uid()::text
);

COMMIT;
