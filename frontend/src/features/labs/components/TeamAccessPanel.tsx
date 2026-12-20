"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { isAxiosError } from "axios";
import { Activity, HeartPulse, MailPlus, RefreshCw, Shield, UserMinus } from "lucide-react";
import { teamService, type LabAccessEvent, type LabRole, type TeamMember } from "../api/team.service";
import { toast } from "@/lib/toast";

interface TeamAccessPanelProps {
  labId: string;
  currentUserId: string;
  isOwner: boolean;
}

const roleLabels: Record<string, string> = {
  owner: "Owner",
  admin: "Admin",
  reviewer: "Reviewer",
  staff: "Lab staff",
  restricted: "Restricted legacy role",
};
const DEFAULT_TEAM_MEMBER_LIMIT = 25;

const roleDescriptions: Record<string, string> = {
  staff: "Manage intake records; view the test catalogue and referring doctors.",
  reviewer: "Review pending reports only. Reviewers cannot access intake queues, the archive, test catalogue, referring doctors, or settings.",
  admin: "Manage users, settings, tests, doctors, and intakes; review, approve, release, and share reports. Only the owner can assign Admin.",
};

function errorMessage(error: unknown): string {
  if (isAxiosError(error)) {
    const detail = error.response?.data?.detail;
    if (typeof detail === "string") return detail;
    if (Array.isArray(detail) && typeof detail[0]?.msg === "string") {
      return detail[0].msg;
    }
  }
  return "Something went wrong. Please try again.";
}

function eventLabel(event: LabAccessEvent): string {
  const actor = event.actor_name ? `${event.actor_name}: ` : "";
  switch (event.action) {
    case "invitation.sent":
      return `${actor}invited ${event.target_name ?? event.details.email ?? "a team member"} as ${event.details.role ?? "staff"}`;
    case "invitation.accepted":
      return `${actor}${event.target_name ?? "A team member"} accepted an invitation`;
    case "invitation.revoked":
      return `${actor}revoked the invitation for ${event.details.email ?? "a team member"}`;
    case "invitation.delivery_failed":
      return `${actor}invitation delivery failed for ${event.target_name ?? "a team member"}`;
    case "membership.updated": {
      const changes = [
        event.details.from_role !== event.details.to_role
          ? `role ${event.details.from_role} -> ${event.details.to_role}`
          : null,
        event.details.from_status !== event.details.to_status
          ? `status ${event.details.from_status} -> ${event.details.to_status}`
          : null,
      ].filter(Boolean);
      return `${actor}updated access for ${event.target_name ?? "a team member"}${
        changes.length ? ` (${changes.join(", ")})` : ""
      }`;
    }
    case "membership.removed":
      return `${actor}removed ${event.target_name ?? "a team member"} from the LabSpace`;
    default:
      return `${actor}${event.action.replaceAll(".", " ")}`;
  }
}

function fetchTeam(labId: string): Promise<[TeamMember[], LabAccessEvent[]]> {
  return Promise.all([
    teamService.listMembers(labId),
    teamService.getAudit(labId),
  ]);
}

export function TeamAccessPanel({
  labId,
  currentUserId,
  isOwner,
}: TeamAccessPanelProps) {
  const [members, setMembers] = useState<TeamMember[]>([]);
  const [events, setEvents] = useState<LabAccessEvent[]>([]);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<Exclude<LabRole, "owner">>("staff");
  const [isLoading, setIsLoading] = useState(true);
  const [isInviting, setIsInviting] = useState(false);
  const [teamMemberLimit, setTeamMemberLimit] = useState(DEFAULT_TEAM_MEMBER_LIMIT);
  const [busyUserId, setBusyUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadTeam = useCallback(async () => {
    try {
      const [nextMembers, nextEvents] = await fetchTeam(labId);
      setMembers(nextMembers);
      setEvents(nextEvents);
      setTeamMemberLimit(DEFAULT_TEAM_MEMBER_LIMIT);
      setError(null);
    } catch (loadError) {
      setError(errorMessage(loadError));
    } finally {
      setIsLoading(false);
    }
  }, [labId]);

  useEffect(() => {
    let active = true;
    fetchTeam(labId)
      .then(([nextMembers, nextEvents]) => {
        if (!active) return;
        setMembers(nextMembers);
        setEvents(nextEvents);
        setTeamMemberLimit(DEFAULT_TEAM_MEMBER_LIMIT);
        setError(null);
      })
      .catch((loadError: unknown) => {
        if (active) setError(errorMessage(loadError));
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, [labId]);

  const handleInvite = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setIsInviting(true);
    try {
      const result = await teamService.inviteMember(labId, { email: email.trim(), role });
      setTeamMemberLimit(result.team_member_limit);
      setEmail("");
      await loadTeam();
      toast.success("Invitation sent", result.message);
    } catch (inviteError) {
      setError(errorMessage(inviteError));
    } finally {
      setIsInviting(false);
    }
  };

  const handleRoleChange = async (
    member: TeamMember,
    nextRole: Exclude<LabRole, "owner">,
  ) => {
    if (!member.user_id) return;
    setError(null);
    setBusyUserId(member.user_id);
    try {
      await teamService.updateMember(labId, member.user_id, { role: nextRole });
      await loadTeam();
    } catch (updateError) {
      setError(errorMessage(updateError));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleStatusChange = async (member: TeamMember) => {
    if (!member.user_id) return;
    const nextStatus = member.status === "ACTIVE" ? "SUSPENDED" : "ACTIVE";
    setError(null);
    setBusyUserId(member.user_id);
    try {
      await teamService.updateMember(labId, member.user_id, { status: nextStatus });
      await loadTeam();
    } catch (updateError) {
      setError(errorMessage(updateError));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleResend = async (member: TeamMember) => {
    if (member.role === "owner" || member.role === "restricted") return;
    setError(null);
    setBusyUserId(member.user_id ?? member.id);
    try {
      await teamService.inviteMember(labId, { email: member.email, role: member.role });
      await loadTeam();
    } catch (inviteError) {
      setError(errorMessage(inviteError));
    } finally {
      setBusyUserId(null);
    }
  };

  const handleRemove = async (member: TeamMember) => {
    if (member.user_id === currentUserId || member.role === "owner") return;
    const target = member.user_id ? member.full_name : member.email;
    const message = member.user_id
      ? `Remove ${target} from this laboratory?`
      : `Revoke the invitation for ${target}?`;
    if (!window.confirm(message)) return;
    setError(null);
    setBusyUserId(member.user_id ?? member.id);
    try {
      if (member.user_id) {
        await teamService.removeMember(labId, member.user_id);
      } else {
        await teamService.revokeInvitation(labId, member.id);
      }
      await loadTeam();
    } catch (removeError) {
      setError(errorMessage(removeError));
    } finally {
      setBusyUserId(null);
    }
  };

  const teamMembersUsed = members.filter((member) => member.role !== "owner").length;
  const teamIsFull = teamMembersUsed >= teamMemberLimit;

  return (
    <section className="space-y-6 animate-in fade-in duration-300">
      <div>
        <h2 className="text-xl font-extrabold text-slate-900">Team &amp; access</h2>
        <p className="mt-1 text-sm text-slate-500">
          Invite people by email and grant only the access their work requires.
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-start gap-3">
          <div className="rounded-xl bg-teal-50 p-2 text-teal-700">
            <MailPlus size={18} />
          </div>
          <div>
            <h3 className="font-bold text-slate-900">Invite a team member</h3>
            <p className="mt-1 text-xs text-slate-500">
              Invitations expire after 15 minutes. Accounts are created only when a new
              recipient accepts; existing members can accept to join this LabSpace.
            </p>
          </div>
        </div>
        <form onSubmit={handleInvite} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto]">
          <label className="sr-only" htmlFor="team-invite-email">Email address</label>
          <input
            id="team-invite-email"
            type="email"
            required
            maxLength={255}
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="colleague@example.com"
            className="min-w-0 rounded-xl border border-slate-200 px-4 py-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
          />
          <label className="sr-only" htmlFor="team-invite-role">Access role</label>
          <select
            id="team-invite-role"
            value={role}
            onChange={(event) => setRole(event.target.value as typeof role)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm outline-none focus:border-teal-500 focus:ring-2 focus:ring-teal-500/20"
          >
            <option value="staff">Lab staff</option>
            <option value="reviewer">Reviewer</option>
            {isOwner && <option value="admin">Admin</option>}
          </select>
          <button
            type="submit"
            disabled={isInviting || !email.trim() || teamIsFull}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-5 py-3 text-sm font-bold text-white transition-colors hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isInviting ? <HeartPulse className="animate-pulse" size={16} aria-hidden="true" /> : <MailPlus size={16} />}
            {teamIsFull ? "Team full" : "Send invite"}
          </button>
        </form>
        <p className="mt-2 text-xs text-slate-500" aria-live="polite">
          {roleDescriptions[role]}
        </p>
        <p className="mt-2 text-xs font-medium text-slate-500" aria-live="polite">
          {teamMembersUsed} of {teamMemberLimit} team member seats used (owner not counted).
        </p>
      </div>

      {error && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">
          {error}
        </div>
      )}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center justify-between border-b border-slate-100 px-5 py-4">
          <div>
            <h3 className="font-bold text-slate-900">LabSpace members</h3>
            <p className="mt-1 text-xs text-slate-500">
              {teamMembersUsed} of {teamMemberLimit} team members
            </p>
          </div>
          <button
            type="button"
            onClick={() => void loadTeam()}
            disabled={isLoading}
            aria-label="Refresh team list"
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 disabled:opacity-50"
          >
            {isLoading
              ? <HeartPulse size={16} className="animate-pulse" aria-hidden="true" />
              : <RefreshCw size={16} />}
          </button>
        </div>
        {isLoading ? (
          <div className="flex items-center justify-center gap-2 p-12 text-sm text-slate-500">
            <HeartPulse className="animate-pulse" size={18} aria-hidden="true" />
            Loading team access…
          </div>
        ) : members.length === 0 ? (
          <p className="p-8 text-center text-sm text-slate-500">No team members yet.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                <tr>
                  <th scope="col" className="px-5 py-3 font-bold">Member</th>
                  <th scope="col" className="px-5 py-3 font-bold">Role</th>
                  <th scope="col" className="px-5 py-3 font-bold">Status</th>
                  <th scope="col" className="px-5 py-3 text-right font-bold">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {members.map((member) => {
                  const isSelf = member.user_id === currentUserId;
                  const isProtected = member.role === "owner" || isSelf;
                  const canManageMember = isOwner || member.role !== "admin";
                  const isBusy = busyUserId === (member.user_id ?? member.id);
                  return (
                    <tr key={member.id}>
                      <td className="px-5 py-4">
                        <div className="font-semibold text-slate-900">{member.full_name}</div>
                        <div className="mt-0.5 text-xs text-slate-500">{member.email}</div>
                      </td>
                      <td className="px-5 py-4">
                        {isProtected || !member.user_id ? (
                          <span className="inline-flex items-center gap-1.5 font-medium text-slate-700">
                            {member.user_id && <Shield size={14} className="text-teal-700" />}
                            {member.user_id
                              ? roleLabels[member.role] ?? member.role
                              : `${roleLabels[member.role] ?? member.role} invitation`}
                          </span>
                        ) : (
                          <select
                            aria-label={`Role for ${member.full_name}`}
                            value={member.role}
                            disabled={isBusy || !canManageMember}
                            onChange={(event) => {
                              const nextRole = event.target.value as Exclude<LabRole, "owner">;
                              void handleRoleChange(member, nextRole);
                            }}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs font-semibold disabled:bg-slate-50 disabled:text-slate-400"
                          >
                            {member.role === "restricted" && (
                              <option value="restricted">Restricted legacy role - choose a role</option>
                            )}
                            <option value="staff">Lab staff</option>
                            <option value="reviewer">Reviewer</option>
                            {!isOwner && member.role === "admin" && (
                              <option value="admin" disabled>Admin</option>
                            )}
                            {isOwner && <option value="admin">Admin</option>}
                          </select>
                        )}
                      </td>
                      <td className="px-5 py-4">
                        <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${
                          member.status === "ACTIVE"
                            ? "bg-emerald-50 text-emerald-700"
                            : member.status === "PENDING"
                              ? "bg-amber-50 text-amber-700"
                              : "bg-slate-100 text-slate-600"
                        }`}>
                          {member.status.toLowerCase()}
                        </span>
                      </td>
                      <td className="px-5 py-4">
                        <div className="flex items-center justify-end gap-2">
                          {member.status === "PENDING" && member.role !== "restricted" && canManageMember && (
                            <button
                              type="button"
                              onClick={() => void handleResend(member)}
                              disabled={isBusy}
                              className="rounded-lg px-2.5 py-2 text-xs font-bold text-teal-700 hover:bg-teal-50 disabled:opacity-50"
                            >
                              Resend
                            </button>
                          )}
                          {(member.status === "ACTIVE" || member.status === "SUSPENDED") && !isProtected && canManageMember && (
                            <button
                              type="button"
                              onClick={() => void handleStatusChange(member)}
                              disabled={isBusy}
                              className="rounded-lg px-2.5 py-2 text-xs font-bold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                            >
                              {member.status === "ACTIVE" ? "Suspend" : "Reactivate"}
                            </button>
                          )}
                          {!isProtected && canManageMember && (
                            <button
                              type="button"
                              onClick={() => void handleRemove(member)}
                              disabled={isBusy}
                              aria-label={member.user_id
                                ? `Remove ${member.full_name}`
                                : `Revoke invitation for ${member.email}`}
                              className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-50"
                            >
                              <UserMinus size={16} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-4">
          <Activity size={17} className="text-teal-700" />
          <h3 className="font-bold text-slate-900">Access activity</h3>
        </div>
        {events.length === 0 ? (
          <p className="p-5 text-sm text-slate-500">No access changes recorded yet.</p>
        ) : (
          <ul className="divide-y divide-slate-100">
            {events.slice(0, 10).map((event) => (
              <li key={event.id} className="flex flex-col gap-1 px-5 py-3 sm:flex-row sm:items-center sm:justify-between">
                <span className="text-sm text-slate-700">{eventLabel(event)}</span>
                <time dateTime={event.created_at} className="text-xs text-slate-500">
                  {new Intl.DateTimeFormat(undefined, {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(event.created_at))}
                </time>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
