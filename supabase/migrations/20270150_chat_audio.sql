-- Notes vocales des messages privés, groupes et chaînes (5 Mo au plus).
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('chat-audio', 'chat-audio', true, 5242880, ARRAY['audio/webm', 'audio/ogg', 'audio/mp4'])
ON CONFLICT (id) DO UPDATE SET public = true, file_size_limit = EXCLUDED.file_size_limit, allowed_mime_types = EXCLUDED.allowed_mime_types;
