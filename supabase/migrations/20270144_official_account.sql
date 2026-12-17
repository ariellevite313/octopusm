-- Compte officiel OMdotfun (connecté depuis X) : tous les niveaux Omero débloqués.
INSERT INTO public.octo_transactions (wallet_address, type, amount, label)
SELECT '8KWTk8BhSx6VDM7Vb41Vh4zGVLysjkv2dNg5g8URqrks', 'task', 100000, 'Official account'
WHERE NOT EXISTS (SELECT 1 FROM public.octo_transactions WHERE wallet_address = '8KWTk8BhSx6VDM7Vb41Vh4zGVLysjkv2dNg5g8URqrks' AND label = 'Official account');
INSERT INTO public.leaderboard_octo (wallet_address, total_octo)
VALUES ('8KWTk8BhSx6VDM7Vb41Vh4zGVLysjkv2dNg5g8URqrks', 100000)
ON CONFLICT (wallet_address) DO UPDATE SET total_octo = GREATEST(public.leaderboard_octo.total_octo, 100000), updated_at = now();
