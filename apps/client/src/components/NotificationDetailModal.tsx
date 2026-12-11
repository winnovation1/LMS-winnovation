import { Calendar, Clock, MessageSquare, X } from 'lucide-react';
import { Modal } from './ui/Modal';

interface NotificationDetail {
  title: string;
  body?: string;
  timeLabel?: string;
  createdAt?: string;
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
 * Dashboard notifications so mentors can open and read full student messages.
 */
export function NotificationDetailModal({ notification, onClose }: NotificationDetailModalProps) {
  const timestamp =
    notification?.timeLabel ??
    (notification?.createdAt ? new Date(notification.createdAt).toLocaleString() : '');

  const parsedMessage = notification ? parseDirectMessageTitle(notification.title) : null;
  const senderInitials = parsedMessage?.senderEmail
    ? parsedMessage.senderEmail.slice(0, 2).toUpperCase()
    : 'NT';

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
                  {parsedMessage ? 'Message from Student' : notification.title}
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

          <div className="flex items-center justify-between gap-3 pt-1">
            {timestamp ? (
              <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
                <Clock size={12} />
                {timestamp}
              </span>
            ) : (
              <span />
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
    </Modal>
  );
}
