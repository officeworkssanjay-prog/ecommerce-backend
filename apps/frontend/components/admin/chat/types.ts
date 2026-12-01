import type { ChatMessage, ChatPartner, Conversation } from "@/lib/types";

/** Admins also get the customer's email and whether the account is active. */
export type ChatCustomer = ChatPartner & { email: string; status: boolean };
export type AdminConversation = Omit<Conversation, "partner"> & { partner: ChatCustomer };
export interface AdminThread {
  partner: ChatCustomer;
  messages: ChatMessage[];
}
