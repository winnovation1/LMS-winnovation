import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Send, X } from 'lucide-react';
import { useSendBookingMessage } from '../../features/student/hooks';
import { Modal } from '../ui/Modal';
import { apiErrorMessage } from '../../lib/apiErrorMessage';

const MAX_LENGTH = 1000;

interface MessageMentorModalProps {
  open: boolean;
  onClose: () => void;
  /** The booking the message is about; the mentor is notified with its title. */
  bookingId: string | null;
  mentorName: string;
  /** Shown under the heading, e.g. the booking title. */
  subtitle?: string;
}

/**
 * Sends a note to the mentor of a booking (POST /api/bookings/:id/message).
 * The mentor receives it as a "Message from …" notification on their dashboard.
 */
export function MessageMentorModal({
  open,
  onClose,
  bookingId,
  mentorName,
  subtitle,
}: MessageMentorModalProps) {
  const sendBookingMessage = useSendBookingMessage();
  const [messageText, setMessageText] = useState('');
  const [messageError, setMessageError] = useState<string | null>(null);
  const [messageSent, setMessageSent] = useState(false);

  // Start fresh each time the dialog opens.
  useEffect(() => {
    if (open) {
      setMessageText('');
      setMessageError(null);
      setMessageSent(false);
    }
  }, [open]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!bookingId) return;
    const trimmed = messageText.trim();
    if (!trimmed) {
      setMessageError('Please write a message before sending.');
      return;
    }
    if (trimmed.length > MAX_LENGTH) {
      setMessageError(`Please keep your message within ${MAX_LENGTH} characters.`);
      return;
    }
    setMessageError(null);
    try {
      await sendBookingMessage.mutateAsync({ bookingId, message: trimmed });
      setMessageText('');
      setMessageSent(true);
    } catch (err) {
      setMessageError(apiErrorMessage(err, 'Could not send message. Please try again.'));
    }
  }

  return (
    <Modal open={open} onClose={onClose}>
      <div className="mb-4 flex items-center justify-between border-b border-slate-100 pb-3">
        <div className="min-w-0 pr-2">
          <h2 className="text-base font-bold text-[#15213D]">Message Mentor</h2>
          <p className="mt-0.5 truncate text-xs text-slate-500">
            {subtitle ? `${mentorName} · ${subtitle}` : mentorName}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
          aria-label="Close modal"
        >
          <X size={18} />
        </button>
      </div>

      {messageSent ? (
        <div className="space-y-4 py-4 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-50 text-emerald-600 border border-emerald-100">
            <Check size={24} strokeWidth={2.5} />
          </div>
          <div>
            <h3 className="text-base font-bold text-[#15213D]">Message Sent</h3>
            <p className="mt-1 text-xs text-slate-500">
              Your note has been delivered to <span className="font-semibold text-slate-700">{mentorName}</span> in their Mentor notifications.
            </p>
          </div>
          <div className="flex gap-3 pt-2">
            <button
              type="button"
              onClick={() => setMessageSent(false)}
              className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Send Another
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl bg-[#2161F5] px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-600 transition-colors cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      ) : (
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div>
            <div className="mb-1.5 flex items-center justify-between">
              <label htmlFor="mentor-message-input" className="text-xs font-semibold text-[#15213D]">
                Your Message
              </label>
              <span className="text-[11px] text-slate-400">
                {messageText.trim().length}/{MAX_LENGTH}
              </span>
            </div>
            <textarea
              id="mentor-message-input"
              rows={4}
              value={messageText}
              onChange={(e) => setMessageText(e.target.value)}
              placeholder="Share questions, blockers, or context ahead of your session..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm text-[#15213D] placeholder:text-slate-400 focus:border-[#2161F5] focus:outline-none"
            />
          </div>

          {messageError && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">
              <AlertCircle size={14} className="shrink-0 text-rose-500" />
              <span>{messageError}</span>
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sendBookingMessage.isPending || !bookingId}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#2161F5] px-4 py-2.5 text-xs font-semibold text-white hover:bg-blue-600 disabled:opacity-60 transition-colors cursor-pointer"
            >
              <Send size={13} />
              <span>{sendBookingMessage.isPending ? 'Sending…' : 'Send Message'}</span>
            </button>
          </div>
        </form>
      )}
    </Modal>
  );
}
