import type { Metadata } from "next";
import { MessagesList } from "@/components/messages/messages-list";

export const metadata: Metadata = { title: "Messages", robots: { index: false } };

export default function MessagesPage() {
  return <MessagesList />;
}
