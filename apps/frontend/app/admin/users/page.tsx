"use client";

import { Suspense, useCallback, useState } from "react";
import { useSearchParams } from "next/navigation";
import { KeyRound, UserPlus } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { api, errorMessage, qs } from "@/lib/api";
import { formatDate } from "@/lib/format";
import type { Role } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { useFeedback } from "@/components/ui/Feedback";
import { Select } from "@/components/ui/Field";
import { ErrorState } from "@/components/ui/States";
import { DataTable, PageHeader, StatusPill } from "@/components/admin/AdminKit";
import { AdminPageSkeleton } from "@/components/admin/AdminSkeletons";
import type { Column } from "@/components/admin/AdminKit";
import { SearchBox } from "@/components/admin/SearchBox";
import { ResetLinkModal } from "@/components/admin/users/ResetLinkModal";
import type { ResetLink } from "@/components/admin/users/ResetLinkModal";
import { UserFormModal } from "@/components/admin/users/UserFormModal";

interface AdminUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: Role;
  status: boolean;
  createdAt: string;
}

/** `?q=` (e.g. from the activity log) opens the list already searched. */
function UsersView() {
  const params = useSearchParams();
  const { confirm, toast } = useFeedback();
  const { user: me } = useAuth();
  const [role, setRole] = useState("");
  const [status, setStatus] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [linkingId, setLinkingId] = useState<string | null>(null);
  const [link, setLink] = useState<ResetLink | null>(null);
  const closeLink = useCallback(() => setLink(null), []);

  const [initialQ] = useState(() => (params.get("q") ?? "").trim().slice(0, 100));
  const [q, setQ] = useState(initialQ);
  const [page, setPage] = useState(1);
  const list = useApi(() => api.get<AdminUser[]>(`/admin/users${qs({ role, status, q, page })}`), [role, status, q, page]);
  const { loading, message, reload } = list;
  const data = list.data?.data;
  const pages = list.data?.pagination?.totalPages ?? 1;
  const filter = (apply: () => void) => {
    apply();
    setPage(1);
  };

  const toggle = async (u: AdminUser) => {
    const next = !u.status;
    if (!next) {
      const ok = await confirm({
        title: "Deactivate this account?",
        message: `${u.name} (${u.email}) will no longer be able to sign in.`,
        confirmLabel: "Deactivate",
        danger: true,
      });
      if (!ok) return;
    }
    setBusyId(u.id);
    try {
      await api.put(`/admin/users/${u.id}/status`, { status: next });
      toast.success(`${u.name} ${next ? "activated" : "deactivated"}`);
      reload();
    } catch (err) {
      toast.error(errorMessage(err)); // e.g. own account / last admin refusals
    } finally {
      setBusyId(null);
    }
  };

  const createLink = async (u: AdminUser) => {
    const ok = await confirm({
      title: "Create a password reset link?",
      message: `Only continue after checking that ${u.name} (${u.email}) asked for it. Earlier unused links for this account stop working.`,
      confirmLabel: "Create link",
    });
    if (!ok) return;
    setLinkingId(u.id);
    try {
      const { data: created } = await api.post<{ token: string; expiresAt: string }>(`/admin/users/${u.id}/reset-link`);
      setLink({ name: u.name, email: u.email, phone: u.phone, url: `${window.location.origin}/reset-password#token=${created.token}`, expiresAt: created.expiresAt });
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setLinkingId(null);
    }
  };

  // The API refuses links for deactivated accounts and for other admins.
  const canLink = (u: AdminUser) => u.status && (u.role !== "ADMIN" || u.id === me?.id);

  const columns: Column<AdminUser>[] = [
    { key: "name", header: "Name", render: (u) => <span className="font-medium">{u.name}</span> },
    { key: "email", header: "Email" },
    { key: "phone", header: "Phone", render: (u) => u.phone || "-" },
    { key: "role", header: "Role", render: (u) => <Badge tone={u.role === "ADMIN" ? "gold" : "neutral"}>{u.role === "ADMIN" ? "Admin" : "Customer"}</Badge> },
    { key: "status", header: "Status", render: (u) => <StatusPill active={u.status} onLabel="Active" offLabel="Deactivated" /> },
    { key: "createdAt", header: "Joined", render: (u) => formatDate(u.createdAt) },
    {
      key: "actions",
      header: "",
      className: "text-right",
      render: (u) => (
        <div className="flex justify-end gap-2">
          {canLink(u) && (
            <Button size="sm" variant="outline" className="whitespace-nowrap" icon={<KeyRound className="h-3.5 w-3.5" aria-hidden />} loading={linkingId === u.id} onClick={() => createLink(u)} aria-label={`Reset link for ${u.name}`}>
              Reset link
            </Button>
          )}
          <Button size="sm" variant={u.status ? "ghost" : "outline"} loading={busyId === u.id} onClick={() => toggle(u)} aria-label={`${u.status ? "Deactivate" : "Activate"} ${u.name}`}>
            {u.status ? "Deactivate" : "Activate"}
          </Button>
        </div>
      ),
    },
  ];

  return (
    <div>
      <PageHeader
        title="Customers"
        description="Customer and admin accounts."
        actions={
          <Button icon={<UserPlus className="h-4 w-4" aria-hidden />} onClick={() => setFormOpen(true)}>
            Add user
          </Button>
        }
      />
      <div className="mb-4 flex flex-wrap gap-3">
        <SearchBox label="Name, email or phone" defaultValue={initialQ} onSearch={(text) => filter(() => setQ(text))} />
        <Select aria-label="Filter by role" value={role} onChange={(e) => filter(() => setRole(e.target.value))} className="w-44">
          <option value="">All roles</option>
          <option value="USER">Customers</option>
          <option value="ADMIN">Admins</option>
        </Select>
        <Select aria-label="Filter by status" value={status} onChange={(e) => filter(() => setStatus(e.target.value))} className="w-44">
          <option value="">Any status</option>
          <option value="true">Active</option>
          <option value="false">Deactivated</option>
        </Select>
      </div>
      <div aria-live="polite">
        {message && !data ? (
          <ErrorState message={message} onRetry={reload} />
        ) : (
          <DataTable columns={columns} rows={data} loading={loading && !data} emptyTitle="No users match these filters" server={{ page: list.data?.pagination?.page ?? page, totalPages: pages, onPage: setPage }} />
        )}
      </div>
      <UserFormModal open={formOpen} onClose={() => setFormOpen(false)} onSaved={reload} />
      {link && <ResetLinkModal link={link} onClose={closeLink} />}
    </div>
  );
}

export default function AdminUsersPage() {
  return (
    <Suspense fallback={<AdminPageSkeleton />}>
      <UsersView />
    </Suspense>
  );
}
