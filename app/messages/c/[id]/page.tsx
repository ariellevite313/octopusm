import type { Metadata } from "next";
import { ChatRoom } from "@/components/messages/chat-room";

export const metadata: Metadata = { title: "Messages", robots: { index: false } };

export default async function ChatPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ChatRoom id={id} />;
}
