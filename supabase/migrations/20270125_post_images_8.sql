-- Jusqu'à 8 images par post (au lieu de 2)
alter table posts drop constraint if exists posts_images_check;
alter table posts add constraint posts_images_check check (array_length(images, 1) is null or array_length(images, 1) <= 8);
