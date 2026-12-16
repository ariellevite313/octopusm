import type { Metadata } from "next";
import { ChatInfo } from "@/components/messages/chat-info";

export const metadata: Metadata = { title: "Messages", robots: { index: false } };

export default async function ChatInfoPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ChatInfo id={id} />;
}
