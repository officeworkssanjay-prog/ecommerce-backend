import { Suspense } from "react";
import { AdminPageSkeleton } from "@/components/admin/AdminSkeletons";
import { ChatInbox } from "@/components/admin/chat/ChatInbox";

export default function AdminChatPage() {
  return (
    <Suspense fallback={<AdminPageSkeleton />}>
      <ChatInbox />
    </Suspense>
  );
}
