"use client";

import { useState } from "react";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import type { RoleRow } from "@/lib/auth/members";
import { heldBy } from "./roles-access";

async function send(url: string, method: "POST" | "PATCH" | "DELETE", body?: unknown) {
  const res = await fetch(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const payload = await res.json().catch(() => null);
  if (!res.ok) throw new Error(payload?.error ?? "Something went wrong.");
  return payload as { role?: RoleRow } | null;
}

export function CreateRoleDialog({
  roles,
  onClose,
  onCreated,
}: {
  roles: RoleRow[];
  onClose: () => void;
  onCreated: (role: RoleRow) => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [from, setFrom] = useState("none");
  const [busy, setBusy] = useState(false);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    const source = roles.find((r) => r.id === from);
    setBusy(true);
    try {
      const payload = await send("/api/admin/roles", "POST", {
        name,
        description: description || null,
        permissions: source ? [...heldBy(source)] : [],
      });
      toast.success(`${name.trim()} created. Tick the pages it needs.`);
      onCreated(payload!.role!);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Couldn't create the role.");
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <form onSubmit={create} className="space-y-4">
          <DialogHeader>
            <DialogTitle>New role</DialogTitle>
            <DialogDescription>Starts with no pages unless you copy another role. Tick pages after.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="new-role-name" className="text-sm font-medium">
              Name
            </label>
            <Input id="new-role-name" value={name} maxLength={60} required onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="new-role-description" className="text-sm font-medium">
              Description
            </label>
            <Textarea
              id="new-role-description"
              rows={2}
              maxLength={280}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="new-role-from" className="text-sm font-medium">
              Start from
            </label>
            <Select value={from} onValueChange={setFrom}>
              <SelectTrigger id="new-role-from" className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No pages</SelectItem>
                {roles.map((r) => (
                  <SelectItem key={r.id} value={r.id}>
                    {r.name}&apos;s pages
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !name.trim()}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Create role
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function RoleDetailsDialog({
  role,
  onClose,
  onSaved,
}: {
  role: RoleRow;
  onClose: () => void;
  onSaved: (role: RoleRow) => void;
}) {
  const [name, setName] = useState(role.name);
  const [description, setDescription] = useState(role.description ?? "");
  const [busy, setBusy] = useState(false);
  const changed = name.trim() !== role.name || description.trim() !== (role.description ?? "");

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const payload = await send(`/api/admin/roles/${role.id}`, "PATCH", {
        name: name.trim(),
        description: description.trim() || null,
      });
      toast.success(`${name.trim()} saved`);
      onSaved(payload!.role!);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Couldn't save ${role.name}.`);
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <form onSubmit={save} className="space-y-4">
          <DialogHeader>
            <DialogTitle>{role.name} details</DialogTitle>
            <DialogDescription className="sr-only">The role&apos;s name and what it is for.</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <label htmlFor="role-name" className="text-sm font-medium">
              Name
            </label>
            <Input id="role-name" value={name} maxLength={60} required onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <label htmlFor="role-description" className="text-sm font-medium">
              Description
            </label>
            <Textarea
              id="role-description"
              rows={3}
              maxLength={280}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !changed || !name.trim()}>
              {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
              Save
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function DeleteRoleDialog({
  role,
  onClose,
  onDeleted,
}: {
  role: RoleRow;
  onClose: () => void;
  onDeleted: (id: string) => void;
}) {
  const [busy, setBusy] = useState(false);

  async function remove() {
    setBusy(true);
    try {
      await send(`/api/admin/roles/${role.id}`, "DELETE");
      toast.success(`${role.name} deleted`);
      onDeleted(role.id);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : `Couldn't delete ${role.name}.`);
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => (o ? null : onClose())}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete {role.name}?</DialogTitle>
          <DialogDescription>Nobody holds it, so no one loses access. This can&apos;t be undone.</DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" disabled={busy} onClick={remove}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}
            Delete role
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
