import type { Metadata } from "next";
import { Conversation } from "@/components/messages/conversation";

export const metadata: Metadata = { title: "Messages", robots: { index: false } };

export default async function ConversationPage({ params }: { params: Promise<{ wallet: string }> }) {
  const { wallet } = await params;
  return <Conversation wallet={decodeURIComponent(wallet)} />;
}
