import { useEffect, useState, type FormEvent } from 'react';
import { AlertCircle, Calendar, Check, Clock, MessageSquare, Reply, Send, X } from 'lucide-react';
import { useReplyToNotification } from '../features/notifications/hooks';
import { apiErrorMessage } from '../lib/apiErrorMessage';
import { Modal } from './ui/Modal';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '../auth/AuthContext';

/** Where "Open" takes the user for notifications that point at a page. */
const NOTIFICATION_LINKS: Record<string, Record<string, { label: string; path: string }>> = {
  student: {
    batch_assigned: { label: 'View my batch', path: '/student/batches' },
    resource_shared: { label: 'Open my courses', path: '/student/courses' },
    assessment_graded: { label: 'See my grade', path: '/student/assignments' },
    enrollment_decided: { label: 'Open my courses', path: '/student/courses' },
    certificate_issued: { label: 'View certificates', path: '/student/certifications' },
    notice_published: { label: 'View notice', path: '/student/notices' },
  },
  college_admin: {
    enrollment_request: { label: 'Review requests', path: '/college/requests' },
    notice_published: { label: 'View notice', path: '/college/notices' },
  },
  trainer: {
    enrollment_decided: { label: 'Open dashboard', path: '/trainer' },
    notice_published: { label: 'View notice', path: '/trainer/notices' },
  },
  forge_admin: { notice_published: { label: 'View notice', path: '/admin/notices' } },
};

interface NotificationDetail {
  id?: string;
  type?: string;
  title: string;
  body?: string;
  timeLabel?: string;
  createdAt?: string;
  noticeId?: string;
}

interface NotificationDetailModalProps {
  notification: NotificationDetail | null;
  onClose: () => void;
}

function parseDirectMessageTitle(title: string): {
  senderEmail: string;
  sessionTitle: string;
} | null {
  const match = title.match(/^Message from ([^\s(]+)\s*\((.+)\)$/);
  if (!match) return null;
  return {
    senderEmail: match[1] ?? '',
    sessionTitle: match[2] ?? '',
  };
}

/**
 * Shared detail modal used by both the topbar NotificationBell and Mentor
 * Dashboard notifications so mentors and students can view and reply to messages.
 */
export function NotificationDetailModal({ notification, onClose }: NotificationDetailModalProps) {
  const replyMutation = useReplyToNotification();
  const navigate = useNavigate();
  const { user } = useAuth();
  const baseAction =
    notification?.type && user ? NOTIFICATION_LINKS[user.role]?.[notification.type] : undefined;
  const action = baseAction && notification?.type === 'notice_published' && notification.noticeId
    ? { ...baseAction, path: `${baseAction.path}/${notification.noticeId}` }
    : baseAction;
  const [replyOpen, setReplyOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [replyError, setReplyError] = useState<string | null>(null);
  const [replySent, setReplySent] = useState(false);

  useEffect(() => {
    setReplyOpen(false);
    setReplyText('');
    setReplyError(null);
    setReplySent(false);
  }, [notification?.id, notification?.title]);

  const timestamp =
    notification?.timeLabel ??
    (notification?.createdAt ? new Date(notification.createdAt).toLocaleString() : '');

  const parsedMessage = notification ? parseDirectMessageTitle(notification.title) : null;
  const senderInitials = parsedMessage?.senderEmail
    ? parsedMessage.senderEmail.slice(0, 2).toUpperCase()
    : 'NT';
  const canReply = Boolean(parsedMessage && notification?.id);
  const classJoinLink =
    notification &&
    (notification.type === 'class_scheduled' || notification.type === 'class_updated')
      ? notification.body?.match(/^Join link:\s*(https?:\/\/\S+)/im)?.[1]
      : undefined;

  async function handleSendReply(e: FormEvent) {
    e.preventDefault();
    if (!notification?.id) return;
    const trimmed = replyText.trim();
    if (!trimmed) {
      setReplyError('Please write a reply before sending.');
      return;
    }
    if (trimmed.length > 1000) {
      setReplyError('Please keep your reply within 1000 characters.');
      return;
    }
    setReplyError(null);
    try {
      await replyMutation.mutateAsync({ notificationId: notification.id, message: trimmed });
      setReplyText('');
      setReplyOpen(false);
      setReplySent(true);
    } catch (err) {
      setReplyError(apiErrorMessage(err, 'Could not send reply. Please try again.'));
    }
  }

  return (
    <Modal open={Boolean(notification)} onClose={onClose}>
      {notification && (
        <div className="space-y-4">
          <div className="flex items-start justify-between gap-3 border-b border-slate-100 pb-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#EAF2FF] text-[#2161F5] border border-blue-100">
                <MessageSquare size={18} />
              </span>
              <div className="min-w-0">
                <span className="inline-block text-[10.5px] font-bold uppercase tracking-[0.12em] text-[#2161F5]">
                  {parsedMessage ? 'Direct Message' : 'Notification'}
                </span>
                <h2 className="text-base font-bold text-[#15213D] leading-snug">
                  {parsedMessage ? 'Session Message' : notification.title}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700 cursor-pointer"
              aria-label="Close modal"
            >
              <X size={18} />
            </button>
          </div>

          {parsedMessage && (
            <div className="flex items-center gap-3 rounded-2xl border border-slate-200/70 bg-slate-50/70 p-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-xs font-bold text-[#2161F5]">
                {senderInitials}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-[#15213D]">
                  {parsedMessage.senderEmail}
                </p>
                <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
                  <Calendar size={12} className="shrink-0 text-[#2161F5]" />
                  <span className="truncate">{parsedMessage.sessionTitle}</span>
                </p>
              </div>
            </div>
          )}

          <div className="rounded-2xl border border-blue-100/80 bg-gradient-to-br from-[#F7FAFF] to-white p-4">
            <p className="text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
              {notification.body?.trim() ? notification.body : 'No additional message details.'}
            </p>
          </div>

          {classJoinLink && (
            <a
              href={classJoinLink}
              target="_blank"
              rel="noreferrer"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#2161F5] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              Join class
            </a>
          )}

          {action && (
            <button
              type="button"
              onClick={() => {
                onClose();
                navigate(action.path);
              }}
              className="w-full rounded-xl bg-[#2161F5] px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
            >
              {action.label}
            </button>
          )}

          {replySent && parsedMessage && (
            <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2.5 text-xs font-medium text-emerald-800">
              <Check size={14} className="shrink-0 text-emerald-600" />
              <span>
                Reply sent to <strong>{parsedMessage.senderEmail}</strong> via notifications.
              </span>
            </div>
          )}

          {replyOpen && canReply && (
            <form onSubmit={handleSendReply} noValidate className="space-y-3 border-t border-slate-100 pt-3">
              <div>
                <div className="mb-1.5 flex items-center justify-between">
                  <label htmlFor="notification-reply-input" className="text-xs font-semibold text-[#15213D]">
                    Reply to {parsedMessage?.senderEmail}
                  </label>
                  <span className="text-[11px] text-slate-400">{replyText.trim().length}/1000</span>
                </div>
                <textarea
                  id="notification-reply-input"
                  rows={3}
                  autoFocus
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder="Write your reply..."
                  className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-[#15213D] placeholder:text-slate-400 focus:border-[#2161F5] focus:outline-none"
                />
              </div>

              {replyError && (
                <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
                  <AlertCircle size={14} className="shrink-0 text-rose-500" />
                  <span>{replyError}</span>
                </div>
              )}

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReplyOpen(false);
                    setReplyError(null);
                  }}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={replyMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#2161F5] px-4 py-2 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <Send size={13} />
                  <span>{replyMutation.isPending ? 'Sending…' : 'Send Reply'}</span>
                </button>
              </div>
            </form>
          )}

          {!replyOpen && (
            <div className="flex items-center justify-between gap-3 pt-1">
              {timestamp ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                  <Clock size={12} />
                  {timestamp}
                </span>
              ) : (
                <span />
              )}
              <div className="flex items-center gap-2">
                {canReply && !replySent && (
                  <button
                    type="button"
                    onClick={() => setReplyOpen(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-blue-50/70 px-4 py-2 text-xs font-semibold text-[#2161F5] hover:bg-blue-100/70 transition-colors cursor-pointer"
                  >
                    <Reply size={13} />
                    <span>Reply</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl bg-[#2161F5] px-5 py-2 text-xs font-semibold text-white shadow-xs shadow-blue-500/20 hover:bg-blue-600 transition-colors cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}
