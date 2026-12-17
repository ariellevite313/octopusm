import { describe, expect, it, vi } from "vitest";
import { encodeAudio, looksLikeReply, parseAudio, previewOf, splitReply, withReply } from "@/lib/chat-extras";

const ID = "123e4567-e89b-12d3-a456-426614174000";
describe("chat extras", () => {
  it("réponse : sépare et recompose", () => {
    const body = withReply(ID, "hello");
    expect(splitReply(body)).toEqual({ replyId: ID, inner: "hello" });
    expect(splitReply("hello")).toEqual({ replyId: null, inner: "hello" });
    expect(looksLikeReply(body)).toBe(true);
    expect(looksLikeReply("re: not an id\nx")).toBe(false);
  });
  it("vocal : seulement notre stockage", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://x.supabase.co");
    const url = "https://x.supabase.co/storage/v1/object/public/chat-audio/Wallet123/123e4567-e89b-12d3-a456-426614174000.webm";
    expect(parseAudio(encodeAudio({ url, dur: 12 }))).toEqual({ url, dur: 12 });
    expect(parseAudio(encodeAudio({ url: "https://evil.com/a.webm", dur: 3 }))).toBeNull();
    expect(parseAudio(encodeAudio({ url, dur: 9999 }))).toBeNull();
  });
  it("aperçu", () => {
    expect(previewOf(withReply(ID, "gif:https://media.giphy.com/media/a/b.gif"))).toBe("GIF");
    expect(previewOf("hello   world")).toBe("hello world");
  });
});
