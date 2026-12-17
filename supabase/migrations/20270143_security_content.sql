-- Contrôle de sécurité (contenu) : les buckets publics des images n'acceptent que des images, 8 Mo au plus.
-- Défense en profondeur : même si une route oubliait de vérifier le type, le stockage refuse HTML, SVG, JS, etc.
-- Idempotent.
UPDATE storage.buckets
SET allowed_mime_types = ARRAY['image/jpeg', 'image/png', 'image/webp', 'image/gif'],
    file_size_limit = 8388608
WHERE id IN ('post-images', 'avatars');
