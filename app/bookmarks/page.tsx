import type { Metadata } from "next";
import { BookmarksView } from "@/components/social/bookmarks-view";

export const metadata: Metadata = { title: "Bookmarks", robots: { index: false } };

export default function BookmarksPage() {
  return <BookmarksView />;
}
