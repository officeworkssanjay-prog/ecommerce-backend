import { Suspense } from "react";
import { AdminChatSkeleton } from "@/components/admin/AdminSkeletons";
import { ChatInbox } from "@/components/admin/chat/ChatInbox";

export default function AdminChatPage() {
  return (
    <Suspense fallback={<AdminChatSkeleton />}>
      <ChatInbox />
    </Suspense>
  );
}
